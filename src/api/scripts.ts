import { get, post, put } from "./client";

export type Script = { id: string; title: string; path: string; content: string; createdAt: string; updatedAt: string; phase?: string; reference?: { title?: string; video_id?: string }; gates?: Record<string, boolean>; wordCount?: number; scriptApproved?: boolean };
export type NarrationPreview = {
  segments: Array<{ id: string; text: string; words: number; duration: number }>;
  words: number;
  estimatedSeconds: number;
  voice: string;
  ready: boolean;
};

const base = (scriptId: string) => `/api/workspace/scripts/${encodeURIComponent(scriptId)}`;

export const scriptsApi = {
  list: () => get<{ scripts: Script[] }>("/api/workspace/scripts"),
  fromReference: (reference: { title: string; channelTitle?: string; videoId: string; publishedAt?: string; durationSeconds?: number; views?: number; prompt?: string }) => post<{ script: { id: string; title: string; path: string } }>("/api/workspace/scripts/from-reference", reference),
  preview: (scriptId: string) => get<NarrationPreview>(`${base(scriptId)}/tts-preview`),
  save: (scriptId: string, content: string) => put<{ saved: boolean; updatedAt: string }>(base(scriptId), { content }),
  approve: (scriptId: string) => post<{ approved: boolean; phase: string }>(`${base(scriptId)}/approve`),
  rename: (scriptId: string, title: string) => post<{ title: string }>(`${base(scriptId)}/rename`, { title }),
  review: (scriptId: string, selectedText: string, instruction: string) =>
    post<{ proposal: string }>(`${base(scriptId)}/ai-review`, { selectedText, instruction }),
  factCheck: (scriptId: string, content: string) => post<{ correctedContent: string; corrected: boolean; checks: Array<{ status?: string; confidence?: number; note?: string }>; sourceErrors: string[] }>(`${base(scriptId)}/fact-check`, { content }),
  packaging: (scriptId: string) => get<{ exists: boolean; title: string; description: string; tags: string[]; location: string }>(`${base(scriptId)}/packaging`),
  generateTitles: (scriptId: string, content: string) => post<{ titles: string[] }>(`${base(scriptId)}/packaging/titles`, { content }),
  savePackagingTitle: (scriptId: string, title: string) => put<{ title: string }>(`${base(scriptId)}/packaging/title`, { title }),
  regenerate: (scriptId: string, targetMinutes: number, instruction: string) =>
    post<{ content: string; targetWords: number }>(`${base(scriptId)}/ai-regenerate`, { targetMinutes, instruction }),
  merchandising: (scriptId: string, input: { content: string; product: string; placement: string; seconds: number; instruction: string }) =>
    post<{ text: string; words: number; estimatedSeconds: number; withinStandard: boolean; targetWords: number; targetSeconds: number }>(`${base(scriptId)}/ai-merchandising`, input),
};
