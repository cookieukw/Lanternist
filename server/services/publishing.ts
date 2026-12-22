import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { google } from "googleapis";
import { uploadScope } from "../config.js";
import { DailyQuotaExceeded } from "../youtube-data.js";
import { loadCredentials, readChannels } from "../storage/channels.js";
import { configuredWorkspace } from "../storage/settings.js";
import { appendSourcesAndCredits } from "../publication-metadata.js";
import { findThumbnail } from "./episodes.js";
import {
  appendPublicationLog, beginPublicationRun, endPublicationRun, ensurePublicationJobs,
  isPublicationRunning, nextPacificQuotaReset, publicationJobs, savePublicationJobs, schedulePublicationResume,
} from "../storage/publications.js";
import type { PublicationJob, PublishItem } from "../types.js";
import { youtubeData } from "./youtube.js";

type YouTubeApi = ReturnType<typeof google.youtube>;

function providerError(error: unknown) {
  const value = error as {
    code?: number | string; status?: number;
    response?: { status?: number; data?: { error?: { message?: string; errors?: Array<{ reason?: string }> } }; body?: { error?: { message?: string; errors?: Array<{ reason?: string }> } } };
    message?: string;
  };
  const apiError = value.response?.data?.error ?? value.response?.body?.error;
  const reason = apiError?.errors?.[0]?.reason ?? "";
  const message = apiError?.message ?? value.message ?? "";
  return { status: Number(value.response?.status ?? value.status ?? value.code ?? 0), reason, message: String(message) };
}

function isQuotaFailure(error: unknown) {
  const info = providerError(error);
  return /quota|dailylimitexceeded/i.test(`${info.reason} ${info.message}`);
}

function thumbnailErrorText(error: unknown) {
  const info = providerError(error);
  const code = info.status ? `HTTP ${info.status}` : "network error";
  const reason = info.reason ? ` (${info.reason})` : "";
  const message = info.message ? `: ${info.message}` : "";
  return `${code}${reason}${message}`.replace(/[\r\n]+/g, " ").slice(0, 280);
}

function retryableThumbnailError(error: unknown) {
  const info = providerError(error);
  return info.status === 404 || info.status === 429 || info.status >= 500
    || /videonotfound|processingfailure|backenderror|internalerror|uploadratelimitexceeded/i.test(info.reason);
}

async function thumbnailPath(workspace: string, episodeId: string) {
  const thumbnail = await findThumbnail(workspace, episodeId);
  if (!thumbnail) throw new Error("Thumbnail file missing or empty.");
  return thumbnail.path;
}

async function waitForVideoProcessing(youtube: YouTubeApi, videoId: string) {
  const pauses = [0, 5_000, 10_000, 20_000, 30_000];
  for (const pause of pauses) {
    if (pause) await new Promise((resolve) => setTimeout(resolve, pause));
    await youtubeData.reserveQuota("videos");
    const response = await youtube.videos.list({ part: ["processingDetails", "status"], id: [videoId] });
    const video = response.data.items?.[0];
    if (!video) continue;
    const processing = video.processingDetails?.processingStatus;
    const uploadStatus = video.status?.uploadStatus;
    if (processing === "succeeded" || uploadStatus === "processed") return { ready: true as const };
    if (processing === "failed" || processing === "terminated" || ["failed", "rejected", "deleted"].includes(uploadStatus ?? "")) {
      return { ready: false as const, terminalError: `YouTube ended video processing (${processing ?? uploadStatus}).` };
    }
  }
  return { ready: false as const, pending: true as const };
}

async function setVideoThumbnail(youtube: YouTubeApi, item: PublishItem, file: string) {
  const videoId = item.videoId;
  if (!videoId) throw new Error("The video has no YouTube ID to attach the thumbnail to.");
  const stat = await fs.stat(file).catch(() => null);
  if (!stat?.isFile() || stat.size === 0) throw new Error("Thumbnail file missing or empty.");
  if (stat.size > 50 * 1024 * 1024) throw new Error("Thumbnail exceeds the 50 MB limit accepted by YouTube.");

  const processing = await waitForVideoProcessing(youtube, videoId);
  if (!processing.ready) return processing;

  const quota = await youtubeData.quota();
  if (quota.date !== item.thumbnailQuotaDate) {
    await youtubeData.reserveQuota("thumbnail");
    item.thumbnailQuotaDate = quota.date;
  }

  const retryDelays = [0, 10_000, 30_000];
  let lastError: unknown;
  for (let attempt = 0; attempt < retryDelays.length; attempt += 1) {
    if (retryDelays[attempt]) await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt]));
    const attemptQuota = await youtubeData.quota();
    if (attempt > 0 || attemptQuota.date !== item.thumbnailQuotaDate) {
      await youtubeData.reserveQuota("thumbnail");
      item.thumbnailQuotaDate = attemptQuota.date;
    }
    try {
      await youtube.thumbnails.set({ videoId, media: { mimeType: "image/png", body: createReadStream(file) } });
      return { ready: true as const };
    } catch (error) {
      lastError = error;
      if (isQuotaFailure(error) || !retryableThumbnailError(error) || attempt === retryDelays.length - 1) throw error;
    }
  }
  throw lastError;
}

