import { useEffect, useMemo, useRef, useState } from "react";
import { Captions, Search, X } from "lucide-react";
import { createPortal } from "react-dom";
import { productionApi } from "../../../api/production";
import type { SubtitleResponse } from "../../../api/types";

function clock(value: number) {
  const safe = Math.max(0, Number(value) || 0);
  return `${Math.floor(safe / 60)}:${(safe % 60).toFixed(1).padStart(4, "0")}`;
}

export function SubtitlesDialog({ open, episodeId, title, onClose }: {
  open: boolean;
  episodeId: string;
  title: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<SubtitleResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [active, setActive] = useState(-1);
  const [currentTime, setCurrentTime] = useState(0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    setData(null); setError(""); setFilter(""); setActive(-1); setCurrentTime(0); setLoading(true);
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onCloseRef.current(); };
    window.addEventListener("keydown", onKey);
    productionApi.subtitles(episodeId).then(setData).catch((cause) => {
      setError(cause instanceof Error ? cause.message : "Could not open captions.");
    }).finally(() => setLoading(false));
    return () => window.removeEventListener("keydown", onKey);
  }, [open, episodeId]);

  const cues = data?.cues ?? [];
  const filtered = useMemo(() => {
    const needle = filter.trim().toLocaleLowerCase();
    return cues.map((cue, index) => ({ cue, index })).filter(({ cue }) =>
      !needle || cue.texto.toLocaleLowerCase().includes(needle));
  }, [cues, filter]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => {
      setCurrentTime(audio.currentTime);
      let found = -1;
      for (let index = 0; index < cues.length; index += 1) {
        if (audio.currentTime >= cues[index].inicio && audio.currentTime < cues[index].fim) { found = index; break; }
      }
      setActive(found);
      if (found >= 0 && !audio.paused) {
        listRef.current?.querySelector<HTMLElement>(`[data-cue-index="${found}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    };
    audio.addEventListener("timeupdate", onTime);
    return () => audio.removeEventListener("timeupdate", onTime);
  }, [cues]);

  useEffect(() => {
    if (!open) return;
    return () => audioRef.current?.pause();
  }, [open]);

  if (!open) return null;

  function seek(index: number) {
    const audio = audioRef.current;
    const cue = cues[index];
    if (!audio || !cue) return;
    audio.currentTime = cue.inicio;
    void audio.play().catch(() => undefined);
  }

  const meta = data?.meta ?? {};

  return createPortal(
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="subtitles-dialog" role="dialog" aria-modal="true" aria-labelledby="subtitles-title">
        <header>
          <div>
            <span className="eyebrow">CAPTIONS</span>
            <h2 id="subtitles-title">{title}</h2>
            <p>
              {data ? <>{cues.length} blocks · {data.words} aligned words · {Math.round(Number(data.meanSimilarity) * 100)}% similarity</> : "Reading alignment…"}
            </p>
          </div>
          <button ref={closeRef} className="icon-button" onClick={onClose} aria-label="Close captions"><X size={16} /></button>
        </header>
        <div className="subtitles-toolbar">
          <label className="subtitles-filter"><Search size={14} /><input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter captions" /></label>
          <audio ref={audioRef} controls preload="metadata" src={productionApi.audioUrl(episodeId)} />
        </div>
        {loading && <div className="analytics-first-load"><span className="mini-spinner" /> Loading captions…</div>}
        {error && <div className="feature-error" role="alert">{error}</div>}
        {!loading && !error && (
          <div className="subtitles-list" ref={listRef}>
            {filtered.map(({ cue, index }) => (
              <button key={`${cue.inicio}-${index}`} type="button" data-cue-index={index} className={index === active ? "is-active" : ""} onClick={() => seek(index)}>
                <span>{clock(cue.inicio)} → {clock(cue.fim)}</span>
                <p>{cue.texto.replace(/\\N/g, "\n")}</p>
              </button>
            ))}
            {!filtered.length && <p className="subtitles-empty">No captions match the filter.</p>}
          </div>
        )}
        <footer>
          <span className="subtitles-position">{currentTime ? `Audio in ${clock(currentTime)}` : "Click a tile to listen from it."}</span>
          {Boolean(meta.issues && Array.isArray(meta.issues) && meta.issues.length) && <span className="alignment-warning">{String((meta.issues as unknown[]).length)} automatic warning(s)</span>}
          <button className="button-secondary" onClick={onClose}><Captions size={14} /> Close</button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
