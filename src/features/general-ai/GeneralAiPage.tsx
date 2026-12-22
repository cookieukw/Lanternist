import { useEffect, useMemo, useState } from "react";
import { Bot, FileText, RefreshCw, Send } from "lucide-react";
import { generalAiApi, type ContextFile } from "../../api/general-ai";

export function GeneralAiPage() {
  const [files, setFiles] = useState<ContextFile[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState("");
  const [filesRead, setFilesRead] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [error, setError] = useState("");

  async function loadFiles() {
    setLoadingFiles(true); setError("");
    try { setFiles((await generalAiApi.files()).files ?? []); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not list workspace."); }
    finally { setLoadingFiles(false); }
  }
  useEffect(() => { void loadFiles(); }, []);
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  async function ask() {
    if (!prompt.trim()) return;
    setLoading(true); setError(""); setAnswer(""); setFilesRead([]);
    try {
      const result = await generalAiApi.ask(prompt, selected);
      setAnswer(result.answer); setFilesRead(result.filesRead);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not query the AI."); }
    finally { setLoading(false); }
  }

  return <div className="feature-page general-ai-page">
    <header className="feature-page-head"><div><h1>General AI</h1><p>Talk to the project without mixing this AI with video automations.</p></div><button className="button-secondary" onClick={() => void loadFiles()} disabled={loadingFiles}><RefreshCw size={14} /> Refresh files</button></header>
    <div className="general-ai-layout">
      <section className="general-ai-request">
        <div className="general-ai-kicker"><Bot size={16} /><span>WORKSPACE CONSULTANT</span></div>
        <h2>What do you want to understand or change?</h2>
        <p>The first version is read-only: the AI analyzes the chosen files and proposes the path. It still doesn't change anything on its own.</p>
        <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="E.g.: see why the rough cut of this episode does not appear on the Web and propose the files that should be changed." />
        <div className="general-ai-actions"><span>{selected.length} file(s) in context</span><button className="button-primary" onClick={() => void ask()} disabled={loading || !prompt.trim()}><Send size={14} />{loading ? "Consulting…" : "Consult AI"}</button></div>
        {error && <div className="feature-error" role="alert">{error}</div>}
        {answer && <article className="general-ai-answer"><div className="eyebrow">RESPONSE · {filesRead.length} FILES READ</div><div className="general-ai-prose">{answer}</div><small>This answer is a proposal. No files were modified.</small></article>}
      </section>
      <aside className="general-ai-files"><div className="general-ai-files-head"><div><span className="eyebrow">CONTEXT</span><h3>Workspace files</h3></div><span>{files.length}</span></div><p>Select only what the AI needs to read. Secrets, app code and binary files are left out of this list.</p>{loadingFiles ? <div className="analytics-first-load"><span className="mini-spinner" /> Reading files…</div> : <div className="general-ai-file-list">{files.map((file) => <label key={file.path} className={selectedSet.has(file.path) ? "is-selected" : ""}><input type="checkbox" checked={selectedSet.has(file.path)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, file.path] : current.filter((item) => item !== file.path))} /><FileText size={14} /><span>{file.path}</span><small>{Math.ceil(file.size / 1024)} KB</small></label>)}</div>}</aside>
    </div>
  </div>;
}