async function finishThumbnail(item: PublishItem, job: PublicationJob, youtube: YouTubeApi, workspace: string) {
  try {
    const result = await setVideoThumbnail(youtube, item, await thumbnailPath(workspace, item.episodeId));
    if (result.ready) {
      item.status = "scheduled";
      item.error = undefined;
      appendPublicationLog(job, `${item.episodeId}: thumbnail uploaded and attached to the video.`);
      await savePublicationJobs();
      return "scheduled" as const;
    }
    if ("terminalError" in result && result.terminalError) {
      item.status = "scheduled_thumbnail_manual";
      item.error = result.terminalError;
      appendPublicationLog(job, `${item.episodeId}: video processing failed; thumbnail not applied (${result.terminalError}).`);
      await savePublicationJobs();
      return "manual" as const;
    }
    item.status = "thumbnail_pending";
    item.error = "YouTube is still processing the video; automatic retry in 2 minutes.";
    job.status = "waiting_thumbnail";
    job.nextAttemptAt = new Date(Date.now() + 120_000).toISOString();
    appendPublicationLog(job, `${item.episodeId}: video still processing; thumbnail will be retried.`);
    await savePublicationJobs();
    schedulePublicationResume(job.id, job.nextAttemptAt);
    return "pending_processing" as const;
  } catch (error) {
    if (error instanceof DailyQuotaExceeded || isQuotaFailure(error)) {
      item.status = "thumbnail_pending";
      item.error = "The YouTube quota did not allow sending the thumbnail; Lanternist will retry after the reset.";
      job.status = "waiting_quota";
      job.nextAttemptAt = nextPacificQuotaReset().toISOString();
      appendPublicationLog(job, `${item.episodeId}: insufficient quota for the thumbnail; automatic retry after ${job.nextAttemptAt}.`);
      await savePublicationJobs();
      schedulePublicationResume(job.id, job.nextAttemptAt);
      return "pending_quota" as const;
    }
    item.status = "scheduled_thumbnail_manual";
    item.error = `The thumbnail was not applied: ${thumbnailErrorText(error)}. Upload it manually in YouTube Studio.`;
    appendPublicationLog(job, `${item.episodeId}: failed to send thumbnail (${thumbnailErrorText(error)}).`);
    await savePublicationJobs();
    return "manual" as const;
  }
}

export async function runPublicationJob(jobId: string) {
  if (isPublicationRunning(jobId)) return;
  beginPublicationRun(jobId);
  try { await processPublicationJob(jobId); }
  finally { endPublicationRun(jobId); }
}

