import styles from "./landing.module.css";

const BARS = 72;
const PITCH = 10;
const BAR_WIDTH = 7;
const HEIGHT = 100;
const FLOOR = 14;
const SWING = 74;
/** Negative delays, so every bar is already mid-phrase when the page opens. */
const STAGGER_MS = 370;
const CYCLE_MS = 5200;

/** Fixed sines, not random: the server and the browser must draw the same speech. */
function barHeight(i: number): number {
  const voice = Math.abs(Math.sin(i * 0.31) * Math.sin(i * 0.083 + 0.6));
  const grain = 0.55 + 0.45 * Math.abs(Math.sin(i * 1.9));
  return Math.round(FLOOR + SWING * voice * grain);
}

const HEIGHTS = Array.from({ length: BARS }, (_, i) => barHeight(i));

/** Where a painting meets the paper, the edge is a line of speech. */
export function WaveEdge({ side }: { side: "top" | "bottom" }) {
  return (
    <svg className={styles.wave} data-side={side} viewBox={`0 0 ${BARS * PITCH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
      {HEIGHTS.map((h, i) => (
        <rect key={i * PITCH} x={i * PITCH} y={HEIGHT - h} width={BAR_WIDTH} height={h} style={{ animationDelay: `${-((i * STAGGER_MS) % CYCLE_MS)}ms` }} />
      ))}
    </svg>
  );
}
