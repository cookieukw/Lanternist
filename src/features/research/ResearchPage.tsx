import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, BarChart3, BookmarkPlus, Check, LayoutGrid, List, RefreshCw, Search, ShieldCheck, Sparkles, Trash2, X, Youtube } from "lucide-react";
import { ActionDialog } from "../../components/ActionDialog";
import { referencesApi, researchApi, type ChannelCompareResponse, type InterpretedSearch } from "../../api/research";
import type { Channel } from "../../api/types";
import { presentationTitle, readPresentationPrivacy } from "../../lib/presentationPrivacy";


type Quota = { date: string; used: number; limit: number; remaining: number };
type Result = {
  videoId: string; title: string; channelId: string; channelTitle: string; publishedAt: string;
  thumbnailUrl: string; views: number; subscribers: number; subscribersKnown: boolean; durationSeconds: number;
  outlierScore: number; sampleSize: number;
};
type ResearchPreset = { name: string; query: string; language: string; region: string; publishedDays: string; format: string; order: string; channelSize: string; maxPages: string; resultLimit: string; minOutlier: string };
type ResearchView = "videos" | "channels" | "facts";

const nf = new Intl.NumberFormat("en-US");
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const pagesForOutlier = (score: number, pages: number) => Math.max(pages, score >= 80 ? 3 : score >= 60 ? 2 : 1);

