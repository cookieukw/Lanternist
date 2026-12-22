import { useState } from "react";
import { Check, Film, Upload } from "lucide-react";
import type { Episode } from "../../../api/types";
import { productionApi } from "../../../api/production";

export function TtsStage({ episode, busy, ttsReady, ttsInProgress, onSubmit, onApprove, onDiscard }: {
  episode: Episode;
  busy: boolean;
  ttsReady: boolean;
  ttsInProgress: boolean;
  onSubmit: () => void;
  onApprove: (confirmed: boolean) => void;
  onDiscard: () => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [cacheKey, setCacheKey] = useState(() => Date.now());
  const ttsTotal = Number(episode.ttsTotal ?? 0);
  const ttsDone = Number(episode.ttsDone ?? 0);

  return (
    <div className={`checkpoint-action tts-stage ${ttsReady ? "is-ready" : ttsInProgress ? "is-processing" : "is-idle"}`}>
      <div className="tts-stage-head">
        <div><span className="eyebrow">VOICE</span><strong>TTS Narration</strong></div>
        <span className="tts-state">{ttsReady ? "Ready for review" : ttsInProgress ? "Generating audio" : "Not started"}</span>
      </div>
      {!ttsReady && !ttsInProgress && (
        <div className="tts-idle">
          <p>Check the TTS Preview tab of the script before starting. Generation happens in the background.</p>
            <div className="tts-idle-actions"><button className="button-primary" onClick={onSubmit} disabled={busy}><Upload size={14} />{busy ? "Starting…" : "Generate final narration"}</button></div>
            <small className="settings-message">The mini Kokoro is generated and approved in the Rough cut stage, before this final narration.</small>
        </div>
      )}
      {ttsInProgress && (
        <div className="tts-processing">
          <div className="tts-progress">
            <div className="tts-progress-head"><span>{ttsDone} of {ttsTotal} completed segments</span><strong>{ttsTotal ? Math.round(ttsDone / ttsTotal * 100) : 0}%</strong></div>
            <div className="tts-progress-track"><span style={{ width: `${ttsTotal ? Math.min(100, ttsDone / ttsTotal * 100) : 0}%` }} /></div>
          </div>
          <p>You can leave this page. Lanternist keeps tracking the generation in the background.</p>
        </div>
      )}
      {ttsReady && (
        <div className="tts-review">
          <p>Check the voice and watch the video with the selected shots before approving the narration.</p>
          <audio key={`${episode.id}-${ttsDone}`} className="narration-review-audio" controls preload="metadata" src={productionApi.audioUrl(episode.id, ttsDone)} />
          {episode.hasTtsReview && <>
            {!reviewOpen && <button className="button-secondary" onClick={() => { setReviewOpen(true); setCacheKey(Date.now()); }}><Film size={14} /> Watch video synced with Gemini</button>}
            {reviewOpen && <video className="master-review-video" controls preload="metadata" src={`${productionApi.ttsReviewUrl(episode.id)}?v=${cacheKey}`} />}
          </>}
          {!episode.hasTtsReview && <small className="settings-message">The review video with Gemini is not yet available for this episode.</small>}
          <small className="settings-message">This copy is for visual review. Narration approval does not approve sync or master.</small>
          <label className="confirmation-row">
            <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={busy} />
            <span>I've reviewed the track and video, and I approve of this narration.</span>
          </label>
          <div className="tts-review-actions">
            <button className="button-primary" onClick={() => { onApprove(confirmed); setConfirmed(false); }} disabled={!confirmed || busy}><Check size={14} /> Approve narration</button>
            <button className="button-secondary tts-discard" onClick={onDiscard} disabled={busy}>Discard and generate another</button>
          </div>
        </div>
      )}
    </div>
  );
}
