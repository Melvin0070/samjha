/**
 * Liveness on the device, judged on the server (ADR 0012). Pure: the caller passes
 * the random numbers and the clock, so the same inputs always give the same result.
 */

export type TurnSide = "left" | "right";
export type Phase = "rest" | "turn" | "mouth";

export interface Challenge {
  id: string;
  /** Which way she turns her own head. */
  turn: TurnSide;
  /** The order of the two moves the server asks for. */
  order: [Exclude<Phase, "rest">, Exclude<Phase, "rest">];
  issuedAt: number;
  expiresAt: number;
}

/** One measurement taken on the phone. No pixels: two numbers and the phase they belong to. */
export interface Sample {
  phase: Phase;
  /** Nose offset across the face, -1..1. Positive is her left. */
  yaw: number;
  /** MediaPipe's jawOpen blendshape, 0..1. */
  jaw: number;
}

export type IdentityCase = "live" | "doubtful" | "refused" | "no_camera" | "model_failed";

export interface IdentityResult {
  case: IdentityCase;
  /** Who acts next. Never "block": a device signal can flag a session, never clear or fail one. */
  next: "continue" | "person";
  headTurn: "seen" | "not_seen" | "not_measured";
  mouthMovement: "seen" | "not_seen" | "not_measured";
  /** Always "not_matched": the finale compares her face with no photo (ADR 0012, point 4). */
  faceMatch: "not_matched";
  challengeId: string | null;
}

export const CHALLENGE_TTL_MS = 120_000;
export const MAX_SAMPLES = 400;
const MIN_FACE_SAMPLES_PER_PHASE = 5;
const TURN_THRESHOLD = 0.18;
const REST_MAX_YAW = 0.12;
const MOUTH_RISE = 0.3;
const SAMPLE_KEYS = ["phase", "yaw", "jaw"];
const PHASES: Phase[] = ["rest", "turn", "mouth"];

export function drawChallenge(id: string, coin: number, orderCoin: number, now: number): Challenge {
  return {
    id,
    turn: coin < 0.5 ? "left" : "right",
    order: orderCoin < 0.5 ? ["turn", "mouth"] : ["mouth", "turn"],
    issuedAt: now,
    expiresAt: now + CHALLENGE_TTL_MS,
  };
}

function isSample(value: unknown): value is Sample {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  for (const key of Object.keys(v)) {
    if (!SAMPLE_KEYS.includes(key)) return false;
  }
  return (
    PHASES.includes(v.phase as Phase) &&
    typeof v.yaw === "number" &&
    typeof v.jaw === "number" &&
    Math.abs(v.yaw) <= 1 &&
    v.jaw >= 0 &&
    v.jaw <= 1
  );
}

/** The samples, or null when anything other than bounded numbers was sent (R-ID-17). */
export function readSamples(value: unknown): Sample[] | null {
  if (!Array.isArray(value) || value.length > MAX_SAMPLES) return null;
  for (const item of value) {
    if (!isSample(item)) return null;
  }
  return value as Sample[];
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

export function notMeasured(kind: Exclude<IdentityCase, "live" | "doubtful">, challengeId: string | null): IdentityResult {
  return {
    case: kind,
    next: "person",
    headTurn: "not_measured",
    mouthMovement: "not_measured",
    faceMatch: "not_matched",
    challengeId,
  };
}

/** The server's own reading of the numbers (R-ID-17, R-ID-18). */
export function judge(challenge: Challenge, samples: Sample[]): IdentityResult {
  const of = (phase: Phase) => samples.filter((s) => s.phase === phase);
  const rest = of("rest");
  const turn = of("turn");
  const mouth = of("mouth");
  const enough = [rest, turn, mouth].every((list) => list.length >= MIN_FACE_SAMPLES_PER_PHASE);
  const sign = challenge.turn === "left" ? 1 : -1;
  const restYaw = median(rest.map((s) => s.yaw));
  const restJaw = median(rest.map((s) => s.jaw));
  const turned =
    enough &&
    Math.abs(restYaw) <= REST_MAX_YAW &&
    Math.max(...turn.map((s) => sign * (s.yaw - restYaw))) >= TURN_THRESHOLD;
  const opened = enough && Math.max(...mouth.map((s) => s.jaw)) - restJaw >= MOUTH_RISE;
  const live = turned && opened;
  return {
    case: live ? "live" : "doubtful",
    next: live ? "continue" : "person",
    headTurn: turned ? "seen" : "not_seen",
    mouthMovement: opened ? "seen" : "not_seen",
    faceMatch: "not_matched",
    challengeId: challenge.id,
  };
}
