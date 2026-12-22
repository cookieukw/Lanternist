import { get, post } from "./client";

export type LicensedAsset = { assetId: string; title: string; url: string; previewUrl: string; author: string; license: string; sourceUrl: string };
export const assetsApi = {
  search: (episodeId: string, query: string) => get<{ results: LicensedAsset[] }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/assets/search?q=${encodeURIComponent(query)}`),
  import: (episodeId: string, asset: LicensedAsset) => post<{ imported: boolean; filename: string }>(`/api/workspace/episodes/${encodeURIComponent(episodeId)}/assets/import`, asset),
};
