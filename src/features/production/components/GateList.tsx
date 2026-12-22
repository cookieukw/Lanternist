import { Check, Circle } from "lucide-react";

export type GateStep = { key: string; label: string; tracked: boolean; complete: boolean };

export function GateList({ steps }: { steps: GateStep[] }) {
  const currentIndex = steps.findIndex((step) => !step.complete);
  return (
    <ol className="gate-list">
      {steps.map((step, index) => {
        const current = !step.complete && index === currentIndex;
        return (
          <li className={`gate-key-${step.key} ${step.complete ? "complete" : current ? "current" : "blocked"}`} key={step.key}>
            <span className="gate-mark">{step.complete ? <Check size={13} /> : <Circle size={12} />}</span>
            <span className="gate-copy">
              <strong>{step.label}</strong>
              <small>{step.complete ? "Checkpoint completed on manifest." : current ? "Waiting for human action or review." : "Blocked by previous checkpoint."}</small>
            </span>
            <span className="gate-text">{step.complete ? "Completed" : current ? "Pending" : "Waiting"}</span>
          </li>
        );
      })}
    </ol>
  );
}
