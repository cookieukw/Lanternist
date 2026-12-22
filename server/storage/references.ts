import fs from "node:fs/promises";
import path from "node:path";
import { dataDir } from "../config.js";
import { createWriteQueue, writeJsonSecure } from "../lib/fs.js";
import type { ResearchResult } from "../youtube-data.js";

export type SavedReference = ResearchResult & { savedAt: string; searchQuery?: string };

const referencesFile = path.join(dataDir, "references.json");
const updateQueue = createWriteQueue();

export async function readReferences(): Promise<SavedReference[]> {
  try {
    const parsed: unknown = JSON.parse(await fs.readFile(referencesFile, "utf8"));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is SavedReference => Boolean(
      item && typeof item === "object"
      && typeof item.videoId === "string" && /^[A-Za-z0-9_-]{11}$/.test(item.videoId)
      && typeof item.title === "string" && typeof item.channelId === "string"
      && typeof item.savedAt === "string",
    )).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function updateReferences(update: (current: SavedReference[]) => SavedReference[]) {
  await updateQueue(async () => {
    await writeJsonSecure(referencesFile, update(await readReferences()));
  });
}
