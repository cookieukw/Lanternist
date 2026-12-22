import { useEffect, useMemo, useRef, useState } from "react";
import { HardDrive, RefreshCw, Trash2 } from "lucide-react";
import { storageApi, type StorageFile } from "../../api/storage";

const size = (n: number) => n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`;

/** Must match `.storage-row { height }` in m3.css. */
const ROW_HEIGHT = 64;
const OVERSCAN = 8;
const FALLBACK_VIEWPORT = 560;

export function StoragePage() {
  const [files, setFiles] = useState<StorageFile[]>([]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [total, setTotal] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(FALLBACK_VIEWPORT);
  const selectAllRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const sorted = useMemo(() => [...files].sort((a, b) => b.bytes - a.bytes), [files]);
  const removablePaths = useMemo(() => sorted.filter((file) => file.kind !== "master").map((file) => file.path), [sorted]);
  const allSelected = removablePaths.length > 0 && removablePaths.every((path) => selected.has(path));
  const partiallySelected = selected.size > 0 && !allSelected;

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = partiallySelected;
  }, [partiallySelected]);

  useEffect(() => {
    const element = listRef.current;
    if (!element) return;
    const measure = () => setViewportHeight(element.clientHeight || FALLBACK_VIEWPORT);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  async function load() {
    setLoading(true);
    try {
      const data = await storageApi.list();
      setFiles(data.files);
      setTotal(data.totalBytes);
      const allowed = new Set(data.files.filter((file) => file.kind !== "master").map((file) => file.path));
      setSelected((current) => {
        if (!current.size) return current;
        const next = new Set([...current].filter((path) => allowed.has(path)));
        return next.size === current.size ? current : next;
      });
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to read storage.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(removablePaths));
  }

  function toggleFile(path: string, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(path);
      else next.delete(path);
      return next;
    });
  }

  async function remove() {
    if (!selected.size || busy) return;
    const paths = [...selected];
    if (!window.confirm(`Delete ${paths.length} derived file(s)? Masters are never deleted by this screen.`)) return;
    setBusy(true);
    try {
      const data = await storageApi.remove(paths);
      const failed = paths.length - data.deleted.length;
      setMessage(`${data.deleted.length} file(s) removed.${failed > 0 ? ` ${failed} could not be removed.` : ""}`);
      setSelected(new Set());
      listRef.current?.scrollTo({ top: 0 });
      setScrollTop(0);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to clean files.");
    } finally {
      setBusy(false);
    }
  }

  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const end = Math.min(sorted.length, Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN);
  const visible = sorted.slice(start, end);

  return (
    <div className="feature-page storage-page">
      <header className="feature-page-head">
        <div><h1>Storage</h1><p>Review the generated files before clearing space. Masters are protected.</p></div>
        <button className="button-secondary" onClick={() => void load()} disabled={busy}><RefreshCw size={14} /> Refresh</button>
      </header>
      {message && <div className="inline-notice" role="status">{message}</div>}
      {error && <div className="feature-error" role="alert">{error}</div>}
      <section className="storage-summary">
        <HardDrive size={18} aria-hidden="true" />
        <strong>{size(total)}</strong>
        <span>in video/out · {files.length.toLocaleString("en-US")} file(s)</span>
        <label className="storage-select-all" title="Select every file except protected masters">
          <input
            ref={selectAllRef}
            type="checkbox"
            checked={allSelected}
            disabled={!removablePaths.length || busy}
            onChange={toggleAll}
          />
          <span>Select all removable</span>
        </label>
        <button className="button-primary" disabled={!selected.size || busy} onClick={() => void remove()}>
          <Trash2 size={14} /> Clear selected{selected.size ? ` (${selected.size.toLocaleString("en-US")})` : ""}
        </button>
      </section>
      <div
        className="storage-list"
        ref={listRef}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        tabIndex={0}
        aria-label="Files in video/out"
        aria-busy={loading}
      >
        {sorted.length === 0 ? (
          <div className="storage-empty">{loading ? "Reading files…" : "No files in video/out."}</div>
        ) : (
          <>
            {start > 0 && <div style={{ height: start * ROW_HEIGHT }} aria-hidden="true" />}
            {visible.map((file) => (
              <label key={file.path} className={`storage-row storage-${file.kind}`} style={{ height: ROW_HEIGHT }}>
                <input
                  type="checkbox"
                  disabled={file.kind === "master" || busy}
                  checked={selected.has(file.path)}
                  onChange={(event) => toggleFile(file.path, event.target.checked)}
                />
                <span>
                  <strong>{file.path}</strong>
                  <small>{file.kind === "master" ? "PROTECTED MASTER" : file.kind}</small>
                </span>
                <b>{size(file.bytes)}</b>
              </label>
            ))}
            {end < sorted.length && <div style={{ height: (sorted.length - end) * ROW_HEIGHT }} aria-hidden="true" />}
          </>
        )}
      </div>
      <p className="storage-note">Cleaning only removes selected files within <code>video/out</code>. Masters are not deleted, and nothing outside this folder is touched.</p>
    </div>
  );
}
