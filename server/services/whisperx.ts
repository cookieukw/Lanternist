import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { GroqConfig, WhisperxConfig } from "../storage/settings.js";

export type WhisperxWord = { word: string; start: number; end: number; probability?: number };

export type NarrationSegment = { id: string; start: number; end: number; text: string };

export type AlignmentReport = {
  segment_id: string;
  start: number;
  end: number;
  expected_words: number;
  recognized_words: number;
  similarity: number;
  recognized_text: string;
};

const successStates = ["concluido", "concluído", "done", "completed", "finished", "success", "sucesso", "pronto", "finalizado"];
const failureStates = ["erro", "error", "failed", "falhou", "cancelado", "cancelled", "canceled", "interrompido"];
const GROQ_REQUESTS_PER_MINUTE = 20;
const GROQ_WINDOW_MS = 60_000;
const GROQ_MAX_UPLOAD_BYTES = 24 * 1024 * 1024;
const groqRequestTimes: number[] = [];
let groqRateQueue: Promise<void> = Promise.resolve();
const execFileAsync = promisify(execFile);

function headers(config: WhisperxConfig) {
  const result: Record<string, string> = { Accept: "application/json" };
  if (config.apiKey) result["X-API-Key"] = config.apiKey;
  return result;
}

function number(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function firstNumber(source: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = number(source[key]);
    if (value !== null) return value;
  }
  return null;
}

async function responseJson(response: Response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) as Record<string, unknown> : {};
  } catch {
    return { detail: response.status === 502
      ? "The remote WhisperX server is unavailable (Cloudflare 502). Try again when the GPU/API is back."
      : `The API responded in an unexpected format (${response.status}).` };
  }
}

function errorMessage(status: number, data: Record<string, unknown>) {
  const detail = data.detail ?? data.erro ?? data.error ?? data.message ?? data.mensagem;
  if (typeof detail === "string" && detail.trim()) return detail.trim();
  if (status === 401 || status === 403) return "The WhisperX API key was rejected.";
  if (status === 404) return "The WhisperX endpoint does not exist or the job was not found.";
  if (status === 503) return "WhisperX is unavailable: the GPU is busy.";
  if (status === 502) return "The remote WhisperX server is unavailable (Cloudflare 502). Try again in a few minutes.";
  return `WhisperX responded with error ${status}.`;
}

function groqHeaders(config: GroqConfig) {
  return {
    Accept: "application/json",
    Authorization: `Bearer ${config.apiKey}`,
  };
}

function groqErrorMessage(status: number, data: Record<string, unknown>) {
  const error = data.error;
  const nested = error && typeof error === "object" ? error as Record<string, unknown> : {};
  const detail = nested.message ?? data.detail ?? data.message ?? data.error;
  if (typeof detail === "string" && detail.trim()) return detail.trim();
  if (status === 401 || status === 403) return "The Groq API key was rejected.";
  if (status === 429) return "Groq reached its usage limit. Try again later.";
  return `Groq responded with error ${status}.`;
}

async function waitWithCancellation(milliseconds: number, isCancelled?: () => boolean) {
  let remaining = milliseconds;
  while (remaining > 0) {
    if (isCancelled?.()) throw Object.assign(new Error("Alignment cancelled."), { cancelled: true });
    const delay = Math.min(remaining, 1_000);
    await new Promise((resolve) => setTimeout(resolve, delay));
    remaining -= delay;
  }
}

async function waitForGroqSlot(isCancelled?: () => boolean, onProgress?: (message: string) => void) {
  const acquire = groqRateQueue.then(async () => {
    for (;;) {
      if (isCancelled?.()) throw Object.assign(new Error("Alignment cancelled."), { cancelled: true });
      const now = Date.now();
      while (groqRequestTimes.length && groqRequestTimes[0] <= now - GROQ_WINDOW_MS) groqRequestTimes.shift();
      if (groqRequestTimes.length < GROQ_REQUESTS_PER_MINUTE) {
        groqRequestTimes.push(now);
        return;
      }
      const wait = groqRequestTimes[0] + GROQ_WINDOW_MS - now;
      onProgress?.(`Groq limit reached; waiting ${Math.ceil(wait / 1_000)}s to respect 20 requests/minute…`);
      await waitWithCancellation(wait, isCancelled);
    }
  });
  groqRateQueue = acquire.catch(() => undefined);
  await acquire;
}

