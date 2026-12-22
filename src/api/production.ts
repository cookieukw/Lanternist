import { get, post } from "./client";
import type { RenderJob, SubtitleResponse } from "./types";

export const productionApi = {
  submitTts: (episodeId: string) => post<{ processing?: boolean }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/tts/submit`),
  pollTts: (episodeId: string) => post<{ pending_segments?: number }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/tts/poll`),
  discardTts: (episodeId: string) => post<{ discarded: boolean }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/tts/discard`),
  renderKokoroMini: (episodeId: string) => post<{ jobId: string; status: string }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/kokoro-mini/render`),
  kokoroMiniStatus: (episodeId: string) => get<{ active: boolean; completed?: boolean; job?: RenderJob }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/kokoro-mini/status`),
  kokoroMiniUrl: (episodeId: string) => `/api/workspace/episodes/${encodeURIComponent(episodeId)}/kokoro-mini`,
  kokoroAudioUrl: (episodeId: string, cacheKey?: number) => `/api/workspace/episodes/${encodeURIComponent(episodeId)}/kokoro-audio${cacheKey ? `?v=${cacheKey}` : ""}`,
  uploadThumbnail: (episodeId: string, payload: { name: string; mime: string; data: string }) =>
    post<{ uploaded: boolean; path: string; width: number; height: number }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/thumbnail`, payload),
  submitBatchTts: (episodeIds: string[]) => post<{ submitted: boolean; results: Array<{ ok: boolean }> }>("/api/workspace/tts/submit", { episodeIds }),
  importAlignment: (episodeId: string, alignment: unknown) => post<{ words: number; meanSimilarity: number }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/alignment`, alignment),
  generateAlignment: (episodeId: string, engine: "local" | "whisperx" | "groq", model?: string) =>
    post<{ jobId: string; status: string; alreadyRunning?: boolean; model?: string; engine?: string }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/alignment/generate`, { engine, model }),
  buildCaptions: (episodeId: string) => post<{ cues: number }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/captions/build`),
  approvePreflight: (episodeId: string, gates: Record<string, boolean>) =>
    post<{ approved: string[]; gates: Record<string, boolean>; warnings?: string[] }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/approve/preflight`, { confirmed: true, gates }),
  subtitles: (episodeId: string) => get<SubtitleResponse>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/subtitles`),
  approve: (episodeId: string, gate: "sync" | "master", confirmed: boolean) =>
    post<{ approved: boolean }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/approve/${gate}`, { confirmed }),
  approveRoughcut: (episodeId: string, confirmed: boolean) =>
    post<{ approved: boolean }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/approve/roughcut`, { confirmed }),
  renderRoughcut: (episodeId: string) =>
    post<{ jobId: string; status: string }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/roughcut/render`),
  roughcutStatus: (episodeId: string) =>
    get<{ active: boolean; completed?: boolean; job?: RenderJob }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/roughcut/status`),
  approveTts: (episodeId: string, confirmed: boolean) =>
    post<{ approved: boolean }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/approve/tts`, { confirmed }),
  renderMaster: (episodeId: string) =>
    post<{ jobId: string; status: string }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/master/render`),
  masterStatus: (episodeId: string) =>
    get<{ active: boolean; completed?: boolean; job?: RenderJob }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/master/status`),
  cancelJob: (jobId: string) => post<{ cancelled: boolean }>(`/api/jobs/${jobId}/cancel`),
  job: (jobId: string) => get<RenderJob>(`/api/jobs/${jobId}`),
  audioUrl: (episodeId: string, cacheKey?: number) =>
    `/api/workspace/episodes/${encodeURIComponent(episodeId)}/audio${cacheKey ? `?v=${cacheKey}` : ""}`,
  masterUrl: (episodeId: string) => `/api/workspace/episodes/${encodeURIComponent(episodeId)}/master`,
  roughcutUrl: (episodeId: string) => `/api/workspace/episodes/${encodeURIComponent(episodeId)}/roughcut`,
  ttsReviewUrl: (episodeId: string) => `/api/workspace/episodes/${encodeURIComponent(episodeId)}/tts-review`,
  uploadAlignment: async (episodeId: string, file: File) => {
    const alignment = JSON.parse(await file.text());
    return productionApi.importAlignment(episodeId, alignment);
  },
};
