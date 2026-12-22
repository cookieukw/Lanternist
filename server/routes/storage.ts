import fs from "node:fs/promises";
import path from "node:path";
import { Router } from "express";
import { configuredWorkspace } from "../storage/settings.js";

export const storageRouter = Router();

async function walk(root: string, current = root): Promise<Array<{ path: string; bytes: number; kind: "master" | "roughcut" | "preview" | "work" | "other" }>> {
  const entries = await fs.readdir(current, { withFileTypes: true }).catch(() => []);
  const result: Array<{ path: string; bytes: number; kind: "master" | "roughcut" | "preview" | "work" | "other" }> = [];
  for (const entry of entries) {
    const absolute = path.join(current, entry.name);
    if (entry.isDirectory()) { result.push(...await walk(root, absolute)); continue; }
    const stat = await fs.stat(absolute).catch(() => null); if (!stat) continue;
    const relative = path.relative(root, absolute);
    const kind = /master\.mp4$/i.test(relative) ? "master" : /roughcut|\.dir\//i.test(relative) ? "roughcut" : /tts-review|mini|preview|kokoro/i.test(relative) ? "preview" : /_prep|master-work/i.test(relative) ? "work" : "other";
    result.push({ path: relative, bytes: stat.size, kind });
  }
  return result;
}

storageRouter.get("/storage", async (_req, res) => {
  try {
    const workspace = await configuredWorkspace();
    if (!workspace) { res.status(409).json({ error: "Configure a workspace first." }); return; }
    const root = path.join(workspace, "video/out");
    const files = await walk(root);
    res.json({ root: "video/out", files, totalBytes: files.reduce((sum, file) => sum + file.bytes, 0) });
  } catch (error) { res.status(500).json({ error: error instanceof Error ? error.message : "Could not read storage." }); }
});

storageRouter.delete("/storage", async (req, res) => {
  try {
    const workspace = await configuredWorkspace();
    if (!workspace) { res.status(409).json({ error: "Configure a workspace first." }); return; }
    const requested: string[] = Array.isArray(req.body?.paths) ? req.body.paths.filter((item: unknown): item is string => typeof item === "string") : [];
    if (!requested.length) { res.status(400).json({ error: "Select at least one file." }); return; }
    const root = path.resolve(workspace, "video/out");
    const deleted: string[] = [];
    const queue: string[] = [...new Set(requested)].filter((relative) => !/master\.mp4$/i.test(relative));
    const removeOne = async (relative: string) => {
      const target = path.resolve(root, relative);
      if (!target.startsWith(`${root}${path.sep}`)) return;
      await fs.unlink(target).then(() => { deleted.push(relative); }).catch(() => undefined);
    };
    // Unlink in small concurrent batches so "Clear selected" stays responsive on large trees.
    for (let index = 0; index < queue.length; index += 64) {
      await Promise.all(queue.slice(index, index + 64).map(removeOne));
    }
    res.json({ deleted });
  } catch (error) { res.status(500).json({ error: error instanceof Error ? error.message : "Could not clear the files." }); }
});