async function prepareGroqUpload(audioPath: string, onProgress?: (message: string) => void) {
  const stat = await fs.stat(audioPath);
  if (stat.size <= GROQ_MAX_UPLOAD_BYTES) {
    return { path: audioPath, temporary: false };
  }

  const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "lanternist-groq-"));
  const compressedPath = path.join(temporaryDirectory, "narracao.mp3");
  try {
    onProgress?.(`Audio above 24 MiB; compressing a copy for Groq…`);
    await execFileAsync("ffmpeg", [
      "-y", "-hide_banner", "-loglevel", "error",
      "-i", audioPath,
      "-ac", "1", "-ar", "16000",
      "-c:a", "libmp3lame", "-b:a", "64k",
      compressedPath,
    ], { timeout: 300_000, maxBuffer: 2 * 1024 * 1024 });
    const compressed = await fs.stat(compressedPath);
    if (compressed.size > GROQ_MAX_UPLOAD_BYTES) {
      throw new Error("The narration is still larger than the Groq upload limit after compression.");
    }
    return { path: compressedPath, temporary: true };
  } catch (error) {
    await fs.rm(temporaryDirectory, { recursive: true, force: true });
    throw error;
  }
}

export async function whisperxStatus(config: WhisperxConfig) {
  const response = await fetch(`${config.endpoint}/status`, {
    headers: headers(config),
    signal: AbortSignal.timeout(15_000),
  });
  const data = await responseJson(response).catch(() => ({}));
  if (response.status === 503) return { available: false, busy: true, detail: errorMessage(503, data), raw: data };
  if (!response.ok) throw new Error(errorMessage(response.status, data));
  return { available: true, busy: false, detail: "WhisperX available.", raw: data };
}

export async function groqStatus(config: GroqConfig) {
  await waitForGroqSlot();
  const response = await fetch(`${config.endpoint}/models`, {
    headers: groqHeaders(config),
    signal: AbortSignal.timeout(15_000),
  });
  const data = await responseJson(response).catch(() => ({}));
  if (!response.ok) throw new Error(groqErrorMessage(response.status, data));
  return { available: true, busy: false, detail: `Groq available · ${config.model}.`, raw: data };
}

function flattenWords(value: unknown, out: WhisperxWord[], depth = 0) {
  if (depth > 8 || value === null || value === undefined) return;
  if (Array.isArray(value)) {
    for (const item of value) flattenWords(item, out, depth + 1);
    return;
  }
  if (typeof value !== "object") return;
  const item = value as Record<string, unknown>;
  const nestedWords = Array.isArray(item.words) || Array.isArray(item.palavras);
  const text = item.word ?? item.palavra ?? item.token ?? (nestedWords ? undefined : item.text);
  const start = firstNumber(item, ["start", "inicio", "início", "start_time", "inicio_segundos"]);
  const end = firstNumber(item, ["end", "fim", "end_time", "fim_segundos"]);
  if (typeof text === "string" && text.trim() && start !== null && end !== null) {
    const probability = firstNumber(item, ["probability", "score", "confianca", "confiança", "confidence"]);
    out.push({
      word: text.trim(),
      start: Math.max(0, Math.min(start, end)),
      end: Math.max(start, end),
      probability: probability === null ? undefined : Math.max(0, Math.min(1, probability)),
    });
    return;
  }
  for (const key of ["words", "palavras", "word_segments", "segments", "segmentos", "resultado", "result", "data", "items", "transcricao", "transcrição"]) {
    if (key in item) flattenWords(item[key], out, depth + 1);
  }
}

