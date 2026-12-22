import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { google } from "googleapis";

type YouTubeOAuth = InstanceType<typeof google.auth.OAuth2>;

const DAILY_LIMIT = 10_000;
const CACHE_TTL_MS = 60 * 60 * 1000;
const COST: Record<string, number> = { search: 100, videos: 1, channels: 1, playlistItems: 1, upload: 1600, thumbnail: 50, videoUpdate: 50 };

type CacheEntry<T> = { storedAt: number; data: T };
type QuotaState = { date: string; used: number };
type RawItem = Record<string, any>;
export type ResearchQuery = {
  query: string;
  videoLicense?: "any" | "creativeCommon";
  language: string;
  region: string;
  publishedDays: number;
  format: "all" | "under3" | "over3" | "3to8" | "8to15" | "15to20" | "20to30" | "over30";
  order: "relevance" | "date" | "viewCount" | "rating";
  channelSize: "all" | "small" | "medium" | "large";
  maxPages: number;
  resultLimit: number;
  minOutlier: number;
  refresh?: boolean;
};

export type ResearchResult = {
  videoId: string;
  license?: string;
  title: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  thumbnailUrl: string;
  views: number;
  subscribers: number;
  subscribersKnown: boolean;
  durationSeconds: number;
  relativeScore: number;
  velocityScore: number;
  subscriberRatioScore: number;
  outlierScore: number;
  sampleSize: number;
};

export type ChannelCompareQuery = {
  channelIds: string[];
  publishedDays: number;
  maxVideos: number;
  timeZone: string;
  refresh?: boolean;
};

export type ChannelCompareVideo = ResearchResult & {
  likes: number;
  comments: number;
  viewsPerDay: number;
  weekday: string;
  hour: number;
};

export type ChannelCompareResult = {
  channelId: string;
  channelTitle: string;
  thumbnailUrl: string;
  subscribers: number;
  subscribersKnown: boolean;
  totalViews: number;
  videoCount: number;
  videosPerWeek: number;
  medianDaysBetweenPosts: number | null;
  averageViews: number;
  medianViews: number;
  viewsPerSubscriber: number | null;
  weekdayDistribution: Record<string, number>;
  hourDistribution: Record<string, number>;
  topPostingWeekdays: string[];
  topPostingHours: number[];
  topVideos: ChannelCompareVideo[];
};

export class DailyQuotaExceeded extends Error {
  constructor(readonly used: number, readonly requested: number) {
    super(`The operation needs up to ${requested} YouTube quota units; ${Math.max(0, DAILY_LIMIT - used)} of ${DAILY_LIMIT} remain today.`);
  }
}

export class YouTubeDataError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

function pacificDate() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "00";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function sortedParams(params: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(params).sort(([a], [b]) => a.localeCompare(b)));
}

function percentile(value: number, values: number[]) {
  if (!values.length) return 0;
  return values.filter((item) => item <= value).length / values.length * 100;
}

function median(values: number[]) {
  if (!values.length) return 1;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function durationSeconds(value = "") {
  const match = /^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(value);
  return match ? Math.floor(Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0)) : 0;
}

function int(value: unknown) {
  const result = Number(value ?? 0);
  return Number.isFinite(result) && result > 0 ? Math.floor(result) : 0;
}

export class YouTubeDataService {
  private quotaQueue: Promise<void> = Promise.resolve();

  constructor(private readonly dataDir: string) {}

  async quota() {
    const state = await this.readQuota();
    return { date: state.date, used: state.used, limit: DAILY_LIMIT, remaining: Math.max(0, DAILY_LIMIT - state.used) };
  }

  private quotaPath() { return path.join(this.dataDir, "youtube-quota.json"); }
  private cacheDir() { return path.join(this.dataDir, "cache", "youtube"); }

