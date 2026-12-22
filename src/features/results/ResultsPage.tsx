import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, CalendarDays, Check, CheckCircle2, Clock3, RefreshCw, Trash2, Youtube } from "lucide-react";
import { youtubeApi } from "../../api/workspace";
import type { Channel } from "../../api/types";

type Row = [string, number | string, number | string];
type CacheEntry = { rows: Row[]; savedAt: string; publicStats?: { views: number; videos: number; subscribers: number; updatedAt: string } | null };
type PrivacySettings = { blurImages: boolean; hideTitles: boolean };

function isoDate(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
function dateAtMidnight(value: string) { return new Date(`${value}T00:00:00`); }
function calendarDaysBetween(start: string, end: string) {
  return Math.max(0, Math.round((dateAtMidnight(end).getTime() - dateAtMidnight(start).getTime()) / 86_400_000));
}
function cacheKey(channelId: string, start: string, end: string) { return `lanternist-analytics:${channelId}:${start}:${end}`; }
function shortDate(value: string) { return dateAtMidnight(value).toLocaleDateString("en-US", { day: "2-digit", month: "short" }); }

export function ResultsPage({ channels, channelsLoaded, apiError, connecting, notice, onConnect, onChannelsChanged }: { channels: Channel[]; channelsLoaded: boolean; apiError: string; connecting: boolean; notice: string; onConnect: () => void; onChannelsChanged: () => Promise<void> | void }) {
  const today = new Date();
  const todayDate = isoDate(today);
  const initialStart = new Date(today); initialStart.setDate(today.getDate() - 27);
  const [channelId, setChannelId] = useState(() => localStorage.getItem("lanternist-results-channel") ?? "");
  const [startDate, setStartDate] = useState(isoDate(initialStart));
  const [endDate, setEndDate] = useState(todayDate);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState("");
  const [showingCache, setShowingCache] = useState(false);
  const [publicStats, setPublicStats] = useState<{ views: number; videos: number; subscribers: number; updatedAt: string } | null>(null);
  const [privacy] = useState<PrivacySettings>(() => {
    try { return { blurImages: false, hideTitles: false, ...JSON.parse(localStorage.getItem("lanternist-results-privacy") ?? "{}") }; } catch { return { blurImages: false, hideTitles: false }; }
  });
  const automaticKey = useRef("");

  useEffect(() => {
    if (!channelsLoaded) return;
    const stored = localStorage.getItem("lanternist-results-channel");
    const next = channels.find((channel) => channel.channelId === channelId)
      ?? channels.find((channel) => channel.channelId === stored)
      ?? channels[0];
    const nextId = next?.channelId ?? "";
    if (nextId !== channelId) setChannelId(nextId);
    if (nextId) localStorage.setItem("lanternist-results-channel", nextId);
  }, [channelsLoaded, channels, channelId]);
  useEffect(() => { localStorage.setItem("lanternist-results-privacy", JSON.stringify(privacy)); }, [privacy]);

  const totals = useMemo(() => rows.reduce((acc, row) => ({ views: acc.views + Number(row[1] ?? 0), minutes: acc.minutes + Number(row[2] ?? 0) }), { views: 0, minutes: 0 }), [rows]);
  const maxViews = Math.max(1, ...rows.map((row) => Number(row[1] ?? 0)));
  const chartTop = Math.max(10, Math.ceil(maxViews / 10) * 10);
  const number = new Intl.NumberFormat("en-US");
  const selectedChannel = channels.find((channel) => channel.channelId === channelId);
  const latestAnalyticsDate = rows.reduce((latest, row) => String(row[0]) > latest ? String(row[0]) : latest, "");
  const analyticsLagDays = latestAnalyticsDate ? calendarDaysBetween(latestAnalyticsDate, todayDate) : 0;

  async function removeChannel(channel: Channel) {
    if (!window.confirm(`Remove “${channel.title}” from this installation? The local authorization will be deleted, but the channel will not be changed on YouTube.`)) return;
    try {
      await youtubeApi.removeChannel(channel.channelId);
      if (channel.channelId === channelId) {
        const next = channels.find((item) => item.channelId !== channel.channelId);
        setChannelId(next?.channelId ?? "");
      }
      await onChannelsChanged();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not remove channel."); }
  }

  function applyRange(days: number) { const end = new Date(); const start = new Date(end); start.setDate(end.getDate() - (days - 1)); setStartDate(isoDate(start)); setEndDate(isoDate(end)); }

  async function query() {
    if (!channelId) return;
    setLoading(true); setError("");
    try {
      const data = await youtubeApi.analytics(channelId, startDate, endDate);
      const nextRows = (data.rows ?? []) as Row[]; const savedAt = new Date().toISOString();
      setRows(nextRows); setLoaded(true); setShowingCache(false); setLastUpdated(savedAt);
      setPublicStats(data.publicViews === undefined ? null : { views: data.publicViews, videos: data.publicVideos ?? 0, subscribers: data.publicSubscribers ?? 0, updatedAt: data.publicStatsUpdatedAt ?? savedAt });
      localStorage.setItem(cacheKey(channelId, startDate, endDate), JSON.stringify({ rows: nextRows, savedAt, publicStats: data.publicViews === undefined ? null : { views: data.publicViews, videos: data.publicVideos ?? 0, subscribers: data.publicSubscribers ?? 0, updatedAt: data.publicStatsUpdatedAt ?? savedAt } } satisfies CacheEntry));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Failed to query Analytics."); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    if (!channelsLoaded || !channelId) return;
    const key = cacheKey(channelId, startDate, endDate);
    try { const cached = JSON.parse(localStorage.getItem(key) ?? "null") as CacheEntry | null; if (cached) { setRows(cached.rows); setPublicStats(cached.publicStats ?? null); setLoaded(true); setShowingCache(true); setLastUpdated(cached.savedAt); } }
    catch { /* corrupt cache is ignored */ }
    if (automaticKey.current !== key) { automaticKey.current = key; void query(); }
  }, [channelsLoaded, channelId, startDate, endDate]);

  return (
    <div className="feature-page results-page-v2">
      <div className="page-header">
        <div><h1>Results</h1><p className="subtitle">YouTube Analytics data, updated when this page opens.</p></div>
        <button type="button" className="btn outline" onClick={() => void query()} disabled={loading || !channelId}><RefreshCw size={16} className={loading ? "is-spinning" : ""} aria-hidden="true" />{loading ? "Refreshing…" : "Refresh"}</button>
      </div>

      {apiError && <div className="notice warn" role="alert">{apiError}</div>}
      {!channelsLoaded ? (
        <div className="panel empty"><span className="mini-spinner" /><strong>Reading authorized accounts…</strong></div>
      ) : !channels.length ? (
        <div className="panel empty">
          <span className="drop-icon"><Youtube size={26} aria-hidden="true" /></span>
          <div><strong>Connect a channel</strong><p>Analytics needs the account that manages the channel.</p></div>
          <button type="button" className="btn secondary" onClick={onConnect} disabled={connecting}>{connecting ? "Waiting for Google…" : "Connect channel"}</button>
        </div>
      ) : (
        <>
          <section className="panel report-controls-panel">
            <div className="report-controls">
              <label className="field">
                <span>Channel</span>
                <select value={channelId} onChange={(event) => { setChannelId(event.target.value); localStorage.setItem("lanternist-results-channel", event.target.value); }}>
                  {channels.map((channel, index) => <option key={channel.channelId} value={channel.channelId}>{privacy.hideTitles ? `Channel ${index + 1}` : channel.title} · {privacy.hideTitles ? "authorized account" : channel.customUrl ?? "authorized account"}</option>)}
                </select>
              </label>
              <label className="field"><span>From</span><span className="date-input"><CalendarDays size={16} aria-hidden="true" /><input type="date" value={startDate} max={endDate} onChange={(event) => setStartDate(event.target.value)} /></span></label>
              <label className="field"><span>To</span><span className="date-input"><CalendarDays size={16} aria-hidden="true" /><input type="date" value={endDate} max={todayDate} min={startDate} onChange={(event) => setEndDate(event.target.value)} /></span></label>
              <div className="report-channel-actions">
                <span className={`badge ${loading ? "warn" : "good"}`}>{loading ? <><span className="mini-spinner" /> Updating</> : <><Check size={14} aria-hidden="true" /> Up to date</>}</span>
                {selectedChannel && <button type="button" className="btn text compact danger-text" onClick={() => void removeChannel(selectedChannel)}><Trash2 size={15} aria-hidden="true" /> Remove channel</button>}
              </div>
            </div>
            <div className="row between wrap report-range-row">
              <div className="segments" aria-label="Quick periods">
                <button type="button" className="segment" onClick={() => applyRange(28)}>28 days</button>
                <button type="button" className="segment" onClick={() => applyRange(90)}>90 days</button>
                <button type="button" className="segment" onClick={() => applyRange(365)}>12 months</button>
              </div>
              <small className="muted">{selectedChannel ? (privacy.hideTitles ? "Authorized channel" : `@${selectedChannel.customUrl?.replace(/^@/, "") ?? selectedChannel.channelId}`) : "Select a channel"}</small>
            </div>
          </section>

          {(notice || error) && <div className={`notice ${error ? "warn" : ""}`} role={error ? "alert" : "status"}>{error || notice}</div>}
          {loaded && latestAnalyticsDate && analyticsLagDays > 0 && <div className="notice results-lag-note"><Clock3 size={15} aria-hidden="true" /><span>YouTube Analytics is still consolidating the data. Latest day available: {shortDate(latestAnalyticsDate)} · current lag about {analyticsLagDays} {analyticsLagDays === 1 ? "day" : "days"}.</span></div>}
          {loaded && <div className="results-cache-note"><Clock3 size={15} aria-hidden="true" /><span>{showingCache ? "Showing the last saved copy while updating." : "Data refreshed"}{lastUpdated ? ` at ${new Date(lastUpdated).toLocaleString("en-US")}` : ""}</span></div>}

          {loaded && (
            <div className="grid three results-metrics-m3">
              <div className="metric"><span className="status-icon"><Activity size={21} aria-hidden="true" /></span><div className="grow"><div className="metric-label">Public views</div><div className="value">{number.format(publicStats?.views ?? totals.views)}</div><div className="note">{publicStats ? `${publicStats.videos} videos in period · current YouTube counter` : "Processed Analytics"}</div></div></div>
              <div className="metric"><span className="status-icon"><CheckCircle2 size={21} aria-hidden="true" /></span><div className="grow"><div className="metric-label">Processed Analytics</div><div className="value">{number.format(totals.views)}</div><div className="note">Analytics can take up to 72 hours to consolidate</div></div></div>
              <div className="metric"><span className="status-icon"><Clock3 size={21} aria-hidden="true" /></span><div className="grow"><div className="metric-label">Watch time</div><div className="value">{(totals.minutes / 60).toLocaleString("en-US", { maximumFractionDigits: 1 })} <small>h</small></div><div className="note">{number.format(totals.minutes)} minutes</div></div></div>
            </div>
          )}

          {loaded && rows.length > 0 && (
            <div className="section report-grid">
              <section className="panel">
                <div className="panel-title"><div><h2>Views processed per day</h2><p className="panel-note">Processed data · {rows.length} days</p></div><span className="badge good">Analytics</span></div>
                <div className="m3-chart" role="img" aria-label={`Chart with ${rows.length} days of views`}>
                  <div className="m3-chart-scale"><span>{number.format(chartTop)}</span><span>{number.format(Math.round(chartTop * 0.75))}</span><span>{number.format(Math.round(chartTop * 0.5))}</span><span>{number.format(Math.round(chartTop * 0.25))}</span><span>0</span></div>
                  <div className="m3-chart-inner">
                    <div className="m3-chart-grid"><i /><i /><i /><i /><i /></div>
                    <div className="m3-bars">
                      {rows.map((row) => {
                        const value = Number(row[1] ?? 0);
                        const height = Math.max(3, value / chartTop * 100);
                        return <div className="m3-bar" key={String(row[0])} style={{ height: `${height}%` }} title={`${row[0]} · ${number.format(value)} views`}><span>{number.format(value)}</span></div>;
                      })}
                    </div>
                    <div className="m3-chart-labels">{rows.length > 0 && [0, Math.floor((rows.length - 1) / 3), Math.floor((rows.length - 1) * 2 / 3), rows.length - 1].map((index, i) => <span key={`${String(rows[index]?.[0])}-${i}`}>{shortDate(String(rows[index]?.[0] ?? ""))}</span>)}</div>
                  </div>
                </div>
              </section>
              <section className="panel">
                <div className="panel-title"><div><h2>Daily report</h2><p className="panel-note">{rows.length} days</p></div></div>
                <div className="report-scroll">
                  <table className="report-table">
                    <thead><tr><th>Date</th><th>Views</th><th>Minutes</th></tr></thead>
                    <tbody>{[...rows].reverse().map((row) => <tr key={String(row[0])}><td>{new Date(`${row[0]}T00:00:00`).toLocaleDateString("en-US", { day: "2-digit", month: "short" })}</td><td>{number.format(Number(row[1] ?? 0))}</td><td>{number.format(Number(row[2] ?? 0))}</td></tr>)}</tbody>
                  </table>
                </div>
              </section>
            </div>
          )}
          {loaded && rows.length === 0 && (
            <div className="panel empty">
              <span className="drop-icon"><Activity size={26} aria-hidden="true" /></span>
              <div><strong>No data in this period</strong><p>Expand the range or check if the channel published videos.</p></div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
