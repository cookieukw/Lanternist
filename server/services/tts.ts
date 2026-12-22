import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { defaultPython, pythonPath } from "../config.js";
import { readJson, writeJsonSecure } from "../lib/fs.js";
import { readSecrets } from "../storage/settings.js";

const execFileAsync = promisify(execFile);

export async function geminiApiKey() {
  const secrets = await readSecrets();
  return String(secrets.gemini?.api_key ?? process.env.GEMINI_API_KEY ?? "");
}

async function runPython(workspace: string, code: string, args: string[]) {
  const result = await execFileAsync(defaultPython, ["-c", code, ...args], {
    cwd: workspace,
    timeout: 120_000,
    maxBuffer: 2 * 1024 * 1024,
    env: { ...process.env, PYTHONPATH: pythonPath },
  });
  return JSON.parse(result.stdout.trim().split("\n").pop() ?? "{}");
}

const submitCode = "import json,sys; from lanternist.modules.production.gemini_tts import submit_episode_tts; print(json.dumps(submit_episode_tts(sys.argv[1],sys.argv[2],sys.argv[3]),ensure_ascii=False))";
const pollCode = "import json,sys; from lanternist.modules.production.gemini_tts import poll_episode_tts,build_episode_voice_track; r=poll_episode_tts(sys.argv[1],sys.argv[2],sys.argv[3]); r.update({'voice_track':build_episode_voice_track(sys.argv[1],sys.argv[2])} if r.get('pending_segments',1)==0 and r.get('ready_segments',0)>0 else {}); print(json.dumps(r,ensure_ascii=False))";

export async function submitEpisodeTts(workspace: string, episodeId: string, apiKey: string) {
  return runPython(workspace, submitCode, [workspace, episodeId, apiKey]);
}

export async function pollEpisodeTts(workspace: string, episodeId: string, apiKey: string) {
  return runPython(workspace, pollCode, [workspace, episodeId, apiKey]);
}

export async function discardEpisodeTts(directory: string) {
  await fs.rm(path.join(directory, "audio/tts"), { recursive: true, force: true });
  await fs.rm(path.join(directory, "audio/narracao.wav"), { force: true });

  const productionPath = path.join(directory, "production.json");
  const production = await readJson<Record<string, unknown>>(productionPath, {});
  production.gates = { ...((production.gates as Record<string, boolean>) ?? {}), tts: false, sync: false, master: false };
  production.fase = "tts-descartado";
  await writeJsonSecure(productionPath, production);

  const narrationPath = path.join(directory, "narracao.json");
  const narration = await readJson<Record<string, unknown>>(narrationPath, {});
  narration.tts_lock = false;
  narration.voice_track_sha256 = null;
  narration.voice_track_size = null;
  narration.voice_track_mtime_ns = null;
  for (const segment of (narration.segmentos as Array<Record<string, unknown>>) ?? []) {
    delete segment.audio;
    delete segment.duracao_real;
  }
  await writeJsonSecure(narrationPath, narration);
}

export function isBatchAlreadyRunning(error: unknown) {
  return error instanceof Error && error.message.includes("Já existe um lote Gemini em andamento");
}
