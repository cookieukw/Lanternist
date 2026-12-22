import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Repo root is two levels above web/server/config.ts. Keep relative defaults
// portable; an explicit LANTERNIST_PYTHON / LANTERNIST_PYTHONPATH always wins.
const projectRoot = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));

export const port = Number(process.env.LANTERNIST_PORT ?? 8787);
export const home = os.homedir();
export const dataDir = path.join(home, ".lanternist-web");
export const tokenDir = path.join(dataDir, "tokens");
export const channelsFile = path.join(dataDir, "youtube-channels.json");
export const settingsFile = path.join(dataDir, "settings.json");
export const publicationJobsFile = path.join(dataDir, "publication-jobs.json");
export const researchPresetsFile = path.join(dataDir, "research-presets.json");
export const sharedSettingsFile = path.join(home, ".lanternist", "settings.json");
export const secretsFile = path.join(home, ".lanternist", "secrets.json");
export const clientSecretsPath = process.env.LANTERNIST_OAUTH_CLIENT ?? path.join(home, ".lanternist", "client_secret.json");
export const defaultPython = process.env.LANTERNIST_PYTHON ?? path.join(projectRoot, ".venv/bin/python");
export const pythonPath = process.env.LANTERNIST_PYTHONPATH ?? projectRoot;
export const callbackUrl = `http://127.0.0.1:${port}/`;
export const uploadScope = "https://www.googleapis.com/auth/youtube.upload";
export const videoEditScope = "https://www.googleapis.com/auth/youtube.force-ssl";
export const youtubeScopes = [
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
];
