import { useEffect, useRef, type ReactNode } from "react";
import { CircleAlert, X } from "lucide-react";
import { createPortal } from "react-dom";

export function ActionDialog({ open, title, description, confirmLabel, variant = "default", confirmDisabled = false, onConfirm, onClose, children }: { open: boolean; title: string; description?: string; confirmLabel: string; variant?: "default" | "danger"; confirmDisabled?: boolean; onConfirm: () => void; onClose: () => void; children?: ReactNode }) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") closeRef.current(); };
    window.addEventListener("keydown", onKey);
    const timer = requestAnimationFrame(() => {
      const field = dialogRef.current?.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea, [autofocus]");
      (field ?? confirmRef.current)?.focus();
    });
    return () => { cancelAnimationFrame(timer); window.removeEventListener("keydown", onKey); };
  }, [open]);
  if (!open) return null;
  return createPortal(<div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section ref={dialogRef} className={`action-dialog action-dialog--${variant}`} role="dialog" aria-modal="true" aria-labelledby="action-dialog-title"><header><span className="dialog-icon"><CircleAlert size={18} /></span><div><h2 id="action-dialog-title">{title}</h2>{description && <p>{description}</p>}</div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={16} /></button></header>{children && <div className="dialog-content">{children}</div>}<footer><button className="button-secondary" onClick={onClose}>Cancel</button><button ref={confirmRef} className={variant === "danger" ? "button-danger" : "button-primary"} onClick={onConfirm} disabled={confirmDisabled}>{confirmLabel}</button></footer></section></div>, document.body);
}
