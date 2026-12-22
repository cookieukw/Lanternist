import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { Router, type Request, type Response } from "express";
import { google } from "googleapis";
import { callbackUrl, clientSecretsPath, tokenDir, uploadScope, videoEditScope, youtubeScopes } from "../config.js";
import { escapeHtml, writeJsonSecure } from "../lib/fs.js";
import { channelPermissions, loadCredentials, readChannels, updateChannels } from "../storage/channels.js";
import type { PendingAuth, SavedChannel } from "../types.js";

export const youtubeRouter = Router();
const pending = new Map<string, PendingAuth>();

youtubeRouter.get("/channels", async (_req, res, next) => {
  try {
    res.json({ channels: await channelPermissions(await readChannels(), uploadScope) });
  } catch (error) {
    next(error);
  }
});

youtubeRouter.delete("/channels/:channelId", async (req, res, next) => {
  try {
    const channelId = req.params.channelId;
    if (!/^UC[A-Za-z0-9_-]{22}$/.test(channelId)) { res.status(400).json({ error: "Invalid channel." }); return; }
    const channels = await readChannels();
    const removed = channels.find((channel) => channel.channelId === channelId);
    if (!removed) { res.status(404).json({ error: "Channel not found in this installation." }); return; }
    await updateChannels((current) => current.filter((channel) => channel.channelId !== channelId));
    if (!channels.some((channel) => channel.channelId !== channelId && channel.grantId === removed.grantId)) {
      await fs.rm(path.join(tokenDir, `youtube-grant-${removed.grantId}.json`), { force: true });
    }
    res.json({ removed: true, channelId });
  } catch (error) { next(error); }
});

youtubeRouter.post("/auth/start", async (req, res, next) => {
  try {
    const now = Date.now();
    for (const [key, value] of pending) if (now - value.createdAt > 10 * 60_000) pending.delete(key);
    if (pending.size >= 32) {
      res.status(429).json({ error: "Too many authorization windows are open. Close the old windows and try again." });
      return;
    }
    const raw = JSON.parse(await fs.readFile(clientSecretsPath, "utf8"));
    const installed = raw.installed ?? raw.web;
    if (!installed?.client_id || !installed?.client_secret) {
      res.status(500).json({ error: "Invalid or missing OAuth credentials." });
      return;
    }
    const state = crypto.randomBytes(24).toString("hex");
    pending.set(state, { state, createdAt: Date.now() });
    const oauth = new google.auth.OAuth2(installed.client_id, installed.client_secret, callbackUrl);
    const requestedScopes = req.body?.includeUpload === true ? [...youtubeScopes, uploadScope, videoEditScope] : youtubeScopes;
    const url = oauth.generateAuthUrl({
      access_type: "offline",
      include_granted_scopes: true,
      prompt: "select_account consent",
      state,
      scope: requestedScopes,
    });
    res.json({ url });
  } catch (error) {
    next(error);
  }
});

