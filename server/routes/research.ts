import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Router } from "express";
import { researchPresetsFile } from "../config.js";
import { readJson, writeJsonSecure } from "../lib/fs.js";
import { DailyQuotaExceeded, YouTubeDataError, type ChannelCompareQuery, type ResearchQuery, type ResearchResult } from "../youtube-data.js";
import { loadCredentials, readChannels } from "../storage/channels.js";
import { readReferences, updateReferences, type SavedReference } from "../storage/references.js";
import { aiProviderConfig, configuredWorkspace } from "../storage/settings.js";
import { chatCompletion } from "../services/ai.js";
import { youtubeData } from "../services/youtube.js";
import { factCheckClaims } from "../services/fact-check.js";

export const researchRouter = Router();
const execFileAsync = promisify(execFile);

const searchResults = new Map<string, { createdAt: number; query: string; values: Map<string, ResearchResult> }>();

researchRouter.get("/research/presets", async (_req, res) => {
  try {
    const presets = await readJson<unknown[]>(researchPresetsFile, []);
    res.json({ presets: Array.isArray(presets) ? presets : [] });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to read presets." });
  }
});

researchRouter.post("/research/presets", async (req, res) => {
  const body = req.body ?? {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 80) {
    res.status(400).json({ error: "Give the preset a name of up to 80 characters." });
    return;
  }
  const pick = (key: string, allowed: string[], fallback: string) =>
    typeof body[key] === "string" && allowed.includes(body[key]) ? body[key] : fallback;
  const preset = {
    name,
    query: typeof body.query === "string" ? body.query.trim().slice(0, 120) : "",
    language: typeof body.language === "string" && (/^[a-z]{2,3}$/i.test(body.language) || body.language.toUpperCase() === "ALL") ? body.language.toLowerCase() === "all" ? "ALL" : body.language.toLowerCase() : "pt",
    region: typeof body.region === "string" && (/^[A-Z]{2}$/i.test(body.region) || body.region.toUpperCase() === "ALL") ? body.region.toUpperCase() : "BR",
    publishedDays: String(Math.max(1, Math.min(3650, Number(body.publishedDays) || 365))),
    format: pick("format", ["all", "under3", "over3", "3to8", "8to15", "15to20", "20to30", "over30"], "all"),
    order: pick("order", ["relevance", "date", "viewCount", "rating"], "relevance"),
    channelSize: pick("channelSize", ["all", "small", "medium", "large"], "all"),
    maxPages: String(Math.max(1, Math.min(5, Number(body.maxPages) || 2))),
    resultLimit: String(Math.min(50, Math.max(5, Math.round((Number(body.resultLimit) || 10) / 5) * 5))),
    minOutlier: String(Math.max(0, Math.min(100, Number(body.minOutlier) || 0))),
  };
  try {
    const presets = await readJson<Array<Record<string, unknown>>>(researchPresetsFile, []);
    const next = [...(Array.isArray(presets) ? presets : []).filter((item) => item?.name !== name), preset];
    await writeJsonSecure(researchPresetsFile, next);
    res.status(201).json({ preset });
  } catch (error) {
    console.error("[research preset save]", error instanceof Error ? error.message : "unknown error");
    res.status(500).json({ error: "Could not save the preset locally." });
  }
});

researchRouter.delete("/research/presets/:name", async (req, res) => {
  const name = req.params.name.trim();
  if (!name || name.length > 80) {
    res.status(400).json({ error: "Invalid preset." });
    return;
  }
  try {
    const presets = await readJson<Array<Record<string, unknown>>>(researchPresetsFile, []);
    const current = Array.isArray(presets) ? presets : [];
    const next = current.filter((item) => item?.name !== name);
    if (next.length !== current.length) await writeJsonSecure(researchPresetsFile, next);
    res.json({ removed: true });
  } catch (error) {
    console.error("[research preset remove]", error instanceof Error ? error.message : "unknown error");
    res.status(500).json({ error: "Could not delete the preset locally." });
  }
});

researchRouter.get("/research/quota", async (_req, res, next) => {
  try {
    res.json(await youtubeData.quota());
  } catch (error) {
    next(error);
  }
});

researchRouter.post("/research/cache/clear", async (_req, res, next) => {
  try {
    res.json(await youtubeData.clearCache());
  } catch (error) {
    next(error);
  }
});

