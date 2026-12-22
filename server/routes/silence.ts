import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Router } from "express";
import { configuredWorkspace, groqConfig, whisperxConfig, type GroqConfig, type WhisperxConfig } from "../storage/settings.js";
import { transcribeWithGroq, transcribeWithWhisperx, type WhisperxWord } from "../services/whisperx.js";

const execFileAsync = promisify(execFile);
export const silenceRouter = Router();

async function jobDir(id: string) {
  const workspace = await configuredWorkspace();
  if (!workspace) throw Object.assign(new Error("Configure a workspace first."), { status: 409 });
  const dir = path.join(workspace, ".lanternist", "silence", id);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  return { workspace, dir };
}

silenceRouter.post("/silence/import", async (req, res) => {
  try {
    const encoded = typeof req.body?.contentBase64 === "string" ? req.body.contentBase64 : "";
    if (!encoded) { res.status(400).json({ error: "Select an .otio file." }); return; }
    const id = crypto.randomUUID(); const { workspace, dir } = await jobDir(id);
    const input = path.join(dir, "input.otio"); await fs.writeFile(input, Buffer.from(encoded, "base64"), { mode: 0o600 });
    const helper = path.join(workspace, "scripts/otio_silence.py");
    const python = path.join("/mnt/devhd/decut-v2", ".venv/bin/python");
    const result = await execFileAsync(python, [helper, "inspect", input], { cwd: workspace, maxBuffer: 10 * 1024 * 1024 });
    res.json({ id, timeline: JSON.parse(result.stdout) });
  } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : "Could not open the timeline." }); }
});

silenceRouter.post("/silence/apply", async (req, res) => {
  try {
    const id = String(req.body?.id ?? ""); const cuts = Array.isArray(req.body?.cuts) ? req.body.cuts : [];
    if (!/^[a-f0-9-]{36}$/.test(id) || !cuts.length) { res.status(400).json({ error: "Provide the timeline and at least one cut." }); return; }
    const { workspace, dir } = await jobDir(id); const helper = path.join(workspace, "scripts/otio_silence.py"); const python = path.join("/mnt/devhd/decut-v2", ".venv/bin/python");
    await fs.writeFile(path.join(dir, "cuts.json"), JSON.stringify(cuts), { mode: 0o600 });
    const output = path.join(dir, "silence-removed.otio");
    const args = [helper, "apply", path.join(dir, "input.otio"), "--output", output, "--cuts", path.join(dir, "cuts.json")];
    if (req.body?.preserveGaps) args.push("--preserve-gaps");
    const result = await execFileAsync(python, args, { cwd: workspace, maxBuffer: 10 * 1024 * 1024 });
    res.json({ id, output: `/api/workspace/silence/${id}/download`, summary: JSON.parse(result.stdout) });
  } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : "Could not apply the cuts." }); }
});

