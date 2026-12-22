import type { FormEvent } from "react";
import {
  AlertTriangle, ArrowRight, Check, CheckCircle2, Clapperboard,
  FolderOpen, PlayCircle, RefreshCw, Youtube,
} from "lucide-react";

import type { Channel, Episode } from "../../api/types";
import { displayStage } from "../../lib/display";
import { presentationTitle, readPresentationPrivacy } from "../../lib/presentationPrivacy";

type Props = {
  episodes: Episode[];
  workspaceConfigured: boolean;
  workspaceName: string;
  workspaceCanConfigure: boolean;
  workspacePickerOpen: boolean;
  workspacePathInput: string;
  workspaceSaving: boolean;
  workspaceError: string;
  apiError: string;
  channels: Channel[];
  connecting: boolean;
  notice: string;
  onWorkspacePathChange: (value: string) => void;
  onConfigureWorkspace: (event: FormEvent) => void;
  onCancelWorkspacePicker: () => void;
  onOpenWorkspacePicker: () => void;
  onRefresh: () => void;
  onConnect: () => void;
  onOpenProduction: () => void;
  onOpenEpisode: (id: string) => void;
};

const STAGES = [
  ["investigate", "Investigate", "Research and sources"],
  ["write", "Write", "Script and review"],
  ["production", "Produce", "Audio and assembly"],
  ["publish", "Publish", "Final review"],
] as const;

const trackedGateKeys = ["roteiro_8_9_min", "fontes_checadas", "assets_completos", "roughcut", "tts", "sync", "master"];

function stageOf(episode: Episode) {
  if (episode.gates.fontes_checadas === false) return "investigate";
  if (episode.gates.roteiro_8_9_min === false) return "write";
  if (episode.gates.master || (episode.hasMaster && episode.gates.roughcut && episode.gates.tts && episode.gates.sync)) return "publish";
  if (["assets_completos", "roughcut", "tts", "sync"].some((key) => Object.hasOwn(episode.gates, key) && !episode.gates[key])) return "production";
  return "publish";
}

function progressOf(episode: Episode) {
  const gates = trackedGateKeys.filter((key) => Object.hasOwn(episode.gates, key));
  const complete = gates.filter((key) => episode.gates[key]).length;
  return { complete, total: gates.length, percent: gates.length ? Math.round(complete / gates.length * 100) : 0 };
}

function nextAction(episode: Episode) {
  if (episode.hasMaster && !episode.gates.master) return "Review and approve master";
  if (episode.gates.roteiro_8_9_min === false) return "Review script";
  if (episode.gates.fontes_checadas === false) return "Check sources";
  if (episode.gates.assets_completos === false) return "Complete assets";
  if (episode.gates.roughcut === false) return "Generate rough cut";
  if (episode.gates.tts === false) return "Generate narration";
  if (episode.gates.sync === false) return "Finish synchronization";
  if (episode.gates.master === false) return "Prepare master";
  return displayStage(episode.stage);
}

function WorkThumb({ episode, className = "" }: { episode: Episode; className?: string }) {
  return (
    <div className={`work-thumb ${className}`} aria-hidden="true">
      {episode.thumbnailUrl
        ? <img src={episode.thumbnailUrl} alt="" />
        : <span>{episode.id.match(/^\d+/)?.[0] ?? "—"}</span>}
    </div>
  );
}

