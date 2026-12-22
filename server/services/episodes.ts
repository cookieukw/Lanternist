import fs from "node:fs/promises";
import path from "node:path";
import { configuredWorkspace } from "../storage/settings.js";
import { safeEpisodeId } from "../lib/fs.js";

export type EpisodeSummary = {
  id: string;
  title: string;
  stage: string;
  hasMaster: boolean;
  hasRoughcut: boolean;
  hasTtsReview: boolean;
  hasKokoroMini: boolean;
  gates: Record<string, boolean>;
  phase: string;
  isSeries: boolean;
  alignmentReady: boolean;
  alignmentMeanSimilarity: number;
  alignmentLowSimilarity: unknown[];
  alignmentEmptySegments: unknown[];
  alignmentWarnings: unknown[];
  alignmentCaptionCount: number;
  alignmentCaptionIssues: unknown[];
  ttsProcessing: boolean;
  ttsDone: number;
  ttsTotal: number;
  kokoroReady: boolean;
  roteiroAprovado: boolean;
  thumbnailUrl?: string;
  error?: string;
};

export function resolveEpisodeStage(gates: Record<string, boolean>, hasMaster: boolean, roteiroAprovado = false) {
  if (gates.master && hasMaster) return "Master aprovado";
  if (gates.master && !hasMaster) return "Arquivo master ausente";
  if (hasMaster && gates.roughcut && gates.tts && gates.sync) return "Master para revisão";
  const stages: Array<[string, string]> = [
    ["roteiro_8_9_min", "Aprovação do roteiro"],
    ["fontes_checadas", "Checagem de fontes"],
    ["assets_completos", "Preparação dos assets"],
    ["roughcut", "Rough cut"],
    ["tts", "TTS pendente"],
    ["sync", "Sincronização"],
    ["master", "Master pendente"],
  ];
  return stages.find(([key]) => Object.hasOwn(gates, key) && !gates[key] && !(key === "roteiro_8_9_min" && roteiroAprovado))?.[1] ?? "Produção";
}

export async function episodePath(slug: string) {
  if (!safeEpisodeId(slug)) throw Object.assign(new Error("Invalid episode identifier."), { status: 400 });
  const workspace = await configuredWorkspace();
  if (!workspace) throw Object.assign(new Error("Configure a workspace before opening an episode."), { status: 409 });
  return { workspace, directory: path.join(workspace, "video/episodios", slug) };
}

async function thumbnailCandidates(workspace: string, episodeId: string) {
  const thumbnailsDir = path.join(workspace, "assets/thumbnails");
  const directories = await fs.readdir(thumbnailsDir, { withFileTypes: true }).catch(() => []);
  const candidates = directories
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(thumbnailsDir, entry.name, episodeId, "thumbnail.png"));
  candidates.push(
    path.join(thumbnailsDir, episodeId, `thumbnail-${episodeId}.png`),
    path.join(thumbnailsDir, episodeId, "thumbnail.png"),
  );
  return candidates;
}

export async function findThumbnail(workspace: string, episodeId: string) {
  for (const candidate of await thumbnailCandidates(workspace, episodeId)) {
    const stat = await fs.stat(candidate).catch(() => null);
    if (stat?.isFile() && stat.size > 0) return { path: candidate, size: stat.size };
  }
  return null;
}

