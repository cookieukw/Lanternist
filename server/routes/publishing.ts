import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { Router } from "express";
import { uploadScope, videoEditScope } from "../config.js";
import { safeEpisodeId } from "../lib/fs.js";
import { findThumbnail } from "../services/episodes.js";
import { appendSourcesAndCredits, auditEpisodeCredits, loadPublicationMetadata, type PublicationMetadata } from "../publication-metadata.js";
import { channelPermissions, loadCredentials, readChannels } from "../storage/channels.js";
import { configuredWorkspace } from "../storage/settings.js";
import {
  appendPublicationLog, ensurePublicationJobs, publicationJobs, savePublicationJobs,
} from "../storage/publications.js";
import { runPublicationJob } from "../services/publishing.js";
import { youtubeData } from "../services/youtube.js";
import { google } from "googleapis";
import type { PublicationJob, PublishItem } from "../types.js";

export const publishingRouter = Router();

async function scheduledDescriptionItems(workspace: string, episodeIds?: Set<string> | null) {
  await ensurePublicationJobs();
  return [...publicationJobs.values()].flatMap((job) => job.items).filter((item) => item.videoId && item.status.startsWith("scheduled") && (!episodeIds || episodeIds.has(item.episodeId))).map(async (item) => {
    const audit = await auditEpisodeCredits(workspace, item.episodeId);
    return { item, audit, valid: audit.missing.length === 0 && audit.incomplete.length === 0 && audit.unverifiedSources.length === 0 && audit.pendingAssetClearance.length === 0 && audit.blockedPlaceholder.length === 0 };
  });
}

publishingRouter.get("/description-updates/preview", async (_req, res) => {
  try {
    const workspace = await configuredWorkspace();
    if (!workspace) { res.status(409).json({ error: "Configure a workspace before auditing descriptions." }); return; }
    const items = await Promise.all(await scheduledDescriptionItems(workspace));
    res.json({ items: await Promise.all(items.map(async ({ item, audit, valid }) => ({ episodeId: item.episodeId, videoId: item.videoId, valid, missing: [...audit.missing, ...audit.incomplete, ...audit.unverifiedSources, ...audit.pendingAssetClearance, ...audit.blockedPlaceholder], credits: audit.credits.length, description: await appendSourcesAndCredits(workspace, item.episodeId, item.description) }))) });
  } catch (error) { res.status(500).json({ error: "Could not audit credits." }); }
});

publishingRouter.post("/description-updates/apply", async (req, res) => {
  try {
    const workspace = await configuredWorkspace();
    if (!workspace) { res.status(409).json({ error: "Configure a workspace before updating descriptions." }); return; }
    const ids: Set<string> | null = Array.isArray(req.body?.episodeIds) ? new Set<string>(req.body.episodeIds.filter((id: unknown): id is string => typeof id === "string")) : null;
    const channels = await readChannels();
    const channel = channels.find((item) => item.channelId === req.body?.channelId) ?? channels.find((item) => item.grantId);
    if (!channel) { res.status(404).json({ error: "Authorized channel not found." }); return; }
    const auth = await loadCredentials(channel);
    const scopes = String(auth.credentials.scope ?? "").split(/\s+/);
    if (!scopes.includes(uploadScope) || !scopes.includes(videoEditScope)) { res.status(403).json({ error: "Authorize uploads again: editing descriptions requires the youtube.force-ssl scope." }); return; }
    const youtube = google.youtube({ version: "v3", auth });
    const entries = (await Promise.all(await scheduledDescriptionItems(workspace, ids))).filter(({ valid }) => valid);
    const results = [];
    for (const { item } of entries) {
      const current = await youtube.videos.list({ part: ["snippet"], id: [item.videoId!] });
      const snippet = current.data.items?.[0]?.snippet;
      if (!snippet) throw new Error(`${item.episodeId}: video not found.`);
      const description = await appendSourcesAndCredits(workspace, item.episodeId, String(snippet.description ?? item.description ?? ""));
      await youtubeData.reserveQuota("videoUpdate", 1);
      await youtube.videos.update({ part: ["snippet"], requestBody: { id: item.videoId!, snippet: { title: String(snippet.title ?? item.title), description, categoryId: String(snippet.categoryId ?? "22"), ...(snippet.tags ? { tags: snippet.tags } : {}) } } });
      item.description = description;
      results.push(item.episodeId);
    }
    await savePublicationJobs();
    res.json({ updated: results });
  } catch (error) { res.status(Number((error as { status?: number }).status ?? 502)).json({ error: error instanceof Error ? error.message : "Could not update the descriptions." }); }
});