silenceRouter.post("/silence/:id/analyze", async (req, res) => {
  try {
    const { workspace, dir } = await jobDir(req.params.id);
    const helper = path.join(workspace, "scripts/otio_silence.py"); const python = path.join("/mnt/devhd/decut-v2", ".venv/bin/python");
    const inspected = await execFileAsync(python, [helper, "inspect", path.join(dir, "input.otio")], { cwd: workspace, maxBuffer: 10 * 1024 * 1024 });
    const timeline = JSON.parse(inspected.stdout);
    const trackIndex = Math.max(0, Number(req.body?.trackIndex ?? 0));
    const selectedTrack = timeline.tracks?.[trackIndex];
    // Keep gaps in the temporary analysis audio. The old implementation
    // concatenated only media clips, then applied those compacted timestamps
    // to the original timeline. With an OTIO track containing gaps, every cut
    // after the first gap landed at the wrong video position.
    const segments = (selectedTrack?.clips ?? []).filter((segment: Record<string, unknown>) => Number(segment.duration ?? 0) > 0);
    const mediaSegments = segments.filter((segment: Record<string, unknown>) => typeof segment.media_path === "string");
    if (!mediaSegments.length) { res.status(409).json({ error: "No audio was found on this track. Select the voice track and try again." }); return; }
    const wav = path.join(dir, "reference.mp3");
    const ffmpegArgs = ["-y", "-hide_banner", "-loglevel", "error"];
    const filters: string[] = [];
    const labels: string[] = [];
    segments.forEach((segment: Record<string, unknown>, index: number) => {
      const duration = Number(segment.duration ?? 0);
      if (typeof segment.media_path === "string") {
        ffmpegArgs.push("-ss", String(Number(segment.source_start ?? 0)), "-t", String(Number(segment.source_duration ?? duration)), "-i", segment.media_path);
        filters.push(`[${index}:a:0]aresample=16000,pan=mono|c0=c0[a${index}]`);
      } else {
        // Gaps are silent timeline time, not missing input. Supplying them to
        // concat keeps WhisperX timestamps in the same coordinate system as
        // the video and every other track.
        ffmpegArgs.push("-f", "lavfi", "-t", String(duration), "-i", "anullsrc=r=16000:cl=mono");
        filters.push(`[${index}:a:0]aresample=16000[a${index}]`);
      }
      labels.push(`[a${index}]`);
    });
    filters.push(`${labels.join("")}concat=n=${segments.length}:v=0:a=1[out]`);
    const filter = filters.join(";");
    ffmpegArgs.push("-filter_complex", filter, "-map", "[out]", "-ac", "1", "-ar", "16000", "-codec:a", "libmp3lame", "-b:a", "48k", wav);
    await execFileAsync("ffmpeg", ffmpegArgs, { timeout: 300_000 });
    const engine = req.body?.engine === "whisperx" ? "whisperx" : "groq";
    const config = engine === "groq" ? await groqConfig() : await whisperxConfig();
    if (!config) {
      res.status(409).json({
        error: engine === "groq"
          ? "Configure the Groq key in Preferences before analyzing the audio."
          : "Configure WhisperX in Preferences before analyzing the audio.",
      });
      return;
    }
    const transcription = engine === "groq"
      ? await transcribeWithGroq({ config: config as GroqConfig, audioPath: wav, language: "pt" })
      : await transcribeWithWhisperx({ config: config as WhisperxConfig, audioPath: wav, language: "pt" });
    const sorted = (transcription.words as WhisperxWord[]).sort((a, b) => a.start - b.start);
    const minimum = Math.max(0.25, Number(req.body?.minimum ?? 0.6));
    const padding = Math.max(0, Number(req.body?.padding ?? 0.12));
    const rate = Math.max(1, Number(selectedTrack?.rate ?? timeline.rate ?? 30));
    const frame = 1 / rate;
    const inwardStart = (value: number) => Math.ceil(value * rate - 1e-7) / rate;
    const inwardEnd = (value: number) => Math.floor(value * rate + 1e-7) / rate;
    const cuts: number[][] = [];
    const trackDuration = Number(selectedTrack?.duration ?? 0);
    const addCut = (rawStart: number, rawEnd: number) => {
      const start = inwardStart(Math.max(0, rawStart));
      const end = inwardEnd(Math.min(trackDuration, rawEnd));
      if (end - start >= Math.max(frame, minimum - 1e-9)) cuts.push([Number(start.toFixed(6)), Number(end.toFixed(6))]);
    };
    if (sorted.length && sorted[0].start - padding >= minimum) addCut(0, sorted[0].start - padding);
    for (let index = 0; index < sorted.length - 1; index += 1) {
      const start = sorted[index].end + padding; const end = sorted[index + 1].start - padding;
      if (end - start >= minimum) addCut(start, end);
    }
    if (sorted.length && trackDuration - sorted[sorted.length - 1].end - padding >= minimum) addCut(sorted[sorted.length - 1].end + padding, trackDuration);
    await fs.writeFile(path.join(dir, "whisper-words.json"), JSON.stringify(sorted, null, 2));
    await fs.writeFile(path.join(dir, "cuts.json"), JSON.stringify(cuts));
    res.json({ cuts, words: sorted.length, minimum, padding });
  } catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : "Could not analyze the audio with WhisperX." }); }
});

silenceRouter.get("/silence/:id/download", async (req, res) => {
  try {
    const { dir } = await jobDir(req.params.id); const output = path.join(dir, "silence-removed.otio");
    const stat = await fs.stat(output).catch(() => null);
    if (!stat?.isFile() || stat.size === 0) { res.status(404).json({ error: "The edited copy has not been generated yet." }); return; }
    const bytes = await fs.readFile(output);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Length", String(bytes.length));
    res.setHeader("Content-Disposition", 'attachment; filename="silence-removed.otio"');
    res.send(bytes);
  }
  catch (error) { res.status(404).json({ error: error instanceof Error ? error.message : "Timeline not found." }); }
});
