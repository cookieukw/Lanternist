import { Router } from "express";
import { secretsFile, sharedSettingsFile } from "../config.js";
import { publicError } from "../errors.js";
import { readJson, writeJsonSecure } from "../lib/fs.js";
import { groqConfig, whisperxConfig } from "../storage/settings.js";
import { groqStatus, whisperxStatus } from "../services/whisperx.js";

export const settingsRouter = Router();

settingsRouter.get("/keys", async (_req, res) => {
  try {
    const secrets = await readJson<Record<string, { api_key?: string }>>(secretsFile, {});
    const settings = await readJson<{ api_key?: string; quota_limit?: number; ai_provider?: string }>(sharedSettingsFile, {});
    res.json({
      gemini: Boolean(secrets?.gemini?.api_key),
      youtube: Boolean(settings?.api_key),
      providers: Object.fromEntries(Object.entries(secrets).map(([key, value]) => [key, Boolean(value?.api_key)])),
      aiProvider: settings?.ai_provider ?? "gemini",
      quotaLimit: settings?.quota_limit ?? 10000,
    });
  } catch (error) {
    res.status(500).json({ error: publicError(error) });
  }
});

settingsRouter.get("/whisperx", async (_req, res) => {
  try {
    const secrets = await readJson<Record<string, { api_key?: string; endpoint?: string }>>(secretsFile, {});
    const config = secrets.whisperx ?? {};
    res.json({
      configured: Boolean(config.endpoint),
      endpoint: String(config.endpoint ?? ""),
      hasKey: Boolean(config.api_key),
    });
  } catch (error) {
    res.status(500).json({ error: publicError(error) });
  }
});

settingsRouter.get("/agent", async (_req, res) => {
  try {
    const settings = await readJson<{ agent_ai_provider?: string }>(sharedSettingsFile, {});
    const secrets = await readJson<Record<string, { api_key?: string }>>(secretsFile, {});
    const provider = String(settings.agent_ai_provider ?? "claude");
    res.json({ provider, hasKey: Boolean(secrets[provider]?.api_key) });
  } catch (error) { res.status(500).json({ error: publicError(error) }); }
});

settingsRouter.post("/agent", async (req, res) => {
  try {
    const provider = typeof req.body?.provider === "string" ? req.body.provider.trim().toLowerCase() : "";
    const apiKey = typeof req.body?.apiKey === "string" ? req.body.apiKey.trim() : "";
    if (!provider || !/^[a-z0-9_-]+$/.test(provider)) { res.status(400).json({ error: "Invalid general AI provider." }); return; }
    if (!apiKey) { res.status(400).json({ error: "Enter the general AI key." }); return; }
    const settings = await readJson<Record<string, unknown>>(sharedSettingsFile, {});
    settings.agent_ai_provider = provider;
    await writeJsonSecure(sharedSettingsFile, settings);
    const secrets = await readJson<Record<string, Record<string, unknown>>>(secretsFile, {});
    secrets[provider] = { ...(secrets[provider] ?? {}), api_key: apiKey };
    await writeJsonSecure(secretsFile, secrets);
    res.json({ saved: true, provider, hasKey: true });
  } catch (error) { res.status(500).json({ error: publicError(error) }); }
});

settingsRouter.post("/whisperx", async (req, res) => {
  try {
    const rawEndpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint.trim() : "";
    if (!rawEndpoint) { res.status(400).json({ error: "Enter the WhisperX API endpoint." }); return; }
    let endpoint: string;
    try {
      const url = new URL(rawEndpoint);
      if (!["http:", "https:"].includes(url.protocol)) throw new Error("protocol");
      endpoint = url.toString().replace(/\/+$/, "");
    } catch {
      res.status(400).json({ error: "The endpoint must start with http:// or https://." });
      return;
    }
    const apiKey = typeof req.body?.apiKey === "string" ? req.body.apiKey.trim() : "";
    const secrets = await readJson<Record<string, { api_key?: string; endpoint?: string }>>(secretsFile, {});
    secrets.whisperx = { ...(secrets.whisperx ?? {}), endpoint, ...(apiKey ? { api_key: apiKey } : {}) };
    await writeJsonSecure(secretsFile, secrets);
    res.json({ saved: true, endpoint, hasKey: Boolean(secrets.whisperx.api_key) });
  } catch (error) {
    res.status(500).json({ error: publicError(error) });
  }
});

