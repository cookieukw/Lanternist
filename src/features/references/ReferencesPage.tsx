import { useEffect, useState } from "react";
import { ArrowUpRight, Bookmark, Camera, Sparkles, Trash2, Youtube } from "lucide-react";
import { referencesApi, type ReferenceItem as Reference } from "../../api/research";
import { scriptsApi } from "../../api/scripts";
import { readPresentationPrivacy } from "../../lib/presentationPrivacy";

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const shortDate = (value: string) => new Date(value).toLocaleDateString("en-US", { day: "2-digit", month: "short", year: "numeric" });

export function ReferencesPage() {
  const privacy = readPresentationPrivacy();
  const [items, setItems] = useState<Reference[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState("");
  const [creating, setCreating] = useState("");
  const [createMessage, setCreateMessage] = useState("");
  const [frameTimes, setFrameTimes] = useState<Record<string, string>>({});
  const [frameBusy, setFrameBusy] = useState("");

  async function load() {
    setLoading(true); setError("");
    try {
      const data = await referencesApi.list();
      setItems(data.references ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to load references.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  async function remove(videoId: string) {
    setRemoving(videoId); setError("");
    try {
      await referencesApi.remove(videoId);
      setItems((current) => current.filter((item) => item.videoId !== videoId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to remove reference.");
    } finally { setRemoving(""); }
  }

  async function createScript(item: Reference) {
    setCreating(item.videoId); setCreateMessage(""); setError("");
    try {
      const data = await scriptsApi.fromReference({ title: item.title, channelTitle: item.channelTitle, videoId: item.videoId, publishedAt: item.publishedAt, durationSeconds: item.durationSeconds, views: item.views });
      setCreateMessage(`Script created: ${data.script.path}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not create script."); }
    finally { setCreating(""); }
  }

  async function captureFrame(item: Reference) {
    const seconds = Number(frameTimes[item.videoId] ?? 0);
    if (!Number.isFinite(seconds) || seconds < 0) { setError("Enter a valid timestamp for the frame."); return; }
    setFrameBusy(item.videoId); setError("");
    try { const data = await referencesApi.frame(item.videoId, seconds); setCreateMessage(`Frame saved to ${data.path}`); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not capture frame."); }
    finally { setFrameBusy(""); }
  }

  return (
    <div className="feature-page references-page" tabIndex={0} aria-label="Reference content">
       <div className="feature-page-head"><div><h1>References</h1></div><span className="panel-icon"><Bookmark size={17} /></span></div>
      {error && <div className="feature-error" role="alert">{error}</div>}
      {createMessage && <div className="inline-notice" role="status">{createMessage}</div>}
      {loading ? <div className="analytics-first-load"><span className="mini-spinner" /><span>Reading your local references…</span></div> : items.length === 0 ? <div className="analytics-empty"><span className="connect-mark"><Youtube size={20} /></span><div><strong>No references saved</strong><p>Search Radar and save only the videos you want to keep.</p></div></div> : <>
        <div className="references-count"><span>{items.length} {items.length === 1 ? "reference" : "references"}</span><span>Saved in this local profile</span></div>
        <div className="reference-list">{items.map((item) => <article className="reference-row" key={item.videoId}>
           <a className="result-thumb reference-thumb" href={`https://www.youtube.com/watch?v=${item.videoId}`} target="_blank" rel="noreferrer"><img className={privacy.blurImages ? "is-privacy-blurred" : ""} src={item.thumbnailUrl} alt="" /><ArrowUpRight size={15} className="result-open" /></a>
           <div className="reference-copy"><a className={`result-title ${privacy.hideTitles ? "privacy-blurred-text" : ""}`} href={`https://www.youtube.com/watch?v=${item.videoId}`} target="_blank" rel="noreferrer">{item.title}</a><span className={`result-channel ${privacy.hideTitles ? "privacy-blurred-text" : ""}`}>{item.channelTitle}</span><div className="result-metrics"><span>{compact.format(item.views)} views</span><span>{item.subscribersKnown ? `${compact.format(item.subscribers)} subscribers` : "hidden subscribers"}</span><span>Published {shortDate(item.publishedAt)}</span></div><div className="reference-saved-date">Saved {shortDate(item.savedAt)} · outlier {item.outlierScore.toFixed(1)}{item.searchQuery ? ` · search: ${item.searchQuery}` : ""}</div></div>
            <div className="reference-row-actions"><a className="text-button reference-download" href={`/api/references/${encodeURIComponent(item.videoId)}/thumbnail`} title="Download reference thumbnail"><ArrowUpRight size={14} /> Download image</a><label className="reference-frame-field">Frame (s)<input type="number" min="0" step="0.1" value={frameTimes[item.videoId] ?? "0"} onChange={(event) => setFrameTimes((current) => ({ ...current, [item.videoId]: event.target.value }))} /></label><button className="button-secondary reference-create" onClick={() => void captureFrame(item)} disabled={frameBusy === item.videoId}><Camera size={14} />{frameBusy === item.videoId ? "Capturing…" : "Capture frame"}</button><button className="button-primary reference-create" onClick={() => void createScript(item)} disabled={creating === item.videoId} title="Use this video as a reference to create a script"><Sparkles size={14} />{creating === item.videoId ? "Creating…" : "Use in the script"}</button><button className="icon-button remove-reference" onClick={() => void remove(item.videoId)} disabled={removing === item.videoId} aria-label={`Remove ${item.title}`} title="Remove reference"><Trash2 size={15} /></button></div>
        </article>)}</div>
      </>}
    </div>
  );
}
