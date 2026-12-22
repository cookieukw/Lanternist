import type { Episode } from "../../api/types";
import { displayStage } from "../../lib/display";
import type { FilterKey } from "./components/EpisodeListPanel";

export const gateLabels: Array<[string, string]> = [
  ["roteiro_8_9_min", "Script review"],
  ["fontes_checadas", "Sources checked"],
  ["assets_completos", "Assets prepared"],
  ["roughcut", "Rough cut"],
  ["tts", "TTS Narration"],
  ["sync", "Synchronization"],
  ["master", "Master approved"],
];

export function episodeBucket(episode: Episode): Exclude<FilterKey, "all"> {
  if (episode.gates.master && episode.hasMaster) return "complete";
  if (episode.hasMaster && !episode.gates.master && episode.gates.roughcut && episode.gates.tts && episode.gates.sync) return "review";
  return "production";
}

export function episodeStageClass(episode: Episode) {
  const status = episodeBucket(episode);
  return status === "complete" ? "complete" : status === "review" ? "review" : displayStage(episode.stage) === "Master file missing" ? "warning" : "working";
}

export function episodeStageTone(episode: Episode) {
  const value = episode.stage.toLocaleLowerCase();
  if (value.includes("roteiro")) return "script";
  if (value.includes("fonte") || value.includes("asset")) return "sources";
  if (value.includes("rough")) return "roughcut";
  if (value.includes("tts") || value.includes("narra")) return "audio";
  if (value.includes("sincron")) return "sync";
  if (value.includes("master")) return "master";
  return episodeStageClass(episode);
}

export function canBatchTts(episode: Episode) {
  return !episode.gates.tts && episode.gates.roteiro_8_9_min && episode.gates.fontes_checadas && episode.gates.assets_completos && episode.gates.roughcut;
}

export function gateSteps(episode?: Episode) {
  if (!episode) return [];
  return gateLabels
     .map(([key, label]) => ({ key, label, tracked: true, complete: key === "roteiro_8_9_min" ? Boolean(episode.roteiroAprovado || episode.gates[key]) : Boolean(episode.gates[key]) }));
}
