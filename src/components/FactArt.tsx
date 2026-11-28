import type { ReactNode } from "react";
import type { FactId, Loan } from "@/core/types";
import { WEEKDAY_INDEX } from "./facts";

const DAYS_PER_WEEK = 7;
const CAL_ROWS = 4;
const WEEK_COLS = 13;

function Rupee({ x, y, size = 14 }: { x: number; y: number; size?: number }) {
  return (
    <text x={x} y={y} className="art-rupee" fontSize={size} textAnchor="middle" dominantBaseline="central">
      ₹
    </text>
  );
}

function Note({ x, y, rotate }: { x: number; y: number; rotate: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate})`}>
      <rect className="art-note" x="-46" y="-21" width="92" height="42" rx="6" />
      <rect className="art-note-band" x="-38" y="-14" width="76" height="28" rx="4" />
      <circle className="art-note-seal" r="9" />
      <Rupee x={0} y={0.5} size={11} />
    </g>
  );
}

function CashInHand() {
  return (
    <>
      <Note x={104} y={64} rotate={-8} />
      <Note x={98} y={56} rotate={4} />
      <Note x={102} y={48} rotate={-2} />
      <path
        className="art-skin"
        d="M24 132 C28 104 46 88 72 86 L150 84 Q168 84 168 97 Q168 109 152 109 L120 109 Q140 112 140 122 Q140 132 126 132 Z"
      />
      <path className="art-line" d="M120 109 L96 109" />
      <path className="art-line" d="M150 96 h-14" />
      <path className="art-line" d="M150 84 q-8 -3 -16 0" />
    </>
  );
}

function Calendar({ day }: { day: number }) {
  const cells = [];
  for (const row of Array.from({ length: CAL_ROWS }, (_, i) => i)) {
    for (const col of Array.from({ length: DAYS_PER_WEEK }, (_, i) => i)) {
      const hit = col === day;
      cells.push(
        <rect
          key={`${row}-${col}`}
          className={hit ? "art-cell art-cell-hit" : "art-cell"}
          x={40 + col * 18}
          y={54 + row * 18}
          width="13"
          height="13"
          rx="4"
        />,
      );
    }
  }
  return (
    <>
      <rect className="art-paper" x="28" y="20" width="144" height="112" rx="14" />
      <path className="art-cal-head" d="M28 34 q0 -14 14 -14 h116 q14 0 14 14 v12 h-144 z" />
      <circle className="art-ring" cx="66" cy="20" r="5" />
      <circle className="art-ring" cx="134" cy="20" r="5" />
      <rect className="art-day-col" x={36 + day * 18} y="49" width="21" height="80" rx="9" />
      {cells}
    </>
  );
}

function FiftyTwoWeeks({ weeks }: { weeks: number }) {
  const dots = [];
  for (const i of Array.from({ length: weeks }, (_, n) => n)) {
    const col = i % WEEK_COLS;
    const row = Math.floor(i / WEEK_COLS);
    dots.push(
      <circle
        key={i}
        className={row % 2 === 0 ? "art-dot" : "art-dot art-dot-alt"}
        cx={28 + col * 12}
        cy={50 + row * 18}
        r="4.6"
      />,
    );
  }
  return (
    <>
      <rect className="art-paper" x="14" y="26" width="172" height="100" rx="14" />
      <path className="art-line art-thread" d="M22 40 q78 -14 156 0" />
      {dots}
    </>
  );
}

function CoinStack({ x, count }: { x: number; count: number }) {
  const coins = [];
  for (const i of Array.from({ length: count }, (_, n) => n)) {
    coins.push(<ellipse key={i} className="art-coin" cx={x} cy={124 - i * 9} rx="20" ry="7" />);
  }
  return <g>{coins}</g>;
}

function TotalPile() {
  return (
    <>
      <CoinStack x={40} count={4} />
      <CoinStack x={82} count={7} />
      <g transform="translate(140 96)">
        <rect className="art-note" x="-34" y="-36" width="68" height="70" rx="8" />
        <rect className="art-note-band" x="-28" y="-30" width="56" height="58" rx="5" />
        <rect className="art-tie" x="-34" y="-6" width="68" height="12" />
        <Rupee x={0} y={-18} size={14} />
      </g>
      <path className="art-line art-sparkle" d="M108 28 v12 M102 34 h12" />
      <path className="art-line art-sparkle" d="M176 44 v8 M172 48 h8" />
    </>
  );
}

function Umbrella() {
  return (
    <>
      <path className="art-drop" d="M24 40 q4 8 0 10 q-4 -2 0 -10 z" />
      <path className="art-drop" d="M176 52 q4 8 0 10 q-4 -2 0 -10 z" />
      <path className="art-drop" d="M164 22 q4 8 0 10 q-4 -2 0 -10 z" />
      <path
        className="art-canopy"
        d="M30 74 Q34 22 100 18 Q166 22 170 74 Q156 64 142 74 Q128 64 114 74 Q100 64 86 74 Q72 64 58 74 Q44 64 30 74 Z"
      />
      <path className="art-line" d="M100 18 V 12" />
      <path className="art-line" d="M100 74 V 82" />
      <path className="art-roof" d="M70 100 L100 80 L130 100 Z" />
      <rect className="art-house" x="76" y="100" width="48" height="32" rx="3" />
      <rect className="art-door" x="94" y="112" width="12" height="20" rx="5" />
    </>
  );
}

function LateClock() {
  return (
    <>
      <circle className="art-paper" cx="78" cy="76" r="50" />
      <circle className="art-clock-rim" cx="78" cy="76" r="42" />
      <path className="art-line art-hand" d="M78 76 V 46" />
      <path className="art-line art-hand" d="M78 76 L 100 88" />
      <circle className="art-pin" cx="78" cy="76" r="4" />
      <path className="art-line" d="M78 38 v5 M116 76 h-5 M78 114 v-5 M40 76 h5" />
      <path className="art-line art-alarm" d="M42 30 q-10 8 -12 20 M114 30 q10 8 12 20" />
      <g transform="translate(156 92)">
        <circle className="art-coin-face" r="22" />
        <Rupee x={0} y={1} size={18} />
      </g>
      <path className="art-line art-plus" d="M152 50 v14 M145 57 h14" />
    </>
  );
}

export function FactArt({ factId, loan }: { factId: FactId; loan: Loan }) {
  let art: ReactNode;
  switch (factId) {
    case "cash_in_hand":
      art = <CashInHand />;
      break;
    case "instalment":
      art = <Calendar day={WEEKDAY_INDEX[loan.instalmentDay]} />;
      break;
    case "weeks":
      art = <FiftyTwoWeeks weeks={loan.weeks} />;
      break;
    case "total":
      art = <TotalPile />;
      break;
    case "insurance":
      art = <Umbrella />;
      break;
    case "penalty":
      art = <LateClock />;
      break;
    default:
      art = null;
  }
  return (
    <svg className="fact-art" viewBox="0 0 200 140" aria-hidden="true" focusable="false">
      {art}
    </svg>
  );
}