const researchFormats = ["all", "under3", "over3", "3to8", "8to15", "15to20", "20to30", "over30"];
const researchOrders = ["relevance", "date", "viewCount", "rating"];
const researchChannelSizes = ["all", "small", "medium", "large"];
const researchLanguages = ["ALL", "pt", "en", "es", "ja"];
const researchRegions = ["ALL", "BR", "US", "GB", "JP", "PT"];

function jsonObject(content: string): Record<string, unknown> {
  const cleaned = content.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The provider did not return a JSON object.");
  return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
}

researchRouter.post("/research/interpret", async (req, res) => {
  const intent = typeof req.body?.intent === "string" ? req.body.intent.trim() : "";
  if (intent.length < 3 || intent.length > 500) {
    res.status(400).json({ error: "Describe what you want to find in up to 500 characters." });
    return;
  }
  const context = (req.body?.context ?? {}) as Record<string, unknown>;
  const { key, endpoint, config } = await aiProviderConfig();
  if (!key) {
    res.status(409).json({ error: "Configure the AI provider API key in Preferences to interpret the search." });
    return;
  }
  try {
    const content = await chatCompletion({
      endpoint,
      key,
      model: config?.model,
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content: [
            "You turn natural-language requests into an efficient YouTube Data API search.",
            "Reply ONLY with a valid JSON object, without markdown or comments, in the format:",
            '{"query":"search terms","categories":["topic 1","topic 2"],"language":"ALL|pt|en|es|ja","region":"ALL|BR|US|GB|JP|PT","publishedDays":1-3650,"format":"all|under3|over3|3to8|8to15|15to20|20to30|over30","order":"relevance|date|viewCount|rating","channelSize":"all|small|medium|large","minOutlier":0-100,"maxPages":1-5,"resultLimit":5-50,"explanation":"what will be searched, in English","instructions":"how the user can refine the request, in English"}',
            "Rules: the query must use concrete terms that appear in video titles and descriptions, without conversational phrases such as 'look for' or 'I want to see'; the query must be written in the language returned in language, without mixing Portuguese when language is en, or English when language is pt, except for proper nouns; categories must contain 2 to 6 short topics extracted from the request, written in English, without inventing subjects or repeating filters; in format, use under3 for up to 3 minutes, over3 for any video longer than 3 minutes, 3to8 for more than 3 up to 8 minutes, 8to15 for more than 8 up to 15 minutes, 15to20 for more than 15 up to 20 minutes, 20to30 for more than 20 up to 30 minutes and over30 for more than 30 minutes; do NOT invent restrictions. Only change language, region, period, duration, ordering, channel size or minOutlier when the request explicitly states it. A generic request must preserve the current filters in the context, including any region, any duration and minOutlier 0; do not turn adjectives or general intents into an outlier filter; respect the quantity requested by the user in resultLimit (default 10, multiple of 5, maximum 50); maxPages may be increased only to obtain the requested quantity.",
            "explanation must state the search angle in one sentence, in English. instructions must give 1 or 2 short tips to improve the request, in English. Do not invent facts.",
          ].join("\n"),
        },
        {
          role: "user",
          content: `User request:\n${intent}\n\nCurrent filters:\n${JSON.stringify(context)}`,
        },
      ],
    });
    const data = jsonObject(content);
    const boundedInt = (value: unknown, fallback: number, min: number, max: number) => {
      const parsed = Number(value);
      return Math.max(min, Math.min(max, Number.isFinite(parsed) ? Math.floor(parsed) : fallback));
    };
    const format = researchFormats.includes(String(data.format)) ? String(data.format) : String(context.format ?? "all");
    const order = researchOrders.includes(String(data.order)) ? String(data.order) : String(context.order ?? "relevance");
     const channelSize = researchChannelSizes.includes(String(data.channelSize)) ? String(data.channelSize) : String(context.channelSize ?? "all");
     const language = researchLanguages.includes(String(data.language)) ? String(data.language) : String(context.language ?? "pt");
    const region = researchRegions.includes(String(data.region)) ? String(data.region) : "US";
     const explicitCount = intent.match(/\b(\d{1,2})\s+(?:v[ií]deos?|ideias?|resultados?|refer[eê]ncias?|videos?|ideas?|results?|references?)\b/i);
     const requestedLimit = boundedInt(explicitCount ? explicitCount[1] : data.resultLimit, 10, 5, 50);
     const minOutlier = boundedInt(data.minOutlier, Number(context.minOutlier) || 0, 0, 100);
     const requestedPages = boundedInt(data.maxPages, 2, 1, 5);
    res.json({
      query: typeof data.query === "string" && data.query.trim() ? data.query.trim().slice(0, 160) : intent.slice(0, 160),
      language,
      region,
      publishedDays: boundedInt(data.publishedDays, 1825, 1, 3650),
      format,
      order,
      channelSize,
       maxPages: Math.max(requestedPages, minOutlier >= 80 ? 3 : minOutlier >= 60 ? 2 : 1),
       resultLimit: Math.min(50, Math.max(5, Math.round(requestedLimit / 5) * 5)),
       minOutlier,
       categories: Array.isArray(data.categories) ? data.categories.filter((item: unknown): item is string => typeof item === "string" && item.trim().length > 0).map((item: string) => item.trim().slice(0, 50)).slice(0, 6) : [],
      explanation: typeof data.explanation === "string" ? data.explanation.trim().slice(0, 400) : "",
      instructions: typeof data.instructions === "string" ? data.instructions.trim().slice(0, 400) : "",
    });
  } catch (error) {
    console.error("[research interpret]", error instanceof Error ? error.message : "unknown error");
    res.status(502).json({ error: error instanceof Error && error.message ? `Could not interpret the request: ${error.message}` : "Could not interpret the request with AI." });
  }
});