export async function readEpisodes(workspace: string): Promise<EpisodeSummary[]> {
  const episodesDir = path.join(workspace, "video/episodios");
  const entries = (await fs.readdir(episodesDir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
  const episodeEntries = await Promise.all(entries.filter((entry) => entry.isDirectory()).map(async (entry) => ({
    entry,
    hasManifest: await fs.access(path.join(episodesDir, entry.name, "production.json")).then(() => true, () => false),
  })));
  return Promise.all(episodeEntries.filter(({ hasManifest }) => hasManifest).map(({ entry }) => readEpisode(workspace, entry.name)));
}

async function readEpisode(workspace: string, id: string): Promise<EpisodeSummary> {
  const dir = path.join(workspace, "video/episodios", id);
  try {
    const production = JSON.parse(await fs.readFile(path.join(dir, "production.json"), "utf8"));
    const kokoroReady = await Promise.all([
      fs.access(path.join(dir, "narracao.json")).then(() => true, () => false),
      fs.access(path.join(dir, "episodio-roughcut.json")).then(() => true, () => false),
    ]).then((items) => items.every(Boolean));
    const roughcut = await fs.readFile(path.join(dir, "episodio-roughcut.json"), "utf8").then(JSON.parse, () => ({}));
    const narration = await fs.readFile(path.join(dir, "narracao.json"), "utf8").then(JSON.parse, () => ({}));
    const alignment = await fs.readFile(path.join(dir, "audio/word-timestamps.json"), "utf8").then(JSON.parse, () => ({}));
    const batches = await fs.readFile(path.join(dir, "audio/tts/batches.json"), "utf8").then(JSON.parse, () => ({}));

    const segments: Array<Record<string, unknown>> = Array.isArray(narration.segmentos) ? narration.segmentos : [];
    let ttsDone = 0;
    for (const segment of segments) {
      if (segment.audio && await fs.access(path.join(dir, String(segment.audio))).then(() => true, () => false)) ttsDone += 1;
    }
    const terminalStates = ["JOB_STATE_SUCCEEDED", "JOB_STATE_FAILED", "JOB_STATE_CANCELLED", "JOB_STATE_EXPIRED"];
    const ttsProcessing = Array.isArray(batches.jobs) && batches.jobs.some((job: Record<string, unknown>) =>
      !terminalStates.includes(String(job.state)) || (job.state === "JOB_STATE_SUCCEEDED" && !job.results_saved));

    const gates = production.gates ?? {};
    const masterPath = path.join(workspace, "video/out", `${id}-master.mp4`);
    const masterFileExists = await fs.access(masterPath).then(() => true, () => false);
    const hasMaster = Boolean(masterFileExists && production.master?.video);
    const roughcutPath = path.join(workspace, "video/out", `${id}-roughcut-sem-tts.mp4`);
    const hasRoughcut = await fs.access(roughcutPath).then(() => true, () => false);
    const ttsReviewPath = path.join(workspace, "video/out/tts-review", `${id}-roughcut-com-voz.mp4`);
    const hasTtsReview = await fs.access(ttsReviewPath).then(() => true, () => false);
    const kokoroMeta = production.kokoro_mini as Record<string, unknown> | undefined;
    const kokoroPath = path.join(workspace, "video/out", `${id}-mini.mp4`);
    const kokoroAudioPath = path.join(dir, "audio/kokoro-mini/narracao.wav");
    const kokoroVideoStat = await fs.stat(kokoroPath).catch(() => null);
    const kokoroAudioStat = await fs.stat(kokoroAudioPath).catch(() => null);
    const hasKokoroMini = Boolean(
      kokoroVideoStat?.isFile() && kokoroAudioStat?.isFile()
      && kokoroMeta?.script_sha256 === production.script_sha256
      && kokoroMeta?.visual_plan_sha256 === production.visual_plan_sha256
      && (!kokoroMeta?.video_size || Number(kokoroMeta.video_size) === kokoroVideoStat?.size)
      && (!kokoroMeta?.audio_size || Number(kokoroMeta.audio_size) === kokoroAudioStat?.size)
      && Number(kokoroMeta?.duration ?? 0) > 0,
    );
    const thumbnail = await findThumbnail(workspace, id);

    const voicePath = path.join(dir, narration.voice_track_audio ?? "audio/narracao.wav");
    const voiceStat = await fs.stat(voicePath, { bigint: true }).catch(() => null);
    const recordedMtimeMs = Math.floor(Number(narration.voice_track_mtime_ns ?? 0) / 1_000_000);
    const actualMtimeMs = voiceStat ? Math.floor(Number(voiceStat.mtimeMs)) : -1;
    const voiceCurrent = Boolean(voiceStat && String(narration.voice_track_size ?? "") === String(voiceStat.size) && recordedMtimeMs === actualMtimeMs);
    const alignmentReady = Boolean(
      voiceCurrent && narration.voice_track_sha256 && alignment.audio_sha256 === narration.voice_track_sha256
      && Array.isArray(alignment.words) && alignment.words.length > 0 && alignment.source_sha256 === production.script_sha256,
    );

    return {
      id,
      title: String(roughcut.titulo ?? production.titulo ?? id),
      stage: resolveEpisodeStage(gates, hasMaster, production.roteiro_aprovado === true),
      hasMaster,
      hasRoughcut,
      hasTtsReview,
      hasKokoroMini,
      gates,
      phase: String(production.fase ?? ""),
      isSeries: /^\d{2}-/.test(id),
      alignmentReady,
      alignmentMeanSimilarity: Number(alignment.mean_similarity ?? 0),
      alignmentLowSimilarity: Array.isArray(alignment.low_similarity_segments) ? alignment.low_similarity_segments : [],
      alignmentEmptySegments: Array.isArray(alignment.empty_segments) ? alignment.empty_segments : [],
      alignmentWarnings: Array.isArray(alignment.warnings) ? alignment.warnings : [],
      alignmentCaptionCount: Array.isArray(alignment.legendas) ? alignment.legendas.length : 0,
      alignmentCaptionIssues: Array.isArray(alignment.legendas_meta?.issues) ? alignment.legendas_meta.issues : [],
      ttsProcessing,
      ttsDone,
      ttsTotal: segments.length,
      kokoroReady,
      roteiroAprovado: production.roteiro_aprovado === true,
      thumbnailUrl: thumbnail ? `/api/workspace/episodes/${encodeURIComponent(id)}/thumbnail` : undefined,
    };
  } catch (error) {
    console.error(`[workspace episode] ${id}:`, error instanceof Error ? error.message : "invalid manifest");
    return {
      id,
      title: id,
      stage: "Manifesto inválido",
      hasMaster: false,
      hasRoughcut: false,
      hasTtsReview: false,
      hasKokoroMini: false,
      gates: {},
      phase: "",
      isSeries: /^\d{2}-/.test(id),
      alignmentReady: false,
      alignmentMeanSimilarity: 0,
      alignmentLowSimilarity: [],
      alignmentEmptySegments: [],
      alignmentWarnings: [],
      alignmentCaptionCount: 0,
      alignmentCaptionIssues: [],
      ttsProcessing: false,
      ttsDone: 0,
      ttsTotal: 0,
      kokoroReady: false,
      roteiroAprovado: false,
      error: "Could not read this episode's production.json.",
    };
  }
}
