import { useState } from "react";
import { Captions, Check, FileText, Square, Upload, Wand2 } from "lucide-react";
import type { Episode, RenderJob } from "../../../api/types";
import { productionApi } from "../../../api/production";
import { SubtitlesDialog } from "./SubtitlesDialog";

export function SyncStage({ episode, busy, alignmentJob, onGenerate, onCancelGenerate, onImport, onBuildCaptions, onApprove }: {
  episode: Episode;
  busy: boolean;
  alignmentJob: RenderJob | null;
  onGenerate: (engine: "local" | "whisperx" | "groq", model?: string) => void;
  onCancelGenerate: () => void;
  onImport: (file: File) => void;
  onBuildCaptions: () => void;
  onApprove: (confirmed: boolean) => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [engine, setEngine] = useState("groq");
  const [captionsOpen, setCaptionsOpen] = useState(false);
  const generating = Boolean(alignmentJob && ["running", "queued"].includes(alignmentJob.status));
  const logs = alignmentJob?.log?.slice(-2).join(" ") ?? "";

  return (
    <div className="checkpoint-action">
      <strong>Synchronization</strong>
      {episode.alignmentReady ? (
        <>
          <p>Average similarity {Math.round(Number(episode.alignmentMeanSimilarity ?? 0) * 100)}% · {episode.alignmentLowSimilarity?.length ?? 0} segments with low similarity · {episode.alignmentEmptySegments?.length ?? 0} no words lined up.</p>
          {Boolean(episode.alignmentWarnings?.length) && <p className="alignment-warning">Alignment includes {episode.alignmentWarnings?.length} timestamp notice(s) to review.</p>}
          {episode.alignmentCaptionCount ? (
            <div className="caption-summary">
              <p>{episode.alignmentCaptionCount} captions generated{episode.alignmentCaptionIssues?.length ? ` · ${episode.alignmentCaptionIssues.length} notice(s) to review` : "· no automatic problems"}.</p>
              <button className="button-secondary" onClick={() => setCaptionsOpen(true)}><Captions size={14} /> View captions</button>
            </div>
          ) : (
            <>
              <p>Captions use script spelling, aligned with timestamps.</p>
              <button className="button-secondary" onClick={onBuildCaptions} disabled={busy}><FileText size={14} />{busy ? "Building…" : "Build captions"}</button>
            </>
          )}
          <audio className="narration-review-audio" controls preload="metadata" src={productionApi.audioUrl(episode.id)} />
          <label className="confirmation-row">
            <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
            <span>I listened to the audio and reviewed the alignment report for this episode.</span>
          </label>
          <button className="button-primary" onClick={() => { onApprove(confirmed); setConfirmed(false); }} disabled={!confirmed || busy}>
            <Check size={14} />{busy ? "Recording…" : "Approve sync"}
          </button>
        </>
      ) : (
        <>
          <p>Generate timestamps with Groq, remote WhisperX or local faster-whisper. Alignment is tied to this version of the script and audio.</p>
          <div className="alignment-generate-row">
            <select value={engine} onChange={(event) => setEngine(event.target.value)} aria-label="Alignment engine" disabled={busy || generating}>
              <option value="local:small">Fast local · small</option>
              <option value="local:medium">Balanced local · medium</option>
              <option value="local:large-v3-turbo">Accurate local · turbo</option>
              <option value="groq">Groq · Whisper large v3 Turbo</option>
              <option value="whisperx">Remote WhisperX · GPU</option>
            </select>
            <button className="button-primary" onClick={() => {
              const [kind, model] = engine.split(":");
              onGenerate(kind === "groq" ? "groq" : kind === "whisperx" ? "whisperx" : "local", model);
            }} disabled={busy || generating}>
              <Wand2 size={14} />{generating ? "Aligning…" : "Generate alignment"}
            </button>
          </div>
          {generating && (
            <div className="alignment-job" role="status">
              <span>{logs || "Preparing the model and transcribing the segments…"}</span>
              <button type="button" className="text-button" onClick={onCancelGenerate}><Square size={12} />Cancel</button>
            </div>
          )}
          {alignmentJob?.status === "failed" && <p className="alignment-warning">Alignment failed. {alignmentJob.error ?? logs}</p>}
          <p className="alignment-import-hint">Do you already have a JSON of timestamps ready?</p>
          <label className={`button-secondary alignment-upload ${busy || generating ? "disabled" : ""}`}>
            <Upload size={14} />{busy ? "Validating…" : "Import alignment JSON"}
            <input type="file" accept=".json,application/json" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) onImport(file); }} disabled={busy || generating} />
          </label>
        </>
      )}
      <SubtitlesDialog open={captionsOpen} episodeId={episode.id} title={episode.title} onClose={() => setCaptionsOpen(false)} />
    </div>
  );
}
