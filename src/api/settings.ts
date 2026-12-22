import { get, post } from "./client";

export type KeysStatus = { gemini: boolean; youtube: boolean; providers: Record<string, boolean>; aiProvider?: string; quotaLimit?: number };

export type WhisperxSettings = { configured: boolean; endpoint: string; hasKey: boolean };
export type WhisperxTest = { available: boolean; busy: boolean; detail: string };
export type GroqSettings = { configured: boolean; model: string; hasKey: boolean };
export type GroqTest = { available: boolean; busy: boolean; detail: string };
export type AgentSettings = { provider: string; hasKey: boolean };

export const settingsApi = {
  keys: () => get<KeysStatus>("/api/settings/keys"),
  whisperx: () => get<WhisperxSettings>("/api/settings/whisperx"),
  saveWhisperx: (endpoint: string, apiKey: string) => post<{ saved: boolean; endpoint: string; hasKey: boolean }>("/api/settings/whisperx", { endpoint, apiKey }),
  testWhisperx: () => post<WhisperxTest>("/api/settings/whisperx/test"),
  groq: () => get<GroqSettings>("/api/settings/groq"),
  saveGroq: (model: string, apiKey: string) => post<{ saved: boolean; model: string; hasKey: boolean }>("/api/settings/groq", { model, apiKey }),
  testGroq: () => post<GroqTest>("/api/settings/groq/test"),
  saveGeminiKey: (geminiApiKey: string) => post<{ saved: boolean }>("/api/settings/keys", { geminiApiKey }),
  saveGeneral: (values: { ai_provider: string; provider_key: string; api_key: string; quota_limit: number }) =>
    post<{ saved: boolean }>("/api/settings/general", values),
  agent: () => get<AgentSettings>("/api/settings/agent"),
  saveAgent: (provider: string, apiKey: string) => post<{ saved: boolean; provider: string; hasKey: boolean }>("/api/settings/agent", { provider, apiKey }),
};
