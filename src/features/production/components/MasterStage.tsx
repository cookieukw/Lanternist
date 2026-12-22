import { useState } from "react";
import { Check, Clapperboard, Film } from "lucide-react";
import type { Episode, RenderJob } from "../../../api/types";
import { productionApi } from "../../../api/production";

export function MasterStage({ episode, busy, renderJob, onRender, onCancelRender, onApprove }: {
  episode: Episode;
  busy: boolean;
  renderJob: RenderJob | null;
  onRender: () => void;
  onCancelRender: () => void;
  onApprove: (confirmed: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const rendering = busy || renderJob?.status === "running";

  if (episode.gates.roughcut && episode.gates.sync && !episode.gates.master && !episode.hasMaster) {
    return (
      <div className="checkpoint-action">
        <strong>Episode Master</strong>
        <p>The previous gates are approved. Render the master; then it will appear for human review.</p>
        <button className="button-primary master-render-button" onClick={onRender} disabled={rendering} aria-busy={rendering}>
          <Clapperboard size={14} />{rendering ? (renderJob?.progress !== undefined ? `Rendering… ${renderJob.progress}%` : "Preparing render…") : "Render master"}
        </button>
        {renderJob && (
          <div className={`job-state job-state--${renderJob.status}`} role="status" aria-live="polite">
            <span>{renderJob.status === "running" ? (renderJob.stage ?? `Rendering master${renderJob.progress !== undefined ? ` · ${renderJob.progress}%` : "…"}`) : renderJob.status === "succeeded" ? "Master generated, awaiting review." : renderJob.status === "cancelled" ? "Render cancelled." : "Render failed."}</span>
            {renderJob.status === "running" && <div className={`job-progress-track ${renderJob.progress === undefined ? "is-indeterminate" : ""}`}><span style={{ width: renderJob.progress === undefined ? undefined : `${renderJob.progress}%` }} /></div>}
            {renderJob.status === "running" && <button className="text-button" onClick={onCancelRender}>Cancel</button>}
            {renderJob.error && <small>{renderJob.error}</small>}
            {renderJob.log.length > 0 && <small>{renderJob.log.slice(-2).join(" · ")}</small>}
          </div>
        )}
      </div>
    );
  }

  if (episode.hasMaster && !episode.gates.master && episode.gates.sync) {
    return (
      <div className="checkpoint-action master-review-action">
        <strong>Review master</strong>
        <p>Open the video and watch the master before registering your approval.</p>
        {!open
          ? <button className="button-secondary" onClick={() => setOpen(true)}><Film size={14} /> Open master for review</button>
          : <video className="master-review-video" controls preload="metadata" src={productionApi.masterUrl(episode.id)} />}
        <label className="confirmation-row">
          <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={!open} />
          <span>I have reviewed the master and approve this version.</span>
        </label>
        <button className="button-primary" onClick={() => { onApprove(confirmed); setConfirmed(false); }} disabled={!confirmed || busy}>
          <Check size={14} />{busy ? "Validating…" : "Approve master"}
        </button>
      </div>
    );
  }

  return null;
}
