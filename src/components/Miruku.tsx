export type MirukuMood = "idle" | "listening" | "thinking" | "happy" | "tilt";

interface Props {
  mood: MirukuMood;
  speaking: boolean;
  size?: number;
  className?: string;
}

const DEFAULT_SIZE = 148;
const VIEW_W = 160;
const VIEW_H = 180;

/** Miruku, the team's milk-bottle mascot. Decorative: state is announced elsewhere. */
export function Miruku({ mood, speaking, size = DEFAULT_SIZE, className }: Props) {
  return (
    <svg
      className={`miruku ${className ?? ""}`}
      data-mood={mood}
      data-speaking={speaking ? "yes" : "no"}
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      width={size}
      height={(size * VIEW_H) / VIEW_W}
      aria-hidden="true"
      focusable="false"
    >
      <circle className="m-ring" cx="80" cy="104" r="66" />
      <ellipse className="m-shadow" cx="80" cy="172" rx="40" ry="5" />
      <g className="m-body">
        <g className="m-ears">
          <path d="M52 34 L50 14 Q51 9 56 12 L68 26 Z" className="m-ear" />
          <path d="M108 34 L110 14 Q109 9 104 12 L92 26 Z" className="m-ear" />
          <path d="M54 28 L53 18 L61 25 Z" className="m-ear-in" />
          <path d="M106 28 L107 18 L99 25 Z" className="m-ear-in" />
        </g>
        <rect className="m-cap" x="46" y="22" width="68" height="24" rx="11" />
        <path className="m-cap-shine" d="M56 30 q8 -3 18 -2" />
        <path
          className="m-bottle"
          d="M56 46 h48 v8 q0 8 11 19 q11 11 11 26 v46 q0 20 -20 20 h-52 q-20 0 -20 -20 v-46 q0 -15 11 -26 q11 -11 11 -19 z"
        />
        <path className="m-shine" d="M44 104 q0 -14 8 -22" />
        <rect className="m-label" x="40" y="128" width="80" height="24" rx="8" />
        <g className="m-blossom" transform="translate(80 140)">
          <circle r="4.2" cx="0" cy="-5.5" />
          <circle r="4.2" cx="5.2" cy="-1.7" />
          <circle r="4.2" cx="3.2" cy="4.5" />
          <circle r="4.2" cx="-3.2" cy="4.5" />
          <circle r="4.2" cx="-5.2" cy="-1.7" />
          <circle className="m-blossom-heart" r="2.2" />
        </g>

        <g className="m-face">
          <path className="m-brow m-brow-l" d="M55 88 q5 -4 10 -2" />
          <path className="m-brow m-brow-r" d="M105 88 q-5 -4 -10 -2" />
          <g className="m-eyes-open">
            <ellipse className="m-eye" cx="62" cy="99" rx="4.6" ry="5.6" />
            <ellipse className="m-eye" cx="98" cy="99" rx="4.6" ry="5.6" />
            <circle className="m-glint" cx="63.6" cy="97" r="1.6" />
            <circle className="m-glint" cx="99.6" cy="97" r="1.6" />
          </g>
          <g className="m-eyes-happy">
            <path className="m-line" d="M56 101 q6 -8 12 0" />
            <path className="m-line" d="M92 101 q6 -8 12 0" />
          </g>
          <ellipse className="m-cheek" cx="52" cy="110" rx="6.5" ry="4" />
          <ellipse className="m-cheek" cx="108" cy="110" rx="6.5" ry="4" />
          <path className="m-line m-mouth-rest" d="M73 108 q3.5 4 7 0 q3.5 4 7 0" />
          <path className="m-mouth-smile" d="M71 107 q9 11 18 0 z" />
          <ellipse className="m-mouth-talk" cx="80" cy="110" rx="5" ry="4.5" />
        </g>

        <g className="m-think">
          <circle cx="122" cy="52" r="3" />
          <circle cx="131" cy="42" r="4" />
          <circle cx="142" cy="30" r="5" />
        </g>
      </g>
    </svg>
  );
}
