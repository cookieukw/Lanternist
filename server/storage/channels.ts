import fs from "node:fs/promises";
import path from "node:path";
import { google } from "googleapis";
import { channelsFile, clientSecretsPath, tokenDir } from "../config.js";
import { createWriteQueue, readJson, writeJsonSecure } from "../lib/fs.js";
import type { SavedChannel } from "../types.js";

export async function readChannels(): Promise<SavedChannel[]> {
  try {
    const parsed: unknown = JSON.parse(await fs.readFile(channelsFile, "utf8"));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is SavedChannel => Boolean(
      item && typeof item === "object"
      && typeof item.channelId === "string" && /^UC[A-Za-z0-9_-]{22}$/.test(item.channelId)
      && typeof item.title === "string"
      && typeof item.grantId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item.grantId),
    ));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

const updateQueue = createWriteQueue();

export async function updateChannels(update: (current: SavedChannel[]) => SavedChannel[]) {
  await updateQueue(async () => {
    await writeJsonSecure(channelsFile, update(await readChannels()));
  });
}

export async function readGrantToken(grantId: string) {
  return readJson<Record<string, unknown>>(path.join(tokenDir, `youtube-grant-${grantId}.json`), {});
}

export async function loadCredentials(channel: SavedChannel) {
  if (!/^[0-9a-f-]{36}$/i.test(channel.grantId)) throw new Error("Invalid local OAuth identifier.");
  const tokenPath = path.resolve(tokenDir, `youtube-grant-${channel.grantId}.json`);
  if (!tokenPath.startsWith(`${path.resolve(tokenDir)}${path.sep}`)) throw new Error("Invalid token path.");
  const token = JSON.parse(await fs.readFile(tokenPath, "utf8"));
  const raw = JSON.parse(await fs.readFile(clientSecretsPath, "utf8"));
  const installed = raw.installed ?? raw.web;
  const credentials = new google.auth.OAuth2(installed.client_id, installed.client_secret);
  credentials.setCredentials(token);
  if ((!credentials.credentials.expiry_date || credentials.credentials.expiry_date <= Date.now()) && credentials.credentials.refresh_token) {
    const refreshed = await credentials.refreshAccessToken();
    credentials.setCredentials({
      ...refreshed.credentials,
      refresh_token: refreshed.credentials.refresh_token ?? credentials.credentials.refresh_token,
    });
    await writeJsonSecure(tokenPath, credentials.credentials);
  }
  return credentials;
}

export async function channelPermissions(channels: SavedChannel[], uploadScope: string) {
  return Promise.all(channels.map(async ({ channelId, title, customUrl, thumbnailUrl, grantId }) => {
    const token = await readGrantToken(grantId);
    return { channelId, title, customUrl, thumbnailUrl, canUpload: String(token.scope ?? "").split(/\s+/).includes(uploadScope) };
  }));
}

export async function savedGrantScopes(grantId: string) {
  const token = await readGrantToken(grantId);
  return String(token.scope ?? "").split(/\s+/);
}
