import crypto from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { Router } from "express";
import { episodePath } from "../services/episodes.js";
import { safeEpisodeId, writeJsonSecure } from "../lib/fs.js";

export const assetsRouter = Router();
const execFileAsync = promisify(execFile);

assetsRouter.get("/episodes/:episodeId/assets/search", async (req, res) => {
  try {
    if (!safeEpisodeId(req.params.episodeId)) { res.status(400).json({ error: "Invalid episode." }); return; }
    const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!query) { res.status(400).json({ error: "Enter what to search for." }); return; }
    const url = new URL("https://commons.wikimedia.org/w/api.php");
    url.search = new URLSearchParams({ action: "query", generator: "search", gsrsearch: query, gsrnamespace: "6", gsrlimit: "30", prop: "imageinfo", iiprop: "url|extmetadata", iiurlwidth: "640", format: "json", origin: "*" }).toString();
    const response = await fetch(url, { headers: { "User-Agent": "Lanternist/0.1 (licensed-asset-import)" }, signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`Wikimedia returned HTTP ${response.status}.`);
    const data = await response.json() as { query?: { pages?: Record<string, { pageid?: number; title?: string; imageinfo?: Array<{ url?: string; thumburl?: string; extmetadata?: Record<string, { value?: string }> }> }> } };
    const clean = (value: string) => value.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").trim();
    const results = Object.values(data.query?.pages ?? {}).map((page) => {
      const info = page.imageinfo?.[0] ?? {};
      const meta = info.extmetadata ?? {};
      return { assetId: String(page.pageid ?? ""), title: clean(page.title ?? "").replace(/^File:/i, ""), url: info.url ?? "", previewUrl: info.thumburl ?? info.url ?? "", author: clean(meta.Artist?.value ?? ""), license: clean(meta.LicenseShortName?.value ?? ""), sourceUrl: `https://commons.wikimedia.org/?curid=${page.pageid ?? ""}` };
    }).filter((item) => item.url);
    res.json({ results });
  } catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : "Could not search for licensed images." }); }
});

assetsRouter.post("/episodes/:episodeId/assets/import", async (req, res) => {
  try {
    const episodeId = req.params.episodeId;
    if (!safeEpisodeId(episodeId)) { res.status(400).json({ error: "Invalid episode." }); return; }
    const input = req.body ?? {};
    const sourceUrl = typeof input.url === "string" ? input.url : "";
    const parsed = new URL(sourceUrl);
    if (parsed.protocol !== "https:" || parsed.hostname !== "upload.wikimedia.org") { res.status(400).json({ error: "Only import HTTPS files from Wikimedia Commons." }); return; }
    const extension = path.extname(parsed.pathname).toLowerCase();
    if (![".jpg", ".jpeg", ".png", ".webp"].includes(extension)) { res.status(400).json({ error: "Unsupported format. Use JPG, PNG or WebP." }); return; }
    const response = await fetch(sourceUrl, { headers: { "User-Agent": "Lanternist/0.1 (licensed-asset-import)" }, signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`Download refused by Wikimedia (HTTP ${response.status}).`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 35 * 1024 * 1024) { res.status(413).json({ error: "The image exceeds 35 MB." }); return; }
    const { directory } = await episodePath(episodeId);
    const rawId = String(input.assetId ?? "").replace(/[^a-zA-Z0-9_-]/g, "") || "arquivo";
    const filename = `commons-${rawId}${extension}`;
    const assetPath = path.join(directory, "assets", filename);
    await fs.mkdir(path.dirname(assetPath), { recursive: true, mode: 0o700 });
    await fs.writeFile(assetPath, bytes, { mode: 0o600 });
    const productionPath = path.join(directory, "production.json");
    const production = await fs.readFile(productionPath, "utf8").then(JSON.parse).catch(() => ({ id: episodeId, gates: {} }));
    const credits = Array.isArray(production.creditos_adicionais) ? production.creditos_adicionais : [];
    if (!credits.some((item: Record<string, unknown>) => item.asset === filename)) credits.push({ asset: filename, arquivo: input.title ?? filename, autor: input.author || "Unknown author", licenca: input.license || "unknown", fonte: "Wikimedia Commons", url: input.sourceUrl || `https://commons.wikimedia.org/?curid=${input.assetId}` });
    production.creditos_adicionais = credits;
    production.assets = (await fs.readdir(path.join(directory, "assets"))).sort();
    production.gates = { ...(production.gates ?? {}), fontes_checadas: false, assets_completos: false, roughcut: false, master: false };
    await writeJsonSecure(productionPath, production);
    res.json({ imported: true, filename, credit: credits.find((item: Record<string, unknown>) => item.asset === filename) });
  } catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : "Could not import the image." }); }
});

assetsRouter.post("/episodes/:episodeId/thumbnail", async (req, res) => {
  try {
    const episodeId = req.params.episodeId;
    if (!safeEpisodeId(episodeId)) { res.status(400).json({ error: "Invalid episode." }); return; }
    const input = req.body ?? {};
    const data = typeof input.data === "string" ? input.data.replace(/^data:[^;]+;base64,/, "") : "";
    const name = typeof input.name === "string" ? input.name : "thumbnail";
    const mime = typeof input.mime === "string" ? input.mime.toLowerCase() : "";
    if (!data || !["image/png", "image/jpeg", "image/webp"].includes(mime)) {
      res.status(400).json({ error: "Choose a PNG, JPEG or WebP image." }); return;
    }
    const bytes = Buffer.from(data, "base64");
    if (bytes.length === 0 || bytes.length > 25 * 1024 * 1024) {
      res.status(413).json({ error: "The thumbnail must be between 1 byte and 25 MB." }); return;
    }
    const { workspace, directory } = await episodePath(episodeId);
    const tempDir = path.join(directory, ".thumbnail-upload");
    const tempInput = path.join(tempDir, `${crypto.randomUUID()}-${path.basename(name).replace(/[^a-zA-Z0-9._-]/g, "_")}`);
    const output = path.join(workspace, "assets/thumbnails/serie-01", episodeId, "thumbnail.png");
    await fs.mkdir(tempDir, { recursive: true, mode: 0o700 });
    await fs.writeFile(tempInput, bytes, { mode: 0o600 });
    try {
      const localPython = path.join(workspace, ".venv/bin/python");
      const python = process.env.LANTERNIST_PYTHON || await fs.access(localPython).then(() => localPython, () => "python3");
      await execFileAsync(python, [path.join(workspace, "scripts/normalize_thumbnail.py"), "--input", tempInput, "--output", output], { cwd: workspace, timeout: 120_000 });
    } finally {
      await fs.rm(tempInput, { force: true });
    }
    const productionPath = path.join(directory, "production.json");
    const production = await fs.readFile(productionPath, "utf8").then(JSON.parse).catch(() => ({ id: episodeId, gates: {} }));
    production.thumbnail_status = "draft uploaded; awaiting human approval";
    production.thumbnail_source_name = name;
    production.thumbnail_uploaded_at = new Date().toISOString();
    await writeJsonSecure(productionPath, production);
    res.json({ uploaded: true, path: `assets/thumbnails/serie-01/${episodeId}/thumbnail.png`, width: 1280, height: 720 });
  } catch (error) {
    res.status(422).json({ error: error instanceof Error ? error.message : "Could not convert the thumbnail." });
  }
});
