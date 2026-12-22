import express, { type Request, type Response } from "express";
import { port } from "./config.js";
import { checkpointsRouter } from "./routes/production-checkpoints.js";
import { jobsRouter } from "./routes/production-jobs.js";
import { ttsRouter } from "./routes/production-tts.js";
import { publishingRouter } from "./routes/publishing.js";
import { researchRouter } from "./routes/research.js";
import { scriptsRouter } from "./routes/scripts.js";
import { settingsRouter } from "./routes/settings.js";
import { workspaceRouter } from "./routes/workspace.js";
import { generalAiRouter } from "./routes/general-ai.js";
import { assetsRouter } from "./routes/assets.js";
import { packagingRouter } from "./routes/production-packaging.js";
import { storageRouter } from "./routes/storage.js";
import { silenceRouter } from "./routes/silence.js";
import { handleOAuthCallback, youtubeRouter } from "./routes/youtube.js";
import { runPublicationJob } from "./services/publishing.js";
import { ensurePublicationJobs, registerPublicationRunner } from "./storage/publications.js";

const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "100mb" }));

const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
const allowedUiOrigins = new Set(["http://127.0.0.1:5173", "http://localhost:5173"]);

app.use((req, res, next) => {
  if (!allowedHosts.has(req.headers.host ?? "")) {
    res.status(421).json({ error: "Invalid local host." });
    return;
  }
  const origin = req.headers.origin;
  const isOAuthReturn = req.method === "GET" && req.path === "/" && ("code" in req.query || "error" in req.query);
  if (origin && !isOAuthReturn && !allowedUiOrigins.has(origin) && origin !== `http://127.0.0.1:${port}` && origin !== `http://localhost:${port}`) {
    res.status(403).json({ error: "Origin not allowed for the local backend." });
    return;
  }
  if (req.path === "/api/youtube/auth/start" && req.method === "POST" && origin && !allowedUiOrigins.has(origin)) {
    res.status(403).json({ error: "Start the connection from the local Lanternist interface." });
    return;
  }
  next();
});

app.get("/api/health", (_req, res) => res.json({ ok: true, app: "lanternist-web" }));

app.use("/api/settings", settingsRouter);
app.use("/api/workspace/scripts", scriptsRouter);
app.use("/api/workspace", workspaceRouter);
app.use("/api/workspace/ai", generalAiRouter);
app.use("/api/workspace", assetsRouter);
app.use("/api/workspace", packagingRouter);
app.use("/api/workspace", storageRouter);
app.use("/api/workspace", silenceRouter);
app.use("/api/publishing", publishingRouter);
app.use("/api/youtube", youtubeRouter);
app.use("/api/workspace", ttsRouter);
app.use("/api/workspace", checkpointsRouter);
app.use("/api", jobsRouter);
app.use("/api", researchRouter);

app.get("/", (req: Request, res: Response) => {
  void handleOAuthCallback(req, res);
});

app.use((error: unknown, _req: Request, res: Response, _next: unknown) => {
  const message = error instanceof Error ? error.message : "Unexpected backend error.";
  console.error("[api]", message);
  res.status(500).json({ error: message });
});

registerPublicationRunner(runPublicationJob);
void ensurePublicationJobs().catch((error) => {
  console.error("[publications] failed to resume batches:", error instanceof Error ? error.message : error);
});

app.listen(port, "127.0.0.1", () => {
  console.log(`Lanternist API em http://127.0.0.1:${port}`);
});
