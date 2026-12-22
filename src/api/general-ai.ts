import { get, post } from "./client";

export type ContextFile = { path: string; size: number; kind: "text" };

export const generalAiApi = {
  files: () => get<{ files: ContextFile[] }>("/api/workspace/ai/files"),
  ask: (prompt: string, files: string[]) => post<{ answer: string; provider: string; filesRead: string[] }>("/api/workspace/ai/ask", { prompt, files }),
};
