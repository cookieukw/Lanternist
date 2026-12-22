import { execFile, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { Router } from "express";
import { exists, readJson, safeEpisodeId, sha256File, writeJsonSecure } from "../lib/fs.js";
import { episodePath } from "../services/episodes.js";
import { localJobs } from "../services/jobs.js";
import { buildAlignmentArtifact, transcribeWithGroq, transcribeWithWhisperx } from "../services/whisperx.js";
import { auditEpisodeCredits } from "../publication-metadata.js";
import { groqConfig, whisperxConfig, type GroqConfig, type WhisperxConfig } from "../storage/settings.js";
import type { LocalJob } from "../types.js";

const execFileAsync = promisify(execFile);
export const checkpointsRouter = Router();

function statusOf(error: unknown) {
  return Number((error as { status?: number }).status ?? 500);
}

checkpointsRouter.get("/episodes/:episodeId/master", async (req, res) => {
  try {
    const { workspace } = await episodePath(req.params.episodeId);
    const production = await readJson<Record<string, any>>(path.join(workspace, "video/episodios", req.params.episodeId, "production.json"), {});
    if (!production.gates?.roughcut || !production.gates?.tts || !production.gates?.sync || !production.master?.video) {
      res.status(409).json({ error: "This master does not match the current approved checkpoints." });
      return;
    }
    const master = path.join(workspace, "video/out", `${req.params.episodeId}-master.mp4`);
    const stat = await fs.stat(master).catch(() => null);
    if (!stat?.isFile() || stat.size === 0) {
      res.status(404).json({ error: "This episode's master does not exist in the workspace." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.sendFile(master, (error) => {
      if (error && !res.headersSent) res.status(Number((error as NodeJS.ErrnoException & { statusCode?: number }).statusCode ?? 500)).end();
    });
  } catch (error) {
    const status = statusOf(error);
    res.status(status).json({ error: status === 500 ? "Could not open the master." : (error as Error).message });
  }
});

checkpointsRouter.get("/episodes/:episodeId/roughcut", async (req, res) => {
  try {
    const { workspace } = await episodePath(req.params.episodeId);
    const roughcut = path.join(workspace, "video/out", `${req.params.episodeId}-roughcut-sem-tts.mp4`);
    const stat = await fs.stat(roughcut).catch(() => null);
    if (!stat?.isFile() || stat.size === 0) { res.status(404).json({ error: "This episode's rough cut has not been rendered yet." }); return; }
    res.setHeader("Cache-Control", "no-store");
    res.sendFile(roughcut, (error) => {
      if (error && !res.headersSent) res.status(Number((error as NodeJS.ErrnoException & { statusCode?: number }).statusCode ?? 500)).end();
    });
  } catch (error) {
    const status = statusOf(error);
    res.status(status).json({ error: status === 500 ? "Could not open the rough cut." : (error as Error).message });
  }
});

checkpointsRouter.get("/episodes/:episodeId/tts-review", async (req, res) => {
  try {
    const { workspace } = await episodePath(req.params.episodeId);
    const review = path.join(workspace, "video/out/tts-review", `${req.params.episodeId}-roughcut-com-voz.mp4`);
    const stat = await fs.stat(review).catch(() => null);
    if (!stat?.isFile() || stat.size === 0) {
      res.status(404).json({ error: "The review copy with Gemini narration is not available yet." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.type("video/mp4").sendFile(review, (error) => {
      if (error && !res.headersSent) res.status(Number((error as NodeJS.ErrnoException & { statusCode?: number }).statusCode ?? 500)).end();
    });
  } catch (error) {
    const status = statusOf(error);
    res.status(status).json({ error: status === 500 ? "Could not open the Gemini narration review." : (error as Error).message });
  }
});

checkpointsRouter.get("/episodes/:episodeId/audio", async (req, res) => {
  try {
    const { directory } = await episodePath(req.params.episodeId);
    const narration = JSON.parse(await fs.readFile(path.join(directory, "narracao.json"), "utf8"));
    const relative = narration.voice_track_audio ?? "audio/narracao.wav";
    const audioPath = path.resolve(directory, relative);
    if (!audioPath.startsWith(`${path.resolve(directory)}${path.sep}`)) {
      res.status(400).json({ error: "Invalid audio path in the manifest." });
      return;
    }
    const stat = await fs.stat(audioPath).catch(() => null);
    if (!stat?.isFile() || stat.size === 0) {
      res.status(404).json({ error: "This episode's narration is not available." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.type("audio/wav").sendFile(audioPath, (error) => {
      if (error && !res.headersSent) res.status(Number((error as NodeJS.ErrnoException & { statusCode?: number }).statusCode ?? 500)).end();
    });
  } catch (error) {
    const status = statusOf(error);
    res.status(status).json({ error: status === 500 ? "Could not open the narration." : (error as Error).message });
  }
});

checkpointsRouter.get("/episodes/:episodeId/kokoro-mini", async (req, res) => {
  try {
    const { workspace } = await episodePath(req.params.episodeId);
    const mini = path.join(workspace, "video/out", `${req.params.episodeId}-mini.mp4`);
    const stat = await fs.stat(mini).catch(() => null);
    if (!stat?.isFile() || stat.size === 0) { res.status(404).json({ error: "The Kokoro mini has not been rendered yet." }); return; }
    res.setHeader("Cache-Control", "no-store");
    res.sendFile(mini, (error) => { if (error && !res.headersSent) res.status(Number((error as NodeJS.ErrnoException & { statusCode?: number }).statusCode ?? 500)).end(); });
  } catch (error) { res.status(statusOf(error)).json({ error: error instanceof Error ? error.message : "Could not open the Kokoro mini." }); }
});

checkpointsRouter.get("/episodes/:episodeId/kokoro-audio", async (req, res) => {
  try {
    const { directory } = await episodePath(req.params.episodeId);
    const audioPath = path.join(directory, "audio/kokoro-mini/narracao.wav");
    const stat = await fs.stat(audioPath).catch(() => null);
    if (!stat?.isFile() || stat.size === 0) { res.status(404).json({ error: "The Kokoro audio has not been rendered yet." }); return; }
    res.setHeader("Cache-Control", "no-store"); res.type("audio/wav").sendFile(audioPath);
  } catch (error) { res.status(statusOf(error)).json({ error: error instanceof Error ? error.message : "Could not open the Kokoro audio." }); }
});

const whisperModelPattern = /^[A-Za-z0-9._/-]+$/;

function whisperModel(requested: unknown) {
  const model = typeof requested === "string" && requested.trim()
    ? requested.trim()
    : process.env.LANTERNIST_WHISPER_MODEL?.trim() || "small";
  if (!whisperModelPattern.test(model) || model.startsWith("-")) throw Object.assign(new Error("Invalid alignment model."), { status: 400 });
  return model;
}

checkpointsRouter.post("/episodes/:episodeId/alignment/generate", async (req, res) => {
  const slug = req.params.episodeId;
  if (!safeEpisodeId(slug)) { res.status(400).json({ error: "Invalid episode identifier." }); return; }
  try {
    const { workspace, directory } = await episodePath(slug);
    const engine = req.body?.engine === "whisperx" || req.body?.engine === "groq" ? req.body.engine : "local";
    const narration = await fs.readFile(path.join(directory, "narracao.json"), "utf8").then(JSON.parse).catch(() => null);
    if (!narration) { res.status(409).json({ error: "Generate and approve the narration before aligning the audio." }); return; }
    const voiceTrack = path.join(directory, narration.voice_track_audio ?? "audio/narracao.wav");
    if (!(await exists(voiceTrack))) { res.status(409).json({ error: "The voice track has not been assembled yet. Complete TTS first." }); return; }
    const segments: Array<Record<string, unknown>> = Array.isArray(narration.segmentos) ? narration.segmentos : [];
    const script = path.join(workspace, "scripts/align_tts_whisper.py");
    if (engine === "local") {
      if (!(await exists(script))) {
        res.status(501).json({ error: "The alignment engine (faster-whisper) is not installed in this workspace." });
        return;
      }
      const missingSegment = segments.find((segment) => !segment.audio);
      if (missingSegment) { res.status(409).json({ error: "Audio segments are still missing. Complete TTS before aligning." }); return; }
      for (const segment of segments) {
        if (!(await exists(path.join(directory, String(segment.audio))))) {
          res.status(409).json({ error: "Audio segments are still missing. Complete TTS before aligning." });
          return;
        }
      }
    } else if (engine === "whisperx" && !(await whisperxConfig())) {
      res.status(409).json({ error: "Configure the WhisperX API in Preferences before aligning remotely." });
      return;
    } else if (engine === "groq" && !(await groqConfig())) {
      res.status(409).json({ error: "Configure the Groq key in Preferences before aligning." });
      return;
    }
    const activeJob = [...localJobs.values()].find((job) => job.episodeId === slug && job.kind === "alignment" && job.status === "running");
    if (activeJob) { res.status(202).json({ jobId: activeJob.id, episodeId: slug, status: activeJob.status, alreadyRunning: true, engine }); return; }

    if (engine === "whisperx" || engine === "groq") {
      const config = engine === "groq" ? await groqConfig() : await whisperxConfig();
      if (!config) {
        res.status(409).json({
          error: engine === "groq"
            ? "Configure the Groq key in Preferences before aligning."
            : "Configure the WhisperX API in Preferences before aligning remotely.",
        });
        return;
      }
      const id = crypto.randomUUID();
      const label = engine === "groq" ? "Groq" : "WhisperX";
      const job: LocalJob = { id, episodeId: slug, kind: "alignment", status: "running", startedAt: new Date().toISOString(), stage: "Sending", log: [`Aligning through the ${label} API.`] };
      localJobs.set(id, job);
      const log = (message: string) => {
        job.stage = message;
        job.log.push(message);
        if (job.log.length > 80) job.log.splice(0, job.log.length - 80);
      };
      void (async () => {
        try {
          const { words } = engine === "groq"
            ? await transcribeWithGroq({
                config: config as GroqConfig,
                audioPath: voiceTrack,
                language: "pt",
                onProgress: log,
                isCancelled: () => job.status === "cancelled",
              })
            : await transcribeWithWhisperx({
                config: config as WhisperxConfig,
                audioPath: voiceTrack,
                language: "pt",
                onProgress: log,
                isCancelled: () => job.status === "cancelled",
              });
          const audioHash = await sha256File(voiceTrack);
           const artifact = buildAlignmentArtifact({
             episode: slug,
             narration,
             words,
             audioHash,
             model: engine === "groq" && "model" in config ? `groq-${config.model}` : "whisperx-api",
             engine,
           });
          await writeJsonSecure(path.join(directory, "audio/word-timestamps.json"), artifact);
          const manifestPath = path.join(directory, "production.json");
          const production = JSON.parse(await fs.readFile(manifestPath, "utf8"));
          production.gates = { ...(production.gates ?? {}), sync: false, master: false };
          await writeJsonSecure(manifestPath, production);
          job.progress = 100;
          job.stage = "Completed";
          job.log.push(`${artifact.words.length} palavras alinhadas em ${artifact.segments.length} segmentos.`);
          if (artifact.warnings.length) job.log.push(`${artifact.warnings.length} timestamp warning(s) to review.`);
          job.status = "succeeded";
        } catch (error) {
          if (job.status !== "cancelled") {
            job.status = "failed";
            job.log.push(error instanceof Error ? error.message : "Remote alignment failed.");
          }
        } finally {
          job.finishedAt = new Date().toISOString();
        }
      })();
      res.status(202).json({ jobId: id, episodeId: slug, status: job.status, startedAt: job.startedAt, engine });
      return;
    }

    const model = whisperModel(req.body?.model);
    const localPython = path.join(workspace, ".venv/bin/python");
    const python = process.env.LANTERNIST_PYTHON || await fs.access(localPython).then(() => localPython, () => "python3");
    const id = crypto.randomUUID();
    const child = spawn(python, [script, "--episode", slug, "--model", model], {
      cwd: workspace,
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
      env: { ...process.env, PYTHONUNBUFFERED: "1" },
    });
    const job: LocalJob = { id, episodeId: slug, kind: "alignment", status: "running", startedAt: new Date().toISOString(), log: [`Alinhando com faster-whisper (${model}).`], child };
    localJobs.set(id, job);
    const append = (chunk: Buffer) => {
      const lines = chunk.toString("utf8").split(/[\r\n]+/).map((line) => line.trim().slice(-700)).filter(Boolean);
      job.log.push(...lines);
      if (job.log.length > 80) job.log.splice(0, job.log.length - 80);
    };
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    child.on("error", (error) => {
      job.status = "failed";
      job.finishedAt = new Date().toISOString();
      job.log.push(error.message);
    });
    child.on("close", (code) => {
      void (async () => {
        if (job.status !== "cancelled") job.status = code === 0 ? "succeeded" : "failed";
        job.exitCode = code;
        job.finishedAt = new Date().toISOString();
        if (code !== 0) return;
        try {
          const manifestPath = path.join(directory, "production.json");
          const production = JSON.parse(await fs.readFile(manifestPath, "utf8"));
          production.gates = { ...(production.gates ?? {}), sync: false, master: false };
          await writeJsonSecure(manifestPath, production);
        } catch (error) {
          job.log.push(error instanceof Error ? error.message : "Could not update the checkpoints.");
        }
      })();
    });
    res.status(202).json({ jobId: id, episodeId: slug, status: job.status, startedAt: job.startedAt, model, engine });
  } catch (error) {
    const status = statusOf(error);
    console.error("[alignment generate]", error instanceof Error ? error.message : "unknown error");
    res.status(status).json({ error: status === 500 ? "Could not start the alignment." : (error as Error).message });
  }
});

checkpointsRouter.post("/episodes/:episodeId/alignment", async (req, res) => {
  try {
    const slug = req.params.episodeId;
    const { directory } = await episodePath(slug);
    const manifestPath = path.join(directory, "production.json");
    const narrationPath = path.join(directory, "narracao.json");
    const [manifest, narration, audioHash] = await Promise.all([
      fs.readFile(manifestPath, "utf8").then(JSON.parse),
      fs.readFile(narrationPath, "utf8").then(JSON.parse),
      sha256File(path.join(directory, "audio/narracao.wav")),
    ]);
    const alignment = req.body;
    if (!alignment || alignment.episode !== slug || alignment.source_sha256 !== narration.source_sha256 || alignment.source_sha256 !== manifest.script_sha256) {
      res.status(409).json({ error: "This alignment belongs to another script or episode version." });
      return;
    }
    if (alignment.audio_sha256 !== audioHash || (narration.voice_track_sha256 && narration.voice_track_sha256 !== audioHash)) {
      res.status(409).json({ error: "The audio has changed since this alignment was generated." });
      return;
    }
    const expectedSegments = new Map<string, { start: number; end: number }>(
      (narration.segmentos ?? []).filter((segment: Record<string, unknown>) => segment.id && Number.isFinite(Number(segment.inicio_real)) && Number.isFinite(Number(segment.fim_real)))
        .map((segment: Record<string, unknown>) => [String(segment.id), { start: Number(segment.inicio_real), end: Number(segment.fim_real) }]),
    );
    const words = Array.isArray(alignment.words) ? alignment.words : [];
    if (!words.length) { res.status(400).json({ error: "The file has no word timestamps." }); return; }
    const invalidWord = words.find((word: Record<string, unknown>) => {
      const segment = expectedSegments.get(String(word.segment_id ?? ""));
      const start = Number(word.start), end = Number(word.end);
      return !segment || !Number.isFinite(start) || !Number.isFinite(end) || start < segment.start - 0.5 || end < start || end > segment.end + 0.6;
    });
    if (invalidWord) { res.status(400).json({ error: "Some words have timestamps outside the audio segments." }); return; }
    if (Array.isArray(alignment.empty_segments) && alignment.empty_segments.length) {
      res.status(400).json({ error: `There are unaligned segments: ${alignment.empty_segments.slice(0, 4).join(", ")}.` });
      return;
    }
    await writeJsonSecure(path.join(directory, "audio/word-timestamps.json"), alignment);
    const production = manifest as Record<string, any>;
    production.gates ??= {};
    production.gates.sync = false;
    production.gates.master = false;
    await writeJsonSecure(manifestPath, production);
    res.json({ imported: true, words: words.length, segments: expectedSegments.size, meanSimilarity: Number(alignment.mean_similarity ?? 0), syncApproved: false });
  } catch (error) {
    const status = statusOf(error);
    console.error("[alignment import]", error instanceof Error ? error.message : "unknown error");
    res.status(status).json({ error: status === 500 ? "Could not import the alignment." : (error as Error).message });
  }
});

checkpointsRouter.get("/episodes/:episodeId/subtitles", async (req, res) => {
  try {
    const { directory } = await episodePath(req.params.episodeId);
    const alignment = await fs.readFile(path.join(directory, "audio/word-timestamps.json"), "utf8").then(JSON.parse).catch(() => null);
    if (!alignment) { res.status(404).json({ error: "This episode has no alignment yet." }); return; }
    const cues = Array.isArray(alignment.legendas) ? alignment.legendas : [];
    if (!cues.length) { res.status(404).json({ error: "The captions have not been assembled yet." }); return; }
    res.setHeader("Cache-Control", "no-store");
    res.json({
      cues,
      meta: alignment.legendas_meta ?? {},
      words: Array.isArray(alignment.words) ? alignment.words.length : 0,
      meanSimilarity: Number(alignment.mean_similarity ?? 0),
    });
  } catch (error) {
    const status = statusOf(error);
    res.status(status).json({ error: status === 500 ? "Could not open the captions." : (error as Error).message });
  }
});

checkpointsRouter.post("/episodes/:episodeId/approve/preflight", async (req, res) => {
  const episodeId = req.params.episodeId;
  const allowed = ["roteiro_8_9_min", "fontes_checadas", "assets_completos"] as const;
  if (!safeEpisodeId(episodeId) || req.body?.confirmed !== true) {
    res.status(400).json({ error: "Confirm the initial checkpoints before continuing." });
    return;
  }
  try {
    const { workspace, directory } = await episodePath(episodeId);
    const productionPath = path.join(directory, "production.json");
    const production = JSON.parse(await fs.readFile(productionPath, "utf8"));
    const requested = allowed.filter((key) => req.body?.gates?.[key] === true);
    if (!requested.length) { res.status(400).json({ error: "Select at least one checkpoint." }); return; }

    const preflightWarnings: string[] = [];
    if (requested.includes("roteiro_8_9_min")) {
      if (!(await exists(path.join(directory, "narracao.json")))) {
        res.status(409).json({ error: "The narration is not ready yet. Generate and review TTS before confirming this checkpoint." });
        return;
      }
      const narration = JSON.parse(await fs.readFile(path.join(directory, "narracao.json"), "utf8"));
      const words = Number(narration.total_palavras ?? 0);
      const seconds = Number(narration.duracao_estimada_s ?? 0);
      if (words < 1150 || words > 1300 || seconds < 480 || seconds > 600) {
        preflightWarnings.push(`Duration for editorial review: ${words} words and ${Math.round(seconds / 60)} minutes. Timing is a warning, not a block; prioritize content, pacing and clarity.`);
      }
    }
    if (requested.includes("fontes_checadas") && !Array.isArray(production.creditos_adicionais) && !production.fontes_checadas && !Array.isArray(production.sources) && !production.fontes && !(await exists(path.join(workspace, "docs/roteiros", `${episodeId}.md`)))) {
      res.status(409).json({ error: "Register or check the sources and licenses before confirming this checkpoint." });
      return;
    }
    if (requested.includes("fontes_checadas")) {
      const audit = await auditEpisodeCredits(workspace, episodeId);
      const problems = [
        ...audit.missing.map((asset: string) => `image credits: ${asset}`),
        ...audit.incomplete.map((asset: string) => `incomplete attribution: ${asset}`),
        ...audit.unverifiedSources.map((source: string) => `unverified factual source: ${source}`),
        ...audit.blockedPlaceholder.map((asset: string) => `${asset} (placeholder/review-only)`),
      ];
      if (audit.pendingAssetClearance.length) {
        preflightWarnings.push(`Publication clearance still pending for: ${audit.pendingAssetClearance.join(", ")}. Factual/credit checks can be confirmed, but publishing remains blocked until that review.`);
      }
      if (problems.length) {
        res.status(409).json({ error: `Sources/credits pending. Items that need review: ${[...new Set(problems)].join(", ")}.` });
        return;
      }
    }
    if (requested.includes("assets_completos")) {
      const assetAudit = await auditEpisodeCredits(workspace, episodeId);
      if (assetAudit.blockedPlaceholder.length) {
        res.status(409).json({ error: `Publishable assets are missing from the plan: ${assetAudit.blockedPlaceholder.join(", ")}.` });
        return;
      }
      if (assetAudit.pendingAssetClearance.length) {
        preflightWarnings.push(`Usable rough cut assets with publication clearance pending: ${assetAudit.pendingAssetClearance.join(", ")}.`);
      }
      const assetsDir = path.join(directory, "assets");
      const assets = await fs.readdir(assetsDir, { withFileTypes: true }).catch(() => []);
      if (!assets.some((entry) => entry.isFile())) { res.status(409).json({ error: "No assets were found in this episode." }); return; }
      const planPath = path.join(directory, "episodio-roughcut.json");
      if (await exists(planPath)) {
        const plan = JSON.parse(await fs.readFile(planPath, "utf8"));
        const missing = [];
        for (const shot of plan.planos ?? []) {
          if (typeof shot.asset !== "string" || !(await exists(path.join(assetsDir, shot.asset)))) missing.push(shot.asset ?? "asset sem nome");
        }
        if (missing.length) { res.status(409).json({ error: `Assets used in the rough cut are missing: ${[...new Set(missing)].join(", ")}.` }); return; }
      }
    }
    production.gates = { ...(production.gates ?? {}) };
    for (const key of requested) production.gates[key] = true;
    production.fase = "checkpoints-iniciais-aprovados";
    if (preflightWarnings.length) production.preflight_warnings = preflightWarnings;
    await writeJsonSecure(productionPath, production);
    res.json({ approved: requested, gates: production.gates, phase: production.fase, warnings: preflightWarnings });
  } catch (error) {
    const status = statusOf(error);
    res.status(status).json({ error: status === 500 ? "Could not register the initial checkpoints." : (error as Error).message });
  }
});

checkpointsRouter.post("/episodes/:episodeId/captions/build", async (req, res) => {
  try {
    const slug = req.params.episodeId;
    const { workspace, directory } = await episodePath(slug);
    const production = JSON.parse(await fs.readFile(path.join(directory, "production.json"), "utf8"));
    if (production.gates?.sync) {
      res.status(409).json({ error: "Synchronization has already been approved. Reopen the checkpoint before changing the captions." });
      return;
    }
    const alignmentPath = path.join(directory, "audio/word-timestamps.json");
    const narration = JSON.parse(await fs.readFile(path.join(directory, "narracao.json"), "utf8"));
    const alignment = JSON.parse(await fs.readFile(alignmentPath, "utf8"));
    const audioHash = await sha256File(path.join(directory, narration.voice_track_audio ?? "audio/narracao.wav"));
    if (alignment.audio_sha256 !== audioHash || alignment.source_sha256 !== production.script_sha256 || !Array.isArray(alignment.words) || !alignment.words.length) {
      res.status(409).json({ error: "Alignment is missing or out of date. Import the correct timestamps first." });
      return;
    }
    const script = path.join(workspace, "scripts/build_subtitles.py");
    if (!(await exists(script))) { res.status(501).json({ error: "The caption builder is not installed in this workspace." }); return; }
    const localPython = path.join(workspace, ".venv/bin/python");
    const python = process.env.LANTERNIST_PYTHON || await fs.access(localPython).then(() => localPython, () => "python3");
    await execFileAsync(python, [script, "--episode", slug], { cwd: workspace, timeout: 120_000, maxBuffer: 2 * 1024 * 1024 });
    const updated = JSON.parse(await fs.readFile(alignmentPath, "utf8"));
    res.json({ built: true, cues: updated.legendas?.length ?? 0, issues: updated.legendas_meta?.issues ?? [], lastCueEnd: updated.legendas_meta?.last_cue_end ?? null });
  } catch (error) {
    const status = statusOf(error);
    console.error("[caption build]", error instanceof Error ? error.message : "unknown error");
    res.status(status).json({ error: status === 500 ? "Could not assemble the captions." : (error as Error).message });
  }
});

checkpointsRouter.post("/episodes/:episodeId/approve/tts", async (req, res) => {
  try {
    if (req.body?.confirmed !== true) { res.status(400).json({ error: "Confirm that you listened to the full track before approving." }); return; }
    const { directory } = await episodePath(req.params.episodeId);
    const productionPath = path.join(directory, "production.json");
    const narrationPath = path.join(directory, "narracao.json");
    const production = JSON.parse(await fs.readFile(productionPath, "utf8"));
    const narration = JSON.parse(await fs.readFile(narrationPath, "utf8"));
    const audioPath = path.join(directory, narration.voice_track_audio ?? "audio/narracao.wav");
    const stat = await fs.stat(audioPath);
    if (narration.source_sha256 !== production.script_sha256) throw new Error("The narration belongs to an older version of the script.");
    if (!narration.voice_track_sha256 || narration.voice_track_sha256 !== await sha256File(audioPath) || String(narration.voice_track_size) !== String(stat.size)) throw new Error("The voice track has changed or has not been assembled yet.");
    if (!Array.isArray(narration.segmentos) || narration.segmentos.some((segment: Record<string, unknown>) => !segment.audio || !Number.isFinite(Number(segment.duracao_real ?? segment.duracao)))) throw new Error("Real audio segments are still missing.");
    narration.tts_lock = true;
    production.gates = { ...(production.gates ?? {}), tts: true, sync: false, master: false };
    production.fase = "tts-aprovado";
    await writeJsonSecure(narrationPath, narration);
    await writeJsonSecure(productionPath, production);
    res.json({ approved: true });
  } catch (error) {
    res.status(409).json({ error: error instanceof Error ? error.message : "Could not approve the narration." });
  }
});

checkpointsRouter.post("/episodes/:episodeId/approve/:gate", async (req, res) => {
  const { episodeId, gate } = req.params;
  if (!safeEpisodeId(episodeId) || !["roughcut", "sync", "master"].includes(gate)) {
    res.status(400).json({ error: "Invalid approval checkpoint." });
    return;
  }
  if (req.body?.confirmed !== true) {
    res.status(400).json({ error: "Explicitly confirm that you reviewed this checkpoint." });
    return;
  }
  try {
    const { workspace, directory } = await episodePath(episodeId);
    const productionPath = path.join(directory, "production.json");
    const production = JSON.parse(await fs.readFile(productionPath, "utf8"));
    const gates = production.gates ?? {};
    if (gate === "master" && gates.master === true) {
      res.json({ approved: true, episodeId, gate, phase: production.fase, alreadyApproved: true });
      return;
    }
    if (gate === "roughcut") {
      const candidates = [
        {
          video: path.join(workspace, "video/out/tts-review", `${episodeId}-roughcut-com-voz.mp4`),
          plan: path.join(directory, "episodio-roughcut-tts-review.json"),
          review: true,
        },
        {
          video: path.join(workspace, "video/out", `${episodeId}-roughcut-sem-tts.mp4`),
          plan: path.join(directory, "episodio-roughcut.json"),
          review: false,
        },
      ] as const;
      let selected: { video: string; plan: string; review: boolean; size: number } | null = null;
      for (const candidate of candidates) {
        const stat = await fs.stat(candidate.video).catch(() => null);
        if (!stat?.isFile() || stat.size === 0 || !(await exists(candidate.plan))) continue;
        if (candidate.review) {
          const reviewPlan = await readJson<Record<string, any>>(candidate.plan, {});
          if (reviewPlan.review_only !== true || reviewPlan.review_source_script_sha256 !== production.script_sha256) continue;
        }
        selected = { ...candidate, size: stat.size };
        break;
      }
      if (!selected) {
        res.status(409).json({ error: "The rough cut has not been rendered yet." });
        return;
      }
      const probe = await execFileAsync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "json", selected.video], { timeout: 30_000, maxBuffer: 1024 * 1024 });
      const info = JSON.parse(probe.stdout);
      const plan = await readJson<Record<string, any>>(selected.plan, {});
      const expectedDuration = (plan.planos ?? []).reduce((sum: number, shot: Record<string, unknown>) => sum + Number(shot.duracao ?? 0), 0);
      const actualDuration = Number(info.format?.duration ?? 0);
      if (expectedDuration > 0 && Math.abs(expectedDuration - actualDuration) > 1) {
        const label = selected.review ? "review cut" : "roughcut";
        res.status(409).json({ error: `The ${label} duration (${actualDuration.toFixed(1)}s) differs from the plan (${expectedDuration.toFixed(1)}s).` });
        return;
      }
      gates.roughcut = true;
      gates.master = false;
      production.fase = "roughcut-aprovado";
    } else if (gate === "sync") {
      const narration = JSON.parse(await fs.readFile(path.join(directory, "narracao.json"), "utf8"));
      const alignment = JSON.parse(await fs.readFile(path.join(directory, "audio/word-timestamps.json"), "utf8"));
      const audioHash = await sha256File(path.join(directory, narration.voice_track_audio ?? "audio/narracao.wav"));
      if (!gates.tts || !narration.tts_lock) {
        res.status(409).json({ error: "TTS approval is required before synchronization." });
        return;
      }
      if (alignment.audio_sha256 !== audioHash || alignment.source_sha256 !== production.script_sha256 || !Array.isArray(alignment.words) || !alignment.words.length || (alignment.empty_segments?.length ?? 0) > 0) {
        res.status(409).json({ error: "The alignment is missing, incomplete or out of date." });
        return;
      }
      gates.sync = true;
      gates.master = false;
      production.fase = "sincronizacao-aprovada";
    } else {
      const required = ["roteiro_8_9_min", "fontes_checadas", "assets_completos", "roughcut", "tts", "sync"];
      const missing = required.filter((key) => !gates[key]);
      if (missing.length) { res.status(409).json({ error: `Previous checkpoint pending: ${missing.join(", ")}.` }); return; }
      const masterPath = path.join(workspace, "video/out", `${episodeId}-master.mp4`);
      const masterStat = await fs.stat(masterPath).catch(() => null);
      if (!masterStat?.isFile() || masterStat.size === 0) { res.status(409).json({ error: "The master file does not exist or is empty." }); return; }
      if (typeof production.master?.sha256 === "string" && production.master.sha256 !== await sha256File(masterPath)) {
        res.status(409).json({ error: "The master file has changed since the render record. Generate a new master before approving." });
        return;
      }
      const plan = JSON.parse(await fs.readFile(path.join(directory, "episodio-master.json"), "utf8"));
      const probe = await execFileAsync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height", "-of", "json", masterPath], { timeout: 30_000, maxBuffer: 1024 * 1024 });
      const info = JSON.parse(probe.stdout);
      const video = info.streams?.find((stream: Record<string, unknown>) => stream.codec_type === "video");
      const hasAudio = info.streams?.some((stream: Record<string, unknown>) => stream.codec_type === "audio");
      const format = plan.formato ?? production.formato_master ?? {};
      const expectedWidth = Number(format.largura ?? 1280), expectedHeight = Number(format.altura ?? 720);
      if (!video || Number(video.width) !== expectedWidth || Number(video.height) !== expectedHeight || !hasAudio) {
        res.status(409).json({ error: `Invalid master: expected ${expectedWidth}×${expectedHeight} and an audio track.` });
        return;
      }
      const expectedDuration = (plan.planos ?? []).reduce((sum: number, shot: Record<string, unknown>) => sum + Number(shot.duracao ?? 0), 0);
      const actualDuration = Number(info.format?.duration ?? 0);
      if (expectedDuration > 0 && Math.abs(expectedDuration - actualDuration) > 1) {
        res.status(409).json({ error: `The master duration (${actualDuration.toFixed(1)}s) differs from the plan (${expectedDuration.toFixed(1)}s).` });
        return;
      }
      gates.master = true;
      production.fase = "master-aprovado";
      production.master_aprovado_em = new Date().toISOString();
    }
    production.gates = gates;
    await writeJsonSecure(productionPath, production);
    res.json({ approved: true, episodeId, gate, phase: production.fase });
  } catch (error) {
    const status = statusOf(error);
    console.error(`[approval ${gate}]`, error instanceof Error ? error.message : "unknown error");
    res.status(status).json({ error: status === 500 ? "Could not validate/approve the checkpoint." : (error as Error).message });
  }
});
