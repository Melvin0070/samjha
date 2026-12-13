// Server-only. Never import from a client component.

import { randomBytes } from "node:crypto";

export const MODELS = {
  sarvamAsr: "saaras:v4",
  sarvamTts: "bulbul:v4-flash",
  sarvamChat: "sarvam-105b",
  openaiAsr: "gpt-transcribe",
  openaiMeaningDefault: "gpt-6.1-terra",
  realtime: "gpt-realtime-2.1",
} as const;

export const REALTIME_VOICE = "marin";

/** Samjha's voice; the prerender script gives sample answers different voices. */
export const SPEAKERS = {
  samjha: "kavya_hi_conversational",
  sampleWoman: "shreya_hi_conversational",
  sampleMan: "amit_hi_conversational",
} as const;

const EPHEMERAL_SECRET_BYTES = 32;
const globalStore = globalThis as { __samjhaEphemeralSecret?: string };

// A secret committed to a public repo would let anyone forge a passed session,
// so with no SESSION_SECRET we sign with a random per-process one. Tokens then
// die on restart and do not work across serverless instances; set
// SESSION_SECRET anywhere that matters.
function ephemeralSecret(): string {
  globalStore.__samjhaEphemeralSecret ??= randomBytes(EPHEMERAL_SECRET_BYTES).toString("hex");
  return globalStore.__samjhaEphemeralSecret;
}

export interface Config {
  sarvamKey: string;
  openaiKey: string;
  openaiModel: string;
  realtimeModel: string;
  sessionSecret: string;
  usingDevSecret: boolean;
  mock: boolean;
  /** The server watches the call's speech itself (R-GUARD-8). */
  speechGuard: boolean;
  /** Functions end with their request here, so the watch lasts only as long as the platform lets one run on. */
  serverless: boolean;
  /** Plivo's auth token signs its webhooks (P-TEL-6). Empty: the phone layer says "key not set". */
  plivoAuthId: string;
  plivoAuthToken: string;
  /** The https origin Plivo reaches us on; signed URLs and the stream address are built from it. */
  publicBaseUrl: string;
}

let cached: Config | null = null;
const TRAILING_SLASHES = /\/+$/;

function readConfig(): Config {
  const env = process.env;
  const mock = env.MOCK === "1";
  const secret = env.SESSION_SECRET?.trim() ?? "";
  return {
    sarvamKey: mock ? "" : (env.SARVAM_API_KEY?.trim() ?? ""),
    openaiKey: mock ? "" : (env.OPENAI_API_KEY?.trim() ?? ""),
    openaiModel: env.OPENAI_MODEL?.trim() || MODELS.openaiMeaningDefault,
    realtimeModel: env.OPENAI_REALTIME_MODEL?.trim() || MODELS.realtime,
    sessionSecret: secret || ephemeralSecret(),
    usingDevSecret: secret === "",
    mock,
    speechGuard: env.SPEECH_GUARD !== "off",
    serverless: env.VERCEL !== undefined,
    plivoAuthId: mock ? "" : (env.PLIVO_AUTH_ID?.trim() ?? ""),
    plivoAuthToken: mock ? "" : (env.PLIVO_AUTH_TOKEN?.trim() ?? ""),
    publicBaseUrl: env.PUBLIC_BASE_URL?.trim().replace(TRAILING_SLASHES, "") ?? "",
  };
}

export function getConfig(): Config {
  cached ??= readConfig();
  return cached;
}

export function resetConfigForTests(): void {
  cached = null;
}
