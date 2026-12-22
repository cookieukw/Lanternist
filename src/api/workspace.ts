import { get, post, remove } from "./client";
import type { Channel, WorkspaceResponse } from "./types";

export const workspaceApi = {
  load: () => get<WorkspaceResponse>("/api/workspace/episodes"),
  configure: (workspacePath: string) => post<{ configured: boolean; workspaceName: string }>("/api/workspace/configure", { workspacePath }),
};

export const youtubeApi = {
  channels: () => get<{ channels: Channel[] }>("/api/youtube/channels"),
  removeChannel: (channelId: string) => remove<{ removed: boolean }>(`/api/youtube/channels/${encodeURIComponent(channelId)}`),
  analytics: (channelId: string, startDate: string, endDate: string) => {
    const params = new URLSearchParams({ channelId, startDate, endDate });
    return get<{ rows: Array<[string, number, number]>; headers: unknown[]; publicViews?: number; publicVideos?: number; publicSubscribers?: number; publicStatsUpdatedAt?: string }>(`/api/youtube/analytics?${params}`);
  },
  authStart: (includeUpload: boolean) => post<{ url: string }>("/api/youtube/auth/start", { includeUpload }),
};
