import crypto from "node:crypto";
import { execFile, spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { Router } from "express";
import { exists } from "../lib/fs.js";
import { safeEpisodeId } from "../lib/fs.js";
import { episodePath } from "../services/episodes.js";
import { localJobs } from "../services/jobs.js";
import type { LocalJob } from "../types.js";

export const jobsRouter = Router();
const execFileAsync = promisify(execFile);

jobsRouter.post("/workspace/episodes/:episodeId/kokoro-mini/render", async (req, res) => {
  const episodeId = req.params.episodeId;
  if (!safeEpisodeId(episodeId)) { res.status(400).json({ error: "Invalid episode identifier." }); return; }
  try {
    const { workspace, directory } = await episodePath(episodeId);
    const script = path.join(workspace, "scripts/build_kokoro_minis.py");
    if (!(await exists(path.join(directory, "narracao.json"))) || !(await exists(path.join(directory, "episodio-roughcut.json")))) { res.status(409).json({ error: "The episode needs narration and a visual rough cut before the Kokoro mini." }); return; }
    const active = [...localJobs.values()].find((job) => job.episodeId === episodeId && job.kind === "kokoro-mini" && job.status === "running");
    if (active) { res.status(409).json({ error: "This episode is already generating a Kokoro mini.", jobId: active.id }); return; }
    const python = path.join(workspace, ".venv/bin/python"); const id = crypto.randomUUID();
    const child = spawn(python, [script, "--episode", episodeId, "--voice", "pm_alex", "--pause", ".22", "--alignment-engine", "local"], { cwd: workspace, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32", env: { ...process.env, PYTHONUNBUFFERED: "1", CUDA_VISIBLE_DEVICES: "" } });
    const job: LocalJob = { id, episodeId, kind: "kokoro-mini", status: "running", startedAt: new Date().toISOString(), stage: "Generating Kokoro voice and review mini", log: [], child }; localJobs.set(id, job);
    const append = (chunk: Buffer) => { job.log.push(...chunk.toString("utf8").split(/[\r\n]+/).map((line) => line.trim().slice(-700)).filter(Boolean)); if (job.log.length > 80) job.log.splice(0, job.log.length - 80); };
    child.stdout.on("data", append); child.stderr.on("data", append);
    child.on("error", (error) => { job.status = "failed"; job.finishedAt = new Date().toISOString(); job.log.push(error.message); });
    child.on("close", (code) => { if (job.status !== "cancelled") job.status = code === 0 ? "succeeded" : "failed"; job.exitCode = code; job.finishedAt = new Date().toISOString(); });
    res.status(202).json({ jobId: id, status: job.status });
  } catch (error) { res.status(statusOf(error)).json({ error: error instanceof Error ? error.message : "Could not start the Kokoro mini." }); }
});

jobsRouter.get("/workspace/episodes/:episodeId/kokoro-mini/status", async (req, res) => {
  const episodeId = req.params.episodeId;
  if (!safeEpisodeId(episodeId)) { res.status(400).json({ error: "Invalid episode identifier." }); return; }
  const active = [...localJobs.values()].find((job) => job.episodeId === episodeId && job.kind === "kokoro-mini" && ["running", "queued"].includes(job.status));
  if (active) {
    const { child: _child, ...safeJob } = active;
    res.json({ active: true, job: { ...safeJob, jobId: active.id } });
    return;
  }
  try {
    const { workspace } = await episodePath(episodeId);
    const output = path.join(workspace, "video/out", `${episodeId}-mini.mp4`);
    const stat = await fs.stat(output).catch(() => null);
    res.json({ active: false, completed: Boolean(stat?.isFile() && stat.size > 0) });
  } catch (error) {
    res.status(statusOf(error)).json({ error: error instanceof Error ? error.message : "Could not check the Kokoro mini." });
  }
});

function statusOf(error: unknown) {
  return Number((error as { status?: number }).status ?? 500);
}

async function detachedRoughcutPid(episodeId: string) {
  const result = await execFileAsync("pgrep", ["-f", `render_episodio.py .*${episodeId}.*--stage roughcut`]).catch(() => null);
  const pid = result?.stdout.trim().split(/\s+/).find((value) => /^\d+$/.test(value));
  return pid ?? null;
}

jobsRouter.post("/workspace/episodes/:episodeId/roughcut/render", async (req, res) => {
  const episodeId = req.params.episodeId;
  if (!safeEpisodeId(episodeId)) { res.status(400).json({ error: "Invalid episode identifier." }); return; }
  try {
    const { workspace, directory } = await episodePath(episodeId);
    const source = path.join(directory, "episodio.json");
    const prepare = path.join(workspace, "scripts/prepare_roughcut_plan.py");
    const render = path.join(workspace, "scripts/render_episodio.py");
    if (!(await exists(source))) { res.status(409).json({ error: "The episode has no episodio.json yet." }); return; }
    if (!(await exists(prepare)) || !(await exists(render))) { res.status(501).json({ error: "The rough cut generator is not installed in this workspace yet." }); return; }
    const active = [...localJobs.values()].find((job) => job.episodeId === episodeId && job.kind === "roughcut-render" && job.status === "running");
    if (active) { res.status(409).json({ error: "This episode is already generating a rough cut.", jobId: active.id }); return; }
    const orphanPid = await detachedRoughcutPid(episodeId);
    if (orphanPid) { res.status(409).json({ error: "This episode is already generating a rough cut.", jobId: `pid:${orphanPid}` }); return; }
    const localPython = path.join(workspace, ".venv/bin/python");
    const python = process.env.LANTERNIST_PYTHON || await fs.access(localPython).then(() => localPython, () => "python3");
    await execFileAsync(python, [prepare, "--episode", episodeId], { cwd: workspace, env: { ...process.env, PYTHONUNBUFFERED: "1" } });
    const id = crypto.randomUUID();
    const child = spawn(python, [render, path.join(directory, "episodio.json"), "--out", path.join(workspace, "video/out"), "--stage", "roughcut", "--no-legendas"], {
      cwd: workspace, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32", env: { ...process.env, PYTHONUNBUFFERED: "1" },
    });
    const job: LocalJob = { id, episodeId, kind: "roughcut-render", status: "running", startedAt: new Date().toISOString(), stage: "Rendering rough cut", log: [] };
    localJobs.set(id, job);
    const append = (chunk: Buffer) => {
      const lines = chunk.toString("utf8").split(/[\r\n]+/).map((line) => line.trim().slice(-700)).filter(Boolean);
      job.log.push(...lines); if (job.log.length > 80) job.log.splice(0, job.log.length - 80);
    };
    child.stdout.on("data", append); child.stderr.on("data", append);
    child.on("error", (error) => { job.status = "failed"; job.finishedAt = new Date().toISOString(); job.log.push(error.message); });
    child.on("close", (code) => { if (job.status !== "cancelled") job.status = code === 0 ? "succeeded" : "failed"; job.exitCode = code; job.finishedAt = new Date().toISOString(); });
    job.child = child;
    res.status(202).json({ jobId: id, episodeId, status: job.status, startedAt: job.startedAt });
  } catch (error) {
    const status = statusOf(error);
    res.status(status).json({ error: status === 500 ? "Could not start the rough cut." : (error as Error).message });
  }
});

jobsRouter.get("/workspace/episodes/:episodeId/roughcut/status", async (req, res) => {
  const episodeId = req.params.episodeId;
  if (!safeEpisodeId(episodeId)) { res.status(400).json({ error: "Invalid episode identifier." }); return; }
  const active = [...localJobs.values()].find((job) => job.episodeId === episodeId && job.kind === "roughcut-render" && job.status === "running");
  if (active) { const { child: _child, ...safeJob } = active; res.json({ active: true, job: { ...safeJob, jobId: active.id } }); return; }
  try {
    const { workspace } = await episodePath(episodeId);
    const output = path.join(workspace, "video/out", `${episodeId}-roughcut-sem-tts.mp4`);
    const stat = await fs.stat(output).catch(() => null);
    res.json({ active: false, completed: Boolean(stat?.isFile() && stat.size > 0) });
  } catch (error) { res.status(statusOf(error)).json({ error: error instanceof Error ? error.message : "Could not check the rough cut." }); }
});

async function detachedMasterPid(episodeId: string) {
  const result = await execFileAsync("pgrep", ["-f", `render_masters.py ${episodeId}`]).catch(() => null);
  const pid = result?.stdout.trim().split(/\s+/).find((value) => /^\d+$/.test(value));
  return pid ?? null;
}

jobsRouter.post("/workspace/episodes/:episodeId/master/render", async (req, res) => {
  const episodeId = req.params.episodeId;
  if (!safeEpisodeId(episodeId)) { res.status(400).json({ error: "Invalid episode identifier." }); return; }
  try {
    const { workspace, directory } = await episodePath(episodeId);
    const production = JSON.parse(await fs.readFile(path.join(directory, "production.json"), "utf8"));
    const gates = production.gates ?? {};
    const roteiroAprovado = production.roteiro_aprovado === true;
    const missing = ["roteiro_8_9_min", "fontes_checadas", "assets_completos", "roughcut", "tts", "sync"]
      .filter((gate) => !gates[gate] && !(gate === "roteiro_8_9_min" && roteiroAprovado));
    if (missing.length) { res.status(409).json({ error: `Render blocked. Pending checkpoints: ${missing.join(", ")}.` }); return; }
    if (gates.master) { res.status(409).json({ error: "This master is already approved." }); return; }
    const existingMaster = path.join(workspace, "video/out", `${episodeId}-master.mp4`);
    if (await exists(existingMaster) && production.master?.video) { res.status(409).json({ error: "A master is already awaiting review. Review it before rendering another one." }); return; }
    const script = path.join(workspace, "scripts/render_masters.py");
    if (!(await exists(script))) { res.status(501).json({ error: "The master renderer is not installed in this workspace yet." }); return; }
    const activeJob = [...localJobs.values()].find((job) => job.episodeId === episodeId && job.kind === "master-render" && job.status === "running");
    if (activeJob) { res.status(409).json({ error: "This episode is already rendering a master.", jobId: activeJob.id }); return; }
    const orphanPid = await detachedMasterPid(episodeId);
    if (orphanPid) { res.status(409).json({ error: "This episode is already rendering a master. Reopen Production to follow it.", jobId: `pid:${orphanPid}` }); return; }
    const localPython = path.join(workspace, ".venv/bin/python");
    const python = process.env.LANTERNIST_PYTHON || await fs.access(localPython).then(() => localPython, () => "python3");
    const id = crypto.randomUUID();
    const child = spawn(python, [script, episodeId], {
      cwd: workspace,
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
      env: { ...process.env, PYTHONUNBUFFERED: "1" },
    });
    const job: LocalJob = { id, episodeId, kind: "master-render", status: "running", startedAt: new Date().toISOString(), log: [], child };
    let sceneCount = Math.max(1, Number(production.planos ?? 0) || 1);
    for (const file of ["episodio-master.json", "episodio-roughcut.json"]) {
      const plan = await fs.readFile(path.join(directory, file), "utf8").then(JSON.parse).catch(() => null);
      if (Array.isArray(plan?.planos) && plan.planos.length) { sceneCount = plan.planos.length; break; }
    }
    let commandIndex = 0;
    let phaseBase = 0;
    let phaseSpan = 0;
    let commandDuration = 0;
    const setProgress = (value: number) => {
      job.progress = Math.max(job.progress ?? 0, Math.min(99, Math.round(value)));
      job.stage = `Rendering master · ${job.progress}%`;
    };
    localJobs.set(id, job);
    const append = (chunk: Buffer) => {
      const lines = chunk.toString("utf8").split(/[\r\n]+/).map((line) => line.trim().slice(-700)).filter(Boolean);
      for (const line of lines) {
        if (line.includes("$ ffmpeg")) {
          commandIndex += 1;
          const tMatch = line.match(/-t\s+([0-9.]+)/);
          commandDuration = tMatch ? Number(tMatch[1]) : 0;
          if (line.includes("-f concat")) {
            phaseBase = 78; phaseSpan = 2; commandDuration = 0;
          } else if (line.includes("base.mp4") && line.includes("-filter_complex")) {
            phaseBase = 80; phaseSpan = 19;
          } else {
            const clipIndex = Math.max(1, commandIndex);
            phaseBase = (clipIndex - 1) / sceneCount * 78;
            phaseSpan = 78 / sceneCount;
          }
          setProgress(phaseBase);
        }
        const clock = line.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (clock && commandDuration > 0) {
          const seconds = Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]);
          setProgress(phaseBase + Math.min(1, seconds / commandDuration) * phaseSpan);
        }
        job.log.push(line);
      }
      if (job.log.length > 80) job.log.splice(0, job.log.length - 80);
    };
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    child.on("error", (error) => {
      job.status = "failed";
      job.finishedAt = new Date().toISOString();
      job.log.push(error.message);
    });
    child.on("close", (code) => {
      if (job.status !== "cancelled") job.status = code === 0 ? "succeeded" : "failed";
      if (code === 0) { job.progress = 100; job.stage = "Master completed."; }
      job.exitCode = code;
      job.finishedAt = new Date().toISOString();
    });
    res.status(202).json({ jobId: id, episodeId, status: job.status, startedAt: job.startedAt });
  } catch (error) {
    const status = statusOf(error);
    res.status(status).json({ error: status === 500 ? "Could not start the master render." : (error as Error).message });
  }
});

jobsRouter.get("/workspace/episodes/:episodeId/master/status", async (req, res) => {
  const episodeId = req.params.episodeId;
  if (!safeEpisodeId(episodeId)) { res.status(400).json({ error: "Invalid episode identifier." }); return; }
  const active = [...localJobs.values()].find((job) => job.episodeId === episodeId && job.kind === "master-render" && job.status === "running");
  if (active) {
    const { child: _child, ...safeJob } = active;
    res.json({ active: true, job: { ...safeJob, jobId: active.id } });
    return;
  }
  try {
    const orphanPid = await detachedMasterPid(episodeId);
    if (orphanPid) {
      res.json({ active: true, job: { jobId: `pid:${orphanPid}`, status: "running", log: [], stage: "Render in progress; monitoring reconnected.", progress: undefined } });
      return;
    }
    const { workspace } = await episodePath(episodeId);
    const master = path.join(workspace, "video/out", `${episodeId}-master.mp4`);
    const stat = await fs.stat(master).catch(() => null);
    const production = await fs.readFile(path.join((await episodePath(episodeId)).directory, "production.json"), "utf8").then(JSON.parse).catch(() => ({}));
    res.json({ active: false, completed: Boolean(stat?.isFile() && stat.size > 0 && production.master?.video) });
  } catch (error) {
    const status = statusOf(error);
    res.status(status).json({ error: status === 500 ? "Could not check the master status." : (error as Error).message });
  }
});

jobsRouter.get("/jobs/:jobId", (req, res) => {
  const job = localJobs.get(req.params.jobId);
  if (!job) { res.status(404).json({ error: "Run not found in this local process." }); return; }
  const { child: _child, ...safeJob } = job;
  res.json(safeJob);
});

jobsRouter.post("/jobs/:jobId/cancel", (req, res) => {
  const job = localJobs.get(req.params.jobId);
  if (!job) { res.status(404).json({ error: "Run not found in this local process." }); return; }
  if (job.status !== "running") { res.status(409).json({ error: "This run has already finished.", status: job.status }); return; }
  try {
    if (job.child) {
      if (process.platform !== "win32" && job.child.pid) process.kill(-job.child.pid, "SIGTERM");
      else job.child.kill("SIGTERM");
      job.log.push("Render cancelled by the user.");
    } else {
      job.log.push("Monitoring cancelled. The remote job may continue on the WhisperX server.");
    }
    job.status = "cancelled";
    job.finishedAt = new Date().toISOString();
    res.json({ cancelled: true, jobId: job.id });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Could not cancel." });
  }
});
