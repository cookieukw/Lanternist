import { useState } from "react";
import { Download, Search } from "lucide-react";
import { assetsApi, type LicensedAsset } from "../../../api/assets";

export function AssetSearchPanel({ episodeId, onImported }: { episodeId: string; onImported: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LicensedAsset[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function search() { if (!query.trim()) return; setBusy(true); setMessage(""); try { setResults((await assetsApi.search(episodeId, query)).results); } catch (error) { setMessage(error instanceof Error ? error.message : "Could not search Wikimedia Commons."); } finally { setBusy(false); } }
  async function importAsset(asset: LicensedAsset) { setBusy(true); setMessage(""); try { const data = await assetsApi.import(episodeId, asset); setMessage(`${data.filename} imported. Source review is open again.`); onImported(); } catch (error) { setMessage(error instanceof Error ? error.message : "Could not import the asset."); } finally { setBusy(false); } }
  return <details className="licensed-assets-panel"><summary><Search size={14} /> Search licensed image on Wikimedia Commons</summary><div className="licensed-assets-content"><p>The file will be downloaded with the author, license and source URL registered in the manifest. Approval remains human.</p><div className="licensed-search-row"><input value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void search(); }} placeholder="e.g. Saarbrücken stairs forest" /><button className="button-secondary" onClick={() => void search()} disabled={busy || !query.trim()}><Search size={14} /> Search</button></div>{message && <small className="settings-message">{message}</small>}<div className="licensed-results">{results.map((asset) => <article key={asset.assetId}><img src={asset.previewUrl} alt="" /><div><strong>{asset.title}</strong><small>{asset.author || "Unknown author"} · {asset.license || "Unknown license"}</small><a href={asset.sourceUrl} target="_blank" rel="noreferrer">Open page in Commons</a></div><button className="button-secondary" onClick={() => void importAsset(asset)} disabled={busy}><Download size={13} /> Import</button></article>)}</div></div></details>;
}
