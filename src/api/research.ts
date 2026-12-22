import { get, post, remove } from "./client";

export type ReferenceItem = {
  videoId: string;
  title: string;
  channelTitle: string;
  publishedAt: string;
  thumbnailUrl: string;
  views: number;
  subscribers: number;
  subscribersKnown: boolean;
  durationSeconds: number;
  outlierScore: number;
  savedAt: string;
  searchQuery?: string;
};

export const referencesApi = {
  list: () => get<{ references: ReferenceItem[] }>("/api/references"),
  save: (searchId: string, videoId: string) => post<{ reference: ReferenceItem }>("/api/references", { searchId, videoId }),
  remove: (videoId: string) => remove<{ removed: boolean }>(`/api/references/${videoId}`),
  frame: (videoId: string, seconds: number) => post<{ path: string; seconds: number }>(`/api/references/${videoId}/frame`, { seconds }),
};

export type ResearchPreset = {
  name: string;
  query: string;
  language: string;
  region: string;
  publishedDays: number;
  format: string;
  order: string;
  channelSize: string;
  maxPages: number;
  resultLimit: number;
  minOutlier?: number;
};

export type InterpretedSearch = {
  query: string;
  language: string;
  region: string;
  publishedDays: number;
  format: string;
  order: string;
  channelSize: string;
  maxPages: number;
  resultLimit: number;
  minOutlier: number;
  categories: string[];
  explanation: string;
  instructions: string;
};

export type ResearchResult = {
  videoId: string;
  title: string;
  channelTitle: string;
  publishedAt: string;
  thumbnailUrl: string;
  views: number;
  subscribers: number;
  subscribersKnown: boolean;
  durationSeconds: number;
  outlierScore: number;
};

export type ResearchSearchResponse = {
  searchId: string;
  results: ResearchResult[];
  quota: { used: number; limit: number; remaining: number; date: string };
  unitsConsumed: number;
};

export type ChannelCompareVideo = ResearchResult & {
  likes: number; comments: number; viewsPerDay: number; weekday: string; hour: number;
};

export type ChannelCompareResult = {
  channelId: string; channelTitle: string; thumbnailUrl: string; subscribers: number; subscribersKnown: boolean;
  totalViews: number; videoCount: number; videosPerWeek: number; medianDaysBetweenPosts: number | null;
  averageViews: number; medianViews: number; viewsPerSubscriber: number | null;
  weekdayDistribution: Record<string, number>; hourDistribution: Record<string, number>;
  topPostingWeekdays: string[]; topPostingHours: number[]; topVideos: ChannelCompareVideo[];
};

export type ChannelCompareResponse = {
  channels: ChannelCompareResult[]; timeZone: string; publishedDays: number; maxVideos: number;
  source: string; quota: { used: number; limit: number; remaining: number; date: string };
};

export type FactCheckResponse = {
  id: string;
  claims: Array<{ id: string; claim: string }>;
  sources: Array<{ url: string; title?: string }>;
  checks: Array<{ id?: string; status?: string; confidence?: number; evidence?: Array<{ sourceUrl?: string; quote?: string }>; note?: string }>;
  sourceErrors: string[];
};

export const researchApi = {
  presets: () => get<{ presets: ResearchPreset[] }>("/api/research/presets"),
  savePreset: (preset: { name: string; query: string; language: string; region: string; publishedDays: string; format: string; order: string; channelSize: string; maxPages: string; resultLimit: string; minOutlier: string }) =>
    post<{ preset: ResearchPreset }>("/api/research/presets", preset),
  removePreset: (name: string) => remove<{ removed: boolean }>(`/api/research/presets/${encodeURIComponent(name)}`),
  interpret: (intent: string, context: Record<string, unknown>) =>
    post<InterpretedSearch>("/api/research/interpret", { intent, context }),
  quota: () => get<{ used: number; limit: number; remaining: number; date: string }>("/api/research/quota"),
  clearCache: () => post<{ removed: number }>("/api/research/cache/clear", {}),
  search: (body: Record<string, unknown>) => post<ResearchSearchResponse>("/api/research/search", body),
  compare: (body: Record<string, unknown>) => post<ChannelCompareResponse>("/api/research/compare", body),
  factCheck: (body: Record<string, unknown>) => post<FactCheckResponse>("/api/research/fact-check", body),
};