export function WorkspacePage(props: Props) {
  const {
    episodes, workspaceConfigured, workspaceName, workspaceCanConfigure, workspacePickerOpen,
    workspacePathInput, workspaceSaving, workspaceError, apiError, channels, connecting, notice,
    onWorkspacePathChange, onConfigureWorkspace, onCancelWorkspacePicker, onOpenWorkspacePicker,
    onRefresh, onConnect, onOpenProduction, onOpenEpisode,
  } = props;
  const total = episodes.length;
  const completed = episodes.filter((episode) => episode.gates.master && episode.hasMaster);
  const inReview = episodes.filter((episode) => episode.hasMaster && !episode.gates.master && episode.gates.roughcut && episode.gates.tts && episode.gates.sync);
  const inProduction = episodes.filter((episode) => stageOf(episode) === "production");
  const readyToPublish = completed;
  const attention = episodes.filter((episode) => episode.error || (episode.gates.master && !episode.hasMaster) || (episode.hasMaster && !episode.gates.master && episode.gates.roughcut && episode.gates.tts && episode.gates.sync));
  const active = inProduction[0] ?? episodes.find((episode) => stageOf(episode) !== "publish") ?? inReview[0];
  const progress = active ? progressOf(active) : { complete: 0, total: 0, percent: 0 };
  const counts = Object.fromEntries(STAGES.map(([key]) => [key, episodes.filter((episode) => stageOf(episode) === key).length])) as Record<(typeof STAGES)[number][0], number>;
  const attentionRows = attention.length ? attention.slice(0, 3) : episodes.filter((episode) => stageOf(episode) !== "publish").slice(0, 3);
  const number = new Intl.NumberFormat("en-US");
  const privacy = readPresentationPrivacy();

  return (
    <div className="page-content workspace-page" tabIndex={0} aria-label="Workspace content">
      {apiError && <div className="notice warn" role="alert">{apiError}</div>}

      <div className="page-header">
        <div>
          <h1>Workspace</h1>
          <p className="subtitle">Production overview, next steps and what needs your attention.</p>
        </div>
        <div className="row wrap">
          <button type="button" className="btn outline" onClick={onRefresh}><RefreshCw size={16} aria-hidden="true" /> Refresh</button>
        </div>
      </div>

      {(!workspaceConfigured || workspacePickerOpen) && (
        <section className="panel workspace-setup">
          <div className="panel-title">
            <div>
              <h2>{workspaceConfigured ? "Switch workspace" : "Connect your workspace"}</h2>
              <p className="panel-note">Select the root folder of your project. Lanternist reads episodes from there, with no demo content.</p>
            </div>
          </div>
          <form className="workspace-path-form" onSubmit={onConfigureWorkspace}>
            <div className="field grow">
              <label htmlFor="workspace-path">Folder path</label>
              <input id="workspace-path" value={workspacePathInput} onChange={(event) => onWorkspacePathChange(event.target.value)} placeholder="~/Documents/my-project" autoComplete="off" />
            </div>
            <button className="btn primary" type="submit" disabled={workspaceSaving}>{workspaceSaving ? "Validating…" : "Use folder"}</button>
          </form>
          {workspaceError && <div className="notice warn workspace-error" role="alert">{workspaceError}</div>}
          <p className="panel-note">The folder must contain <code>video/episodios/</code>.</p>
          {workspaceConfigured && <button className="btn text compact" type="button" onClick={onCancelWorkspacePicker}>Cancel</button>}
        </section>
      )}

      {workspaceConfigured && !workspacePickerOpen && (
        <>
          <div className="workspace-context">
            <span><FolderOpen size={16} aria-hidden="true" /> {workspaceName}</span>
            {workspaceCanConfigure && <button className="btn text compact" onClick={onOpenWorkspacePicker}>Change folder</button>}
          </div>

          <div className="grid four" aria-label="Production summary">
            <div className="metric">
              <span className="status-icon"><Clapperboard size={21} aria-hidden="true" /></span>
              <div className="grow"><div className="metric-label">Episodes</div><div className="value">{number.format(total)}</div></div>
            </div>
            <div className="metric">
              <span className="status-icon amber"><AlertTriangle size={21} aria-hidden="true" /></span>
              <div className="grow"><div className="metric-label">Needs attention</div><div className="value">{number.format(attention.length)}</div></div>
            </div>
            <div className="metric">
              <span className="status-icon"><PlayCircle size={21} aria-hidden="true" /></span>
              <div className="grow"><div className="metric-label">In production</div><div className="value">{number.format(inProduction.length)}</div></div>
            </div>
            <div className="metric">
              <span className="status-icon"><CheckCircle2 size={21} aria-hidden="true" /></span>
              <div className="grow"><div className="metric-label">Masters approved</div><div className="value">{number.format(readyToPublish.length)}</div></div>
            </div>
          </div>

          <section className="section panel">
            <div className="panel-title">
              <h2>Production flow</h2>
              <button className="btn text compact" onClick={onOpenProduction}>View production <ArrowRight size={15} aria-hidden="true" /></button>
            </div>
            <div className="pipeline">
              {STAGES.map(([key, title, hint], index) => (
                <div className="pipe-item" key={key}>
                  <span className="step-num">{index + 1}</span>
                  <div className="pipe-text">{title}<small>{hint} · {counts[key]} {counts[key] === 1 ? "episode" : "episodes"}</small></div>
                </div>
              ))}
            </div>
          </section>

          <div className="section split">
            <section className="hero-next">
              <div className="row">
                <PlayCircle size={24} aria-hidden="true" />
                <strong>Continue production</strong>
                <span className="spacer" />
                {active && <span className="badge good">In progress</span>}
              </div>
              {active ? (
                <>
                  <div className="row start hero-episode-row">
                    <WorkThumb episode={active} />
                    <div className="grow">
                      <h2 className={privacy.hideTitles ? "privacy-blurred-text" : ""}>{presentationTitle(active.title, privacy.hideTitles)}</h2>
                      <p className="muted">{displayStage(active.stage)}</p>
                    </div>
                  </div>
                  <div className="divider" />
                  <div className="row between">
                    <span className="muted">Episode progress</span>
                    <strong>{progress.total ? `${progress.percent}%` : "N/A"}</strong>
                  </div>
                  <div className="progress"><span style={{ width: `${progress.percent}%` }} /></div>
                  <div className="row between hero-next-foot">
                    <div><small className="muted">Next action</small><p>{nextAction(active)}</p></div>
                    <button className="btn primary" onClick={() => onOpenEpisode(active.id)}>Continue <ArrowRight size={16} aria-hidden="true" /></button>
                  </div>
                </>
              ) : (
                <div className="hero-empty">No production steps are pending in this workspace.</div>
              )}
            </section>

            <section className="panel">
              <div className="panel-title">
                <h2>YouTube</h2>
                <span className={`badge ${channels.length ? "good" : ""}`}>{channels.length ? <><Check size={13} aria-hidden="true" /> Connected</> : "Not connected"}</span>
              </div>
              {channels.length ? (
                <div className="col">
                  {channels.map((channel, index) => (
                    <div className="row" key={channel.channelId}>
                      <span className="avatar channel-avatar-m3">
                        {channel.thumbnailUrl ? <img src={channel.thumbnailUrl} alt="" /> : <Youtube size={18} aria-hidden="true" />}
                      </span>
                      <div className="grow">
                        <h4 className={privacy.hideTitles ? "privacy-blurred-text" : ""}>{presentationTitle(channel.title, privacy.hideTitles, `Channel ${index + 1}`)}</h4>
                        <div className={`muted small-copy ${privacy.hideTitles ? "privacy-blurred-text" : ""}`}>{privacy.hideTitles ? channel.channelId : channel.customUrl ?? channel.channelId}</div>
                      </div>
                      <span className="primary-text"><CheckCircle2 size={18} aria-hidden="true" /></span>
                    </div>
                  ))}
                  <button type="button" className="btn outline block" onClick={() => onConnect()} disabled={connecting}>
                    <span className="plus-sign">+</span>{connecting ? "Waiting for authorization…" : "Add another account"}
                  </button>
                </div>
              ) : (
                <div className="empty">
                  <span className="drop-icon"><Youtube size={24} aria-hidden="true" /></span>
                  <div><strong>Connect a YouTube account</strong><p>Choose the Google account that manages the channel.</p></div>
                  <button type="button" className="btn secondary" onClick={() => onConnect()} disabled={connecting}>{connecting ? "Opening Google…" : "Connect account"}</button>
                </div>
              )}
              {notice && <div className="notice" role="status"><span>{notice}</span></div>}
            </section>
          </div>

          <section className="section">
            <div className="section-heading">
              <h2>{attention.length ? "Episodes needing attention" : "Upcoming episodes"}</h2>
              {total > 0 && <button className="btn text compact" onClick={onOpenProduction}>Open production <ArrowRight size={15} aria-hidden="true" /></button>}
            </div>
            {attentionRows.length ? (
              <div className="panel flush">
                {attentionRows.map((episode) => {
                  const review = episode.hasMaster && !episode.gates.master;
                  return (
                    <button type="button" className="list-row interactive workspace-row" key={episode.id} onClick={() => onOpenEpisode(episode.id)}>
                      <WorkThumb episode={episode} className="small" />
                      <span className="grow">
                        <h3 className={privacy.hideTitles ? "privacy-blurred-text" : ""}>{presentationTitle(episode.title, privacy.hideTitles)}</h3>
                        <span className={`meta ${privacy.hideTitles ? "privacy-blurred-text" : ""}`}>{episode.id}</span>
                      </span>
                      <span className={`badge ${review ? "warn" : ""}`}>{displayStage(episode.stage)}</span>
                      <ArrowRight size={17} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="empty">No episodes yet. Configure the workspace to get started.</div>
            )}
          </section>

          <footer className="workspace-footer"><span>Data read from the local workspace and authorized accounts.</span><span>Lanternist · LOCAL</span></footer>
        </>
      )}
    </div>
  );
}
