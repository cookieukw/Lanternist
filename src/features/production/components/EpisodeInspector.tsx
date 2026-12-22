import { Check, Clapperboard, Clock3, FileText } from "lucide-react";
import { useEffect, useState } from "react";
import type { Episode, RenderJob } from "../../../api/types";
import { GateList, type GateStep } from "./GateList";
import { TtsStage } from "./TtsStage";
import { SyncStage } from "./SyncStage";
import { MasterStage } from "./MasterStage";
import { RoughcutStage } from "./RoughcutStage";
import { PreflightStage } from "./PreflightStage";
import { AssetSearchPanel } from "./AssetSearchPanel";
import { ThumbnailPicker } from "./ThumbnailPicker";
import { presentationTitle, readPresentationPrivacy } from "../../../lib/presentationPrivacy";
import { displayPhase, displayStage } from "../../../lib/display";

 export function EpisodeInspector({ episode, steps, progress, stageClass, bucket, busy, actionMessage, renderJob, roughcutJob, alignmentJob, kokoroJob, onRefresh, onOpenScripts, onTtsSubmit, onKokoroMini, onTtsApprove, onTtsDiscard, onGenerateAlignment, onCancelAlignment, onImportAlignment, onBuildCaptions, onRoughcutApprove, onPreflightApprove, onSyncApprove, onRenderMaster, onCancelRender, onMasterApprove }: {
  episode?: Episode;
  steps: GateStep[];
  progress: number;
  stageClass: (episode: Episode) => string;
  bucket: (episode: Episode) => "production" | "review" | "complete";
  busy: boolean;
  actionMessage: string;
  renderJob: RenderJob | null;
  roughcutJob: RenderJob | null;
  alignmentJob: RenderJob | null;
  kokoroJob: RenderJob | null;
  onRefresh: () => Promise<void> | void;
  onOpenScripts: (episodeId?: string) => void;
  onTtsSubmit: () => void;
  onKokoroMini: () => void;
  onTtsApprove: (confirmed: boolean) => void;
  onTtsDiscard: () => void;
  onGenerateAlignment: (engine: "local" | "whisperx" | "groq", model?: string) => void;
  onCancelAlignment: () => void;
  onImportAlignment: (file: File) => void;
  onBuildCaptions: () => void;
  onRoughcutApprove: (confirmed: boolean) => void;
  onPreflightApprove: (gates: Record<string, boolean>) => void;
  onSyncApprove: (confirmed: boolean) => void;
  onRenderMaster: () => void;
  onCancelRender: () => void;
  onMasterApprove: (confirmed: boolean) => void;
}) {
  const [activeStage, setActiveStage] = useState("roteiro");
  const completed = steps.filter((step) => step.complete).length;
  const ttsReady = Number(episode?.ttsTotal ?? 0) > 0 && Number(episode?.ttsDone ?? 0) === Number(episode?.ttsTotal ?? 0);
  const ttsInProgress = Boolean(episode?.ttsProcessing) && !ttsReady;
  const privacy = readPresentationPrivacy();
  useEffect(() => {
    if (!episode) return;
    if (!episode.roteiroAprovado) setActiveStage("roteiro");
    else if (!episode.gates.assets_completos) setActiveStage("fontes");
    else if (!episode.gates.roughcut) setActiveStage("visual");
    else if (!episode.gates.tts) setActiveStage("audio");
    else if (!episode.gates.sync) setActiveStage("sync");
    else setActiveStage("master");
  }, [episode?.id]);

  return (
    <section className="episode-inspector" tabIndex={0} aria-label="Episode Details">
      {episode ? (
        <>
          <div className="inspector-head">
            <div>
               <h2 className={privacy.hideTitles ? "privacy-blurred-text" : ""}>{presentationTitle(episode.title, privacy.hideTitles)}</h2>
               <span className={`inspector-id ${privacy.hideTitles ? "privacy-blurred-text" : ""}`}>{episode.id}</span>
              <button type="button" className="text-button" onClick={() => onOpenScripts(episode.id)}><FileText size={13} /> Open script</button>
            </div>
            <span className={`stage-chip stage-chip--${stageClass(episode)}`}><i />{displayStage(episode.stage)}</span>
          </div>
          {episode.error && <div className="feature-error" role="alert">{episode.error}</div>}
          <div className="episode-progress-head"><span>Progress: {completed} / {steps.length || "—"}</span><strong>{steps.length ? `${progress}%` : "N/A"}</strong></div>
          {steps.length > 0 && <div className="episode-progress-track"><span style={{ width: `${progress}%` }} /></div>}
           <div className="episode-progress-caption">
            <span className="progress-complete"><Check size={13} />{completed} completed</span>
            <span><Clock3 size={13} />{Math.max(0, steps.length - completed)} remaining</span>
           </div>
           <ThumbnailPicker episode={episode} busy={busy} onUploaded={onRefresh} />

           <nav className="production-stage-tabs" aria-label="Production steps">{[["roteiro", "1. Script"], ["fontes", "2. Sources and assets"], ["audio", "3. Narration"], ["visual", "4. Rough cut"], ["sync", "5. Synchronization"], ["master", "6. Master"]].map(([key, label]) => <button key={key} className={activeStage === key ? "active" : ""} onClick={() => setActiveStage(key)}>{label}</button>)}</nav>
            <div className="production-stage-help">{activeStage === "roteiro" && "Review the facts, apply corrections and approve the script in the Scripts tab."}{activeStage === "fontes" && "Check sources, licenses and assets before ordering audio."}{activeStage === "audio" && "Generate the narration, then check the synced voice and video here before approving."}{activeStage === "visual" && "Review the visual foundation in this step. The copy with Gemini narration is in the Narration stage."}{activeStage === "sync" && "Generate timestamps, check similarity and build captions."}{activeStage === "master" && "Only render the master when all previous checkpoints are complete."}</div>
            {activeStage === "audio" && !episode.gates.tts && <TtsStage key={`tts-${episode.id}`} episode={episode} busy={busy} ttsReady={ttsReady} ttsInProgress={ttsInProgress} onSubmit={onTtsSubmit} onApprove={onTtsApprove} onDiscard={onTtsDiscard} />}
            {activeStage === "visual" && !episode.gates.roughcut && <RoughcutStage key={`roughcut-${episode.id}`} episode={episode} busy={busy} job={roughcutJob} kokoroJob={kokoroJob} onKokoroMini={onKokoroMini} onApprove={onRoughcutApprove} />}
           {activeStage === "roteiro" && <><button className="button-secondary production-open-script" onClick={() => onOpenScripts(episode.id)}><FileText size={14} /> Open and approve script</button><PreflightStage key={`preflight-${episode.id}`} episode={episode} busy={busy} onApprove={onPreflightApprove} /></>}
           {activeStage === "fontes" && <><AssetSearchPanel episodeId={episode.id} onImported={() => void onRefresh()} /><PreflightStage key={`preflight-assets-${episode.id}`} episode={episode} busy={busy} onApprove={onPreflightApprove} /></>}
           {activeStage === "sync" && !episode.gates.sync && episode.gates.tts && <SyncStage key={`sync-${episode.id}`} episode={episode} busy={busy} alignmentJob={alignmentJob} onGenerate={onGenerateAlignment} onCancelGenerate={onCancelAlignment} onImport={onImportAlignment} onBuildCaptions={onBuildCaptions} onApprove={onSyncApprove} />}
           {activeStage === "master" && <MasterStage key={`master-${episode.id}`} episode={episode} busy={busy} renderJob={renderJob} onRender={onRenderMaster} onCancelRender={onCancelRender} onApprove={onMasterApprove} />}

          {actionMessage && <div className="action-message" role="status">{actionMessage}</div>}
          <GateList steps={steps} />
          <div className={`inspector-foot ${bucket(episode) === "complete" ? "inspector-foot--complete" : ""}`}>
            <Clapperboard size={15} />
            <span>{episode.hasMaster ? "There is a master file for review. Approval remains manual." : episode.gates.master ? "The manifest marks the approved master, but the MP4 was not found in the workspace." : `Recorded phase: ${displayPhase(episode.phase) || "not informed"}.`}</span>
          </div>
        </>
      ) : (
        <div className="production-empty"><FileText size={20} /><strong>Select an episode</strong><span>Checkpoints appear here.</span></div>
      )}
    </section>
  );
}