async function processPublicationJob(jobId: string) {
  await ensurePublicationJobs();
  const job = publicationJobs.get(jobId);
  if (!job || job.status === "completed" || job.status === "cancelled") return;
  const channel = (await readChannels()).find((item) => item.channelId === job.channelId);
  if (!channel) {
    job.status = "failed"; appendPublicationLog(job, "The authorized account is no longer connected."); await savePublicationJobs(); return;
  }
  let auth;
  try { auth = await loadCredentials(channel); }
  catch { job.status = "failed"; appendPublicationLog(job, "Could not refresh the account credential."); await savePublicationJobs(); return; }
  if (!String(auth.credentials.scope ?? "").split(/\s+/).includes(uploadScope)) {
    job.status = "failed"; appendPublicationLog(job, "Google consent for youtube.upload is missing."); await savePublicationJobs(); return;
  }
  const workspace = await configuredWorkspace();
  if (!workspace) { job.status = "failed"; appendPublicationLog(job, "Workspace not configured."); await savePublicationJobs(); return; }
  const youtube = google.youtube({ version: "v3", auth });
  job.status = "running"; job.nextAttemptAt = undefined; job.cancelRequested = false;
  appendPublicationLog(job, "Publishing batch started."); await savePublicationJobs();

  for (const item of job.items) {
    if (job.cancelRequested) break;
    if (item.status === "thumbnail_pending" && item.videoId) {
      const status = await finishThumbnail(item, job, youtube, workspace);
      if (["pending_quota", "pending_processing"].includes(status)) return;
      continue;
    }
    if (!["queued", "failed"].includes(item.status)) continue;
    const itemPublishAt = item.publishAt || job.publishAt;
    if (!Number.isFinite(Date.parse(itemPublishAt)) || Date.parse(itemPublishAt) <= Date.now() + 15 * 60_000) {
      item.status = "failed";
      item.error = "The scheduled time is less than 15 minutes away or has already passed. Adjust the date before sending.";
      appendPublicationLog(job, `${item.episodeId}: publish time invalid or too close; video not uploaded.`);
      await savePublicationJobs();
      continue;
    }
    const episodeDir = path.join(workspace, "video/episodios", item.episodeId);
    const production = JSON.parse(await fs.readFile(path.join(episodeDir, "production.json"), "utf8"));
    const videoPath = path.join(workspace, "video/out", `${item.episodeId}-master.mp4`);
    const videoStat = await fs.stat(videoPath).catch(() => null);
    if (!production.gates?.master || !videoStat?.isFile() || videoStat.size === 0) {
      item.status = "failed"; item.error = "The master is no longer approved or is not accessible.";
      appendPublicationLog(job, `${item.episodeId}: master not eligible; item skipped.`); await savePublicationJobs(); continue;
    }
    const currentQuota = await youtubeData.quota();
    if (!item.quotaReserved || item.quotaReservationDate !== currentQuota.date) {
      const units = 1650;
      try {
        await youtubeData.reserveUnits(units);
        item.quotaReserved = true;
        item.quotaReservationDate = currentQuota.date;
        item.thumbnailQuotaDate = currentQuota.date;
        await savePublicationJobs();
      } catch (error) {
        if (error instanceof DailyQuotaExceeded) {
          job.status = "waiting_quota";
          job.nextAttemptAt = nextPacificQuotaReset().toISOString();
          appendPublicationLog(job, `Insufficient local quota for the next video (${units} units). Expected resume after the Google reset: ${job.nextAttemptAt}.`);
          await savePublicationJobs();
          schedulePublicationResume(job.id, job.nextAttemptAt);
          return;
        }
        throw error;
      }
    }

    item.status = "uploading"; item.error = undefined; job.currentEpisode = item.episodeId;
    item.description = await appendSourcesAndCredits(workspace, item.episodeId, item.description);
    appendPublicationLog(job, `${item.episodeId}: upload started as private, scheduled for ${itemPublishAt}.`);
    await savePublicationJobs();
    try {
      const response = await youtube.videos.insert({
        part: ["snippet", "status"],
        requestBody: {
          snippet: {
            title: item.title,
            description: item.description,
            tags: item.tags,
            categoryId: "27",
            defaultLanguage: "pt-BR",
            defaultAudioLanguage: "pt-BR",
          },
          status: { privacyStatus: "private", publishAt: itemPublishAt, selfDeclaredMadeForKids: false },
        },
        media: { mimeType: "video/mp4", body: createReadStream(videoPath) },
      });
      const videoId = response.data.id;
      if (!videoId) throw new Error("YouTube accepted the upload without returning the video ID.");
      item.videoId = videoId; item.status = "uploaded";
      appendPublicationLog(job, `${item.episodeId}: video uploaded and premiere time recorded.`);
      await savePublicationJobs();
    } catch (error) {
      if (isQuotaFailure(error)) {
        item.status = "queued";
        item.quotaReserved = false;
        job.status = "waiting_quota"; job.nextAttemptAt = nextPacificQuotaReset().toISOString();
        appendPublicationLog(job, `${item.episodeId}: Google shared quota exhausted; resume after ${job.nextAttemptAt}.`);
        await savePublicationJobs(); schedulePublicationResume(job.id, job.nextAttemptAt); return;
      }
      const info = providerError(error);
      item.status = "uncertain";
      item.error = "Upload failed. Check the channel before trying again to avoid duplicates.";
      job.status = "failed";
      appendPublicationLog(job, `${item.episodeId}: upload failure/uncertain state (${info.status || "network"}).`);
      await savePublicationJobs(); return;
    }
    const status = await finishThumbnail(item, job, youtube, workspace);
    if (["pending_quota", "pending_processing"].includes(status)) return;
  }

  job.currentEpisode = undefined;
  job.status = job.cancelRequested ? "cancelled" : job.items.every((item) => ["scheduled", "scheduled_thumbnail_manual", "scheduled_thumbnail_missing"].includes(item.status)) ? "completed" : "failed";
  appendPublicationLog(job, job.status === "completed" ? "All items in the batch were processed." : "Batch interrupted before finishing all items.");
  await savePublicationJobs();
}
