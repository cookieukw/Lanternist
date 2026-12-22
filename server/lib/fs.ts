import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export async function writeJsonSecure(file: string, value: unknown) {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await fs.rename(temp, file);
  await fs.chmod(file, 0o600).catch(() => undefined);
}

export async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw error;
  }
}

export async function exists(file: string) {
  return fs.access(file).then(() => true, () => false);
}

export async function sha256File(file: string) {
  const digest = crypto.createHash("sha256");
  digest.update(await fs.readFile(file));
  return digest.digest("hex");
}

export function safeEpisodeId(value: string) {
  return /^[a-z0-9][a-z0-9-]{0,100}$/.test(value);
}

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

export function createWriteQueue() {
  let queue: Promise<void> = Promise.resolve();
  return async (operation: () => Promise<void>) => {
    const run = queue.then(operation);
    queue = run.catch(() => undefined);
    await run;
  };
}