export function extractWords(payload: unknown): WhisperxWord[] {
  const words: WhisperxWord[] = [];
  flattenWords(payload, words);
  return words.filter((word) => word.word && Number.isFinite(word.start) && Number.isFinite(word.end));
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isFlagged(data: Record<string, unknown>, key: string) {
  return data[key] === true || data[key] === "true";
}

export async function transcribeWithWhisperx({ config, audioPath, language = "pt", onProgress, isCancelled }: {
  config: WhisperxConfig;
  audioPath: string;
  language?: string;
  onProgress?: (message: string) => void;
  isCancelled?: () => boolean;
}) {
  const notify = (message: string) => onProgress?.(message);
  const buffer = await fs.readFile(audioPath);
  const form = new FormData();
  const mime = audioPath.toLowerCase().endsWith(".mp3") ? "audio/mpeg" : "audio/wav";
  form.append("arquivo", new Blob([new Uint8Array(buffer)], { type: mime }), path.basename(audioPath));
  form.append("idioma", language);
  notify("Sending narration to WhisperX…");
  const upload = await fetch(`${config.endpoint}/jobs`, {
    method: "POST",
    headers: headers(config),
    body: form,
    signal: AbortSignal.timeout(30 * 60_000),
  });
  const uploaded = await responseJson(upload);
  if (!upload.ok) throw new Error(errorMessage(upload.status, uploaded));
  const nested = uploaded.job && typeof uploaded.job === "object" ? uploaded.job as Record<string, unknown> : {};
  const rawId = uploaded.id ?? uploaded.job_id ?? uploaded.jobId ?? nested.id ?? nested.job_id;
  if (rawId === undefined || rawId === null || String(rawId).trim() === "") {
    throw new Error("WhisperX accepted the file but did not return the job identifier.");
  }
  const jobId = String(rawId);

  let lastMessage = "";
  for (;;) {
    if (isCancelled?.()) throw Object.assign(new Error("Alignment cancelled."), { cancelled: true });
    const response = await fetch(`${config.endpoint}/jobs/${encodeURIComponent(jobId)}`, {
      headers: headers(config),
      signal: AbortSignal.timeout(30_000),
    });
    const data = await responseJson(response);
    if (!response.ok) throw new Error(errorMessage(response.status, data));
    const state = String(data.status ?? data.estado ?? data.state ?? "").trim().toLowerCase();
    const progress = firstNumber(data, ["progresso", "progress", "percentual", "percentage"]);
    const stage = String(data.etapa ?? data.stage ?? data.message ?? data.mensagem ?? "").trim();
    const queue = firstNumber(data, ["posicao", "posição", "queue_position", "position"]);
    const message = [
      progress === null ? "" : `${Math.round(progress)}%`,
      stage,
      queue !== null && queue > 0 ? `fila ${queue}` : "",
    ].filter(Boolean).join(" · ");
    if (message && message !== lastMessage) {
      lastMessage = message;
      notify(message);
    }
    if (failureStates.includes(state) || isFlagged(data, "erro") || isFlagged(data, "error")) {
      const detail = data.detail ?? data.erro ?? data.error ?? data.message ?? data.mensagem;
      throw new Error(typeof detail === "string" && detail.trim() ? detail.trim() : `O WhisperX falhou (${state || "sem estado"}).`);
    }
    const done = successStates.includes(state) || isFlagged(data, "concluido") || isFlagged(data, "concluído") || isFlagged(data, "done");
    if (done) break;
    await sleep(3_000);
  }

  notify("Lendo os timestamps de palavras…");
  let lastError = "";
  for (const format of ["palavras", "json"]) {
    const response = await fetch(`${config.endpoint}/jobs/${encodeURIComponent(jobId)}/resultado?formato=${format}`, {
      headers: headers(config),
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      lastError = errorMessage(response.status, await responseJson(response).catch(() => ({})));
      continue;
    }
    const text = await response.text();
    try {
      const payload = JSON.parse(text) as unknown;
      const words = extractWords(payload);
      if (words.length) return { words, jobId };
      lastError = "The result contains no word timestamps.";
    } catch {
      lastError = "The result is not JSON with words.";
    }
  }
  throw new Error(lastError || "WhisperX did not return aligned words.");
}

export async function transcribeWithGroq({ config, audioPath, language = "pt", onProgress, isCancelled }: {
  config: GroqConfig;
  audioPath: string;
  language?: string;
  onProgress?: (message: string) => void;
  isCancelled?: () => boolean;
}) {
  if (isCancelled?.()) throw Object.assign(new Error("Alignment cancelled."), { cancelled: true });
  const notify = (message: string) => onProgress?.(message);
  const prepared = await prepareGroqUpload(audioPath, notify);
  try {
    const buffer = await fs.readFile(prepared.path);
    const form = new FormData();
    const mime = prepared.path.toLowerCase().endsWith(".mp3") ? "audio/mpeg" : "audio/wav";
    form.append("file", new Blob([new Uint8Array(buffer)], { type: mime }), path.basename(prepared.path));
    form.append("model", config.model);
    form.append("language", language);
    form.append("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "word");
    form.append("temperature", "0");
    notify(`Sending narration to Groq (${config.model})…`);
    await waitForGroqSlot(isCancelled, notify);
    const response = await fetch(`${config.endpoint}/audio/transcriptions`, {
      method: "POST",
      headers: groqHeaders(config),
      body: form,
      signal: AbortSignal.timeout(30 * 60_000),
    });
    const data = await responseJson(response);
    if (!response.ok) throw new Error(groqErrorMessage(response.status, data));
    const words = extractWords(data);
    if (!words.length) throw new Error("Groq responded but did not return word timestamps.");
    if (isCancelled?.()) throw Object.assign(new Error("Alignment cancelled."), { cancelled: true });
    notify(`${words.length} words received from Groq.`);
    return { words, model: config.model };
  } finally {
    if (prepared.temporary) {
      await fs.rm(path.dirname(prepared.path), { recursive: true, force: true });
    }
  }
}

function tokens(text: string) {
  return text.toLocaleLowerCase("pt-BR").match(/[\p{L}\p{N}]+/gu) ?? [];
}

function editSimilarity(a: string[], b: string[]) {
  if (!a.length && !b.length) return 1;
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = previous[j];
      previous[j] = Math.min(
        previous[j] + 1,
        previous[j - 1] + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return 1 - previous[b.length] / Math.max(a.length, b.length, 1);
}

export function buildAlignmentArtifact({ episode, narration, words, audioHash, model = "whisperx-api", engine = "whisperx" }: {
  episode: string;
  narration: { source_sha256?: string; segmentos?: Array<Record<string, unknown>> };
  words: WhisperxWord[];
  audioHash: string;
  model?: string;
  engine?: string;
}) {
  const segments: NarrationSegment[] = (narration.segmentos ?? [])
    .filter((segment) => segment.id && Number.isFinite(Number(segment.inicio_real)) && Number.isFinite(Number(segment.fim_real)))
    .map((segment) => ({
      id: String(segment.id),
      start: Number(segment.inicio_real),
      end: Number(segment.fim_real),
      text: String(segment.texto ?? ""),
    }))
    .sort((a, b) => a.start - b.start);
  if (!segments.length) throw new Error("The narration has no segments with valid timings.");

  const assigned = new Map<string, WhisperxWord[]>(segments.map((segment) => [segment.id, []]));
  const warnings: string[] = [];
  const wordsOut: Array<WhisperxWord & { segment_id: string }> = [];
  for (const word of words) {
    const midpoint = (word.start + word.end) / 2;
    let best = segments[0];
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const segment of segments) {
      if (midpoint >= segment.start - 0.15 && midpoint <= segment.end + 0.15) { best = segment; bestDistance = 0; break; }
      const distance = midpoint < segment.start ? segment.start - midpoint : midpoint - segment.end;
      if (distance < bestDistance) { best = segment; bestDistance = distance; }
    }
    if (bestDistance > 2.5) {
      warnings.push(`"${word.word}" at ${word.start.toFixed(2)}s fell outside all segments.`);
      continue;
    }
    if (word.start < best.start - 0.5 || word.end > best.end + 0.75) {
      warnings.push(`"${word.word}" cruza o limite do segmento ${best.id}.`);
    }
    assigned.get(best.id)?.push(word);
    wordsOut.push({ ...word, segment_id: best.id });
  }

  const reports: AlignmentReport[] = [];
  const emptySegments: string[] = [];
  for (const segment of segments) {
    const segmentWords = assigned.get(segment.id) ?? [];
    if (!segmentWords.length) emptySegments.push(segment.id);
    const expected = tokens(segment.text);
    const recognized = segmentWords.map((word) => word.word).join(" ");
    const recognizedTokens = tokens(recognized);
    reports.push({
      segment_id: segment.id,
      start: segment.start,
      end: segment.end,
      expected_words: expected.length,
      recognized_words: recognizedTokens.length,
      similarity: Number(editSimilarity(expected, recognizedTokens).toFixed(4)),
      recognized_text: recognized,
    });
  }

  const meanSimilarity = reports.reduce((sum, report) => sum + report.similarity, 0) / Math.max(1, reports.length);
  return {
    episode,
    model,
    engine,
    language: "pt",
    audio_sha256: audioHash,
    source_sha256: narration.source_sha256,
    segments: reports,
    words: wordsOut.map((word) => ({
      word: word.word,
      start: Number(word.start.toFixed(4)),
      end: Number(word.end.toFixed(4)),
      ...(word.probability === undefined ? {} : { probability: Number(word.probability.toFixed(4)) }),
      segment_id: word.segment_id,
    })),
    mean_similarity: Number(meanSimilarity.toFixed(4)),
    low_similarity_segments: reports.filter((report) => report.similarity < 0.7).map((report) => report.segment_id),
    empty_segments: emptySegments,
    warnings: warnings.slice(0, 20),
    sync_gate_approved: false,
  };
}