youtubeRouter.get("/analytics", async (req, res, next) => {
  try {
    const channelId = typeof req.query.channelId === "string" ? req.query.channelId : "";
    const startDate = typeof req.query.startDate === "string" ? req.query.startDate : "";
    const endDate = typeof req.query.endDate === "string" ? req.query.endDate : "";
    const validDate = (value: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const parsed = new Date(`${value}T00:00:00Z`);
      return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
    };
    if (!/^UC[A-Za-z0-9_-]{22}$/.test(channelId) || !validDate(startDate) || !validDate(endDate) || endDate < startDate) {
      res.status(400).json({ error: "Enter a valid date range." });
      return;
    }
    const channel = (await readChannels()).find((item) => item.channelId === channelId);
    if (!channel) { res.status(404).json({ error: "Connect this channel first." }); return; }
    const auth = await loadCredentials(channel);
    const analytics = google.youtubeAnalytics({ version: "v2", auth });
    const result = await analytics.reports.query({
      ids: `channel==${channelId}`,
      startDate,
      endDate,
      metrics: "views,estimatedMinutesWatched",
      dimensions: "day",
      sort: "day",
    });
    let publicStats: { publicViews: number; publicVideos: number; publicSubscribers: number; publicStatsUpdatedAt: string } | undefined;
    try {
      const yt = google.youtube({ version: "v3", auth });
      const channelResponse = await yt.channels.list({ part: ["statistics", "contentDetails"], id: [channelId] });
      const channel = channelResponse.data.items?.[0];
      const uploads = channel?.contentDetails?.relatedPlaylists?.uploads;
      if (uploads) {
        const startMs = Date.parse(`${startDate}T00:00:00Z`);
        const endMs = Date.parse(`${endDate}T23:59:59Z`);
        const videoIds: string[] = [];
        let pageToken: string | undefined;
        for (let page = 0; page < 10 && videoIds.length < 500; page += 1) {
          const pageResponse = await yt.playlistItems.list({ part: ["contentDetails", "snippet"], playlistId: uploads, maxResults: 50, ...(pageToken ? { pageToken } : {}) });
          let beforeRange = false;
          for (const item of pageResponse.data.items ?? []) {
            const publishedAt = item.contentDetails?.videoPublishedAt ?? item.snippet?.publishedAt ?? "";
            const publishedMs = Date.parse(publishedAt);
            if (!Number.isFinite(publishedMs)) continue;
            if (publishedMs < startMs) { beforeRange = true; break; }
            if (publishedMs <= endMs && item.contentDetails?.videoId) videoIds.push(item.contentDetails.videoId);
          }
          const next = pageResponse.data.nextPageToken;
          if (beforeRange || !next || next === pageToken) break;
          pageToken = next;
        }
        const videos: number[] = [];
        for (let start = 0; start < videoIds.length; start += 50) {
          const videoResponse = await yt.videos.list({ part: ["statistics", "status"], id: videoIds.slice(start, start + 50) });
          for (const item of videoResponse.data.items ?? []) {
            if (item.status?.privacyStatus !== "public") continue;
            videos.push(Number(item.statistics?.viewCount ?? 0) || 0);
          }
        }
        publicStats = {
          publicViews: videos.reduce((sum, views) => sum + views, 0),
          publicVideos: videos.length,
          publicSubscribers: Number(channel?.statistics?.subscriberCount ?? 0) || 0,
          publicStatsUpdatedAt: new Date().toISOString(),
        };
      }
    } catch (publicError) {
      console.warn("[youtube public stats]", publicError instanceof Error ? publicError.message : "failed to fetch public counters");
    }
    res.json({ rows: result.data.rows ?? [], headers: result.data.columnHeaders ?? [], ...publicStats });
  } catch (error) {
    next(error);
  }
});

youtubeRouter.get("/top-videos", async (req, res, next) => {
  try {
    const channelId = typeof req.query.channelId === "string" ? req.query.channelId : "";
    const limit = Math.max(1, Math.min(100, Math.floor(Number(req.query.limit) || 20)));
    if (!/^UC[A-Za-z0-9_-]{22}$/.test(channelId)) { res.status(400).json({ error: "Invalid channel." }); return; }
    const channel = (await readChannels()).find((item) => item.channelId === channelId);
    if (!channel) { res.status(404).json({ error: "Connect this channel first." }); return; }
    const auth = await loadCredentials(channel);
    const yt = google.youtube({ version: "v3", auth });
    const channelResponse = await yt.channels.list({ part: ["snippet", "statistics", "contentDetails"], id: [channelId] });
    const channelItem = channelResponse.data.items?.[0];
    const uploads = channelItem?.contentDetails?.relatedPlaylists?.uploads;
    if (!uploads) { res.json({ channelId, channelTitle: channelItem?.snippet?.title ?? channel.title, subscribers: 0, videos: [] }); return; }
    const ids: string[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < 10 && ids.length < 500; page += 1) {
      const response = await yt.playlistItems.list({ part: ["contentDetails"], playlistId: uploads, maxResults: 50, ...(pageToken ? { pageToken } : {}) });
      for (const item of response.data.items ?? []) {
        const id = item.contentDetails?.videoId;
        if (id && !ids.includes(id)) ids.push(id);
      }
      if (!response.data.nextPageToken || response.data.nextPageToken === pageToken) break;
      pageToken = response.data.nextPageToken;
    }
    const videos: Array<Record<string, unknown>> = [];
    for (let start = 0; start < ids.length; start += 50) {
      const response = await yt.videos.list({ part: ["snippet", "statistics", "contentDetails", "status"], id: ids.slice(start, start + 50) });
      for (const item of response.data.items ?? []) {
        if (!item.id || item.status?.privacyStatus !== "public") continue;
        const views = Number(item.statistics?.viewCount ?? 0) || 0;
        const publishedAt = item.snippet?.publishedAt ?? "";
        const ageDays = Math.max(1, (Date.now() - Date.parse(publishedAt)) / 86_400_000);
        const durationMatch = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(item.contentDetails?.duration ?? "");
        const durationSeconds = durationMatch ? Number(durationMatch[1] ?? 0) * 3600 + Number(durationMatch[2] ?? 0) * 60 + Number(durationMatch[3] ?? 0) : 0;
        videos.push({
          videoId: item.id, title: item.snippet?.title ?? "", publishedAt, durationSeconds,
          views, likes: Number(item.statistics?.likeCount ?? 0) || 0, comments: Number(item.statistics?.commentCount ?? 0) || 0,
          viewsPerDay: Math.round(views / ageDays), url: `https://www.youtube.com/watch?v=${item.id}`,
          thumbnailUrl: item.snippet?.thumbnails?.medium?.url ?? item.snippet?.thumbnails?.default?.url ?? "",
        });
      }
    }
    videos.sort((a, b) => Number(b.views) - Number(a.views));
    const subscribers = Number(channelItem?.statistics?.subscriberCount ?? 0) || 0;
    res.json({ channelId, channelTitle: channelItem?.snippet?.title ?? channel.title, subscribers, videos: videos.slice(0, limit) });
  } catch (error) { next(error); }
});

