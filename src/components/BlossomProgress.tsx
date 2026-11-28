import type { FactProgress } from "@/core/types";

const PETALS = 5;
const PETAL_ANGLE = 360 / PETALS;

function Blossom({ state }: { state: "bloom" | "bud" | "current" | "wilt" }) {
  if (state === "bloom" || state === "wilt") {
    return (
      <svg className={`blossom blossom-${state}`} viewBox="-20 -20 40 40" aria-hidden="true" focusable="false">
        {Array.from({ length: PETALS }, (_, i) => (
          <path
            key={i}
            className="blossom-petal"
            transform={`rotate(${i * PETAL_ANGLE})`}
            d="M0 -2 C-8 -6 -9 -14 -4 -17 Q-2 -18 0 -15 Q2 -18 4 -17 C9 -14 8 -6 0 -2 Z"
          />
        ))}
        <circle className="blossom-heart" r="3.6" />
      </svg>
    );
  }
  return (
    <svg className={`blossom blossom-${state}`} viewBox="-20 -20 40 40" aria-hidden="true" focusable="false">
      <path className="blossom-stem" d="M0 16 V 6" />
      <path className="blossom-bud" d="M0 8 C-8 4 -8 -8 0 -12 C8 -8 8 4 0 8 Z" />
    </svg>
  );
}

export function BlossomProgress({ facts, factIndex }: { facts: FactProgress[]; factIndex: number }) {
  const passed = facts.filter((f) => f.status === "passed").length;
  return (
    <ol className="blossoms" aria-label={`${passed} of ${facts.length} facts understood`}>
      {facts.map((f, i) => {
        let state: "bloom" | "bud" | "current" | "wilt" = "bud";
        if (f.status === "passed") state = "bloom";
        else if (f.status === "failed") state = "wilt";
        else if (i === factIndex) state = "current";
        // Keying on status remounts the SVG so the bloom animation plays exactly when a fact passes.
        return (
          <li key={`${f.factId}-${f.status}`} className="blossom-slot">
            <Blossom state={state} />
          </li>
        );
      })}
    </ol>
  );
}