settingsRouter.post("/whisperx/test", async (_req, res) => {
  try {
    const config = await whisperxConfig();
    if (!config) { res.status(409).json({ error: "Configure the WhisperX endpoint before testing." }); return; }
    const status = await whisperxStatus(config);
    res.json(status);
  } catch (error) {
    const message = error instanceof Error && error.name === "TimeoutError"
      ? "WhisperX did not respond in time."
      : publicError(error);
    res.status(502).json({ error: message });
  }
});

settingsRouter.get("/groq", async (_req, res) => {
  try {
    const secrets = await readJson<Record<string, { api_key?: string; model?: string }>>(secretsFile, {});
    const config = secrets.groq ?? {};
    res.json({
      configured: Boolean(config.api_key),
      model: String(config.model ?? "whisper-large-v3-turbo"),
      hasKey: Boolean(config.api_key),
    });
  } catch (error) {
    res.status(500).json({ error: publicError(error) });
  }
});

settingsRouter.post("/groq", async (req, res) => {
  try {
    const apiKey = typeof req.body?.apiKey === "string" ? req.body.apiKey.trim() : "";
    const model = typeof req.body?.model === "string" ? req.body.model.trim() : "";
    if (model && !/^[A-Za-z0-9._-]+$/.test(model)) {
      res.status(400).json({ error: "Invalid Groq model." });
      return;
    }
    const secrets = await readJson<Record<string, { api_key?: string; model?: string }>>(secretsFile, {});
    const current = secrets.groq ?? {};
    if (!apiKey && !current.api_key) {
      res.status(400).json({ error: "Enter the Groq API key." });
      return;
    }
    secrets.groq = {
      ...current,
      ...(apiKey ? { api_key: apiKey } : {}),
      ...(model ? { model } : {}),
    };
    await writeJsonSecure(secretsFile, secrets);
    res.json({ saved: true, model: String(secrets.groq.model ?? "whisper-large-v3-turbo"), hasKey: Boolean(secrets.groq.api_key) });
  } catch (error) {
    res.status(500).json({ error: publicError(error) });
  }
});

settingsRouter.post("/groq/test", async (_req, res) => {
  try {
    const config = await groqConfig();
    if (!config) { res.status(409).json({ error: "Configure the Groq key before testing." }); return; }
    res.json(await groqStatus(config));
  } catch (error) {
    const message = error instanceof Error && error.name === "TimeoutError"
      ? "Groq did not respond in time."
      : publicError(error);
    res.status(502).json({ error: message });
  }
});

settingsRouter.post("/keys", async (req, res) => {
  try {
    const key = typeof req.body?.geminiApiKey === "string" ? req.body.geminiApiKey.trim() : "";
    if (!key) { res.status(400).json({ error: "Paste a valid Gemini key." }); return; }
    const data = await readJson<Record<string, { api_key?: string }>>(secretsFile, {});
    data.gemini = { ...(data.gemini ?? {}), api_key: key };
    await writeJsonSecure(secretsFile, data);
    res.json({ saved: true });
  } catch (error) {
    res.status(500).json({ error: publicError(error) });
  }
});

settingsRouter.post("/general", async (req, res) => {
  try {
    const current = await readJson<Record<string, unknown>>(sharedSettingsFile, {});
    const next = { ...current };
    for (const key of ["api_key", "quota_limit", "ai_provider"]) {
      if (req.body?.[key] !== undefined) next[key] = req.body[key];
    }
    await writeJsonSecure(sharedSettingsFile, next);

    if (req.body?.provider_key) {
      const secrets = await readJson<Record<string, Record<string, unknown>>>(secretsFile, {});
      const provider = String(req.body.ai_provider || "gemini");
      secrets[provider] = { ...(secrets[provider] ?? {}), api_key: String(req.body.provider_key) };
      await writeJsonSecure(secretsFile, secrets);
    }
    res.json({ saved: true });
  } catch (error) {
    res.status(500).json({ error: publicError(error) });
  }
});
