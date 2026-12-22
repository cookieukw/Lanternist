import fs from "node:fs/promises";
import path from "node:path";
import { agentProviderConfig, configuredWorkspace } from "../storage/settings.js";
import { anthropicCompletion, chatCompletion } from "./ai.js";

const ignored = new Set([".git", "node_modules", ".venv", "__pycache__", "out", "cache"]);
const allowedExtensions = new Set([".md", ".txt", ".json", ".py", ".ts", ".tsx", ".css", ".js", ".yaml", ".yml"]);

export type WorkspaceContextFile = { path: string; size: number; kind: "text" };

function rootPath(workspace: string) { return path.resolve(workspace); }

function safeFilePath(workspace: string, relative: string) {
  const root = rootPath(workspace);
  const resolved = path.resolve(root, relative);
  if (!resolved.startsWith(`${root}${path.sep}`)) throw Object.assign(new Error("File outside the workspace."), { status: 400 });
  return resolved;
}

async function walk(directory: string, root: string, result: WorkspaceContextFile[]) {
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || ignored.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) { await walk(absolute, root, result); continue; }
    if (!entry.isFile() || !allowedExtensions.has(path.extname(entry.name).toLowerCase())) continue;
    const stat = await fs.stat(absolute);
    if (stat.size > 300_000) continue;
    result.push({ path: path.relative(root, absolute), size: stat.size, kind: "text" });
    if (result.length >= 500) return;
  }
}

export async function listWorkspaceContextFiles() {
  const workspace = await configuredWorkspace();
  if (!workspace) return [];
  const result: WorkspaceContextFile[] = [];
  await walk(workspace, rootPath(workspace), result);
  return result.sort((a, b) => a.path.localeCompare(b.path));
}

export async function askGeneralAi(input: { prompt: string; files: string[] }) {
  const workspace = await configuredWorkspace();
  if (!workspace) throw Object.assign(new Error("Configure a workspace before using General AI."), { status: 409 });
  const prompt = input.prompt.trim();
  if (!prompt) throw Object.assign(new Error("Write what you want to investigate or change."), { status: 400 });
  const selected = [...new Set(input.files)].slice(0, 12);
  const contexts: Array<{ path: string; content: string }> = [];
  let total = 0;
  for (const relative of selected) {
    const absolute = safeFilePath(workspace, relative);
    const stat = await fs.stat(absolute).catch(() => null);
    if (!stat?.isFile() || stat.size > 300_000) continue;
    const content = await fs.readFile(absolute, "utf8");
    if (total + content.length > 100_000) break;
    contexts.push({ path: relative, content });
    total += content.length;
  }
  const context = contexts.length
    ? contexts.map((file) => `\n===== ${file.path} =====\n${file.content}`).join("\n")
    : "(no files selected)";
  const { provider, key, endpoint, config } = await agentProviderConfig();
  if (!key) throw Object.assign(new Error("Configure the provider key in Preferences."), { status: 409 });
  const messages = [
    {
      role: "system" as const,
      content: "You are Lanternist's general assistant. Analyze only the supplied files. Do not change files at this stage. Answer in English by default, or in the language of the request, be direct and point to concrete files and excerpts. When the request involves a change, propose a safe plan and say which files would be changed. Do not invent that you ran commands or rendered anything.",
    },
    { role: "user" as const, content: `Creator request:\n${prompt}\n\nSelected workspace files:\n${context}` },
  ];
  const answer = provider === "claude"
    ? await anthropicCompletion({ endpoint: endpoint || undefined, key, model: config?.model, temperature: 0.3, messages })
    : await chatCompletion({ endpoint, key, model: config?.model, temperature: 0.3, messages });
  return { answer, provider, filesRead: contexts.map((file) => file.path) };
}
