import { Router } from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { home, settingsFile } from "../config.js";
import { safeEpisodeId, writeJsonSecure } from "../lib/fs.js";
import { findThumbnail, readEpisodes } from "../services/episodes.js";
import { configuredWorkspace, readLocalSettings, workspaceName } from "../storage/settings.js";

export const workspaceRouter = Router();

workspaceRouter.get("/episodes", async (_req, res, next) => {
  try {
    const workspace = await configuredWorkspace();
    if (!workspace) {
      res.json({ configured: false, canConfigure: !process.env.LANTERNIST_WORKSPACE, workspaceName: "", episodes: [] });
      return;
    }
    res.json({
      configured: true,
      canConfigure: !process.env.LANTERNIST_WORKSPACE,
      workspaceName: workspaceName(workspace),
      episodes: await readEpisodes(workspace),
    });
  } catch (error) {
    next(error);
  }
});

workspaceRouter.get("/episodes/:episodeId/thumbnail", async (req, res) => {
  try {
    const workspace = await configuredWorkspace();
    const id = req.params.episodeId;
    if (!workspace || !safeEpisodeId(id)) { res.status(400).end(); return; }
    const thumbnail = await findThumbnail(workspace, id);
    if (!thumbnail) { res.status(404).end(); return; }
    res.setHeader("Cache-Control", "private, max-age=300");
    res.sendFile(thumbnail.path);
  } catch {
    res.status(404).end();
  }
});

workspaceRouter.post("/configure", async (req, res, next) => {
  try {
    if (process.env.LANTERNIST_WORKSPACE) {
      res.status(409).json({ error: "The workspace is pinned by the runtime environment." });
      return;
    }
    const candidate = typeof req.body?.workspacePath === "string" ? req.body.workspacePath.trim() : "";
    if (!candidate) { res.status(400).json({ error: "Enter the workspace root folder." }); return; }
    const expanded = candidate.startsWith("~/") ? path.join(home, candidate.slice(2)) : candidate;
    const resolved = path.resolve(expanded);
    const stat = await fs.stat(resolved).catch(() => null);
    if (!stat?.isDirectory()) { res.status(400).json({ error: "This folder does not exist or is not accessible." }); return; }
    const episodesStat = await fs.stat(path.join(resolved, "video/episodios")).catch(() => null);
    if (!episodesStat?.isDirectory()) { res.status(400).json({ error: "The folder must contain video/episodios/." }); return; }
    await writeJsonSecure(settingsFile, { ...(await readLocalSettings()), workspacePath: resolved });
    res.json({ configured: true, workspaceName: workspaceName(resolved) });
  } catch (error) {
    next(error);
  }
});
