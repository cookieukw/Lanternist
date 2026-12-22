import { Router } from "express";
import { publicError } from "../errors.js";
import { askGeneralAi, listWorkspaceContextFiles } from "../services/general-ai.js";

export const generalAiRouter = Router();

generalAiRouter.get("/files", async (_req, res) => {
  try { res.json({ files: await listWorkspaceContextFiles() }); }
  catch (error) { res.status(500).json({ error: publicError(error) }); }
});

generalAiRouter.post("/ask", async (req, res) => {
  try {
    const files = Array.isArray(req.body?.files) ? req.body.files.filter((file: unknown): file is string => typeof file === "string") : [];
    res.json(await askGeneralAi({ prompt: String(req.body?.prompt ?? ""), files }));
  } catch (error) {
    const status = Number((error as { status?: number }).status ?? 502);
    res.status(status).json({ error: status === 500 ? publicError(error) : (error as Error).message });
  }
});
