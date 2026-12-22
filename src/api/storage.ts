import { del, get } from "./client";
export type StorageFile = { path: string; bytes: number; kind: "master" | "roughcut" | "preview" | "work" | "other" };
export const storageApi = { list: () => get<{ root: string; files: StorageFile[]; totalBytes: number }>("/api/workspace/storage"), remove: (paths: string[]) => del<{ deleted: string[] }>("/api/workspace/storage", { paths }) };
