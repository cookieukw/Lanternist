import path from "node:path";
import { home, secretsFile, settingsFile, sharedSettingsFile } from "../config.js";
import { readJson } from "../lib/fs.js";

export type LocalSettings = { workspacePath?: string };
export type SharedSettings = { api_key?: string; quota_limit?: number; ai_provider?: string; agent_ai_provider?: string };
export type ProviderConfig = { api_key?: string; endpoint?: string; model?: string };
export type Secrets = Record<string, ProviderConfig | undefined>;

export function readLocalSettings() {
  return readJson<LocalSettings>(settingsFile, {});
}

export function readSharedSettings() {
  return readJson<SharedSettings>(sharedSettingsFile, {});
}

export function readSecrets() {
  return readJson<Secrets>(secretsFile, {});
}

export async function configuredWorkspace(): Promise<string | null> {
  const candidate = process.env.LANTERNIST_WORKSPACE || (await readLocalSettings()).workspacePath;
  if (!candidate?.trim()) return null;
  const expanded = candidate.startsWith("~/") ? path.join(home, candidate.slice(2)) : candidate;
  return path.resolve(expanded);
}

export function workspaceName(workspacePath: string) {
  return path.basename(workspacePath) || workspacePath;
}

export type WhisperxConfig = { endpoint: string; apiKey: string };
export type GroqConfig = { endpoint: string; apiKey: string; model: string };

const GROQ_ENDPOINT = "https://api.groq.com/openai/v1";
const GROQ_MODEL = "whisper-large-v3-turbo";

export async function whisperxConfig(): Promise<WhisperxConfig | null> {
  const secrets = await readSecrets();
  const config = secrets.whisperx;
  const endpoint = String(config?.endpoint ?? "").trim().replace(/\/+$/, "");
  if (!endpoint) return null;
  return { endpoint, apiKey: String(config?.api_key ?? "") };
}

export async function groqConfig(): Promise<GroqConfig | null> {
  const secrets = await readSecrets();
  const config = secrets.groq;
  const apiKey = String(config?.api_key ?? "").trim();
  if (!apiKey) return null;
  const endpoint = String(config?.endpoint ?? GROQ_ENDPOINT).trim().replace(/\/+$/, "");
  const model = String(config?.model ?? GROQ_MODEL).trim() || GROQ_MODEL;
  return { endpoint, apiKey, model };
}

export async function aiProviderConfig() {
  const [settings, secrets] = await Promise.all([readSharedSettings(), readSecrets()]);
  const provider = String(settings.ai_provider ?? "gemini");
  const config = secrets[provider] ?? secrets.gemini;
  return {
    provider,
    config,
    key: String(config?.api_key ?? ""),
    endpoint: String(config?.endpoint ?? (provider === "gemini" ? "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions" : "")),
  };
}

export async function agentProviderConfig() {
  const [settings, secrets] = await Promise.all([readSharedSettings(), readSecrets()]);
  const provider = String(settings.agent_ai_provider ?? "claude");
  const config = secrets[provider];
  return {
    provider,
    config,
    key: String(config?.api_key ?? ""),
    endpoint: String(config?.endpoint ?? (provider === "claude" ? "https://api.anthropic.com/v1/messages" : "")),
  };
}