  async clearCache() {
    let removed = 0;
    try {
      const entries = await fs.readdir(this.cacheDir(), { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
        await fs.unlink(path.join(this.cacheDir(), entry.name));
        removed += 1;
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOENT") throw error;
    }
    return { removed };
  }

  private async readQuota(): Promise<QuotaState> {
    const today = pacificDate();
    try {
      const state = JSON.parse(await fs.readFile(this.quotaPath(), "utf8")) as QuotaState;
      if (state.date === today && Number.isFinite(state.used)) return state;
    } catch { /* no saved quota yet */ }
    return { date: today, used: 0 };
  }

  private async writeJson(file: string, value: unknown) {
    await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    const temp = `${file}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(temp, `${JSON.stringify(value)}\n`, { mode: 0o600 });
    await fs.rename(temp, file);
    await fs.chmod(file, 0o600).catch(() => undefined);
  }

  async reserveQuota(resource: string, units = 1) {
    const cost = (COST[resource] ?? 1) * Math.max(1, Math.floor(units));
    return this.reserveUnits(cost);
  }

  async reserveUnits(cost: number) {
    const operation = this.quotaQueue.then(async () => {
      const current = await this.readQuota();
      if (current.used + cost > DAILY_LIMIT) throw new DailyQuotaExceeded(current.used, cost);
      const next = { date: current.date, used: current.used + cost };
      await this.writeJson(this.quotaPath(), next);
      return next;
    });
    this.quotaQueue = operation.then(() => undefined, () => undefined);
    return operation;
  }

  private async consumeQuota(resource: string) {
    return this.reserveQuota(resource);
  }

  private async call(resource: "search" | "videos" | "channels" | "playlistItems", auth: YouTubeOAuth, params: Record<string, unknown>, refresh = false) {
    const canonical = JSON.stringify(sortedParams(params));
    const key = crypto.createHash("sha256").update(`${resource}:${canonical}`).digest("hex");
    const cachePath = path.join(this.cacheDir(), `${key}.json`);
    try {
      const cached = JSON.parse(await fs.readFile(cachePath, "utf8")) as CacheEntry<unknown>;
      if (!refresh && Date.now() - cached.storedAt < CACHE_TTL_MS) return cached.data;
    } catch { /* cache miss */ }

    await this.consumeQuota(resource);
    const youtube = google.youtube({ version: "v3", auth });
    try {
      let data: unknown;
      if (resource === "search") data = (await youtube.search.list(params as never)).data;
      else if (resource === "videos") data = (await youtube.videos.list(params as never)).data;
       else if (resource === "channels") data = (await youtube.channels.list(params as never)).data;
       else data = (await youtube.playlistItems.list(params as never)).data;
      await this.writeJson(cachePath, { storedAt: Date.now(), data });
      return data;
    } catch (error) {
      const status = Number((error as { response?: { status?: number } })?.response?.status ?? 502);
      if (status === 403) throw new YouTubeDataError("Google rejected the query. Check the channel authorization and the project quota.", 403);
      if (status === 400) throw new YouTubeDataError("The YouTube API did not accept the filters for this search.", 400);
      throw new YouTubeDataError("Could not query the YouTube Data API. Try again.", 502);
    }
  }

  async search(auth: YouTubeOAuth, query: ResearchQuery) {
    const publishedAfterDate = new Date(Date.now() - query.publishedDays * 86400_000);
    publishedAfterDate.setUTCMinutes(0, 0, 0);
    const publishedAfter = publishedAfterDate.toISOString();
    const rawItems: RawItem[] = [];
    let pageToken: string | undefined;
    const seenTokens = new Set<string>();
    for (let page = 0; page < query.maxPages; page += 1) {
      const params: Record<string, unknown> = {
         part: ["snippet"], q: query.query, type: ["video"], order: query.order,
         publishedAfter, maxResults: 50,
         ...(query.videoLicense && query.videoLicense !== "any" ? { videoLicense: query.videoLicense } : {}),
       };
       if (query.language !== "ALL") params.relevanceLanguage = query.language;
       if (query.region !== "ALL") params.regionCode = query.region;
      if (pageToken) params.pageToken = pageToken;
      const response = await this.call("search", auth, params, query.refresh) as RawItem;
      rawItems.push(...(response.items ?? []));
      const next = response.nextPageToken as string | undefined;
      if (!next || seenTokens.has(next)) break;
      seenTokens.add(next);
      pageToken = next;
    }

    const ids = [...new Set(rawItems.map((item) => item.id?.videoId).filter((id): id is string => typeof id === "string"))];
    const videoDetails: RawItem[] = [];
    for (let start = 0; start < ids.length; start += 50) {
      const response = await this.call("videos", auth, {
        part: ["snippet", "statistics", "contentDetails", "status"], id: ids.slice(start, start + 50),
      }, query.refresh) as RawItem;
      videoDetails.push(...(response.items ?? []));
    }

    const channelIds = [...new Set(videoDetails.map((item) => item.snippet?.channelId).filter((id): id is string => typeof id === "string"))];
    const channelDetails: RawItem[] = [];
    for (let start = 0; start < channelIds.length; start += 50) {
      const response = await this.call("channels", auth, { part: ["statistics"], id: channelIds.slice(start, start + 50) }, query.refresh) as RawItem;
      channelDetails.push(...(response.items ?? []));
    }
    const subscribers = new Map(channelDetails.map((item) => [item.id, {
      count: int(item.statistics?.subscriberCount),
      known: !item.statistics?.hiddenSubscriberCount && item.statistics?.subscriberCount !== undefined,
    }]));

    const exactCutoffMs = Date.now() - query.publishedDays * 86400_000;
    const results = videoDetails.flatMap((item) => {
      const snippet = item.snippet ?? {};
      const seconds = durationSeconds(item.contentDetails?.duration);
      const publishedAt = String(snippet.publishedAt ?? "");
      const publishedTime = Date.parse(publishedAt);
      if (!item.id || !snippet.channelId || !Number.isFinite(publishedTime) || publishedTime < exactCutoffMs) return [];
       if (query.format === "under3" && seconds > 3 * 60) return [];
       if (query.format === "over3" && seconds <= 3 * 60) return [];
       if (query.format === "3to8" && (seconds <= 3 * 60 || seconds > 8 * 60)) return [];
       if (query.format === "8to15" && (seconds <= 8 * 60 || seconds > 15 * 60)) return [];
       if (query.format === "15to20" && (seconds <= 15 * 60 || seconds > 20 * 60)) return [];
       if (query.format === "20to30" && (seconds <= 20 * 60 || seconds > 30 * 60)) return [];
       if (query.format === "over30" && seconds <= 30 * 60) return [];
      const subscriberInfo = subscribers.get(snippet.channelId) ?? { count: 0, known: false };
      const count = subscriberInfo.count;
      if (query.channelSize !== "all" && !subscriberInfo.known) return [];
      if (query.channelSize === "small" && count >= 10_000) return [];
      if (query.channelSize === "medium" && (count < 10_000 || count >= 100_000)) return [];
      if (query.channelSize === "large" && count < 100_000) return [];
       return [{
         videoId: String(item.id),
         license: String(item.status?.license ?? "unknown"),
        title: String(snippet.title ?? ""),
        channelId: String(snippet.channelId),
        channelTitle: String(snippet.channelTitle ?? ""),
        publishedAt,
        thumbnailUrl: String(snippet.thumbnails?.medium?.url ?? snippet.thumbnails?.default?.url ?? ""),
        views: int(item.statistics?.viewCount),
        subscribers: count,
        subscribersKnown: subscriberInfo.known,
        durationSeconds: seconds,
        relativeScore: 0,
        velocityScore: 0,
        subscriberRatioScore: 0,
        outlierScore: 0,
        sampleSize: 0,
      }];
    });
    this.score(results);
    const quota = await this.quota();
     const filtered = results.filter((item) => item.outlierScore >= query.minOutlier);
     return { results: filtered.sort((a, b) => b.outlierScore - a.outlierScore).slice(0, query.resultLimit), quota };
  }

  async compareChannels(auth: YouTubeOAuth, query: ChannelCompareQuery) {
    const channelIds = [...new Set(query.channelIds)].slice(0, 8);
    const publishedDays = Math.max(7, Math.min(3650, Math.floor(query.publishedDays)));
    const maxVideos = Math.max(10, Math.min(500, Math.floor(query.maxVideos)));
    const timeZone = query.timeZone || "America/Sao_Paulo";
    try { new Intl.DateTimeFormat("en-US", { timeZone }); } catch { throw new YouTubeDataError("Invalid time zone.", 400); }
    if (channelIds.length < 2) throw new YouTubeDataError("Enter at least two channels to compare.", 400);

     const details = await this.call("channels", auth, { part: ["snippet", "statistics", "contentDetails"], id: channelIds }, query.refresh) as RawItem;
    const channels = new Map<string, RawItem>((details.items ?? []).map((item: RawItem) => [String(item.id), item]));
    const cutoff = Date.now() - publishedDays * 86400_000;
    const videos: ChannelCompareVideo[] = [];
    const weekdayMap: Record<string, string> = { Sun: "Sunday", Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday" };
    const localDate = (value: string) => {
      const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "numeric", hour12: false }).formatToParts(new Date(value));
      return { weekday: weekdayMap[parts.find((item) => item.type === "weekday")?.value ?? ""] ?? "unknown", hour: Number(parts.find((item) => item.type === "hour")?.value ?? 0) % 24 };
    };

    for (const channelId of channelIds) {
      const channel = channels.get(channelId);
      const playlistId = channel?.contentDetails?.relatedPlaylists?.uploads;
      if (!channel || !playlistId) continue;
      const ids: string[] = [];
      let pageToken = "";
      for (let page = 0; page < 10 && ids.length < maxVideos; page += 1) {
         const response = await this.call("playlistItems", auth, { part: ["contentDetails", "snippet"], playlistId, maxResults: 50, ...(pageToken ? { pageToken } : {}) }, query.refresh) as RawItem;
        let beforeCutoff = false;
        for (const item of response.items ?? []) {
          const published = String(item.contentDetails?.videoPublishedAt ?? item.snippet?.publishedAt ?? "");
          const time = Date.parse(published);
          if (!Number.isFinite(time)) continue;
          if (time < cutoff) { beforeCutoff = true; break; }
          const id = String(item.contentDetails?.videoId ?? "");
          if (id && !ids.includes(id)) ids.push(id);
        }
        const next = String(response.nextPageToken ?? "");
        if (beforeCutoff || !next || next === pageToken) break;
        pageToken = next;
      }
      for (let start = 0; start < ids.length; start += 50) {
         const response = await this.call("videos", auth, { part: ["snippet", "statistics", "contentDetails"], id: ids.slice(start, start + 50) }, query.refresh) as RawItem;
        for (const item of response.items ?? []) {
          const snippet = item.snippet ?? {};
          const publishedAt = String(snippet.publishedAt ?? "");
          if (!item.id || !publishedAt || Date.parse(publishedAt) < cutoff) continue;
          const local = localDate(publishedAt);
          videos.push({
            videoId: String(item.id), title: String(snippet.title ?? ""), channelId,
            channelTitle: String(channel.snippet?.title ?? snippet.channelTitle ?? channelId), publishedAt,
            thumbnailUrl: String(snippet.thumbnails?.medium?.url ?? snippet.thumbnails?.default?.url ?? ""),
            views: int(item.statistics?.viewCount), subscribers: int(channel.statistics?.subscriberCount),
            subscribersKnown: !channel.statistics?.hiddenSubscriberCount && channel.statistics?.subscriberCount !== undefined,
            durationSeconds: durationSeconds(item.contentDetails?.duration), relativeScore: 0, velocityScore: 0,
            subscriberRatioScore: 0, outlierScore: 0, sampleSize: 0, likes: int(item.statistics?.likeCount),
            comments: int(item.statistics?.commentCount), viewsPerDay: 0, weekday: local.weekday, hour: local.hour,
          });
        }
      }
    }
    this.score(videos);
    const now = Date.now();
    const grouped = new Map<string, ChannelCompareVideo[]>();
    for (const video of videos) {
      video.viewsPerDay = Math.round(video.views / Math.max(1 / 24, (now - Date.parse(video.publishedAt)) / 86400000));
      grouped.set(video.channelId, [...(grouped.get(video.channelId) ?? []), video]);
    }
    const results: ChannelCompareResult[] = [];
    for (const channelId of channelIds) {
      const channel = channels.get(channelId);
      const items = (grouped.get(channelId) ?? []).sort((a, b) => Date.parse(a.publishedAt) - Date.parse(b.publishedAt));
      const dates = items.map((item) => Date.parse(item.publishedAt));
      const gaps = dates.slice(1).map((date, index) => (date - dates[index]) / 86400000).sort((a, b) => a - b);
      const counts = (key: "weekday" | "hour") => items.reduce<Record<string, number>>((acc, item) => { const value = String(item[key]).padStart(key === "hour" ? 2 : 0, "0"); acc[value] = (acc[value] ?? 0) + 1; return acc; }, {});
      const weekdayDistribution = counts("weekday"); const hourDistribution = counts("hour");
      const top = (value: Record<string, number>) => Object.entries(value).sort((a, b) => b[1] - a[1]).map(([key]) => key).slice(0, 3);
      const views = items.map((item) => item.views); const subscribers = int(channel?.statistics?.subscriberCount);
      results.push({
        channelId, channelTitle: String(channel?.snippet?.title ?? channelId), thumbnailUrl: String(channel?.snippet?.thumbnails?.default?.url ?? ""),
        subscribers, subscribersKnown: !channel?.statistics?.hiddenSubscriberCount && channel?.statistics?.subscriberCount !== undefined,
        totalViews: views.reduce((sum, value) => sum + value, 0), videoCount: items.length,
        videosPerWeek: Number((items.length / Math.max(1, publishedDays / 7)).toFixed(2)),
        medianDaysBetweenPosts: gaps.length ? Number(median(gaps).toFixed(1)) : null,
        averageViews: views.length ? Math.round(views.reduce((sum, value) => sum + value, 0) / views.length) : 0,
        medianViews: Math.round(median(views)), viewsPerSubscriber: subscribers ? Number((views.reduce((sum, value) => sum + value, 0) / subscribers).toFixed(2)) : null,
        weekdayDistribution, hourDistribution, topPostingWeekdays: top(weekdayDistribution), topPostingHours: top(hourDistribution).map(Number),
        topVideos: [...items].sort((a, b) => b.outlierScore - a.outlierScore).slice(0, 10),
      });
    }
    return { channels: results, timeZone, publishedDays, maxVideos, source: "YouTube Data API pública", quota: await this.quota() };
  }

  private score(results: ResearchResult[]) {
    const peersByChannel = new Map<string, typeof results>();
    for (const item of results) peersByChannel.set(item.channelId, [...(peersByChannel.get(item.channelId) ?? []), item]);
    const now = Date.now();
    for (const item of results) {
      const peers = peersByChannel.get(item.channelId) ?? [item];
      const others = peers.filter((peer) => peer.videoId !== item.videoId);
      const baseline = median(others.map((peer) => Math.max(1, peer.views)));
      const ageDays = Math.max(1 / 24, (now - Date.parse(item.publishedAt)) / 86400_000);
      const relative = item.views / baseline;
      const velocity = item.views / ageDays;
      const ratio = item.views / Math.max(1, item.subscribers);
      const relativePeers = peers.map((peer) => peer.views / Math.max(1, median(peers.filter((other) => other.videoId !== peer.videoId).map((other) => other.views))));
      const velocityPeers = peers.map((peer) => peer.views / Math.max(1 / 24, (now - Date.parse(peer.publishedAt)) / 86400_000));
      const ratioPeers = peers.filter((peer) => peer.subscribersKnown).map((peer) => peer.views / Math.max(1, peer.subscribers));
      const confidence = Math.min(1, peers.length / 5);
      item.relativeScore = percentile(relative, relativePeers);
      item.velocityScore = percentile(velocity, velocityPeers);
      item.subscriberRatioScore = item.subscribersKnown ? percentile(ratio, ratioPeers) : 0;
      const weightedScore = item.relativeScore * 0.45 + item.velocityScore * 0.35 + (item.subscribersKnown ? item.subscriberRatioScore * 0.2 : 0);
      const availableWeight = item.subscribersKnown ? 1 : 0.8;
      item.outlierScore = Math.round((weightedScore / availableWeight) * (0.5 + 0.5 * confidence) * 10) / 10;
      item.sampleSize = peers.length;
    }
  }
}
