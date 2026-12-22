import { get, post } from "./client";

export type Candidate = {
  episodeId: string;
  location: string;
  title: string;
  description: string;
  tags: string[];
  duration: number;
  fileSize: number;
  thumbnailAvailable: boolean;
  thumbnailUrl?: string;
};

export type JobItem = { episodeId: string; title: string; status: string; publishAt?: string; videoId?: string; error?: string };

export type PendingMaster = {
  episodeId: string;
  title: string;
  reason: string;
  duration: number;
  thumbnailAvailable: boolean;
};

export type PublicationJob = {
  id: string;
  status: string;
  publishAt: string;
  currentEpisode?: string;
  items: JobItem[];
  log: string[];
  nextAttemptAt?: string;
};

export type Quota = { used: number; limit: number; remaining: number; date: string };

export type ScheduleItem = { episodeId: string; title: string; description: string; tags: string[]; publishAt: string };

export const publishingApi = {
  candidates: () => get<{ workspaceConfigured: boolean; candidates: Candidate[]; pending: PendingMaster[]; channels: Array<{ channelId: string; title: string; canUpload: boolean }>; quota: Quota }>("/api/publishing/candidates"),
  jobs: () => get<{ jobs: PublicationJob[] }>("/api/publishing/jobs"),
  schedule: (channelId: string, items: ScheduleItem[]) => post<{ jobId: string; count: number; status: string }>("/api/publishing/schedule", { channelId, items }),
  resume: (jobId: string) => post<{ resumed: boolean }>(`/api/publishing/jobs/${jobId}/resume`),
  cancel: (jobId: string) => post<{ cancelRequested: boolean }>(`/api/publishing/jobs/${jobId}/cancel`),
  descriptionPreview: () => get<{ items: Array<{ episodeId: string; videoId?: string; valid: boolean; missing: string[]; credits: number; description: string }> }>("/api/publishing/description-updates/preview"),
  applyDescriptionUpdates: (channelId: string, episodeIds: string[]) => post<{ updated: string[] }>("/api/publishing/description-updates/apply", { channelId, episodeIds }),
};

export const isJobActive = (status: string) => ["running", "waiting_quota", "waiting_thumbnail"].includes(status);
