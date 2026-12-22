import fs from "node:fs/promises";
import path from "node:path";
import { Router } from "express";
import { publicError } from "../errors.js";
import { safeEpisodeId } from "../lib/fs.js";
import { episodePath } from "../services/episodes.js";
import { discardEpisodeTts, geminiApiKey, isBatchAlreadyRunning, pollEpisodeTts, submitEpisodeTts } from "../services/tts.js";

export const ttsRouter = Router();

ttsRouter.post("/episodes/:episodeId/tts/submit", async (req, res) => {
  try {
    const { episodeId } = req.params;
    if (!safeEpisodeId(episodeId)) { res.status(400).json({ error: "Invalid episode." }); return; }
    const { workspace, directory } = await episodePath(episodeId);
    if (!(await fs.access(path.join(directory, "narracao.json")).then(() => true, () => false))) {
      res.status(404).json({ error: "This episode does not have a prepared narration yet." });
      return;
    }
    const apiKey = await geminiApiKey();
    if (!apiKey) { res.status(409).json({ error: "Configure the Google Gemini key in Preferences before generating narration." }); return; }
    res.status(202).json({ submitted: true, result: await submitEpisodeTts(workspace, episodeId, apiKey) });
  } catch (error) {
    if (isBatchAlreadyRunning(error)) {
      res.status(202).json({ processing: true, message: "This episode's narration is already being processed." });
      return;
    }
    res.status(502).json({ error: publicError(error) });
  }
});

ttsRouter.post("/episodes/:episodeId/tts/poll", async (req, res) => {
  try {
    const { episodeId } = req.params;
    if (!safeEpisodeId(episodeId)) { res.status(400).json({ error: "Invalid episode." }); return; }
    const workspace = await episodePath(episodeId).then((value) => value.workspace);
    const apiKey = await geminiApiKey();
    if (!apiKey) { res.status(409).json({ error: "Gemini key not configured." }); return; }
    res.json(await pollEpisodeTts(workspace, episodeId, apiKey));
  } catch (error) {
    res.status(502).json({ error: publicError(error) });
  }
});

ttsRouter.post("/episodes/:episodeId/tts/discard", async (req, res) => {
  try {
    const { directory } = await episodePath(req.params.episodeId);
    await discardEpisodeTts(directory);
    res.json({ discarded: true });
  } catch (error) {
    res.status(500).json({ error: publicError(error) });
  }
});

ttsRouter.post("/tts/submit", async (req, res) => {
  try {
    const requested = Array.isArray(req.body?.episodeIds)
      ? req.body.episodeIds.filter((value: unknown): value is string => typeof value === "string" && safeEpisodeId(value))
      : [];
    if (!requested.length) { res.status(400).json({ error: "Select at least one episode." }); return; }
    const workspace = await episodePath(requested[0]).then((value) => value.workspace).catch(() => "");
    if (!workspace) { res.status(409).json({ error: "Configure a workspace before generating TTS." }); return; }
    const apiKey = await geminiApiKey();
    if (!apiKey) { res.status(409).json({ error: "Configure the Google Gemini key in Preferences before generating narration." }); return; }

    const results: Array<{ episodeId: string; ok: boolean; result?: unknown; error?: string }> = [];
    for (const episodeId of [...new Set<string>(requested)]) {
      try {
        results.push({ episodeId, ok: true, result: await submitEpisodeTts(workspace, episodeId, apiKey) });
      } catch (error) {
        if (isBatchAlreadyRunning(error)) {
          results.push({ episodeId, ok: true, result: { processing: true } });
        } else {
          results.push({ episodeId, ok: false, error: error instanceof Error ? error.message : "Failed to send batch." });
        }
      }
    }
    res.status(202).json({ submitted: results.some((item) => item.ok), results });
  } catch (error) {
    res.status(502).json({ error: publicError(error) });
  }
});

