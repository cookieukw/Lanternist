import { Router } from "express";
import { publicError } from "../errors.js";
import { approveScript, createScriptFromReference, generateMerchandising, generateTitleOptions, listScripts, narrationPreview, readScriptPackaging, regenerateScript, renameScript, reviewSelection, savePackagingTitle, saveScript } from "../services/scripts.js";
import { factCheckAndReviseScript } from "../services/fact-check.js";

export const scriptsRouter = Router();

scriptsRouter.post("/from-reference", async (req, res) => {
  try { res.status(201).json({ script: await createScriptFromReference(req.body ?? {}) }); }
  catch (error) { const status = Number((error as { status?: number }).status ?? 502); res.status(status).json({ error: status === 502 ? publicError(error) : (error as Error).message }); }
});

scriptsRouter.get("/", async (_req, res, next) => {
  try {
    res.json({ scripts: await listScripts() });
  } catch (error) {
    next(error);
  }
});

scriptsRouter.get("/:scriptId/tts-preview", async (req, res) => {
  try {
    res.json(await narrationPreview(req.params.scriptId));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      res.status(404).json({ error: "Save the script to prepare the narration preview." });
      return;
    }
    const status = Number((error as { status?: number }).status ?? 500);
    res.status(status).json({ error: status === 500 ? publicError(error) : (error as Error).message });
  }
});

scriptsRouter.put("/:scriptId", async (req, res) => {
  try {
    if (typeof req.body?.content !== "string") { res.status(400).json({ error: "Invalid content." }); return; }
    res.json(await saveScript(req.params.scriptId, req.body.content));
  } catch (error) {
    const status = Number((error as { status?: number }).status ?? 500);
    res.status(status).json({ error: status === 500 ? publicError(error) : (error as Error).message });
  }
});

scriptsRouter.post("/:scriptId/approve", async (req, res) => {
  try { res.json(await approveScript(req.params.scriptId)); }
  catch (error) { const status = Number((error as { status?: number }).status ?? 500); res.status(status).json({ error: (error as Error).message }); }
});

scriptsRouter.post("/:scriptId/rename", async (req, res) => {
  try { res.json(await renameScript(req.params.scriptId, typeof req.body?.title === "string" ? req.body.title : "")); }
  catch (error) { const status = Number((error as { status?: number }).status ?? 500); res.status(status).json({ error: (error as Error).message }); }
});

scriptsRouter.post("/:scriptId/ai-review", async (req, res) => {
  try {
    const selectedText = typeof req.body?.selectedText === "string" ? req.body.selectedText.trim() : "";
    const instruction = typeof req.body?.instruction === "string" ? req.body.instruction.trim() : "";
    if (!selectedText || !instruction) { res.status(400).json({ error: "Enter the excerpt and what should change." }); return; }
    res.json({ proposal: await reviewSelection(selectedText, instruction) });
  } catch (error) {
    const status = Number((error as { status?: number }).status ?? 502);
    res.status(status).json({ error: publicError(error) });
  }
});

scriptsRouter.post("/:scriptId/fact-check", async (req, res) => {
  try {
    if (typeof req.body?.content !== "string") { res.status(400).json({ error: "Invalid content." }); return; }
    res.json(await factCheckAndReviseScript(req.body.content, req.params.scriptId));
  } catch (error) { const status = Number((error as { status?: number }).status ?? 502); res.status(status).json({ error: status === 502 ? publicError(error) : (error as Error).message }); }
});

scriptsRouter.get("/:scriptId/packaging", async (req, res, next) => { try { res.json(await readScriptPackaging(req.params.scriptId)); } catch (error) { next(error); } });
scriptsRouter.post("/:scriptId/packaging/titles", async (req, res) => {
  try { res.json(await generateTitleOptions(req.params.scriptId, typeof req.body?.content === "string" ? req.body.content : "")); }
  catch (error) { const status = Number((error as { status?: number }).status ?? 502); res.status(status).json({ error: status === 502 ? publicError(error) : (error as Error).message }); }
});
scriptsRouter.put("/:scriptId/packaging/title", async (req, res) => {
  try { res.json(await savePackagingTitle(req.params.scriptId, typeof req.body?.title === "string" ? req.body.title : "")); }
  catch (error) { const status = Number((error as { status?: number }).status ?? 500); res.status(status).json({ error: (error as Error).message }); }
});

scriptsRouter.post("/:scriptId/ai-regenerate", async (req, res) => {
  try {
    const instruction = typeof req.body?.instruction === "string" ? req.body.instruction : "";
    const targetMinutes = Number(req.body?.targetMinutes ?? 8);
    res.json(await regenerateScript(req.params.scriptId, instruction, targetMinutes));
  } catch (error) {
    const status = Number((error as { status?: number }).status ?? 502);
    res.status(status).json({ error: publicError(error) });
  }
});

scriptsRouter.post("/:scriptId/ai-merchandising", async (req, res) => {
  try {
    const content = typeof req.body?.content === "string" ? req.body.content : "";
    const product = typeof req.body?.product === "string" ? req.body.product : "";
    const placement = typeof req.body?.placement === "string" ? req.body.placement : "end";
    const seconds = Number(req.body?.seconds ?? 30);
    const instruction = typeof req.body?.instruction === "string" ? req.body.instruction : "";
    res.json(await generateMerchandising({ scriptId: req.params.scriptId, content, product, placement, seconds, instruction }));
  } catch (error) {
    const status = Number((error as { status?: number }).status ?? 502);
    res.status(status).json({ error: publicError(error) });
  }
});