publishingRouter.get("/candidates", async (_req, res, next) => {
  try {
    await ensurePublicationJobs();
    const workspace = await configuredWorkspace();
    if (!workspace) {
      res.json({ workspaceConfigured: false, candidates: [], channels: [], quota: await youtubeData.quota() });
      return;
    }
    const metadata = await loadPublicationMetadata(workspace).catch<PublicationMetadata>(() => ({ episodes: {} }));
    const episodesDir = path.join(workspace, "video/episodios");
    const entries = (await fs.readdir(episodesDir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
    const alreadyUploaded = new Set([...publicationJobs.values()].flatMap((job) => job.items.filter((item) => item.videoId).map((item) => item.episodeId)));
    const candidates = [];
    const pending = [];
    for (const entry of entries.filter((item) => item.isDirectory())) {
      if (alreadyUploaded.has(entry.name)) continue;
      const directory = path.join(episodesDir, entry.name);
      try {
        const production = JSON.parse(await fs.readFile(path.join(directory, "production.json"), "utf8"));
        const masterPath = path.join(workspace, "video/out", `${entry.name}-master.mp4`);
        const stat = await fs.stat(masterPath).catch(() => null);
        const thumbnail = await findThumbnail(workspace, entry.name);
        const title = String(production.titulo ?? entry.name);
        const duration = Number(production.master?.duration ?? 0);
        if (!stat?.isFile() || stat.size === 0 || !production.master?.video) {
          pending.push({ episodeId: entry.name, title, reason: "Master not rendered yet.", duration, thumbnailAvailable: Boolean(thumbnail) });
          continue;
        }
        if (!production.gates?.master) {
          pending.push({ episodeId: entry.name, title, reason: "Master rendered; awaiting human approval.", duration, thumbnailAvailable: Boolean(thumbnail) });
          continue;
        }
        const copy = metadata.episodes[entry.name];
        if (!copy) {
          pending.push({ episodeId: entry.name, title, reason: "Master approved; missing entry in video/publication.json.", duration, thumbnailAvailable: Boolean(thumbnail) });
          continue;
        }
        const description = await appendSourcesAndCredits(workspace, entry.name, copy.description);
        candidates.push({
          episodeId: entry.name,
          location: copy.location,
          title: copy.title.slice(0, 100),
          description,
          tags: copy.tags,
          duration,
          fileSize: stat.size,
          thumbnailAvailable: Boolean(thumbnail),
          thumbnailUrl: thumbnail ? `/api/publishing/candidates/${encodeURIComponent(entry.name)}/thumbnail` : undefined,
          thumbnailSize: thumbnail?.size ?? 0,
        });
      } catch (error) {
        console.error(`[publish candidate] ${entry.name}:`, error instanceof Error ? error.message : "invalid metadata");
      }
    }
    res.json({
      workspaceConfigured: true,
      candidates,
      pending,
      channels: await channelPermissions(await readChannels(), uploadScope),
      quota: await youtubeData.quota(),
    });
  } catch (error) {
    next(error);
  }
});

publishingRouter.get("/candidates/:episodeId/thumbnail", async (req, res, next) => {
  try {
    const episodeId = req.params.episodeId;
    if (!safeEpisodeId(episodeId)) { res.status(400).end(); return; }
    const workspace = await configuredWorkspace();
    if (!workspace) { res.status(404).end(); return; }
    const production = JSON.parse(await fs.readFile(path.join(workspace, "video/episodios", episodeId, "production.json"), "utf8"));
    if (!production.gates?.master) { res.status(404).end(); return; }
    const thumbnail = await findThumbnail(workspace, episodeId);
    if (!thumbnail) { res.status(404).end(); return; }
    res.type("png").sendFile(thumbnail.path);
  } catch (error) {
    next(error);
  }
});

publishingRouter.post("/schedule", async (req, res) => {
  try {
    await ensurePublicationJobs();
    const channelId = typeof req.body?.channelId === "string" ? req.body.channelId : "";
    const fallbackPublishAt = typeof req.body?.publishAt === "string" ? req.body.publishAt : "";
    const inputs = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!/^UC[A-Za-z0-9_-]{22}$/.test(channelId)) { res.status(400).json({ error: "Select a connected YouTube channel." }); return; }
    const channel = (await readChannels()).find((item) => item.channelId === channelId);
    if (!channel) { res.status(404).json({ error: "Connect the YouTube channel before scheduling." }); return; }
    const credentials = await loadCredentials(channel);
    if (!String(credentials.credentials.scope ?? "").split(/\s+/).includes(uploadScope)) {
      res.status(403).json({ error: "The account must authorize the youtube.upload scope before uploading." });
      return;
    }
    const workspace = await configuredWorkspace();
    if (!workspace) { res.status(409).json({ error: "Configure a workspace before publishing." }); return; }
    if (!inputs.length || inputs.length > 10) { res.status(400).json({ error: "Select between 1 and 10 approved masters." }); return; }

    const seen = new Set<string>();
    const items: PublishItem[] = [];
    for (const input of inputs) {
      const episodeId = typeof input?.episodeId === "string" ? input.episodeId : "";
      if (!safeEpisodeId(episodeId) || seen.has(episodeId)) {
        res.status(400).json({ error: "The list contains an invalid or duplicate episode." });
        return;
      }
      seen.add(episodeId);
      const production = JSON.parse(await fs.readFile(path.join(workspace, "video/episodios", episodeId, "production.json"), "utf8"));
      const videoStat = await fs.stat(path.join(workspace, "video/out", `${episodeId}-master.mp4`)).catch(() => null);
      if (!production.gates?.master || !videoStat?.isFile() || videoStat.size === 0) {
        res.status(409).json({ error: `${episodeId}: master missing or not approved yet.` });
        return;
      }
      const title = typeof input.title === "string" ? input.title.trim() : "";
       const rawDescription = typeof input.description === "string" ? input.description.trim() : "";
       const description = await appendSourcesAndCredits(workspace, episodeId, rawDescription);
      const itemPublishAt = typeof input.publishAt === "string" ? input.publishAt : fallbackPublishAt;
      const publishTime = Date.parse(itemPublishAt);
      if (!Number.isFinite(publishTime) || publishTime < Date.now() + 15 * 60_000 || publishTime > Date.now() + 180 * 86400_000) {
        res.status(400).json({ error: `${episodeId}: enter a valid future date, from 15 minutes to 6 months ahead.` });
        return;
      }
      const tags = Array.isArray(input.tags)
        ? input.tags.filter((tag: unknown): tag is string => typeof tag === "string").map((tag: string) => tag.trim()).filter(Boolean).slice(0, 30)
        : [];
      if (!title || title.length > 100 || description.length > 5000 || tags.some((tag: string) => tag.length > 100) || tags.join(",").length > 500) {
        res.status(400).json({ error: `${episodeId}: title, description or tags exceed YouTube limits.` });
        return;
      }
      const thumbnail = await findThumbnail(workspace, episodeId);
      items.push({
        episodeId, title, description, tags,
        thumbnailAvailable: Boolean(thumbnail),
        publishAt: new Date(publishTime).toISOString(),
        status: "queued",
      });
    }
    const job: PublicationJob = {
      id: crypto.randomUUID(),
      channelId,
      publishAt: items.map((item) => item.publishAt).sort()[0],
      status: "running",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      items,
      log: [],
    };
    publicationJobs.set(job.id, job);
    appendPublicationLog(job, `Schedule created for ${job.items.length} videos. Visibility: private until the scheduled time.`);
    await savePublicationJobs();
    void runPublicationJob(job.id);
    res.status(202).json({ jobId: job.id, status: job.status, publishAt: job.publishAt, count: items.length });
  } catch (error) {
    console.error("[publish schedule]", error instanceof Error ? error.message : "unknown error");
    res.status(500).json({ error: "Could not prepare the schedule. Check the account, the masters and the workspace." });
  }
});

publishingRouter.get("/jobs", async (_req, res, next) => {
  try {
    await ensurePublicationJobs();
    res.json({ jobs: [...publicationJobs.values()] });
  } catch (error) {
    next(error);
  }
});

publishingRouter.get("/jobs/:jobId", async (req, res) => {
  await ensurePublicationJobs();
  const job = publicationJobs.get(req.params.jobId);
  if (!job) { res.status(404).json({ error: "Publishing job not found." }); return; }
  res.json(job);
});

publishingRouter.post("/jobs/:jobId/resume", async (req, res) => {
  await ensurePublicationJobs();
  const job = publicationJobs.get(req.params.jobId);
  if (!job) { res.status(404).json({ error: "Publishing job not found." }); return; }
  if (job.items.some((item) => item.status === "uncertain")) {
    res.status(409).json({ error: "There is an interrupted upload in an uncertain state. Check the channel before resuming to avoid duplicates." });
    return;
  }
  if (!job.items.some((item) => ["queued", "failed", "thumbnail_pending"].includes(item.status))) {
    res.status(409).json({ error: "There are no pending videos or thumbnails in this job." });
    return;
  }
  job.status = "running";
  job.cancelRequested = false;
  appendPublicationLog(job, "Resume requested.");
  await savePublicationJobs();
  void runPublicationJob(job.id);
  res.json({ resumed: true, jobId: job.id });
});

publishingRouter.post("/jobs/:jobId/cancel", async (req, res) => {
  await ensurePublicationJobs();
  const job = publicationJobs.get(req.params.jobId);
  if (!job) { res.status(404).json({ error: "Publishing job not found." }); return; }
  if (job.status !== "running") { res.status(409).json({ error: "The job is not uploading right now.", status: job.status }); return; }
  job.cancelRequested = true;
  appendPublicationLog(job, "Cancel requested; the current upload will finish before stopping.");
  await savePublicationJobs();
  res.json({ cancelRequested: true, jobId: job.id });
});