export async function handleOAuthCallback(req: Request, res: Response) {
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const auth = pending.get(state);
  pending.delete(state);
  if (!auth || Date.now() - auth.createdAt > 10 * 60_000) {
    res.status(400).send(callbackPage("Link expired", "Return to Lanternist and try connecting again.", false));
    return;
  }
  if (req.query.error) {
    res.status(400).send(callbackPage("Connection cancelled", "No changes were made.", false));
    return;
  }
  if (!state || !code || Array.isArray(req.query.code) || Array.isArray(req.query.state)) {
    res.status(400).send(callbackPage("Invalid response", "No changes were made. Return to Lanternist and try again.", false));
    return;
  }
  try {
    const raw = JSON.parse(await fs.readFile(clientSecretsPath, "utf8"));
    const installed = raw.installed ?? raw.web;
    const oauth = new google.auth.OAuth2(installed.client_id, installed.client_secret, callbackUrl);
    const { tokens } = await oauth.getToken(code);
    oauth.setCredentials(tokens);
    const yt = google.youtube({ version: "v3", auth: oauth });
    const response = await yt.channels.list({ part: ["snippet"], mine: true });
    const ownedChannels = response.data.items ?? [];
    if (!ownedChannels.length) {
      res.status(404).send(callbackPage("Channel not found", "This Google account does not have a YouTube channel yet.", false));
      return;
    }
    const addedChannels: SavedChannel[] = [];
    const grantId = crypto.randomUUID();
    await writeJsonSecure(path.join(tokenDir, `youtube-grant-${grantId}.json`), tokens);
    for (const channel of ownedChannels) {
      if (!channel.id) continue;
      addedChannels.push({
        channelId: channel.id,
        title: channel.snippet?.title ?? "Untitled channel",
        customUrl: channel.snippet?.customUrl ?? undefined,
        thumbnailUrl: channel.snippet?.thumbnails?.default?.url ?? undefined,
        grantId,
      });
    }
    const addedIds = new Set(addedChannels.map((item) => item.channelId));
    await updateChannels((current) => [...addedChannels, ...current.filter((item) => !addedIds.has(item.channelId))]);
    const names = addedChannels.map((item) => escapeHtml(item.title)).join(", ");
    res.send(callbackPage("Channels connected", `${names} ${addedChannels.length === 1 ? "was" : "were"} added. Return to Lanternist.`, true));
  } catch (error) {
    console.error("[oauth callback]", error instanceof Error ? error.message : "unknown error");
    res.status(500).send(callbackPage("Could not connect", "Google did not complete the connection. Return to Lanternist and try again.", false));
  }
}

function callbackPage(title: string, message: string, success: boolean, autoClose = true) {
  const payload = JSON.stringify({ type: "lanternist-oauth-result", success, title });
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><body style="margin:0;background:#171a17;color:#e8e8df;font:16px system-ui;display:grid;min-height:100vh;place-items:center"><main style="max-width:480px;padding:40px"><p style="color:${success ? "#a6c98f" : "#e08b78"};font-size:12px;letter-spacing:.12em;text-transform:uppercase">Lanternist</p><h1>${title}</h1><p style="color:#b3b7aa;line-height:1.6">${message}</p><p style="color:#777f73;font-size:13px">${autoClose ? "This window will close automatically." : "You can close this window and return to the app."}</p></main><script>window.opener?.postMessage(${payload}, '*');${autoClose ? "setTimeout(() => window.close(), 900);" : ""}</script></body></html>`;
}