researchRouter.post("/research/search", async (req, res) => {
  try {
    const body = req.body ?? {};
    const queryText = typeof body.query === "string" ? body.query.trim() : "";
    const channelId = typeof body.channelId === "string" ? body.channelId : "";
    if (queryText.length < 2 || queryText.length > 120) {
      res.status(400).json({ error: "The search must be between 2 and 120 characters long." });
      return;
    }
    if (!/^UC[A-Za-z0-9_-]{22}$/.test(channelId)) {
      res.status(400).json({ error: "Select a connected YouTube account." });
      return;
    }
    const channel = (await readChannels()).find((item) => item.channelId === channelId);
    if (!channel) {
      res.status(404).json({ error: "This account is not connected in this local profile." });
      return;
    }
     const formats = ["all", "under3", "over3", "3to8", "8to15", "15to20", "20to30", "over30"];
    const orders = ["relevance", "date", "viewCount", "rating"];
    const channelSizes = ["all", "small", "medium", "large"];
    const boundedInt = (value: unknown, fallback: number, min: number, max: number) => {
      const parsed = Number(value);
      return Math.max(min, Math.min(max, Number.isFinite(parsed) ? Math.floor(parsed) : fallback));
    };
     const query: ResearchQuery = {
       query: queryText,
       videoLicense: body.videoLicense === "creativeCommon" ? "creativeCommon" : "any",
       language: typeof body.language === "string" && (/^[a-z]{2,3}$/i.test(body.language) || body.language.toUpperCase() === "ALL") ? body.language.toLowerCase() === "all" ? "ALL" : body.language.toLowerCase() : "pt",
       region: typeof body.region === "string" && (/^[A-Z]{2}$/i.test(body.region) || body.region.toUpperCase() === "ALL") ? body.region.toUpperCase() : "BR",
      publishedDays: boundedInt(body.publishedDays, 365, 1, 3650),
      format: formats.includes(body.format) ? body.format : "all",
      order: orders.includes(body.order) ? body.order : "relevance",
      channelSize: channelSizes.includes(body.channelSize) ? body.channelSize : "all",
       maxPages: Math.max(boundedInt(body.maxPages, 2, 1, 5), boundedInt(body.minOutlier, 0, 0, 100) >= 80 ? 3 : boundedInt(body.minOutlier, 0, 0, 100) >= 60 ? 2 : 1),
       resultLimit: Math.min(50, Math.max(5, Math.round(boundedInt(body.resultLimit, 10, 5, 50) / 5) * 5)),
       minOutlier: boundedInt(body.minOutlier, 0, 0, 100),
      refresh: body.refresh === true,
    };
    const credentials = await loadCredentials(channel);
    const quotaBefore = await youtubeData.quota();
    const result = await youtubeData.search(credentials, query);
    const unitsConsumed = result.quota.date === quotaBefore.date ? result.quota.used - quotaBefore.used : result.quota.used;
    const searchId = crypto.randomUUID();
    for (const [id, value] of searchResults) if (Date.now() - value.createdAt > 60 * 60_000) searchResults.delete(id);
    if (searchResults.size >= 30) searchResults.delete(searchResults.keys().next().value as string);
    searchResults.set(searchId, { createdAt: Date.now(), query: query.query, values: new Map(result.results.map((item) => [item.videoId, item])) });
    res.json({ searchId, ...result, unitsConsumed, query });
  } catch (error) {
    if (error instanceof DailyQuotaExceeded) { res.status(429).json({ error: error.message }); return; }
    if (error instanceof YouTubeDataError) { res.status(error.status).json({ error: error.message }); return; }
    console.error("[research search]", error instanceof Error ? error.message : "unknown error");
    res.status(500).json({ error: "Could not complete the research. Check the connected account and try again." });
  }
});

