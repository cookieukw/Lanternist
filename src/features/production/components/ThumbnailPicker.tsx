import { useEffect, useState } from "react";
import { ImageUp, RefreshCw } from "lucide-react";
import type { Episode } from "../../../api/types";
import { productionApi } from "../../../api/production";

function readAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the image."));
    reader.readAsDataURL(file);
  });
}

export function ThumbnailPicker({ episode, busy, onUploaded }: {
  episode: Episode;
  busy: boolean;
  onUploaded: () => Promise<void> | void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState(episode.thumbnailUrl ?? "");
  const [message, setMessage] = useState("");
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    setPreview(episode.thumbnailUrl ? `${episode.thumbnailUrl}?v=${Date.now()}` : "");
    setFile(null);
    setMessage("");
  }, [episode.id, episode.thumbnailUrl]);

  function choose(next: File | null) {
    setMessage("");
    if (!next) return;
    if (!(["image/png", "image/jpeg", "image/webp"] as string[]).includes(next.type)) {
      setMessage("Use PNG, JPEG or WebP."); return;
    }
    if (next.size > 25 * 1024 * 1024) {
      setMessage("The image must be a maximum of 25 MB."); return;
    }
    setFile(next);
    setPreview(URL.createObjectURL(next));
  }

  async function upload() {
    if (!file) return;
    setUploading(true); setMessage("");
    try {
      await productionApi.uploadThumbnail(episode.id, { name: file.name, mime: file.type, data: await readAsDataUrl(file) });
      setMessage("Thumbnail converted to PNG 1280×720 and saved as a draft.");
      setFile(null);
      await onUploaded();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Failed to send the thumbnail.");
    } finally { setUploading(false); }
  }

  return <section className="thumbnail-picker" aria-label="Episode thumbnail">
    <div className="thumbnail-picker-head"><div><span className="eyebrow">PACKAGING</span><strong>Episode thumbnail</strong><p>WebP, PNG or JPEG. The file will be converted to PNG 1280×720.</p></div><ImageUp size={17} /></div>
    {preview ? <img className="thumbnail-picker-preview" src={preview} alt="Thumbnail preview" /> : <div className="thumbnail-picker-empty">No thumbnails sent</div>}
    <div className="thumbnail-picker-actions"><label className="button-secondary thumbnail-file-button"><ImageUp size={14} /> Choose image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => choose(event.target.files?.[0] ?? null)} /></label><button className="button-primary" onClick={() => void upload()} disabled={!file || busy || uploading}>{uploading ? <><RefreshCw size={14} className="spin" /> Converting…</> : "Save thumbnail"}</button></div>
    {message && <small className={message.startsWith("Failed") || message.startsWith("Use") || message.startsWith("The image") ? "alignment-warning" : "settings-message"}>{message}</small>}
  </section>;
}
