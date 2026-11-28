import type { CSSProperties } from "react";

// Hand-placed rather than random so server and client render the same markup.
const DRIFT: readonly { left: number; delay: number; duration: number; scale: number; sway: number }[] = [
  { left: 6, delay: 0, duration: 19, scale: 0.9, sway: 40 },
  { left: 18, delay: 7, duration: 23, scale: 0.6, sway: -30 },
  { left: 31, delay: 3, duration: 21, scale: 1, sway: 50 },
  { left: 47, delay: 11, duration: 25, scale: 0.7, sway: -45 },
  { left: 58, delay: 5, duration: 20, scale: 0.85, sway: 35 },
  { left: 71, delay: 14, duration: 24, scale: 0.55, sway: -25 },
  { left: 83, delay: 2, duration: 22, scale: 0.95, sway: 45 },
  { left: 94, delay: 9, duration: 26, scale: 0.65, sway: -40 },
];

const BURST_COUNT = 14;
const FULL_TURN_DEG = 360;
const BURST_MIN_DIST = 70;
const BURST_DIST_STEP = 17;
const BURST_DIST_CYCLE = 4;

export function PetalShape({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 24" aria-hidden="true" focusable="false">
      <path d="M10 23 C2 17 0 9 4 3 Q7 0 10 4 Q13 0 16 3 C20 9 18 17 10 23 Z" />
    </svg>
  );
}

export function PetalDrift() {
  return (
    <div className="petal-drift" aria-hidden="true">
      {DRIFT.map((p) => (
        <span
          key={p.left}
          className="petal-fall"
          style={
            {
              left: `${p.left}%`,
              animationDelay: `-${p.delay}s`,
              animationDuration: `${p.duration}s`,
              "--petal-scale": p.scale,
              "--petal-sway": `${p.sway}px`,
            } as CSSProperties
          }
        >
          <PetalShape className="petal" />
        </span>
      ))}
    </div>
  );
}

export function PetalBurst() {
  const petals = Array.from({ length: BURST_COUNT }, (_, i) => {
    const angle = (FULL_TURN_DEG / BURST_COUNT) * i;
    const dist = BURST_MIN_DIST + (i % BURST_DIST_CYCLE) * BURST_DIST_STEP;
    return { angle, dist, i };
  });
  return (
    <span className="petal-burst" aria-hidden="true">
      {petals.map((p) => (
        <span
          key={p.i}
          className="petal-burst-item"
          style={{ "--burst-angle": `${p.angle}deg`, "--burst-dist": `${p.dist}px` } as CSSProperties}
        >
          <PetalShape className="petal" />
        </span>
      ))}
    </span>
  );
}
