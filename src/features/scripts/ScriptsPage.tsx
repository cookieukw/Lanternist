import { useEffect, useMemo, useState } from "react";
import { Check, Edit3, FileText, List, Megaphone, Mic2, RefreshCw, Save, ShieldCheck, Sparkles, X } from "lucide-react";
import { scriptsApi, type NarrationPreview as Preview, type Script } from "../../api/scripts";
import { readPresentationPrivacy } from "../../lib/presentationPrivacy";
import { displayPhase } from "../../lib/display";
type Tab = "episodes" | "editor" | "tts" | "packaging";

function wordCount(value: string) { return value.trim().split(/\s+/).filter(Boolean).length; }
function duration(seconds: number) { return `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`; }
function scriptTone(script: Script) {
  const phase = (script.phase ?? "").toLocaleLowerCase();
  if (phase === "master-aprovado" || phase.includes("aprovado")) return "approved";
  if (phase.includes("roughcut")) return "roughcut";
  if (phase.includes("asset")) return "assets";
  if (phase.includes("checagem") || phase.includes("pesquis")) return "research";
  if (script.reference?.video_id) return "reference";
  return "draft";
}

export function ScriptsPage() {
  const privacy = readPresentationPrivacy();
  const [scripts, setScripts] = useState<Script[]>([]);
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogFilter, setCatalogFilter] = useState<"work" | "approved" | "reference" | "production" | "archive">("work");
  const [selectedId, setSelectedId] = useState("");
  const [tab, setTab] = useState<Tab>("episodes");
  const [draft, setDraft] = useState("");
  const [titleDraft, setTitleDraft] = useState("");
  const [titleSaving, setTitleSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [selectedText, setSelectedText] = useState("");
  const [instruction, setInstruction] = useState("");
  const [proposal, setProposal] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [regenerateOpen, setRegenerateOpen] = useState(false);
  const [regenerateInstruction, setRegenerateInstruction] = useState("Keep investigating, delve into cases, and write for approximately 8 minutes.");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [merchOpen, setMerchOpen] = useState(false);
  const [merchProduct, setMerchProduct] = useState("");
  const [merchPlacement, setMerchPlacement] = useState("end");
  const [merchSeconds, setMerchSeconds] = useState(30);
  const [merchInstruction, setMerchInstruction] = useState("");
  const [merchPreview, setMerchPreview] = useState("");
  const [merchBusy, setMerchBusy] = useState(false);
  const [packaging, setPackaging] = useState<{ exists: boolean; title: string; description: string; tags: string[]; location: string } | null>(null);
  const [titleOptions, setTitleOptions] = useState<string[]>([]);
  const [titlesBusy, setTitlesBusy] = useState(false);
  const [factBusy, setFactBusy] = useState(false);
  const [factSummary, setFactSummary] = useState("");
  const [factProposal, setFactProposal] = useState("");

  const script = scripts.find((item) => item.id === selectedId);
  const catalogScripts = useMemo(() => scripts.filter((item) => {
    const query = catalogQuery.trim().toLocaleLowerCase();
    const matchesQuery = !query || `${item.title} ${item.id} ${item.reference?.title ?? ""}`.toLocaleLowerCase().includes(query);
    const isReference = Boolean(item.reference?.video_id);
    const phase = (item.phase ?? "").toLocaleLowerCase();
    const archived = phase === "master-aprovado";
    const production = phase.includes("asset") || phase.includes("roughcut") || phase.includes("production") || phase.includes("producao");
    const approved = item.scriptApproved === true || phase === "roteiro-aprovado";
    const matchesFilter = catalogFilter === "work"
      ? !archived && !production
      : catalogFilter === "approved" ? approved && !archived
      : catalogFilter === "reference" ? isReference && !archived && !production
      : catalogFilter === "production" ? production
      : archived;
    return matchesQuery && matchesFilter;
  }), [scripts, catalogQuery, catalogFilter]);
  const draftWords = useMemo(() => wordCount(draft), [draft]);
  const headings = useMemo(() => {
    const found: Array<{ line: string; title: string; index: number }> = [];
    const pattern = /^(#{2,3})\s+(.+)$/gm;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(draft))) found.push({ line: match[0], title: match[2].trim(), index: match.index });
    return found;
  }, [draft]);
  const merchSections = useMemo(() => headings.filter((heading) => /intervalo|merchan|patroc|ebook/i.test(heading.title)), [headings]);
  const merchPreviewWords = useMemo(() => wordCount(merchPreview), [merchPreview]);
  const merchPlacementPercent = useMemo(() => {
    if (!draftWords) return null;
    if (merchPlacement === "start") return 0;
    if (merchPlacement === "end") return 100;
    const heading = headings.find((item) => `h:${item.index}` === merchPlacement);
    return heading ? Math.round(wordCount(draft.slice(0, heading.index)) / draftWords * 100) : null;
  }, [merchPlacement, draft, draftWords, headings]);

  async function load() {
    setLoading(true); setError("");
    try {
      const data = await scriptsApi.list();
      setScripts(data.scripts ?? []);
       const requested = localStorage.getItem("lanternist-selected-script");
       setSelectedId((current) => current || (requested && data.scripts?.some((item) => item.id === requested) ? requested : data.scripts?.[0]?.id) || "");
       if (requested) localStorage.removeItem("lanternist-selected-script");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Couldn't read the scripts."); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);
  useEffect(() => { if (script) { setDraft(script.content); setTitleDraft(script.title); } }, [script?.id]);
  useEffect(() => { if (!script) return; void scriptsApi.packaging(script.id).then(setPackaging).catch(() => setPackaging(null)); setTitleOptions([]); }, [script?.id]);

  async function openPreview() {
    if (!script) return;
    setTab("tts"); setPreviewLoading(true); setPreview(null); setError("");
    try {
      setPreview(await scriptsApi.preview(script.id));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not prepare preview."); }
    finally { setPreviewLoading(false); }
  }

  async function saveScript() {
    if (!script) return;
    setSaving(true); setMessage(""); setError("");
    try {
      const data = await scriptsApi.save(script.id, draft);
      setScripts((items) => items.map((item) => item.id === script.id ? { ...item, content: draft, updatedAt: data.updatedAt } : item));
      setMessage("Saved script and updated TTS preview. The dependent stages have been reopened.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save script."); }
    finally { setSaving(false); }
  }

  async function approveCurrentScript() {
    if (!script) return;
    try { await scriptsApi.approve(script.id); setScripts((items) => items.map((item) => item.id === script.id ? { ...item, scriptApproved: true, phase: "roteiro-aprovado" } : item)); setMessage("Script approved. Now open the TTS Preview and continue to Production."); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The script could not be approved."); }
  }

  async function saveTitle() {
    if (!script || !titleDraft.trim()) return;
    setTitleSaving(true); setError("");
    try { const data = await scriptsApi.rename(script.id, titleDraft); setScripts((items) => items.map((item) => item.id === script.id ? { ...item, title: data.title } : item)); setMessage("Title updated without changing the narrated text."); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update title."); }
    finally { setTitleSaving(false); }
  }

  async function askAi() {
    if (!script || !selectedText || !instruction) return;
    setAiBusy(true); setProposal(""); setError("");
    try {
      const data = await scriptsApi.review(script.id, selectedText, instruction);
      setProposal(data.proposal);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "AI review failed."); }
    finally { setAiBusy(false); }
  }

  function applyProposal() {
    if (!proposal || !selectedText) return;
    setDraft((value) => value.replace(selectedText, proposal)); setProposal(""); setSelectedText("");
    setMessage("Suggestion applied to the draft. Save to confirm.");
  }

  async function regenerate() {
    if (!script) return;
    setRegenerateOpen(false); setAiBusy(true); setMessage("Generating a new proposal lasting approximately 8 minutes…"); setError("");
    try {
      const data = await scriptsApi.regenerate(script.id, 8, regenerateInstruction);
      setDraft(data.content); setTab("editor"); setMessage(`Proposal ready, targeting ${data.targetWords} words. Review before saving.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Failed to regenerate the script."); }
    finally { setAiBusy(false); }
  }

  function selectScript(item: Script) { setSelectedId(item.id); setDraft(item.content); setTab("editor"); setMessage(""); setError(""); }

  function openMerch() {
    setMerchOpen(true); setMerchPreview(""); setError(""); setMessage("");
    const options = headings.filter((heading) => !merchSections.includes(heading));
    const midpoint = draft.length / 2;
    const middle = options.reduce<typeof options[number] | undefined>((closest, heading) =>
      !closest || Math.abs(heading.index - midpoint) < Math.abs(closest.index - midpoint) ? heading : closest, undefined);
    setMerchPlacement(middle ? `h:${middle.index}` : "end");
  }

  function placementLine() {
    if (merchPlacement === "end") return "end";
    if (merchPlacement === "start") return headings[0]?.line ?? "end";
    return headings.find((heading) => `h:${heading.index}` === merchPlacement)?.line ?? "end";
  }

  async function generateMerch() {
    if (!script || !merchProduct.trim()) return;
    setMerchBusy(true); setMerchPreview(""); setError(""); setMessage("");
    try {
      const data = await scriptsApi.merchandising(script.id, {
        content: draft,
        product: merchProduct.trim(),
        placement: placementLine(),
        seconds: merchSeconds,
        instruction: merchInstruction,
      });
      setMerchPreview(data.text);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not generate promo."); }
    finally { setMerchBusy(false); }
  }

  async function factCheckWholeScript() {
    if (!script) return;
    setFactBusy(true); setFactSummary(""); setError(""); setMessage("");
    try {
      const data = await scriptsApi.factCheck(script.id, draft);
      const confirmed = data.checks.filter((item) => item.status === "confirmado").length;
      const contradicted = data.checks.filter((item) => item.status === "contradito").length;
      const uncertain = data.checks.length - confirmed - contradicted;
      setFactSummary(`${confirmed} confirmed · ${contradicted} contradicted · ${uncertain} inconclusive. Review the changes and save when approved.`);
      setFactProposal(data.correctedContent);
      setMessage("Check completed. The corrected version is awaiting your approval.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Failed factual check."); }
    finally { setFactBusy(false); }
  }

  async function generateTitles() {
    if (!script) return;
    setTitlesBusy(true); setError("");
    try { setTitleOptions((await scriptsApi.generateTitles(script.id, draft)).titles); setTab("packaging"); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Failed to generate titles."); }
    finally { setTitlesBusy(false); }
  }

  async function chooseTitle(title: string) {
    if (!script) return;
    try { const data = await scriptsApi.savePackagingTitle(script.id, title); setPackaging((current) => current ? { ...current, title: data.title } : current); setMessage("Title chosen and saved in the episode packaging."); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save title."); }
  }

  function insertMerch() {
    if (!merchPreview.trim()) return;
    const at = merchPlacement === "end" || merchPlacement === "start" ? null : headings.find((heading) => `h:${heading.index}` === merchPlacement)?.index ?? null;
    const index = merchPlacement === "start" ? 0 : at ?? draft.length;
    const before = draft.slice(0, index).replace(/\s+$/, "");
    const after = draft.slice(index).replace(/^\s+/, "");
    const block = `## Intervalo — ${merchProduct.trim()}\n\n${merchPreview.trim()}\n\n`;
    setDraft(`${before ? `${before}\n\n` : ""}${block}${after}`);
    setMerchOpen(false); setMerchPreview("");
    setMessage("Promo inserted into the draft. Adjust the text, listen to the reading and only save when it's right — saving reopens the TTS.");
  }

  return <div className="feature-page scripts-page-v2">
    <header className="feature-page-head"><div><h1>Scripts</h1><p>Write, review and check exactly what will be narrated.</p><small className="scripts-flow-hint">Flow: check facts → apply and save → TTS preview → Production → generate narration.</small></div><button className="button-secondary" onClick={() => void load()}><RefreshCw size={14} /> Refresh</button></header>

    <nav className="scripts-tabs" aria-label="Script areas">
      <button className={tab === "episodes" ? "active" : ""} onClick={() => setTab("episodes")}><List size={15} /> Episodes <span>{scripts.length}</span></button>
      <button className={tab === "editor" ? "active" : ""} disabled={!script} onClick={() => setTab("editor")}><Edit3 size={15} /> Editor</button>
      <button className={tab === "tts" ? "active" : ""} disabled={!script} onClick={() => void openPreview()}><Mic2 size={15} /> TTS Preview</button>
      <button className={tab === "packaging" ? "active" : ""} disabled={!script} onClick={() => setTab("packaging")}><Sparkles size={15} /> Packaging</button>
    </nav>

    {message && <div className="inline-notice" role="status">{message}</div>}
    {error && <div className="feature-error" role="alert">{error}</div>}

    {tab === "episodes" && <section className="scripts-catalog">
       <div className="scripts-catalog-head"><div><h2>Scripts</h2><p>{catalogScripts.length} scripts in this view · masters and production are separated</p></div><div className="scripts-catalog-tools"><input aria-label="Search script" value={catalogQuery} onChange={(event) => setCatalogQuery(event.target.value)} placeholder="Search by title or slug" /><select aria-label="Filter scripts" value={catalogFilter} onChange={(event) => setCatalogFilter(event.target.value as typeof catalogFilter)}><option value="work">Work scripts</option><option value="approved">Approved scripts</option><option value="reference">Coming from reference</option><option value="production">In production</option><option value="archive">Masters / archive</option></select></div></div>
        {loading ? <div className="analytics-first-load"><span className="mini-spinner" /> Reading scripts…</div> : catalogScripts.length === 0 ? <div className="analytics-empty"><strong>No script in this view.</strong><p>Change the filter or search.</p></div> : <div className="scripts-catalog-list">{catalogScripts.map((item) => <button className={`script-catalog-row script-catalog-row--${scriptTone(item)}`} key={item.id} onClick={() => selectScript(item)}><span className="script-file-icon"><FileText size={16} /></span><span><strong className={privacy.hideTitles ? "privacy-blurred-text" : ""}>{item.title}</strong><small className={privacy.hideTitles ? "privacy-blurred-text" : ""}>{item.id}{item.reference?.video_id ? "· saved reference" : ""}</small></span><span className="script-dates"><small><i />{displayPhase(item.phase) || "no status"}</small><small>{item.wordCount?.toLocaleString("en-US") ?? "—"} words · {new Date(item.updatedAt).toLocaleDateString("en-US")}</small></span><Edit3 size={15} /></button>)}</div>}
    </section>}

    {tab === "editor" && script && <section className="script-workbench">
       <header className="script-workbench-head"><div><span className="eyebrow">EDITOR</span><div className="script-title-edit"><input className={privacy.hideTitles ? "privacy-blurred-input" : ""} value={titleDraft} onChange={(event) => setTitleDraft(event.target.value)} aria-label="Title of the script" /><button className="button-secondary" onClick={() => void saveTitle()} disabled={titleSaving || !titleDraft.trim() || titleDraft.trim() === script.title}>{titleSaving ? "Saving…" : "Save title"}</button></div><div className="script-workbench-meta"><span>{draftWords.toLocaleString("en-US")} words</span><span>~{Math.max(1, Math.round(draftWords / 150))} min</span><span>Modified {new Date(script.updatedAt).toLocaleString("en-US")}</span></div></div><div className="script-workbench-actions"><button className="button-secondary" onClick={() => setDraft(script.content)}><X size={14} /> Discard changes</button><button className="button-secondary" onClick={openMerch}><Megaphone size={14} /> Promo</button><button className="button-secondary" onClick={() => void factCheckWholeScript()} disabled={factBusy}><ShieldCheck size={14} />{factBusy ? "Checking script…" : "Check and correct script"}</button><button className="button-secondary" onClick={() => setRegenerateOpen(true)}><Sparkles size={14} /> Regenerate</button><button className="button-secondary" onClick={() => void approveCurrentScript()} disabled={!script.content.trim() || script.scriptApproved}><Check size={14} />{script.scriptApproved ? "Approved script" : "Approve script"}</button><button className="button-primary" onClick={() => void saveScript()} disabled={saving}><Save size={14} />{saving ? "Saving…" : "Save"}</button></div></header>
       {factSummary && <div className="inline-notice" role="status">{factSummary}</div>}
       {factProposal && <div className="script-fact-diff"><div><span className="eyebrow">FACT PROPOSAL</span><strong>The corrected version has not yet been applied.</strong><p>Compare in the editor before accepting. The original script remains intact until you confirm.</p></div><div className="script-fact-diff-actions"><button className="button-secondary" onClick={() => { setFactProposal(""); setFactSummary(""); }}>Discard proposal</button><button className="button-primary" onClick={() => { setDraft(factProposal); setFactProposal(""); setMessage("Factual correction applied to the draft. Save to confirm."); }}>Apply correction to editor</button></div></div>}
      {regenerateOpen && <div className="regenerate-panel"><div><span className="eyebrow">NEW VERSION</span><h3>Regenerate for 8 minutes</h3><p>The proposal opens in the editor and does not replace the file until you save.</p></div><textarea value={regenerateInstruction} onChange={(event) => setRegenerateInstruction(event.target.value)} /><div className="settings-actions"><button className="button-secondary" onClick={() => setRegenerateOpen(false)}>Cancel</button><button className="button-primary" onClick={() => void regenerate()} disabled={aiBusy}>{aiBusy ? "Generating…" : "Generate proposal"}</button></div></div>}
      {merchOpen && <div className="merch-panel">
        <div className="merch-panel-head"><div><span className="eyebrow">PROMO</span><h3>Insert offer into the script</h3><p>Channel standard: 60–85 words, 25–35 s, about halfway through the video, ending with a return to the episode. The excerpt becomes narration — the look continues to be that of the rough cut.</p></div>{merchSections.length > 0 && <span className="merch-existing">{merchSections.length} Promo block(s) already in the script</span>}</div>
        <div className="merch-fields">
          <label>Product or offer<input value={merchProduct} onChange={(event) => setMerchProduct(event.target.value)} placeholder="e.g. The Error Is on the Floor" /></label>
          <label>Where does it come in<select value={merchPlacement} onChange={(event) => setMerchPlacement(event.target.value)}><option value="start">Start of the script</option>{headings.filter((heading) => !merchSections.includes(heading)).map((heading) => <option key={`${heading.index}-${heading.title}`} value={`h:${heading.index}`}>Before “{heading.title}”</option>)}<option value="end">End of the script</option></select></label>
          <label>Duration<select value={merchSeconds} onChange={(event) => setMerchSeconds(Number(event.target.value))}><option value={25}>25 seconds · 60 words</option><option value={30}>30 seconds · 73 words</option><option value={35}>35 seconds · 85 words</option></select></label>
        </div>
        {merchPlacementPercent !== null && <p className={`merch-meter ${merchPlacementPercent >= 45 && merchPlacementPercent <= 60 ? "ok" : "warn"}`}>Estimated position: {merchPlacementPercent}% of video {merchPlacementPercent >= 45 && merchPlacementPercent <= 60 ? "· within the 45–60% range" : "· outside the recommended 45–60% range"}.</p>}
        <label>AI guidance (optional)<textarea value={merchInstruction} onChange={(event) => setMerchInstruction(event.target.value)} placeholder="e.g. connect with the previous case and cite the chapter about the stairs." /></label>
        {merchPreview && <><label>Promo text (editable)<textarea className="merch-preview" value={merchPreview} onChange={(event) => setMerchPreview(event.target.value)} /></label><p className={`merch-meter ${merchPreviewWords >= 60 && merchPreviewWords <= 85 ? "ok" : "warn"}`}>{merchPreviewWords} words · ~{Math.max(1, Math.round(merchPreviewWords / 145 * 60))} s {merchPreviewWords >= 60 && merchPreviewWords <= 85 ? "· within the standard" : "· outside the standard of 60–85 words"}</p></>}
        <div className="settings-actions"><button className="button-secondary" onClick={() => { setMerchOpen(false); setMerchPreview(""); }}>Cancel</button><button className="button-secondary" onClick={() => void generateMerch()} disabled={merchBusy || !merchProduct.trim()}>{merchBusy ? "Writing…" : merchPreview ? "Generate again" : "Generate promo"}</button><button className="button-primary" onClick={insertMerch} disabled={!merchPreview.trim() || merchBusy}>Insert into draft</button></div>
      </div>}
      <div className="script-workbench-body"><textarea className="script-main-editor" value={draft} onChange={(event) => setDraft(event.target.value)} onSelect={(event) => setSelectedText(event.currentTarget.value.slice(event.currentTarget.selectionStart, event.currentTarget.selectionEnd))} spellCheck /><aside className="script-review-panel"><span className="eyebrow">EXCERPT REVIEW</span><h3>{selectedText ? "Selected excerpt" : "Select in the editor"}</h3><div className={`selected-excerpt ${selectedText ? "has-text" : ""}`}>{selectedText || "Mark a sentence or paragraph to the left. The AI only changes this selection."}</div><label>What should change?<textarea value={instruction} onChange={(event) => setInstruction(event.target.value)} placeholder="E.g.: cut redundancy and preserve data." /></label><button className="button-primary" onClick={() => void askAi()} disabled={!selectedText || !instruction || aiBusy}>{aiBusy ? "Reviewing…" : "Generate proposal"}</button>{proposal && <div className="script-diff"><div><small>ORIGINAL</small><p>{selectedText}</p></div><div className="proposed"><small>PROPOSAL</small><p>{proposal}</p></div><div className="script-diff-actions"><button className="button-secondary" onClick={() => setProposal("")}>Reject</button><button className="button-primary" onClick={applyProposal}><Check size={14} /> Apply</button></div></div>}</aside></div>
    </section>}

     {tab === "packaging" && script && <section className="script-packaging-page">
       <header><div><span className="eyebrow">PACKAGING</span><h2>Title and description</h2><p>View the public description and generate five titles to choose from. Nothing changes until you select and save.</p></div><button className="button-primary" onClick={() => void generateTitles()} disabled={titlesBusy}>{titlesBusy ? "Generating…" : "Generate 5 titles"}</button></header>
       {packaging?.exists ? <><div className="packaging-current"><span className="eyebrow">CURRENT TITLE</span><strong>{packaging.title || "No title saved"}</strong><small>{packaging.location}</small><h3>Description</h3><p>{packaging.description || "No description in video/publication.json."}</p>{packaging.tags.length > 0 && <small>Tags: {packaging.tags.join(" · ")}</small>}</div><div className="packaging-title-options"><div className="eyebrow">TITLE OPTIONS</div>{titleOptions.length ? titleOptions.map((title, index) => <button className={title === packaging.title ? "selected" : ""} key={`${title}-${index}`} onClick={() => void chooseTitle(title)}><span>{String(index + 1).padStart(2, "0")}</span><strong>{title}</strong>{title === packaging.title && <Check size={15} />}</button>) : <p>Generate five options. The choice is saved in the publication metadata, without changing the video.</p>}</div></> : <div className="analytics-empty"><strong>This script does not yet have published packaging.</strong><p>Add title, description and tags in video/publication.json to enable this area.</p></div>}
     </section>}

     {tab === "tts" && script && <section className="tts-preview-page">
      <header><div><span className="eyebrow">TTS PREVIEW</span><h2>{script.title}</h2><p>This is the exact text that will be sent to the voice, without technical notes from the script.</p></div><button className="button-secondary" onClick={() => void openPreview()}><RefreshCw size={14} /> Reload</button></header>
      {previewLoading ? <div className="analytics-first-load"><span className="mini-spinner" /> Preparing the preview…</div> : preview && <><div className="tts-preview-stats"><span><b>{preview.words.toLocaleString("en-US")}</b> words</span><span><b>{duration(preview.estimatedSeconds)}</b> estimated</span><span><b>{preview.segments.length}</b> segments</span><span><b>{preview.voice}</b> voice</span></div><div className="tts-preview-warning"><Check size={15} /> Technical titles, delivery instructions and metadata do not enter the voiceover.</div><ol className="tts-segments">{preview.segments.map((segment, index) => <li key={segment.id}><div><span>{String(index + 1).padStart(2, "0")}</span><small>{segment.words} words · ~{duration(segment.duration)}</small></div><p>{segment.text}</p></li>)}</ol></>}
    </section>}
  </div>;
}
