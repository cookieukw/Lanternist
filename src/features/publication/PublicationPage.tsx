import { useEffect, useMemo, useState } from "react";
import { CalendarClock, Check, CircleAlert, RefreshCw, Upload, Youtube } from "lucide-react";
import { isJobActive, publishingApi, type Candidate, type PendingMaster, type PublicationJob as Job, type Quota } from "../../api/publishing";
import { productionApi } from "../../api/production";
import type { Channel } from "../../api/types";
import { presentationTitle, readPresentationPrivacy } from "../../lib/presentationPrivacy";

const publicationDraftKey = "lanternist-publication-draft-v2";
const initialPublishTime = nextPublishDefault();

function nextPublishDefault() {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60_000);
  return `${toBrasiliaInput(tomorrow).slice(0, 10)}T14:00`;
}

function readDraft() {
  try { return JSON.parse(localStorage.getItem(publicationDraftKey) ?? "{}"); } catch { return {}; }
}

function draftDate(value: unknown) {
  if (typeof value !== "string") return initialPublishTime;
  const time = Date.parse(`${value}:00-03:00`);
  return Number.isFinite(time) && time > Date.now() + 15 * 60_000 ? value : initialPublishTime;
}

function toBrasiliaInput(date: Date) {
  if (!Number.isFinite(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

function brasiliaInputToISO(value: string) {
  return new Date(`${value}:00-03:00`).toISOString();
}

function publicationItemStatus(status: string) {
  const labels: Record<string, string> = {
    queued: "queued",
    uploading: "uploading video",
    uploaded: "video uploaded",
    scheduled: "scheduled",
    thumbnail_pending: "video sent · waiting for automatic thumbnail",
    scheduled_thumbnail_manual: "scheduled · pending thumbnail (manual)",
    scheduled_thumbnail_missing: "scheduled · pending thumbnail (manual)",
    failed: "failed",
    uncertain: "check the channel before trying again",
  };
  return labels[status] ?? status;
}

function logKind(line: string) {
  if (/thumbnail/i.test(line)) return "thumbnail";
  if (/upload|vídeo enviado/i.test(line)) return "video";
  if (/agendamento|lote|batch|schedule/i.test(line)) return "schedule";
  return "system";
}

function logText(line: string) {
  const match = line.match(/^(\d{2}:\d{2})\s+·\s+(.*)$/);
  return match ? { time: match[1], text: match[2] } : { time: "", text: line };
}

export function PublicationPage({ channels, connecting, notice, onConnect }: {
  channels: Channel[]; connecting: boolean; notice: string; onConnect: (includeUpload?: boolean) => void;
}) {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [pending, setPending] = useState<PendingMaster[]>([]);
  const [quota, setQuota] = useState<Quota | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedChannel, setSelectedChannel] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [firstPublishAt, setFirstPublishAt] = useState(() => draftDate(readDraft().firstPublishAt));
  const [intervalHours, setIntervalHours] = useState(() => Number(readDraft().intervalHours) || 24);
  const [dateOverrides, setDateOverrides] = useState<Record<string, string>>(() => readDraft().dateOverrides || {});
  const [busy, setBusy] = useState(false);
  const [approvingIds, setApprovingIds] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [descriptionPanel, setDescriptionPanel] = useState<{ episodeId: string; valid: boolean; missing: string[]; credits: number }[] | null>(null);
  const [descriptionBusy, setDescriptionBusy] = useState(false);
  const privacy = readPresentationPrivacy();

  async function refresh() {
    const [candidateData, jobData] = await Promise.all([publishingApi.candidates(), publishingApi.jobs()]);
    setCandidates(candidateData.candidates ?? []);
    setPending(candidateData.pending ?? []);
    setQuota(candidateData.quota ?? null);
    setJobs(jobData.jobs ?? []);
    setSelectedChannel((current) => current || channels.find((channel) => channel.canUpload)?.channelId || channels[0]?.channelId || "");
    setSelected((current) => current.length ? current.filter((id) => candidateData.candidates.some((item) => item.episodeId === id)) : candidateData.candidates.map((item) => item.episodeId));
  }

  useEffect(() => { void refresh().catch((error) => setMessage(error instanceof Error ? error.message : "Failed to refresh.")); }, []);
  useEffect(() => {
    if (!selectedChannel && channels.length) setSelectedChannel(channels.find((item) => item.canUpload)?.channelId ?? channels[0].channelId);
  }, [channels, selectedChannel]);
  useEffect(() => {
    if (!jobs.some((job) => isJobActive(job.status))) return;
    const timer = window.setInterval(() => { void refresh().catch(() => undefined); }, 2500);
    return () => window.clearInterval(timer);
  }, [jobs]);
  useEffect(() => {
    localStorage.setItem(publicationDraftKey, JSON.stringify({ firstPublishAt, intervalHours, dateOverrides }));
  }, [firstPublishAt, intervalHours, dateOverrides]);

  const channel = channels.find((item) => item.channelId === selectedChannel);

  const selectedCandidates = useMemo(() => candidates.filter((item) => selected.includes(item.episodeId)), [candidates, selected]);
  const plannedPublishTimes = useMemo(() => {
    const firstTime = Date.parse(`${firstPublishAt}:00-03:00`);
    return Object.fromEntries(selectedCandidates.map((item, index) => [
      item.episodeId,
      dateOverrides[item.episodeId] ?? toBrasiliaInput(new Date(firstTime + index * intervalHours * 60 * 60_000)),
    ]));
  }, [selectedCandidates, firstPublishAt, intervalHours, dateOverrides]);
  const estimatedUnits = useMemo(() => selected.length * 1650, [selected.length]);
  const publicationBusy = busy || approvingIds.length > 0 || jobs.some((job) => isJobActive(job.status));

  async function approvePending(item: PendingMaster) {
    if (!window.confirm(`Confirm that you have reviewed the master of “${item.title}” and want to release it for publication?`)) return;
    setApprovingIds([item.episodeId]); setMessage("");
    try {
      const result = await productionApi.approve(item.episodeId, "master", true);
      if (!result.approved) throw new Error("The server did not confirm approval.");
      setMessage(`Master approved: ${item.title}. Updating the list…`);
      try { await refresh(); }
      catch (error) {
        setPending((current) => current.filter((candidate) => candidate.episodeId !== item.episodeId));
        setCandidates((current) => current.some((candidate) => candidate.episodeId === item.episodeId) ? current : [...current, {
          episodeId: item.episodeId, location: "", title: item.title, description: "", tags: [], duration: item.duration, fileSize: 0, thumbnailAvailable: item.thumbnailAvailable,
        }]);
        setMessage(`Master approved: ${item.title}. The list has not refreshed (${error instanceof Error ? error.message : "failed"}); approval confirmed by the server.`);
        return;
      }
      setMessage(`Master approved: ${item.title}. It can now be scheduled.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Failed to approve the master."); }
    finally { setApprovingIds([]); }
  }

  async function approveAllPending() {
    const toApprove = pending.filter((item) => item.reason.includes("awaiting human approval"));
    if (!toApprove.length || !window.confirm(`Confirm that you have reviewed the ${toApprove.length} pending masters and want to approve them all for publication?`)) return;
    setApprovingIds(toApprove.map((item) => item.episodeId)); setMessage("");
    const approved: string[] = [];
    const failures: string[] = [];
    for (const item of toApprove) {
      try {
        const result = await productionApi.approve(item.episodeId, "master", true);
        if (!result.approved) throw new Error("server did not confirm");
        approved.push(item.episodeId);
      } catch (error) {
        failures.push(`${item.title}: ${error instanceof Error ? error.message : "failure to approve"}`);
      }
    }
    try { await refresh(); }
    catch (error) {
      setPending((current) => current.filter((item) => !approved.includes(item.episodeId)));
      setCandidates((current) => {
        const known = new Set(current.map((item) => item.episodeId));
        return [...current, ...toApprove.filter((item) => approved.includes(item.episodeId) && !known.has(item.episodeId)).map((item) => ({
          episodeId: item.episodeId, location: "", title: item.title, description: "", tags: [], duration: item.duration, fileSize: 0, thumbnailAvailable: item.thumbnailAvailable,
        }))];
      });
      setMessage(`${approved.length} approved(s), ${failures.length} failure(s). The list has not updated: ${error instanceof Error ? error.message : "failed to update"}. Use Refresh to check.`);
      setApprovingIds([]);
      return;
    }
    setMessage(`${approved.length} approved master(s)${failures.length ? `. ${failures.length} failure(s): ${failures.join("; ")}` : ". They can now be scheduled."}`);
    setApprovingIds([]);
  }

  async function schedule() {
    setBusy(true); setMessage("");
    try {
      const data = await publishingApi.schedule(
        selectedChannel,
        selectedCandidates.map((item) => ({
          episodeId: item.episodeId, title: item.title, description: item.description,
          tags: item.tags.map((tag) => String(tag)), publishAt: brasiliaInputToISO(plannedPublishTimes[item.episodeId]),
        })),
      );
      setMessage(`Batch created (${data.count} videos). Track the upload below.`);
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Failed to schedule."); }
    finally { setBusy(false); }
  }

  async function inspectScheduledDescriptions() {
    setDescriptionBusy(true); setMessage("");
    try { setDescriptionPanel((await publishingApi.descriptionPreview()).items); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not audit credits."); }
    finally { setDescriptionBusy(false); }
  }

  async function applyScheduledDescriptions() {
    if (!descriptionPanel?.length || descriptionPanel.some((item) => !item.valid)) return;
    setDescriptionBusy(true); setMessage("");
    try {
      const result = await publishingApi.applyDescriptionUpdates(selectedChannel, descriptionPanel.map((item) => item.episodeId));
      setMessage(`${result.updated.length} Updated description(s) on YouTube.`);
      setDescriptionPanel(null);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update descriptions."); }
    finally { setDescriptionBusy(false); }
  }

  async function jobAction(jobId: string, action: "resume" | "cancel") {
    try {
      if (action === "resume") await publishingApi.resume(jobId);
      else await publishingApi.cancel(jobId);
      setMessage(action === "resume" ? "Resume requested." : "Cancel requested.");
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Action failed."); }
  }

  return <section className="feature-page publication-page">
    <div className="feature-page-head">
      <div><h1>Publishing</h1><p>Schedule approved masters on the connected channel.</p></div>
      <button className="button-secondary" onClick={() => void refresh()}><RefreshCw size={14} /> Refresh</button>
    </div>

    {quota && <div className="quota-strip publication-quota"><div className="quota-copy"><strong>Estimated batch quota</strong><span>Automatic upload + thumbnail; processing calls can add up to a few units · Google daily reset</span></div><div className="quota-track"><span style={{ width: `${Math.min(100, quota.used / quota.limit * 100)}%` }} /></div><span className="quota-remaining">{quota.remaining.toLocaleString("en-US")} remaining</span></div>}

    <div className="publication-grid">
      <div className="publication-main">
        <div className="publication-toolbar"><div><strong>Eligible masters</strong><span>{candidates.length} approved · {selected.length} selected</span></div><button className="text-button" onClick={() => setSelected(selected.length === candidates.length ? [] : candidates.map((item) => item.episodeId))}>{selected.length === candidates.length ? "Clear selection" : "Select all"}</button></div>
        {candidates.length ? <div className="publication-candidates">{candidates.map((item) => <div className="publication-candidate" key={item.episodeId}>
          <input aria-label={`Select ${item.title}`} type="checkbox" checked={selected.includes(item.episodeId)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, item.episodeId] : current.filter((id) => id !== item.episodeId))} />
           <span className="candidate-number">{item.episodeId.slice(0, 2)}</span><span className="candidate-copy"><small className="candidate-location">{privacy.hideTitles ? "Location hidden" : item.location}</small><strong className={privacy.hideTitles ? "privacy-blurred-text" : ""}>{presentationTitle(item.title, privacy.hideTitles)}</strong><small>{item.thumbnailAvailable ? "Thumbnail ready for automatic sending" : "No thumbnail"} · {(item.fileSize / 1024 / 1024).toFixed(0)} MB</small></span><Check className="candidate-ready" size={15} />
          {selected.includes(item.episodeId) && <label className="candidate-date">Publish at (Brasília time)<input type="datetime-local" value={plannedPublishTimes[item.episodeId] ?? ""} onChange={(event) => setDateOverrides((current) => ({ ...current, [item.episodeId]: event.target.value }))} /></label>}
          <details className="candidate-metadata"><summary>Review metadata</summary><div className="candidate-metadata-content">{item.thumbnailUrl && <img src={item.thumbnailUrl} alt={`Thumbnail of ${item.title}`} />}<div><strong>Description</strong><p>{item.description}</p><strong>Tags</strong><p>{item.tags.join(" · ")}</p></div></div></details>
        </div>)}</div> : <div className="publication-empty"><CircleAlert size={18} /><span>No approved masters were found in the active workspace.</span></div>}
        {pending.length > 0 && <div className="publication-pending">
           <div className="publication-toolbar"><div><strong>Masters ready, not yet eligible</strong><span>{pending.filter((item) => item.reason.includes("awaiting human approval")).length} awaiting approval</span></div>{pending.some((item) => item.reason.includes("awaiting human approval")) && <button className="button-primary" disabled={publicationBusy} onClick={() => void approveAllPending()}><Check size={14} />{approvingIds.length ? `Approving ${approvingIds.length}…` : "Approve all"}</button>}</div>
          {pending.map((item) => <div className="publication-pending-item" key={item.episodeId}>
            <CircleAlert size={16} />
             <span className="candidate-copy"><strong className={privacy.hideTitles ? "privacy-blurred-text" : ""}>{presentationTitle(item.title, privacy.hideTitles)}</strong><small>{item.episodeId} · {item.reason}</small></span>
             {item.reason.includes("awaiting human approval") && <button className="button-secondary" disabled={publicationBusy} onClick={() => void approvePending(item)}>{approvingIds.includes(item.episodeId) ? "Approving…" : "Approve master"}</button>}
          </div>)}
        </div>}
      </div>

      <aside className="publication-setup">
        <div className="panel-heading"><h2>Scheduling</h2><span className="panel-icon"><CalendarClock size={16} /></span></div>
         <label className="field">Channel<select value={selectedChannel} onChange={(event) => setSelectedChannel(event.target.value)}>{channels.map((item, index) => <option key={item.channelId} value={item.channelId}>{privacy.hideTitles ? `Channel ${index + 1}` : item.title}{item.canUpload ? " · upload authorized" : " · needs authorization"}</option>)}</select></label>
         {channels.length === 0 ? <div className="publication-auth"><Youtube size={18} /><p>Connect the YouTube channel before preparing to upload.</p><button className="button-secondary" disabled={connecting} onClick={() => onConnect(false)}>Connect channel</button></div> : channel?.canUpload !== true ? <div className="publication-auth"><CircleAlert size={17} /><p>This channel has not yet authorized the upload scope. Google will open the consent screen.</p><button className="button-primary" disabled={connecting} onClick={() => onConnect(true)}><Youtube size={14} />{connecting ? "Waiting for Google…" : "Authorize uploads"}</button></div> : <div className="publication-authorized"><Check size={14} /> Upload permission authorized for {privacy.hideTitles ? "hidden channel" : channel.title}</div>}
         <label className="field publication-date">First publish at (Brasília time)<input type="datetime-local" min={toBrasiliaInput(new Date(Date.now() + 15 * 60_000))} value={firstPublishAt} onChange={(event) => { setFirstPublishAt(event.target.value); setDateOverrides({}); }} /></label>
        <label className="field">Interval between videos (hours)<input type="number" min="1" max="720" step="1" value={intervalHours} onChange={(event) => { setIntervalHours(Math.max(1, Number(event.target.value) || 1)); setDateOverrides({}); }} /></label>
         <p className="publication-safety">The dates are distributed from the first, with an interval of {intervalHours} hours. You can also edit the date of each video in the list.</p>
        <div className="publication-summary"><span>Selected videos</span><strong>{selected.length}</strong><span>Estimated units for videos</span><strong>{estimatedUnits.toLocaleString("en-US")}</strong></div>
        {quota && estimatedUnits > quota.remaining && <div className="publication-quota-warning"><CircleAlert size={14} /><span>The remaining quota today covers part of the lot. The rest will wait for the daily reset and will continue automatically; forecast: {1 + Math.ceil((estimatedUnits - quota.remaining) / quota.limit)} quota days.</span></div>}
         <button className="button-primary publication-submit" disabled={publicationBusy || selected.length === 0 || channel?.canUpload !== true || selectedCandidates.some((item) => !plannedPublishTimes[item.episodeId])} onClick={() => void schedule()}><Upload size={14} />{publicationBusy ? "Processing batch…" : "Send and schedule"}</button>
         <p className="publication-safety">Lanternist uploads and schedules the videos and tries to apply each thumbnail after processing. Masters are not changed.</p>
         <div className="temporary-description-panel"><div><span className="eyebrow">TEMPORARY PANEL</span><strong>Sources and credits of those already scheduled</strong><p>Audit images before updating just the description on YouTube.</p></div><button className="button-secondary" onClick={() => void inspectScheduledDescriptions()} disabled={descriptionBusy || channel?.canUpload !== true}>{descriptionBusy ? "Auditing…" : "Audit descriptions"}</button>{descriptionPanel && <><ul>{descriptionPanel.map((item) => <li key={item.episodeId}><span>{item.episodeId}</span><small>{item.valid ? `${item.credits} credit(s) granted` : `Missing: ${item.missing.join(", ")}`}</small></li>)}</ul><button className="button-primary" onClick={() => void applyScheduledDescriptions()} disabled={descriptionBusy || descriptionPanel.some((item) => !item.valid)}>{descriptionBusy ? "Updating…" : "Update descriptions only"}</button></>}</div>
        {(notice || message) && <div className="inline-notice">{message || notice}</div>}
      </aside>
    </div>

    <section className="publication-jobs"><div className="section-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> TRACKING</div><h2>Uploads and schedules</h2></div></div>
      {jobs.length ? [...jobs].reverse().map((job) => <article className="publication-job" key={job.id}><div className="publication-job-head"><div><strong>{job.items.length} videos</strong><span>Interval scheduled per item · Brasília time</span></div><span className={`publication-status ${job.status}`}>{job.status === "waiting_quota" ? "waiting for quota" : job.status === "waiting_thumbnail" ? "waiting for video processing" : job.status ? job.status.charAt(0).toUpperCase() + job.status.slice(1) : ""}</span></div>
        <div className="publication-job-items">{job.items.map((item) => {
          const itemError = item.status === "scheduled_thumbnail_missing" ? "" : item.error;
           return <div className="publication-job-item" key={item.episodeId}><span className={privacy.hideTitles ? "privacy-blurred-text" : ""}>{presentationTitle(item.title, privacy.hideTitles)}</span><small>{item.publishAt ? `${new Date(item.publishAt).toLocaleString("en-US", { timeZone: "America/Sao_Paulo" })} · ` : ""}{publicationItemStatus(item.status)}{item.videoId ? ` · ${item.videoId}` : ""}{itemError ? ` · ${itemError}` : ""}</small></div>;
        })}</div>
         {job.log?.length > 0 && <details className="publication-log"><summary>Batch log <span>{job.log.length} events</span></summary><ul>{job.log.map((line, index) => { const parsed = logText(line); return <li className={`log-${logKind(line)}`} key={`${index}-${line}`}><time>{parsed.time}</time><span className="log-type">{logKind(line) === "thumbnail" ? "THUMB" : logKind(line) === "video" ? "VIDEO" : logKind(line) === "schedule" ? "BATCH" : "SYSTEM"}</span><span>{parsed.text}</span></li>; })}</ul></details>}
        <div className="publication-job-actions">{["waiting_quota", "failed", "interrupted"].includes(job.status) && <button className="button-secondary" onClick={() => void jobAction(job.id, "resume")}>Resume</button>}{job.status === "running" && <button className="button-secondary" onClick={() => void jobAction(job.id, "cancel")}>Cancel batch</button>}</div>
      </article>) : <p className="publication-no-jobs">No upload started.</p>}
    </section>
  </section>;
}
