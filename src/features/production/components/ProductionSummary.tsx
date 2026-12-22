import { Check, Clock3, FolderOpen, RotateCw, Upload } from "lucide-react";
import type { Episode } from "../../../api/types";

export function ProductionSummary({ episodes, canBatchTts, busy, onBatchTts, bucket }: {
  episodes: Episode[];
  canBatchTts: boolean;
  busy: boolean;
  onBatchTts: () => void;
  bucket: (episode: Episode) => "production" | "review" | "complete";
}) {
  const complete = episodes.filter((episode) => bucket(episode) === "complete").length;
  const review = episodes.filter((episode) => bucket(episode) === "review").length;
  const production = episodes.length - complete - review;

  return (
    <section className="production-summary" aria-label="Episode summary">
      <div className="summary-chip"><FolderOpen size={17} /><strong>{episodes.length}</strong><span>Total</span></div>
      <div className="summary-chip summary-chip--complete"><Check size={17} /><strong>{complete}</strong><span>Completed</span></div>
      <div className="summary-chip summary-chip--review"><RotateCw size={17} /><strong>{review}</strong><span>In review</span></div>
      <div className="summary-chip summary-chip--working"><Clock3 size={17} /><strong>{production}</strong><span>In production</span></div>
      {canBatchTts && (
        <button type="button" className="button-primary batch-tts-button" onClick={onBatchTts} disabled={busy}>
          <Upload size={14} />{busy ? "Sending batch…" : "Generate TTS of approved candidates"}
        </button>
      )}
    </section>
  );
}