function durationLabel(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

function ageLabel(value: string) {
  const days = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 86_400_000));
  if (days < 1) return "today";
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.floor(days / 30)} months ago`;
  return `${Math.floor(days / 365)} years ago`;
}

export function ResearchPage({ channels, channelsLoaded, connecting, onConnect, onSaveReference }: {
  channels: Channel[]; channelsLoaded: boolean; connecting: boolean; onConnect: () => void;
  onSaveReference: (searchId: string, videoId: string) => Promise<void>;
}) {
  const [view, setView] = useState<ResearchView>("videos");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [channelId, setChannelId] = useState("");
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState("pt");
  const [region, setRegion] = useState("BR");
  const [publishedDays, setPublishedDays] = useState("365");
  const [format, setFormat] = useState("all");
  const [order, setOrder] = useState("relevance");
  const [channelSize, setChannelSize] = useState("all");
  const [maxPages, setMaxPages] = useState("1");
  const [resultLimit, setResultLimit] = useState("10");
  const [minOutlier, setMinOutlier] = useState("0");
  const [interpreting, setInterpreting] = useState(false);
  const [interpretation, setInterpretation] = useState<InterpretedSearch | null>(null);
  const [quota, setQuota] = useState<Quota | null>(null);
  const [lastUnits, setLastUnits] = useState<number | null>(null);
  const [results, setResults] = useState<Result[]>([]);
  const [searchId, setSearchId] = useState("");
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [savingId, setSavingId] = useState("");
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const [presets, setPresets] = useState<ResearchPreset[]>(() => { try { return JSON.parse(localStorage.getItem("lanternist-radar-presets") ?? "[]"); } catch { return []; } });
  const [presetDialog, setPresetDialog] = useState<"save" | "delete" | null>(null);
  const [presetName, setPresetName] = useState("");
  const [selectedPreset, setSelectedPreset] = useState("");
  const [presetBusy, setPresetBusy] = useState(false);
  const [compareIds, setCompareIds] = useState("");
  const [compareDays, setCompareDays] = useState("365");
  const [compareTimeZone, setCompareTimeZone] = useState("America/Sao_Paulo");
  const [comparison, setComparison] = useState<ChannelCompareResponse | null>(null);
  const [comparing, setComparing] = useState(false);
  const [comparisonUpdatedAt, setComparisonUpdatedAt] = useState<Date | null>(null);
  const [factClaims, setFactClaims] = useState("");
  const [factSources, setFactSources] = useState("");
  const [factResult, setFactResult] = useState<Awaited<ReturnType<typeof researchApi.factCheck>> | null>(null);
  const [factBusy, setFactBusy] = useState(false);
  const [cacheBusy, setCacheBusy] = useState(false);
  const [cacheMessage, setCacheMessage] = useState("");
  const interpretationSnapshot = useRef<{ language: string; region: string; publishedDays: string; format: string; order: string; channelSize: string; maxPages: string; resultLimit: string; minOutlier: string } | null>(null);
  function discardInterpretation() {
    const snapshot = interpretationSnapshot.current;
    setInterpretation(null);
    if (snapshot) {
      setLanguage(snapshot.language); setRegion(snapshot.region); setPublishedDays(snapshot.publishedDays);
      setFormat(snapshot.format); setOrder(snapshot.order); setChannelSize(snapshot.channelSize);
      setMaxPages(snapshot.maxPages); setResultLimit(snapshot.resultLimit); setMinOutlier(snapshot.minOutlier);
    }
    interpretationSnapshot.current = null;
  }
  function presetConfig(): ResearchPreset { return { name: "", query, language, region, publishedDays, format, order, channelSize, maxPages, resultLimit, minOutlier }; }
  function savePreset() { setPresetName(""); setPresetBusy(false); setPresetDialog("save"); }
  async function confirmSavePreset() {
    const name = presetName.trim();
    if (!name || presetBusy) return;
    const preset = { ...presetConfig(), name };
    setPresetBusy(true);
    try {
      await researchApi.savePreset(preset);
      const next = [...presets.filter((item) => item.name !== name), preset];
      setPresets(next);
      setSelectedPreset(name);
      localStorage.setItem("lanternist-radar-presets", JSON.stringify(next));
      setPresetDialog(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the preset.");
    } finally {
      setPresetBusy(false);
    }
  }
  function applyPreset(preset: ResearchPreset) {
    setQuery(preset.query);
    setLanguage(preset.language);
    setRegion(preset.region);
    setPublishedDays(preset.publishedDays);
    setFormat(preset.format);
    setOrder(preset.order);
    setChannelSize(preset.channelSize);
    setMaxPages(preset.maxPages);
    setResultLimit(preset.resultLimit || "10");
    setMinOutlier(preset.minOutlier || "0");
    interpretationSnapshot.current = null;
    setInterpretation(null);
  }
  function deletePreset() {
    const target = presets.some((item) => item.name === selectedPreset) ? selectedPreset : presets[0]?.name ?? "";
    setPresetName(target);
    setPresetBusy(false);
    setPresetDialog("delete");
  }
  async function confirmDeletePreset() {
    if (!presetName || presetBusy) return;
    setPresetBusy(true);
    try {
      await researchApi.removePreset(presetName);
      const next = presets.filter((item) => item.name !== presetName);
      setPresets(next);
      if (selectedPreset === presetName) setSelectedPreset("");
      localStorage.setItem("lanternist-radar-presets", JSON.stringify(next));
      setPresetDialog(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete the preset.");
    } finally {
      setPresetBusy(false);
    }
  }

  useEffect(() => {
    if (!channelId && channels[0]) setChannelId(channels[0].channelId);
  }, [channels, channelId]);
  useEffect(() => {
    researchApi.presets().then((data) => {
      if (!Array.isArray(data.presets)) return;
      setPresets((current) => {
        const merged = [...current];
        for (const preset of data.presets) {
          if (!merged.some((item) => item.name === preset.name)) {
            merged.push({ ...preset, publishedDays: String(preset.publishedDays), maxPages: String(preset.maxPages), resultLimit: String(preset.resultLimit ?? 10), minOutlier: String(preset.minOutlier ?? 0) });
          }
        }
        localStorage.setItem("lanternist-radar-presets", JSON.stringify(merged));
        return merged;
      });
    }).catch(() => undefined);
    researchApi.quota().then((data) => setQuota(data)).catch(() => undefined);
    referencesApi.list().then((data) => setSavedIds(new Set(data.references.map((item) => item.videoId)))).catch(() => undefined);
  }, []);

  const estimatedUnits = Number(maxPages) * 102;
  const quotaPercent = quota ? Math.min(100, quota.used / quota.limit * 100) : 0;
  const quotaBlocked = quota?.remaining === 0;
  const visibleResults = useMemo(() => results, [results]);
  const privacy = readPresentationPrivacy();

  async function compareChannels(refresh = false) {
    const ids = compareIds.split(/[\s,;]+/).map((value) => value.trim()).filter(Boolean);
    if (ids.length < 2) { setError("Enter at least two channel IDs (UC...)."); return; }
    if (!channelId) { setError("Connect a YouTube account to authorize the query."); return; }
    setComparing(true); setError("");
    try {
      setComparison(await researchApi.compare({ authChannelId: channelId, channelIds: ids, publishedDays: Number(compareDays), maxVideos: 100, timeZone: compareTimeZone, refresh }));
      setComparisonUpdatedAt(new Date());
    } catch (cause) { setComparison(null); setError(cause instanceof Error ? cause.message : "Could not compare the channels."); }
    finally { setComparing(false); }
  }

  async function factCheck() {
    const claims = factClaims.split(/\n+/).map((claim, index) => ({ id: `claim-${index + 1}`, claim: claim.trim() })).filter((item) => item.claim);
    const sources = factSources.split(/\n+/).map((url) => url.trim()).filter(Boolean).map((url) => ({ url }));
    if (!claims.length || !sources.length) { setError("Enter claims and at least one source URL."); return; }
    setFactBusy(true); setError("");
    try { setFactResult(await researchApi.factCheck({ claims, sources })); }
    catch (cause) { setFactResult(null); setError(cause instanceof Error ? cause.message : "Could not check the claims."); }
    finally { setFactBusy(false); }
  }

  async function clearSearchCache() {
    if (cacheBusy) return;
    setCacheBusy(true); setCacheMessage("");
    try {
      const data = await researchApi.clearCache();
      setCacheMessage(data.removed ? `${data.removed} cache entr${data.removed === 1 ? "y" : "ies"} removed. The next search will query YouTube again.` : "The cache was already empty.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not clear the search cache.");
    } finally { setCacheBusy(false); }
  }

  async function interpret() {
    if (query.trim().length < 3) { setError("Describe in one sentence what you want to find."); return; }
    if (!interpretationSnapshot.current) interpretationSnapshot.current = { language, region, publishedDays, format, order, channelSize, maxPages, resultLimit, minOutlier };
    setInterpreting(true); setError("");
    try {
      const data = await researchApi.interpret(query, {
        language, region, publishedDays: Number(publishedDays), format, order, channelSize,
        maxPages: Number(maxPages), resultLimit: Number(resultLimit), minOutlier: Number(minOutlier),
      });
      setInterpretation(data);
      setLanguage(data.language);
      setRegion(data.region);
      setPublishedDays(String(data.publishedDays));
      setFormat(data.format);
      setOrder(data.order);
      setChannelSize(data.channelSize);
      setMaxPages(String(pagesForOutlier(data.minOutlier, data.maxPages)));
      setResultLimit(String(data.resultLimit));
      setMinOutlier(String(data.minOutlier));
    } catch (cause) {
      setInterpretation(null);
      setError(cause instanceof Error ? cause.message : "Could not interpret the search with AI.");
    } finally { setInterpreting(false); }
  }

  async function search(event: FormEvent) {
    event.preventDefault();
    if (!channelId) { setError("Connect a YouTube account before searching."); return; }
    if (!interpretation) { setError("Interpret the search with AI before querying YouTube."); return; }
    const effectiveQuery = interpretation?.query.trim() || query.trim();
    if (effectiveQuery.length < 2) { setError("Type at least 2 characters to search."); return; }
    setSearching(true); setError("");
    try {
      const data = await researchApi.search({ query: effectiveQuery, channelId, language, region, publishedDays: Number(publishedDays), format, order, channelSize, maxPages: Number(maxPages), resultLimit: Number(resultLimit), minOutlier: Number(minOutlier), refresh: false });
      setResults((data.results ?? []) as Result[]); setSearchId(data.searchId ?? ""); setSearched(true); setQuota(data.quota ?? null);
      setLastUnits(Number(data.unitsConsumed ?? 0));
    } catch (cause) {
      setResults([]); setSearched(true);
      setError(cause instanceof Error ? cause.message : "Failed to search YouTube.");
      const q = await researchApi.quota().catch(() => null);
      if (q) setQuota(q);
    } finally { setSearching(false); }
  }

  async function save(searchIdValue: string, videoId: string) {
    setSavingId(videoId); setError("");
    try {
      await onSaveReference(searchIdValue, videoId);
      setSavedIds((current) => new Set(current).add(videoId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this reference.");
    } finally { setSavingId(""); }
  }

  function SearchResultThumb({ item }: { item: Result }) {
    return (
      <a className={`thumb media-thumb ${privacy.blurImages ? "is-privacy-blurred" : ""}`} href={`https://www.youtube.com/watch?v=${item.videoId}`} target="_blank" rel="noreferrer" aria-label={`Open ${item.title} on YouTube`}>
        <img src={item.thumbnailUrl} alt="" />
        <span className="duration">{durationLabel(item.durationSeconds)}</span>
        <ArrowUpRight size={16} className="result-open" aria-hidden="true" />
      </a>
    );
  }

  function SearchResultRow({ item }: { item: Result }) {
    return (
      <div className="video-row">
        <SearchResultThumb item={item} />
        <div className="grow">
          <a className={`result-title ${privacy.hideTitles ? "privacy-blurred-text" : ""}`} href={`https://www.youtube.com/watch?v=${item.videoId}`} target="_blank" rel="noreferrer">{item.title}</a>
          <span className="muted">{item.channelTitle}</span>
          <div className="video-meta">
            <span>{compact.format(item.views)} views</span>
            <span>{item.subscribersKnown ? `${compact.format(item.subscribers)} subscribers` : "hidden subscribers"}</span>
            <span>{ageLabel(item.publishedAt)}</span>
          </div>
          <div className="row wrap result-row-meta">
            <span className="score"><BarChart3 size={15} aria-hidden="true" /> Outlier {item.outlierScore.toFixed(1)}</span>
            <span className="subtle small-copy">sample of {item.sampleSize} videos from the channel</span>
          </div>
        </div>
        <div className="row row-action">
          <button type="button" className={`btn ${savedIds.has(item.videoId) ? "tonal" : "outline"}`} onClick={() => void save(searchId, item.videoId)} disabled={savedIds.has(item.videoId) || savingId === item.videoId}>
            {savedIds.has(item.videoId) ? <Check size={16} aria-hidden="true" /> : <BookmarkPlus size={16} aria-hidden="true" />}
            {savedIds.has(item.videoId) ? "Saved" : savingId === item.videoId ? "Saving…" : "Save reference"}
          </button>
          <a className="icon-btn" href={`https://www.youtube.com/watch?v=${item.videoId}`} target="_blank" rel="noreferrer" aria-label={`Open ${item.title} on YouTube`}>
            <ArrowUpRight size={19} aria-hidden="true" />
          </a>
        </div>
      </div>
    );
  }

  function SearchResultCard({ item }: { item: Result }) {
    return (
      <div className="video-card">
        <SearchResultThumb item={item} />
        <div className="card-info">
          <a className={`result-title ${privacy.hideTitles ? "privacy-blurred-text" : ""}`} href={`https://www.youtube.com/watch?v=${item.videoId}`} target="_blank" rel="noreferrer">{item.title}</a>
          <div className="muted">{item.channelTitle}</div>
          <div className="video-meta">
            <span>{compact.format(item.views)} views</span>
            <span>{item.subscribersKnown ? `${compact.format(item.subscribers)} subscribers` : "hidden subscribers"}</span>
            <span>{ageLabel(item.publishedAt)}</span>
          </div>
          <div className="row between card-score-row">
            <span className="score"><BarChart3 size={15} aria-hidden="true" /> Outlier {item.outlierScore.toFixed(1)}</span>
            <button type="button" className={`icon-btn ${savedIds.has(item.videoId) ? "active" : ""}`} onClick={() => void save(searchId, item.videoId)} disabled={savedIds.has(item.videoId) || savingId === item.videoId} aria-label={savedIds.has(item.videoId) ? "Saved" : "Save reference"} title={savedIds.has(item.videoId) ? "Saved" : "Save reference"}>
              {savedIds.has(item.videoId) ? <Check size={18} aria-hidden="true" /> : <BookmarkPlus size={18} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="feature-page research-page" tabIndex={0} aria-label="Research content">
      <div className="page-header">
        <div>
          <h1>Research</h1>
          <p className="subtitle">Find comparable videos. The score only compares results from this search.</p>
        </div>
        <div className="quota" title={quota ? `${nf.format(quota.used)} of ${nf.format(quota.limit)} local units registered today (Pacific time). The Google project quota is shared and enforced by Google.` : "Reading local quota…"}>
          <span className="primary-text"><BarChart3 size={18} aria-hidden="true" /></span>
          <div className="progress"><span style={{ width: `${quotaPercent}%` }} /></div>
          <span className="count">{quota ? `${nf.format(quota.remaining)} left` : "Reading…"}</span>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Research views">
        <button type="button" role="tab" aria-selected={view === "videos"} className={`tab ${view === "videos" ? "active" : ""}`} onClick={() => setView("videos")}><Search size={18} aria-hidden="true" /> Videos</button>
        <button type="button" role="tab" aria-selected={view === "channels"} className={`tab ${view === "channels" ? "active" : ""}`} onClick={() => setView("channels")}><BarChart3 size={18} aria-hidden="true" /> Channel radar</button>
        <button type="button" role="tab" aria-selected={view === "facts"} className={`tab ${view === "facts" ? "active" : ""}`} onClick={() => setView("facts")}><ShieldCheck size={18} aria-hidden="true" /> Fact-check</button>
      </div>

      {!channelsLoaded ? (
        <div className="panel empty"><span className="mini-spinner" /><strong>Reading authorized accounts on this computer…</strong></div>
      ) : !channels.length ? (
        <div className="panel empty">
          <span className="drop-icon"><Youtube size={26} aria-hidden="true" /></span>
          <div><strong>Connect an account to research</strong><p>The API uses this person's authorization. Results and references stay in the local profile.</p></div>
          <button type="button" className="btn secondary" onClick={onConnect} disabled={connecting}>{connecting ? "Waiting for authorization…" : "Connect YouTube account"}</button>
        </div>
      ) : (
        <>
          {view === "videos" && (
            <section>
              <form className="panel research-form m3-search-panel" onSubmit={search}>
                <div className="row wrap search-row">
                  <div className="searchbox grow">
                    <Search size={20} aria-hidden="true" />
                    <input value={query} onChange={(event) => { if (interpretation) discardInterpretation(); setQuery(event.target.value); }} placeholder="Topic, audience or search query" maxLength={500} aria-label="Research topic" />
                  </div>
                  <button type="button" className="btn tonal" onClick={() => void interpret()} disabled={interpreting || query.trim().length < 3}>
                    {interpreting ? <span className="mini-spinner" /> : <Sparkles size={17} aria-hidden="true" />}
                    {interpreting ? "Interpreting…" : "Interpret with AI"}
                  </button>
                  <button type="submit" className="btn primary" disabled={searching || quotaBlocked || !interpretation} title={!interpretation ? "Interpret the search with AI first" : quotaBlocked ? "The local YouTube quota is exhausted" : undefined}>
                    {searching ? <span className="mini-spinner" /> : <Search size={18} aria-hidden="true" />}
                    {searching ? "Searching…" : "Search videos"}
                  </button>
                </div>
                <p className="panel-note search-hint">Write in natural language. AI defines the query, filters and number of results. You can review everything before spending quota.</p>

                {interpretation && (
                  <div className="research-interpretation">
                    <div className="research-interpretation-head">
                      <div><span className="eyebrow">AI-DEFINED QUERY</span><input className="research-interpretation-query" aria-label="Query that will be sent to YouTube" value={interpretation.query} onChange={(event) => setInterpretation((current) => current ? { ...current, query: event.target.value } : current)} /></div>
                      <button type="button" className="btn text compact" onClick={discardInterpretation}><X size={15} aria-hidden="true" /> Discard</button>
                    </div>
                    {interpretation.explanation && <p>{interpretation.explanation}</p>}
                    {interpretation.categories?.length > 0 && <div className="research-category-block"><span className="eyebrow">DETECTED TOPICS</span><div className="research-category-chips" aria-label="Topics detected by AI">{interpretation.categories.map((category) => <span className="research-category-chip" key={category}>{category}</span>)}</div></div>}
                    {interpretation.instructions && <p className="research-interpretation-tip"><Sparkles size={14} aria-hidden="true" />{interpretation.instructions}</p>}
                  </div>
                )}

                <div className="section-controls">
                  <details className="collapse">
                    <summary><span><Search size={17} aria-hidden="true" /> Filters</span><span className="subtle small-copy">min outlier {minOutlier} · {maxPages} {Number(maxPages) === 1 ? "page" : "pages"}</span></summary>
                    <div className="collapse-body">
                      <div className="research-filters">
                        <label className="field"><span>Research account</span><select value={channelId} onChange={(event) => setChannelId(event.target.value)}>{channels.map((channel, index) => <option key={channel.channelId} value={channel.channelId}>{privacy.hideTitles ? `Channel ${index + 1}` : channel.title}</option>)}</select></label>
                        <label className="field"><span>Duration</span><select value={format} onChange={(event) => setFormat(event.target.value)}><option value="all">Any duration</option><option value="under3">Up to 3 minutes</option><option value="over3">Over 3 minutes</option><option value="3to8">3–8 minutes</option><option value="8to15">8–15 minutes</option><option value="15to20">15–20 minutes</option><option value="20to30">20–30 minutes</option><option value="over30">Over 30 minutes</option></select></label>
                        <label className="field"><span>Channel</span><select value={channelSize} onChange={(event) => setChannelSize(event.target.value)}><option value="all">Any size</option><option value="small">Under 10k subscribers</option><option value="medium">10k–100k subscribers</option><option value="large">100k or more</option></select></label>
                        <label className="field"><span>Minimum outlier</span><select value={minOutlier} onChange={(event) => { const value = event.target.value; setMinOutlier(value); setMaxPages((current) => String(pagesForOutlier(Number(value), Number(current) || 1))); }}><option value="0">Any score</option><option value="50">50 or more</option><option value="60">60 or more</option><option value="70">70 or more</option><option value="80">80 or more</option><option value="90">90 or more</option></select></label>
                        <label className="field"><span>Published in the last</span><select value={publishedDays} onChange={(event) => setPublishedDays(event.target.value)}><option value="1">24 hours</option><option value="7">1 week</option><option value="14">2 weeks</option><option value="21">3 weeks</option><option value="28">4 weeks</option><option value="30">30 days</option><option value="90">90 days</option><option value="365">12 months</option><option value="1825">5 years</option></select></label>
                        <label className="field"><span>Sort by</span><select value={order} onChange={(event) => setOrder(event.target.value)}><option value="relevance">Relevance</option><option value="date">Newest</option><option value="viewCount">Most viewed</option><option value="rating">Rating</option></select></label>
                        <label className="field"><span>Language</span><select value={language} onChange={(event) => setLanguage(event.target.value)}><option value="ALL">Any language</option><option value="pt">Portuguese</option><option value="en">English</option><option value="es">Spanish</option><option value="ja">Japanese</option></select></label>
                        <label className="field"><span>Region</span><select value={region} onChange={(event) => setRegion(event.target.value)}><option value="ALL">Any region</option><option value="BR">Brazil</option><option value="US">United States</option><option value="GB">United Kingdom</option><option value="JP">Japan</option><option value="PT">Portugal</option></select></label>
                        <label className="field"><span>Pages (max 50 each){Number(minOutlier) >= 60 ? ` · recommended: ${Number(minOutlier) >= 80 ? 3 : 2}` : ""}</span><select value={maxPages} onChange={(event) => setMaxPages(event.target.value)}>{[1,2,3,4,5].map((n) => <option key={n} value={n}>{n} {n === 1 ? "page" : "pages"}</option>)}</select></label>
                        <label className="field"><span>Results</span><select value={resultLimit} onChange={(event) => setResultLimit(event.target.value)}>{[5,10,15,20,25,30,35,40,45,50].map((n) => <option key={n} value={n}>{n} videos</option>)}</select></label>
                      </div>
                    </div>
                  </details>

                  <details className="collapse">
                    <summary><span><BookmarkPlus size={17} aria-hidden="true" /> Presets</span><span className="subtle small-copy">{presets.length} saved</span></summary>
                    <div className="collapse-body research-presets-row">
                      <label className="field grow"><span>Saved configuration</span><select value={selectedPreset} onChange={(event) => { const name = event.target.value; setSelectedPreset(name); const preset = presets.find((item) => item.name === name); if (preset) applyPreset(preset); }}><option value="">Choose a saved configuration</option>{presets.map((preset) => <option key={preset.name} value={preset.name}>{preset.name}</option>)}</select></label>
                      <div className="row wrap">
                        <button type="button" className="btn outline compact" onClick={savePreset}>Save current configuration</button>
                        {presets.length > 0 && <button type="button" className="btn text compact" onClick={deletePreset}>Delete preset</button>}
                        <button type="button" className="btn text compact" onClick={() => void clearSearchCache()} disabled={cacheBusy}><Trash2 size={15} aria-hidden="true" />{cacheBusy ? "Clearing…" : "Clear search cache"}</button>
                      </div>
                      {cacheMessage && <span className="panel-note">{cacheMessage}</span>}
                    </div>
                  </details>
                </div>

                <div className="research-submit-row">
                  <span>{interpretation ? <>Estimated maximum for this search: <strong>{nf.format(estimatedUnits)} units</strong> (cache can reduce usage).</> : "Interpret the search with the AI to unlock the query."}</span>
                </div>
              </form>

              {error && <div className="notice warn" role="alert">{error}</div>}
              {searched && (
                <div className="section">
                  <div className="search-results-head row wrap">
                    <h2>{visibleResults.length} videos found</h2>
                    <span className="muted">{lastUnits === null ? "" : `${nf.format(lastUnits)} units used in this search`}</span>
                    <span className="spacer" />
                    <div className="segments">
                      <button type="button" className={`segment ${viewMode === "list" ? "active" : ""}`} onClick={() => setViewMode("list")} aria-label="List view" title="List view"><List size={16} aria-hidden="true" /></button>
                      <button type="button" className={`segment ${viewMode === "grid" ? "active" : ""}`} onClick={() => setViewMode("grid")} aria-label="Grid view" title="Grid view"><LayoutGrid size={16} aria-hidden="true" /></button>
                    </div>
                  </div>
                  {visibleResults.length === 0 && !error ? (
                    <div className="panel empty">
                      <span className="drop-icon"><Search size={26} aria-hidden="true" /></span>
                      <div>
                        <strong>{Number(minOutlier) > 0 ? `No video with outlier ${minOutlier} or higher` : "No results with these filters"}</strong>
                        <p>{Number(minOutlier) >= 60 ? `The minimum score requires a larger sample. The search used ${maxPages} ${Number(maxPages) === 1 ? "page" : "pages"}; try ${Number(minOutlier) >= 80 ? 3 : 2} pages or more, or widen the period.` : "Try widening the period, changing the region or removing a filter."}</p>
                      </div>
                    </div>
                  ) : viewMode === "list" ? (
                    <div className="panel flush">{visibleResults.map((item) => <SearchResultRow item={item} key={item.videoId} />)}</div>
                  ) : (
                    <div className="thumbnail-grid">{visibleResults.map((item) => <SearchResultCard item={item} key={item.videoId} />)}</div>
                  )}
                  <p className="research-disclaimer">Outlier is an exploratory comparison of views, velocity and subscribers among the videos in this search. It does not represent retention, revenue, CTR or private performance of other channels.</p>
                </div>
              )}
            </section>
          )}

          {view === "channels" && (
            <section className="panel">
              <div className="panel-title">
                <div><h2>Compare channels</h2><p className="panel-note">Outliers, cadence, days and posting hours using public data only.</p></div>
                {comparisonUpdatedAt && <span className="muted small-copy">Updated {comparisonUpdatedAt.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}</span>}
              </div>
              <div className="research-compare-form">
                <label className="field"><span>Channel IDs</span><input value={compareIds} onChange={(event) => setCompareIds(event.target.value)} placeholder="UC... , UC..." /></label>
                <label className="field"><span>Period</span><select value={compareDays} onChange={(event) => setCompareDays(event.target.value)}><option value="90">90 days</option><option value="365">12 months</option><option value="730">2 years</option><option value="1825">5 years</option></select></label>
                <label className="field"><span>Time zone</span><input value={compareTimeZone} onChange={(event) => setCompareTimeZone(event.target.value)} /></label>
                <div className="research-compare-actions"><button type="button" className="btn primary" onClick={() => void compareChannels()} disabled={comparing}>{comparing ? "Comparing…" : "Compare channels"}</button>{comparison && <button type="button" className="btn outline" onClick={() => void compareChannels(true)} disabled={comparing}><RefreshCw size={16} className={comparing ? "is-spinning" : ""} aria-hidden="true" />{comparing ? "Updating…" : "Refresh stats"}</button>}</div>
              </div>
              {comparison && <div className="research-compare-results">{comparison.channels.map((channel) => (
                <article className="research-channel-card" key={channel.channelId}>
                  <div className="research-channel-card-head">
                    <div><strong className={privacy.hideTitles ? "privacy-blurred-text" : ""}>{presentationTitle(channel.channelTitle, privacy.hideTitles)}</strong><small className={privacy.hideTitles ? "privacy-blurred-text" : ""}>{channel.channelId}</small></div>
                    <span>{channel.videoCount} videos · {channel.videosPerWeek}/week</span>
                  </div>
                  <div className="research-channel-metrics">
                    <span><b>{channel.subscribersKnown ? compact.format(channel.subscribers) : "—"}</b> subscribers</span>
                    <span><b>{compact.format(channel.totalViews)}</b> views in period</span>
                    <span><b>{compact.format(channel.averageViews)}</b> average views</span>
                    <span><b>{compact.format(channel.medianViews)}</b> median views</span>
                    <span><b>{channel.viewsPerSubscriber === null ? "—" : `${channel.viewsPerSubscriber.toFixed(1)}×`}</b> views/subscriber</span>
                    <span><b>{channel.medianDaysBetweenPosts === null ? "—" : `${channel.medianDaysBetweenPosts} d`}</b> between posts</span>
                    <span><b>{channel.topPostingWeekdays.join(", ") || "—"}</b> top days</span>
                    <span><b>{channel.topPostingHours.map((hour) => `${String(hour).padStart(2, "0")}h`).join(", ") || "—"}</b> top hours</span>
                  </div>
                  <div className="research-channel-top"><span className="eyebrow">TOP OUTLIERS</span>{channel.topVideos.slice(0, 3).map((video) => <div key={video.videoId}><strong>{video.outlierScore.toFixed(1)}</strong><span className={privacy.hideTitles ? "privacy-blurred-text" : ""}>{video.title} · {compact.format(video.views)} views</span></div>)}</div>
                </article>
              ))}</div>}
            </section>
          )}

          {view === "facts" && (
            <section className="panel">
              <div className="panel-title">
                <div><h2>Check claims</h2><p className="panel-note">AI can only classify what is supported by the URLs you provide. Without a source, the result stays inconclusive.</p></div>
                <span className="status-icon"><ShieldCheck size={21} aria-hidden="true" /></span>
              </div>
              <div className="research-fact-form">
                <label className="field"><span>Claims, one per line</span><textarea value={factClaims} onChange={(event) => setFactClaims(event.target.value)} placeholder={"The construction began in 1969.\nThe channel reopened in 2020."} /></label>
                <label className="field"><span>Source URLs, one per line</span><textarea value={factSources} onChange={(event) => setFactSources(event.target.value)} placeholder="https://..." /></label>
                <button type="button" className="btn primary" onClick={() => void factCheck()} disabled={factBusy}>{factBusy ? "Checking…" : "Check claims"}</button>
              </div>
              {factResult && <div className="research-fact-results">{factResult.checks.map((check, index) => (
                <article key={check.id ?? index} className={`research-fact-item research-fact-item--${check.status ?? "inconclusivo"}`}>
                  <strong>{factResult.claims[index]?.claim ?? check.id}</strong>
                  <span>{check.status ?? "inconclusivo"} · {Math.round(Number(check.confidence ?? 0) * 100)}% confidence</span>
                  {check.note && <p>{check.note}</p>}
                  {check.evidence?.map((evidence, evidenceIndex) => <small key={evidenceIndex}>{evidence.quote ?? ""} · {evidence.sourceUrl ?? "provided source"}</small>)}
                </article>
              ))}</div>}
            </section>
          )}
        </>
      )}

      <ActionDialog open={presetDialog === "save"} title="Save research preset" description="Store this combination of topic, language, region and filters in your local profile." confirmLabel={presetBusy ? "Saving…" : "Save preset"} confirmDisabled={!presetName.trim() || presetBusy} onClose={() => setPresetDialog(null)} onConfirm={() => void confirmSavePreset()}><label className="dialog-field">Preset name<input autoFocus value={presetName} onChange={(event) => setPresetName(event.target.value)} placeholder="e.g. Strange architecture · US" /></label></ActionDialog>
      <ActionDialog open={presetDialog === "delete"} title="Delete preset?" description="The configuration will be removed from this local profile only." confirmLabel={presetBusy ? "Deleting…" : "Delete preset"} variant="danger" confirmDisabled={!presetName || presetBusy} onClose={() => setPresetDialog(null)} onConfirm={() => void confirmDeletePreset()}><label className="dialog-field">Preset<select value={presetName} onChange={(event) => setPresetName(event.target.value)}>{presets.map((preset) => <option key={preset.name} value={preset.name}>{preset.name}</option>)}</select></label></ActionDialog>
    </div>
  );
}
