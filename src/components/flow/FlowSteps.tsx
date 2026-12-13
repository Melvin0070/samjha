import { CheckIcon } from "../icons";
import { STEP_LABEL, stepsFor } from "./steps";
import type { FlowStep, Way } from "./steps";

/** Where the officer is in the signing. Her own screen never shows it. */
export function FlowSteps({ way, current, done = false }: { way: Way; current: FlowStep; done?: boolean }) {
  const steps = stepsFor(way);
  const at = steps.indexOf(current);
  return (
    <ol className="flow-steps" aria-label="Steps of the signing">
      {steps.map((step, i) => {
        const past = i < at || (done && i === at);
        return (
          <li key={step} data-state={past ? "past" : undefined} aria-current={i === at ? "step" : undefined}>
            <span className="flow-mark" aria-hidden="true">{past ? <CheckIcon /> : i + 1}</span>
            <span className="flow-label">{STEP_LABEL[step]}</span>
          </li>
        );
      })}
    </ol>
  );
}
