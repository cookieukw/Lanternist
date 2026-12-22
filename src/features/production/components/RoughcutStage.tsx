import { useEffect, useState } from "react";
import { Check, Film, Mic2, Volume2 } from "lucide-react";
import type { Episode, RenderJob } from "../../../api/types";
import { productionApi } from "../../../api/production";

export function RoughcutStage({ episode, busy, job, kokoroJob, onKokoroMini, onApprove }: {
  episode: Episode;
  busy: boolean;
  job: RenderJob | null;
  kokoroJob: RenderJob | null;
  onKokoroMini: () => void;
  onApprove: (confirmed: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [cacheKey, setCacheKey] = useState(() => Date.now());
  const miniReady = Boolean(episode.hasKokoroMini);
  const ttsReviewReady = Boolean(episode.hasTtsReview);
  const miniBusy = Boolean(kokoroJob && ["running", "queued"].includes(kokoroJob.status));

  useEffect(() => {
    if (job?.status === "succeeded") setCacheKey(Date.now());
  }, [job?.status]);

  if (episode.gates.roughcut) return null;

  return (
    <div className="checkpoint-action roughcut-review-action">
      <strong>{ttsReviewReady ? "Review video with Gemini narration" : miniReady ? "Review rough cut with mini Kokoro" : "Review visual rough cut"}</strong>
      <p>{ttsReviewReady ? "Watch the copy with Gemini narration and enhanced plans. This review does not approve TTS, sync, or master." : miniReady ? "Watch the video with the provisional voice synchronized if you want. Approval releases the visual base; the final TTS remains a separate stage." : "The rough cut visual is ready. The mini Kokoro is optional and can be generated later to review rhythm and promo with provisional voice."}</p>
      {!ttsReviewReady && !miniReady && <button className="button-primary" onClick={onKokoroMini} disabled={busy || miniBusy || !episode.kokoroReady}><Mic2 size={14} />{miniBusy ? "Generating mini Kokoro…" : "Generate mini Kokoro"}</button>}
      {!episode.kokoroReady && <small className="settings-message">The narration and visual plan still need to be prepared to generate the mini.</small>}
      {kokoroJob && <small className={kokoroJob.status === "failed" ? "alignment-warning" : "settings-message"}>{kokoroJob.error || kokoroJob.stage || kokoroJob.status}</small>}
      {(episode.hasRoughcut || ttsReviewReady) && <>
        {!open && <button className="button-secondary" onClick={() => { setOpen(true); setCacheKey(Date.now()); }}><Film size={14} /> {miniReady ? "Open mini Kokoro" : "Open rough cut visual"}</button>}
        {!open && ttsReviewReady && <button className="button-primary" onClick={() => { setOpen(true); setCacheKey(Date.now()); }}><Volume2 size={14} /> Watch with Gemini narration</button>}
        {open && <video className="master-review-video" controls muted={!ttsReviewReady && !miniReady} preload="metadata" src={`${ttsReviewReady ? productionApi.ttsReviewUrl(episode.id) : miniReady ? productionApi.kokoroMiniUrl(episode.id) : productionApi.roughcutUrl(episode.id)}?v=${cacheKey}`} />}
        {job && ["running", "queued"].includes(job.status) && <small className="alignment-warning">{job.stage ?? job.status}</small>}
      </>}
      {(episode.hasRoughcut || ttsReviewReady) && <>
        <label className="confirmation-row">
          <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={!open} />
          <span>{miniReady ? "I watched the rough cut with the mini Kokoro, including the promo, and I approve of this visual base." : "I watched the visual rough cut, including the promo, and I approve of this visual base."}</span>
        </label>
        <button className="button-primary" onClick={() => { onApprove(confirmed); setConfirmed(false); }} disabled={!confirmed || busy}>
          <Check size={14} />{busy ? "Validating…" : "Approve rough cut"}
        </button>
      </>}
    </div>
  );
}