researchRouter.post("/research/compare", async (req, res) => {
  try {
    const body = req.body ?? {};
    const channelId = typeof body.authChannelId === "string" ? body.authChannelId : "";
    const channelIds: string[] = Array.isArray(body.channelIds) ? body.channelIds.filter((value: unknown): value is string => typeof value === "string" && /^UC[A-Za-z0-9_-]{22}$/.test(value)) : [];
    if (!/^UC[A-Za-z0-9_-]{22}$/.test(channelId)) { res.status(400).json({ error: "Select the authorized account that will run the query." }); return; }
    if (channelIds.length < 2 || channelIds.length > 8) { res.status(400).json({ error: "Enter between 2 and 8 channel IDs to compare." }); return; }
    const channel = (await readChannels()).find((item) => item.channelId === channelId);
    if (!channel) { res.status(404).json({ error: "The authorized account is not connected in this profile." }); return; }
    const bounded = (value: unknown, fallback: number, min: number, max: number) => {
      const parsed = Number(value); return Math.max(min, Math.min(max, Number.isFinite(parsed) ? Math.floor(parsed) : fallback));
    };
    const query: ChannelCompareQuery = {
      channelIds: [...new Set(channelIds)], publishedDays: bounded(body.publishedDays, 365, 7, 3650),
       maxVideos: bounded(body.maxVideos, 100, 10, 500), timeZone: typeof body.timeZone === "string" ? body.timeZone : "America/Sao_Paulo", refresh: body.refresh === true,
    };
    const result = await youtubeData.compareChannels(await loadCredentials(channel), query);
    res.json(result);
  } catch (error) {
    if (error instanceof DailyQuotaExceeded) { res.status(429).json({ error: error.message }); return; }
    if (error instanceof YouTubeDataError) { res.status(error.status).json({ error: error.message }); return; }
    console.error("[research compare]", error instanceof Error ? error.message : "unknown error");
    res.status(500).json({ error: "Could not compare the channels." });
  }
});

researchRouter.post("/research/fact-check", async (req, res) => {
  try {
    const claims = Array.isArray(req.body?.claims)
      ? req.body.claims.filter((item: unknown): item is { id: string; claim: string } => Boolean(item && typeof item === "object" && typeof (item as any).claim === "string"))
        .map((item: { id?: string; claim: string }, index: number) => ({ id: item.id || `claim-${index + 1}`, claim: item.claim.trim().slice(0, 1000) }))
      : [];
    const sources = Array.isArray(req.body?.sources)
      ? req.body.sources.filter((item: unknown): item is { url: string; title?: string } => Boolean(item && typeof item === "object" && typeof (item as any).url === "string"))
        .map((item: { url: string; title?: string }) => ({ url: item.url.trim(), title: item.title?.trim() }))
      : [];
    const episodeId = typeof req.body?.episodeId === "string" ? req.body.episodeId : undefined;
    res.status(201).json(await factCheckClaims(claims, sources, episodeId));
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Could not fact-check the claims." });
  }
});

researchRouter.get("/references", async (_req, res, next) => {
  try {
    res.json({ references: await readReferences() });
  } catch (error) {
    next(error);
  }
});

