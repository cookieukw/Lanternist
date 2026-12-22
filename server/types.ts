import type { spawn } from "node:child_process";

export type SavedChannel = { channelId: string; title: string; customUrl?: string; thumbnailUrl?: string; grantId: string };
export type PendingAuth = { state: string; createdAt: number };
export type LocalJob = { id: string; episodeId: string; kind: string; status: "running" | "succeeded" | "failed" | "cancelled"; startedAt: string; finishedAt?: string; exitCode?: number | null; progress?: number; stage?: string; log: string[]; child?: ReturnType<typeof spawn> };
export type PublishItem = {
  episodeId: string; title: string; description: string; tags: string[]; thumbnailAvailable: boolean; publishAt: string;
  status: "queued" | "uploading" | "uploaded" | "thumbnail_pending" | "scheduled" | "scheduled_thumbnail_manual" | "scheduled_thumbnail_missing" | "failed" | "uncertain";
  videoId?: string; error?: string; quotaReserved?: boolean; quotaReservationDate?: string; thumbnailQuotaDate?: string;
};
export type PublicationJob = {
  id: string; channelId: string; publishAt: string; status: "running" | "waiting_quota" | "waiting_thumbnail" | "completed" | "failed" | "interrupted" | "cancelled";
  createdAt: string; updatedAt: string; items: PublishItem[]; currentEpisode?: string; nextAttemptAt?: string; log: string[]; cancelRequested?: boolean;
};
