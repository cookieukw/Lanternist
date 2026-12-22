import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import type { Episode } from "../../../api/types";

const items = [
  ["roteiro_8_9_min", "I reviewed the script and confirmed that the content is ready for narration. The duration is a warning, not a mandatory goal."],
  ["fontes_checadas", "I reviewed the factual sources, credits and licenses for the assets used in the plan."],
  ["assets_completos", "I checked that all rough cut assets are available and correct."],
] as const;

export function PreflightStage({ episode, busy, onApprove }: {
  episode: Episode;
  busy: boolean;
  onApprove: (gates: Record<string, boolean>) => void;
}) {
  // The script approval flag is editorial status, while the preflight gate is
  // persisted separately and is explicitly required before master approval.
  const pending = items.filter(([key]) => !episode.gates[key]);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  if (!pending.length) return null;

  return (
    <div className="checkpoint-action preflight-stage">
      <strong>Master's prerequisites</strong>
      <p>This confirmation does not approve the text. First review the facts and generate/revise the narration in the Production tab.</p>
      <div className="preflight-checks">
        {pending.map(([key, label]) => (
          <label className="confirmation-row" key={key}>
            <input type="checkbox" checked={Boolean(checked[key])} onChange={(event) => setChecked((current) => ({ ...current, [key]: event.target.checked }))} />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <button className="button-primary" disabled={busy || pending.some(([key]) => !checked[key])} onClick={() => onApprove(Object.fromEntries(pending.map(([key]) => [key, true])))}>
        <ShieldCheck size={14} />{busy ? "Validating…" : "Confirm checkpoints"}
      </button>
    </div>
  );
}
