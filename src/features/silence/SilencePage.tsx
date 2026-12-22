import { useState } from "react";
import { Download, FileAudio, Scissors } from "lucide-react";
import { post } from "../../api/client";

type Track = { name: string; kind: string; duration: number; clips: Array<{ name: string; media_path?: string; duration: number }> };
type Timeline = { duration: number; tracks: Track[] };

export function SilencePage() {
  const [id, setId] = useState("");
  const [timeline, setTimeline] = useState<Timeline | null>(null);
  const [cuts, setCuts] = useState("[]");
  const [output, setOutput] = useState("");
  const [trackIndex, setTrackIndex] = useState(0);
  const [engine, setEngine] = useState<"groq" | "whisperx">("groq");
  const [message, setMessage] = useState("");
  const [messageKind, setMessageKind] = useState<"info" | "success" | "error">("info");
  const [busy, setBusy] = useState(false);

  async function importFile(file: File) {
    setBusy(true); setMessage(""); setMessageKind("info");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte);
      const data = await post<{ id: string; timeline: Timeline }>("/api/workspace/silence/import", { filename: file.name, contentBase64: btoa(binary) });
      setId(data.id); setTimeline(data.timeline); setOutput(""); setMessage("Imported timeline. Now select the voice track and analyze the pauses."); setMessageKind("success");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Failed to import timeline."); setMessageKind("error"); }
    finally { setBusy(false); }
  }

  async function analyze() {
    setBusy(true); setMessage(""); setMessageKind("info");
    try { const data = await post<{ cuts: number[][]; words: number }>(`/api/workspace/silence/${id}/analyze`, { trackIndex, engine, minimum: 0.6, padding: 0.12 }); setCuts(JSON.stringify(data.cuts, null, 2)); setMessage(`${engine === "groq" ? "Groq" : "WhisperX"} encontrou ${data.words} words and ${data.cuts.length} candidate pauses in the selected track.`); setMessageKind("success"); }
    catch (error) { setMessage(error instanceof Error ? error.message : `Failed to parse with ${engine === "groq" ? "Groq" : "WhisperX"}.`); setMessageKind("error"); }
    finally { setBusy(false); }
  }

  async function apply() {
    setBusy(true); setMessage(""); setMessageKind("info");
     try { const data = await post<{ output: string; summary: { removed: number; rate?: number } }>("/api/workspace/silence/apply", { id, cuts: JSON.parse(cuts) }); setOutput(data.output); setMessage(`Timeline exported successfully. ${data.summary.removed.toFixed(2)}s removed${data.summary.rate ? ` · cuts aligned to ${data.summary.rate} fps` : ""}. Video and audio were moved together.`); setMessageKind("success"); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Failed to apply cuts."); setMessageKind("error"); }
    finally { setBusy(false); }
  }

  async function downloadOutput() { if (!output) return; try { const response = await fetch(output); if (!response.ok) throw new Error("The exported file is not available."); const blob = await response.blob(); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = "silence-removed.otio"; link.click(); URL.revokeObjectURL(url); setMessage("Download started. The original timeline is preserved."); setMessageKind("success"); } catch (error) { setMessage(error instanceof Error ? error.message : "Could not download timeline."); setMessageKind("error"); } }

  return <div className="feature-page silence-page">
     <header className="silence-hero"><div><span className="eyebrow">AUDIO EDITING</span><h1>Remove silence</h1><p>Import a timeline from Kdenlive, analyze the pauses, and export an editable copy with video and audio shifted together.</p></div><div className="silence-hero-icon"><Scissors size={22} /></div></header>
    <div className="silence-steps"><div className={!timeline ? "active" : "done"}><b>01</b><span>Import</span></div><div className={timeline ? "active" : ""}><b>02</b><span>Review cuts</span></div><div className={output ? "done" : ""}><b>03</b><span>Export</span></div></div>
     {!timeline ? <section className="silence-empty"><div className="silence-empty-icon"><FileAudio size={24} /></div><h2>Start with your timeline</h2><p>Select the `.otio` file exported from Kdenlive. The original will be intact.</p><label className="button-primary"><FileAudio size={15} />{busy ? "Reading timeline…" : "Choose .otio file"}<input type="file" accept=".otio,application/json" hidden disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void importFile(file); }} /></label><small>Analysis can use Groq or WhisperX after import.</small></section> : <>
        <section className="silence-timeline"><div className="silence-section-head"><div><span className="eyebrow">IMPORTED TIMELINE</span><h2>{timeline.tracks.length} tracks</h2><p>{timeline.duration.toFixed(2)} seconds · select your voice track</p></div><div className="silence-analyze-actions"><select value={engine} onChange={(event) => setEngine(event.target.value as "groq" | "whisperx")} disabled={busy} aria-label="Transcription Engine"><option value="groq">Groq · Whisper large v3 Turbo</option><option value="whisperx">Remote WhisperX</option></select><button className="button-secondary" onClick={() => void analyze()} disabled={busy}><Scissors size={15} />{busy ? "Analyzing…" : "Analyze voice track"}</button></div></div>{timeline.tracks.map((track, index) => <label className={`silence-track ${trackIndex === index ? "is-selected" : ""}`} key={`${track.name}-${index}`}><input type="radio" name="silence-track" checked={trackIndex === index} onChange={() => setTrackIndex(index)} /><span className="silence-track-index">{String(index + 1).padStart(2, "0")}</span><span className="silence-track-copy"><strong>{track.name || `Track ${index + 1}`}</strong><small>{track.kind || "unidentified type"} · {track.clips.length} clips</small></span><b>{track.duration.toFixed(2)}s</b></label>)}</section>
        <section className="silence-cuts"><div><span className="eyebrow">CUT PLAN</span><h2>Review the intervals</h2><p>{(() => { try { return `${JSON.parse(cuts).length} candidate pauses found. The plan will be applied to all tracks.`; } catch { return "The plan contains an invalid format. Open advanced editing to fix."; } })()}</p></div><details className="silence-advanced"><summary>Edit advanced plan in JSON</summary><textarea value={cuts} onChange={(event) => { setCuts(event.target.value); setMessage(""); }} placeholder={'[[12.4, 14.8], [35.1, 38.0]]'} /></details><div className="silence-actions"><button className="button-primary" onClick={() => void apply()} disabled={busy || !id}><Scissors size={15} />{busy ? "Exporting…" : "Apply cuts to the copy"}</button>{output && <button className="button-secondary" onClick={() => void downloadOutput()}><Download size={15} /> Download new .otio</button>}</div></section>
    </>}
    {message && <div className={`silence-feedback silence-feedback--${messageKind}`} role={messageKind === "error" ? "alert" : "status"}><span>{messageKind === "success" ? "✓" : messageKind === "error" ? "!" : "i"}</span>{message}</div>}
  </div>;
}
