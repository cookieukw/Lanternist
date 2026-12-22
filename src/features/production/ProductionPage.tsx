import { useEffect, useMemo, useState } from "react";
import { ArrowRight, FileText, RefreshCw } from "lucide-react";
import type { Episode, RenderJob } from "../../api/types";
import { productionApi } from "../../api/production";
import { workspaceApi } from "../../api/workspace";
import { ActionDialog } from "../../components/ActionDialog";
import { EpisodeListPanel, type FilterKey } from "./components/EpisodeListPanel";
import { EpisodeInspector } from "./components/EpisodeInspector";
import { ProductionSummary } from "./components/ProductionSummary";
import { canBatchTts, episodeBucket, episodeStageClass, gateSteps } from "./production-utils";

const filterStorageKey = "lanternist-production-filter-v2";

function readFilter(): FilterKey {
  const saved = localStorage.getItem(filterStorageKey);
  return saved === "production" || saved === "review" || saved === "complete" || saved === "all" ? saved : "production";
}

export function ProductionPage({ episodes, selectedId, onSelect, onRefresh, workspaceConfigured = true, onConfigureWorkspace, onOpenScripts }: {
  episodes: Episode[];
  selectedId: string;
  onSelect: (id: string) => void;
  onRefresh: () => Promise<void> | void;
  workspaceConfigured?: boolean;
  onConfigureWorkspace?: () => void;
   onOpenScripts?: (episodeId?: string) => void;
}) {
  const [filter, setFilter] = useState<FilterKey>(readFilter);
  const [localSelection, setLocalSelection] = useState(selectedId);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState("");
  const [renderJob, setRenderJob] = useState<RenderJob | null>(null);
  const [roughcutJob, setRoughcutJob] = useState<RenderJob | null>(null);
  const [alignmentJob, setAlignmentJob] = useState<RenderJob | null>(null);
  const [kokoroJob, setKokoroJob] = useState<RenderJob | null>(null);
  const [discardTtsOpen, setDiscardTtsOpen] = useState(false);

  const filtered = useMemo(
    () => filter === "all" ? episodes : episodes.filter((episode) => episodeBucket(episode) === filter),
    [filter, episodes],
  );
  const selected = filtered.find((episode) => episode.id === localSelection) ?? filtered[0];
  const steps = useMemo(() => gateSteps(selected), [selected]);
  const progress = steps.length ? Math.round(steps.filter((step) => step.complete).length / steps.length * 100) : 0;
  const batchAvailable = episodes.some(canBatchTts);

  useEffect(() => { localStorage.setItem(filterStorageKey, filter); }, [filter]);

  useEffect(() => {
    if (selectedId && filtered.some((episode) => episode.id === selectedId)) setLocalSelection(selectedId);
    else if (!filtered.some((episode) => episode.id === localSelection)) setLocalSelection(filtered[0]?.id ?? "");
  }, [selectedId, filtered, localSelection]);

  useEffect(() => {
    setActionMessage("");
    setRenderJob(null);
    setRoughcutJob(null);
    setAlignmentJob(null);
    setKokoroJob(null);
  }, [selected?.id]);

  useEffect(() => {
    if (!selected?.id) return;
    void productionApi.kokoroMiniStatus(selected.id).then((status) => {
      if (status.job) setKokoroJob(status.job);
      else if (status.completed) setActionMessage("Mini Kokoro completed. Update revision to open the file.");
    }).catch(() => undefined);
  }, [selected?.id]);

  useEffect(() => {
    if (!selected?.id) return;
    void productionApi.masterStatus(selected.id).then((status) => {
      if (status.job) setRenderJob(status.job);
      else if (status.completed) setActionMessage("Master completed. Refresh the episode to open the review.");
    }).catch(() => undefined);
  }, [selected?.id]);

  useEffect(() => {
    if (!renderJob || !["running", "queued"].includes(renderJob.status)) return;
    let failures = 0;
    const timer = window.setInterval(async () => {
      try {
        const jobId = String(renderJob.jobId ?? "");
        const data = jobId.startsWith("pid:")
          ? await productionApi.masterStatus(selected?.id ?? "").then((status) => status.job ?? {
            ...renderJob,
            status: status.completed ? "succeeded" : "running",
            stage: status.completed ? "Master completed." : "Render in progress; tracking reconnected…",
          })
          : await productionApi.job(jobId);
        failures = 0;
        setRenderJob(data);
        if (!["running", "queued"].includes(data.status)) {
          window.clearInterval(timer);
          if (data.status === "succeeded") await onRefresh();
        }
      } catch (error) {
        if (Number((error as { status?: number }).status) === 404) {
          const snapshot = await workspaceApi.load().catch(() => null);
          const recovered = snapshot?.episodes.find((episode) => episode.id === selected?.id);
          if (recovered?.hasMaster) {
            window.clearInterval(timer);
            setRenderJob((current) => current ? { ...current, status: "succeeded", stage: "Master completed after server restart." } : current);
            await onRefresh();
            return;
          }
          failures += 1;
          setRenderJob((current) => current ? { ...current, status: "running", stage: "Render in progress; reconnecting to tracking…" } : current);
          return;
        }
        failures += 1;
        if (failures < 5) return;
        setRenderJob((current) => current ? { ...current, status: "failed", error: error instanceof Error ? error.message : "Failed to query the render." } : current);
        window.clearInterval(timer);
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [renderJob?.jobId, renderJob?.status, onRefresh]);

  useEffect(() => {
    if (!roughcutJob || !["running", "queued"].includes(roughcutJob.status)) return;
    const timer = window.setInterval(async () => {
      try {
        const data = await productionApi.job(roughcutJob.jobId);
        setRoughcutJob(data);
        if (!["running", "queued"].includes(data.status)) {
          window.clearInterval(timer);
          if (data.status === "succeeded") {
            setActionMessage("Rough cut completed. Open the visual review before generating the audio.");
            await onRefresh();
          }
        }
      } catch (error) {
        setRoughcutJob((current) => current ? { ...current, status: "failed", error: error instanceof Error ? error.message : "Failed to query the rough cut." } : current);
        window.clearInterval(timer);
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [roughcutJob?.jobId, roughcutJob?.status, onRefresh]);

  useEffect(() => {
    if (!alignmentJob || !["running", "queued"].includes(alignmentJob.status)) return;
    let failures = 0;
    const timer = window.setInterval(async () => {
      try {
        const data = await productionApi.job(alignmentJob.jobId);
        failures = 0;
        setAlignmentJob(data);
        if (!["running", "queued"].includes(data.status)) {
          window.clearInterval(timer);
          if (data.status === "succeeded") {
            setActionMessage("Generated alignment. Check the similarity and create captions before approving.");
            await onRefresh();
          } else if (data.status === "failed") {
            setActionMessage("The alignment failed. See the log and try again, perhaps with another model.");
          }
        }
      } catch (error) {
        if (Number((error as { status?: number }).status) === 404) {
          const snapshot = await workspaceApi.load().catch(() => null);
          const recovered = snapshot?.episodes.find((episode) => episode.id === selected?.id);
          if (recovered?.alignmentReady) {
            window.clearInterval(timer);
            setAlignmentJob((current) => current ? { ...current, status: "succeeded", log: [...current.log, "Alignment has been completed; local tracking has resumed."] } : current);
            setActionMessage("Alignment completed. The server restarted during monitoring, but the result was preserved.");
            await onRefresh();
            return;
          }
        }
        failures += 1;
        if (failures < 5) return;
        const message = error instanceof Error ? error.message : "Failed to query alignment.";
        setAlignmentJob((current) => current ? { ...current, status: "failed", error: message, log: [...current.log, message] } : current);
        window.clearInterval(timer);
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [alignmentJob?.jobId, alignmentJob?.status, onRefresh]);

  useEffect(() => {
    if (!kokoroJob || !["running", "queued"].includes(kokoroJob.status)) return;
    const timer = window.setInterval(async () => {
      try {
        const data = await productionApi.job(kokoroJob.jobId);
        setKokoroJob(data);
        if (!["running", "queued"].includes(data.status)) {
          window.clearInterval(timer);
          setActionMessage(data.status === "succeeded" ? "Mini Kokoro completed. Open review with built-in voice." : "Mini Kokoro failed. Check the job log.");
          if (data.status === "succeeded") await onRefresh();
        }
      } catch (error) {
        const status = Number((error as { status?: number }).status ?? 0);
        const message = status === 404
          ? "Tracking was lost because the server restarted. Verify that the mini was generated and try again if necessary."
          : error instanceof Error ? error.message : "Failed to query mini Kokoro.";
        setKokoroJob((current) => current ? { ...current, status: "failed", error: message } : current);
        window.clearInterval(timer);
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [kokoroJob?.jobId, kokoroJob?.status, onRefresh]);

  useEffect(() => {
    if (!selected?.ttsProcessing || selected.gates.tts) return;
    const timer = window.setInterval(async () => {
      const data = await productionApi.pollTts(selected.id).catch(() => null);
      if (data?.pending_segments === 0) await onRefresh();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [selected?.id, selected?.ttsProcessing, selected?.gates.tts, onRefresh]);

  async function run(action: () => Promise<string>, fallback: string) {
    setActionBusy(true);
    setActionMessage("");
    try {
      setActionMessage(await action());
      await onRefresh();
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : fallback);
    } finally {
      setActionBusy(false);
    }
  }

  const submitTts = () => selected && run(async () => {
    const data = await productionApi.submitTts(selected.id);
    return data.processing
      ? "The narration for this episode is already being processed. The track will appear here when finished."
      : "Narration sent. Generation will continue in the background.";
  }, "Failed to start TTS.");

  const renderKokoroMini = () => selected && run(async () => {
    try {
      const data = await productionApi.renderKokoroMini(selected.id);
      setKokoroJob({ jobId: data.jobId, status: data.status, log: [] });
      return `Mini Kokoro started (${data.jobId.slice(0, 8)}). The file will appear in video/out when finished.`;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to start mini Kokoro.";
      setKokoroJob({ jobId: `failed-${Date.now()}`, status: "failed", error: message, log: [message] });
      throw error;
    }
  }, "Failed to start mini Kokoro.");

  const approveTts = (confirmed: boolean) => selected && run(async () => {
    await productionApi.approveTts(selected.id, confirmed);
    return "Narration approved. Synchronization is enabled.";
  }, "Failed to approve narration.");

  const discardTts = () => {
    setDiscardTtsOpen(false);
    if (!selected) return;
    void run(async () => {
      await productionApi.discardTts(selected.id);
      return "Narration discarded. You can generate another version.";
    }, "Could not discard the narration.");
  };

  async function generateAlignment(engine: "local" | "whisperx" | "groq", model?: string) {
    if (!selected) return;
    setActionBusy(true);
    setActionMessage("");
    try {
      const data = await productionApi.generateAlignment(selected.id, engine, model);
      setAlignmentJob({ jobId: data.jobId, status: data.status, log: data.alreadyRunning ? ["There is already an alignment in progress."] : [] });
      setActionMessage(data.alreadyRunning
        ? "This episode is already being lined up. The result will appear here when finished."
        : "Alignment started in the background. You can continue working.");
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : "Could not start alignment.");
    } finally {
      setActionBusy(false);
    }
  }

  async function cancelAlignment() {
    if (!alignmentJob) return;
    try {
      await productionApi.cancelJob(alignmentJob.jobId);
      setAlignmentJob((current) => current ? { ...current, status: "cancelled", log: [...current.log, "Alignment cancelled."] } : current);
      setActionMessage("Alignment cancelled.");
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : "Failed to cancel alignment.");
    }
  }

  const importAlignment = (file: File) => selected && run(async () => {
    const data = await productionApi.uploadAlignment(selected.id, file);
    return `Imported: ${data.words} words · ${Math.round(Number(data.meanSimilarity) * 100)}% similarity. Review before approving.`;
  }, "Invalid alignment file.");

  const buildCaptions = () => selected && run(async () => {
    const data = await productionApi.buildCaptions(selected.id);
    return `${data.cues} captions assembled from the script and timestamps. Synchronization remains pending review.`;
  }, "Failed to build captions.");

  const approveRoughcut = (confirmed: boolean) => selected && run(async () => {
    await productionApi.approveRoughcut(selected.id, confirmed);
    return "Rough cut approved. The visual base is locked to the master.";
  }, "Failed to record rough cut approval.");

  const approvePreflight = (gates: Record<string, boolean>) => selected && run(async () => {
    const data = await productionApi.approvePreflight(selected.id, gates);
    return `${data.approved.length} initial checkpoint(s) confirmed.${data.warnings?.length ? ` Warning: ${data.warnings.join(" ")}` : ""}`;
  }, "Failed to confirm the initial checkpoints.");

  const approveSync = (confirmed: boolean) => selected && run(async () => {
    await productionApi.approve(selected.id, "sync", confirmed);
    return "Sync approved. Now the master can be rendered.";
  }, "Failed to record approval.");

  const approveMaster = (confirmed: boolean) => selected && run(async () => {
    await productionApi.approve(selected.id, "master", confirmed);
    return "Master approved in this workspace.";
  }, "Failed to record approval.");

  const startRender = () => selected && run(async () => {
    const data = await productionApi.renderMaster(selected.id);
    setRenderJob({ jobId: data.jobId, status: data.status, log: [] });
    return "Render started. It will continue in the background while you work.";
  }, "Failed to start rendering.");

  async function submitBatchTts() {
    const pending = episodes.filter(canBatchTts).map((episode) => episode.id);
    if (!pending.length) return;
    await run(async () => {
      const data = await productionApi.submitBatchTts(pending);
      const ok = data.results.filter((item) => item.ok).length;
      return `${ok} TTS batch(es) sent to the Batch API. Episodes will continue processing in the background.`;
    }, "Failed to start TTS batches.");
  }

  async function cancelRender() {
    if (!renderJob) return;
    try {
      await productionApi.cancelJob(renderJob.jobId);
      setRenderJob((current) => current ? { ...current, status: "cancelled", log: [...current.log, "Render cancelled."] } : current);
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : "Failed to cancel rendering.");
    }
  }

  return (
    <div className="feature-page production-page" tabIndex={0} aria-label="Production content">
      <div className="feature-page-head production-title-row">
        <div><h1>Production</h1><p>Track the progress of workspace episodes.</p></div>
        <button className="button-secondary" onClick={onRefresh}><RefreshCw size={14} /> Refresh</button>
      </div>

      {!workspaceConfigured ? (
        <div className="production-empty"><FileText size={19} /><span>Configure a workspace folder to upload episodes.</span><button className="button-secondary" onClick={onConfigureWorkspace}>Set folder <ArrowRight size={14} /></button></div>
      ) : (
        <>
          <ProductionSummary episodes={episodes} canBatchTts={batchAvailable} busy={actionBusy} onBatchTts={() => void submitBatchTts()} bucket={episodeBucket} />
          <div className="production-layout">
            <EpisodeListPanel
              episodes={filtered}
              allEpisodes={episodes}
              selectedId={selected?.id}
              filter={filter}
              onFilter={setFilter}
              onSelect={(id) => { setLocalSelection(id); onSelect(id); }}
              bucket={episodeBucket}
              stageClass={episodeStageClass}
            />
            <EpisodeInspector
              episode={selected}
              steps={steps}
              progress={progress}
              stageClass={episodeStageClass}
              bucket={episodeBucket}
              busy={actionBusy}
              actionMessage={actionMessage}
              renderJob={renderJob}
               roughcutJob={roughcutJob}
              alignmentJob={alignmentJob}
              kokoroJob={kokoroJob}
              onRefresh={onRefresh}
               onOpenScripts={(episodeId) => onOpenScripts?.(episodeId)}
              onTtsSubmit={() => void submitTts()}
              onKokoroMini={() => void renderKokoroMini()}
              onTtsApprove={(confirmed) => void approveTts(confirmed)}
              onTtsDiscard={() => setDiscardTtsOpen(true)}
              onGenerateAlignment={(engine, model) => void generateAlignment(engine, model)}
              onCancelAlignment={() => void cancelAlignment()}
              onImportAlignment={(file) => void importAlignment(file)}
              onBuildCaptions={() => void buildCaptions()}
               onRoughcutApprove={(confirmed) => void approveRoughcut(confirmed)}
              onPreflightApprove={(gates) => void approvePreflight(gates)}
              onSyncApprove={(confirmed) => void approveSync(confirmed)}
              onRenderMaster={() => void startRender()}
              onCancelRender={() => void cancelRender()}
              onMasterApprove={(confirmed) => void approveMaster(confirmed)}
            />
          </div>
        </>
      )}

      <ActionDialog
        open={discardTtsOpen}
        title="Discard this narration?"
        description="The segments and the assembled track will be erased. Then it will be necessary to generate the TTS again."
        confirmLabel="Discard narration"
        variant="danger"
        onClose={() => setDiscardTtsOpen(false)}
        onConfirm={discardTts}
      />
    </div>
  );
}
