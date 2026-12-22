import { Router } from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { episodePath } from "../services/episodes.js";
import { generateEpisodePackaging } from "../services/packaging.js";

export const packagingRouter = Router();

packagingRouter.get("/episodes/:episodeId/packaging", async (req, res) => {
  try {
    const { directory } = await episodePath(req.params.episodeId);
    res.json(await fs.readFile(path.join(directory, "packaging.json"), "utf8").then(JSON.parse));
  } catch (error) { res.status(404).json({ error: error instanceof Error ? error.message : "Packaging not found." }); }
});

packagingRouter.post("/episodes/:episodeId/packaging/generate", async (req, res) => {
  try { res.status(201).json(await generateEpisodePackaging(req.params.episodeId, typeof req.body?.factualDossier === "string" ? req.body.factualDossier : "")); }
  catch (error) { res.status(Number((error as { status?: number }).status ?? 502)).json({ error: error instanceof Error ? error.message : "Could not generate packaging." }); }
});
