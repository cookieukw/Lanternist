import fs from "node:fs/promises";
import { publicationJobsFile } from "../config.js";
import { createWriteQueue, writeJsonSecure } from "../lib/fs.js";
import type { PublicationJob } from "../types.js";

export const publicationJobs = new Map<string, PublicationJob>();
const publicationTimers = new Map<string, NodeJS.Timeout>();
const activePublicationJobs = new Set<string>();
let loaded = false;
const persistQueue = createWriteQueue();

let runner: ((jobId: string) => Promise<void>) | null = null;

export function registerPublicationRunner(value: (jobId: string) => Promise<void>) {
  runner = value;
}

export function isPublicationRunning(jobId: string) {
  return activePublicationJobs.has(jobId);
}

export function beginPublicationRun(jobId: string) {
  activePublicationJobs.add(jobId);
}

export function endPublicationRun(jobId: string) {
  activePublicationJobs.delete(jobId);
}

export function schedulePublicationResume(jobId: string, at?: string) {
  if (!runner) return;
  const previous = publicationTimers.get(jobId);
  if (previous) clearTimeout(previous);
  const target = at ? Date.parse(at) : nextPacificQuotaReset().getTime();
  const timer = setTimeout(() => {
    publicationTimers.delete(jobId);
    void runner?.(jobId);
  }, Math.max(1000, Math.min(target - Date.now(), 2_147_000_000)));
  publicationTimers.set(jobId, timer);
}

export function appendPublicationLog(job: PublicationJob, message: string) {
  job.log.push(`${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · ${message}`);
  if (job.log.length > 60) job.log.splice(0, job.log.length - 60);
  job.updatedAt = new Date().toISOString();
}

export function nextPacificQuotaReset() {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date());
  const get = (key: string) => Number(parts.find((part) => part.type === key)?.value ?? 0);
  const seconds = get("hour") * 3600 + get("minute") * 60 + get("second");
  return new Date(Date.now() + (86_400 - seconds + 30) * 1000);
}

export async function ensurePublicationJobs() {
  if (loaded) return;
  try {
    const stored = JSON.parse(await fs.readFile(publicationJobsFile, "utf8")) as PublicationJob[];
    for (const job of stored) {
      if (job.status === "running") {
        job.status = "interrupted";
        job.items = job.items.map((item) => {
          if (item.status === "uploading") return { ...item, status: "uncertain", error: "The app closed during upload; check YouTube before trying again." };
          if (item.status === "uploaded" && item.videoId) return { ...item, status: "thumbnail_pending", error: "Video uploaded; resuming thumbnail upload without re-uploading the video." };
          return item;
        });
        job.updatedAt = new Date().toISOString();
      }
      publicationJobs.set(job.id, job);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  loaded = true;
  if ([...publicationJobs.values()].some((job) => job.status === "interrupted")) await savePublicationJobs();
  for (const job of publicationJobs.values()) {
    if (["waiting_quota", "waiting_thumbnail"].includes(job.status)) schedulePublicationResume(job.id, job.nextAttemptAt);
    // Depois de uma queda/restart, retome automaticamente apenas o que é
    // comprovadamente seguro. Um upload interrompido permanece "incerto" e
    // nunca é reenviado sem conferência humana, evitando duplicatas.
    if (job.status === "interrupted" && !job.items.some((item) => item.status === "uncertain") && job.items.some((item) => ["queued", "failed", "thumbnail_pending"].includes(item.status))) {
      job.status = "waiting_thumbnail";
      job.nextAttemptAt = new Date(Date.now() + 1500).toISOString();
      appendPublicationLog(job, "Backend restarted; safe automatic resume scheduled.");
      schedulePublicationResume(job.id, job.nextAttemptAt);
    }
  }
  if ([...publicationJobs.values()].some((job) => job.status === "waiting_thumbnail")) await savePublicationJobs();
}

export async function savePublicationJobs() {
  await persistQueue(async () => {
    await writeJsonSecure(publicationJobsFile, [...publicationJobs.values()]);
  });
}