researchRouter.post("/references", async (req, res) => {
  const { searchId, videoId } = req.body ?? {};
  if (typeof searchId !== "string" || typeof videoId !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    res.status(400).json({ error: "Invalid result. Run a search and save an item from the list." });
    return;
  }
  const resultSet = searchResults.get(searchId);
  const video = resultSet?.values.get(videoId);
  if (!video || Date.now() - (resultSet?.createdAt ?? 0) > 60 * 60_000) {
    res.status(404).json({ error: "This result has expired. Search again before saving." });
    return;
  }
  const reference: SavedReference = { ...video, searchQuery: resultSet?.query, savedAt: new Date().toISOString() };
  try {
    await updateReferences((current) => [reference, ...current.filter((item) => item.videoId !== videoId)]);
    res.status(201).json({ reference });
  } catch (error) {
    console.error("[reference save]", error instanceof Error ? error.message : "unknown error");
    res.status(500).json({ error: "Could not save the reference locally." });
  }
});

researchRouter.delete("/references/:videoId", async (req, res) => {
  if (!/^[A-Za-z0-9_-]{11}$/.test(req.params.videoId)) {
    res.status(400).json({ error: "Invalid video identifier." });
    return;
  }
  try {
    await updateReferences((current) => current.filter((item) => item.videoId !== req.params.videoId));
    res.json({ removed: true });
  } catch (error) {
    console.error("[reference remove]", error instanceof Error ? error.message : "unknown error");
    res.status(500).json({ error: "Could not remove the local reference." });
  }
});

researchRouter.get("/references/:videoId/thumbnail", async (req, res, next) => {
  try {
    if (!/^[A-Za-z0-9_-]{11}$/.test(req.params.videoId)) { res.status(400).end(); return; }
    const reference = (await readReferences()).find((item) => item.videoId === req.params.videoId);
    if (!reference?.thumbnailUrl) { res.status(404).end(); return; }
    const response = await fetch(reference.thumbnailUrl, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) { res.status(502).json({ error: "The reference thumbnail is not available." }); return; }
    const bytes = Buffer.from(await response.arrayBuffer());
    res.setHeader("Content-Type", response.headers.get("content-type") ?? "image/jpeg");
    res.setHeader("Content-Disposition", `attachment; filename="reference-${req.params.videoId}.jpg"`);
    res.send(bytes);
  } catch (error) { next(error); }
});

researchRouter.post("/references/:videoId/frame", async (req, res, next) => {
  try {
    if (!/^[A-Za-z0-9_-]{11}$/.test(req.params.videoId)) { res.status(400).json({ error: "Invalid video identifier." }); return; }
    const seconds = Math.max(0, Math.min(86_400, Number(req.body?.seconds ?? 0)));
    if (!Number.isFinite(seconds)) { res.status(400).json({ error: "Enter a valid timestamp." }); return; }
    const workspace = await configuredWorkspace();
    if (!workspace) { res.status(409).json({ error: "Configure a workspace before copying frames." }); return; }
    const outputDir = path.join(workspace, "assets/references", req.params.videoId);
    await fs.mkdir(outputDir, { recursive: true });
    const stamp = String(Math.round(seconds * 10) / 10).replace('.', '_');
    const output = path.join(outputDir, `frame-${stamp}s.jpg`);
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "lanternist-ref-"));
    const source = `https://www.youtube.com/watch?v=${req.params.videoId}`;
    const tempVideo = path.join(tempDir, "clip.%(ext)s");
    try {
      await execFileAsync("yt-dlp", ["--no-playlist", "--download-sections", `*${Math.max(0, seconds - 1)}-${seconds + 1}`, "--force-keyframes-at-cuts", "-o", tempVideo, source], { timeout: 180_000, maxBuffer: 2 * 1024 * 1024 });
      const files = await fs.readdir(tempDir); const clip = files.find((file) => file.startsWith("clip."));
      if (!clip) throw new Error("The video was not downloaded.");
      await execFileAsync("ffmpeg", ["-y", "-ss", "1", "-i", path.join(tempDir, clip), "-frames:v", "1", "-q:v", "2", output], { timeout: 60_000, maxBuffer: 2 * 1024 * 1024 });
    } finally { await fs.rm(tempDir, { recursive: true, force: true }); }
    res.status(201).json({ path: path.relative(workspace, output), seconds });
  } catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : "Could not capture the frame." }); }
});
