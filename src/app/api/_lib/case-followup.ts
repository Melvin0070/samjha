import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { appendTurn, sealLedger, verifySeal } from "@/core/ledger";
import type { Lang } from "@/core/types";
import type { YesNo } from "@/core/yes-no";
import { getConfig } from "@/lib/config";
import type { CaseSummary } from "./cases";
import { issuedPrompt } from "./prompts";
import type { FinishedRecord } from "./record";
import { readPrivateCheck, type PrivateCheckEntry } from "./record-private-check";
import { findReleasedDemoRecord } from "./record-release-proof";
import { getStore, STORE_PREFIX } from "./store";

export interface Decision {
  ref: string;
  decision: "upheld" | "not_upheld";
  at: string;
}
export interface CheckBack {
  loan: YesNo;
  insurance: YesNo | null;
  at: string;
}
export interface Review {
  decisions: Decision[];
  checkBack: CheckBack | null;
  canNotify: boolean;
  canStartPrivateCheck: boolean;
  privateCheck: PrivateCheckEntry | null;
}

const QUESTIONS: Record<Lang, string[]> = {
  hi: ["क्या आपने यह लोन लिया था?", "क्या आपने खुद यह बीमा चुना था?"],
  bho: ["का रउआ ई लोन लेले रहीं?", "का ई बीमा रउआ खुद चुनले रहीं?"],
  mai: ["की अहाँ ई लोन लेने छलहुँ?", "की ई बीमा अहाँ स्वयं चुनने छलहुँ?"],
};
const HEX_SEAL = /^[a-f0-9]{64}$/u;
const TRAILING_SLASH = /\/$/u;
const TIMEOUT_MS = 15_000;
const BEARER = /^Bearer (.+)$/;
const PRIVATE_REF = /^private_[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;
const digest = (code: string) => createHash("sha256").update(code).digest();
const prefix = STORE_PREFIX.case + "followup:";

function officerCode() {
  const code = process.env.TEL_OFFICER_CODE?.trim();
  return code && code !== process.env.TEL_WORKER_KEY?.trim() ? code : null;
}

export function followupEnabled() {
  return officerCode() !== null;
}

export function authorized(request: Request) {
  const code = officerCode();
  const supplied = BEARER.exec(request.headers.get("authorization") ?? "")?.[1];
  return !!code && !!supplied && timingSafeEqual(digest(code), digest(supplied));
}

export function checkBackStart(record: FinishedRecord) {
  const lines = QUESTIONS[record.lang].slice(0, record.insurance === "chosen" ? 2 : 1);
  const receipt = createHmac("sha256", getConfig().sessionSecret)
    .update(JSON.stringify(["manual-check-back:v1", record.seal, lines])).digest("base64url");
  return { receipt, questions: lines.map((text) => issuedPrompt(text, record.lang, null)) };
}

// A decision signs the verified case summary as well as its check. A check-back
// depends only on the check. Neither extension changes the original check's seal.
function eventLedger(record: FinishedRecord, entry: Decision | CheckBack, complaint?: CaseSummary) {
  const text = JSON.stringify(["operator-followup:v1", record.seal, complaint ?? null, entry]);
  return appendTurn(record.ledger, {
    speaker: "system", ts: entry.at, lang: record.lang, factId: null, verdict: null, textOrig: text, textEn: text,
  });
}

async function event<T extends Decision | CheckBack>(record: FinishedRecord, complaint?: CaseSummary, entry?: T): Promise<T | null> {
  const store = getStore();
  const key = prefix + record.id + (complaint ? ":decision:" + complaint.ref : ":check-back");
  const secret = getConfig().sessionSecret;
  if (entry) {
    const seal = sealLedger(eventLedger(record, entry, complaint), secret);
    if (await store.setIfAbsent(key, JSON.stringify({ entry, seal }))) return entry;
  }
  const raw = await store.get(key);
  if (raw === null && !entry) return null;
  if (!raw) throw new Error("Missing follow-up");
  const saved = JSON.parse(raw) as { entry: T; seal: string };
  if (!HEX_SEAL.test(saved.seal) || !verifySeal(eventLedger(record, saved.entry, complaint), secret, saved.seal)) {
    throw new Error("Invalid follow-up");
  }
  return saved.entry;
}

export function decisionFor(record: FinishedRecord, complaint: CaseSummary, entry?: Decision) {
  return event<Decision>(record, complaint, entry);
}

export function checkBackFor(record: FinishedRecord, entry?: CheckBack) {
  return event<CheckBack>(record, undefined, entry);
}

function worker() {
  const url = process.env.TEL_WORKER_URL?.trim().replace(TRAILING_SLASH, "");
  const key = process.env.TEL_WORKER_KEY?.trim();
  return url && key ? { url, key } : null;
}

function privateStageWorker() {
  if (!process.env.STAGE_APP_URL?.trim() || getConfig().serverless || !followupEnabled()) return null;
  return worker();
}

export async function review(record: FinishedRecord, cases: CaseSummary[]): Promise<Review> {
  const store = getStore();
  const [decisions, privateCheck, released] = await Promise.all([
    Promise.all(cases.map((complaint) => decisionFor(record, complaint))),
    readPrivateCheck(store, record),
    privateStageWorker() && findReleasedDemoRecord(store, record.id),
  ]);
  return {
    decisions: decisions.filter((decision) => decision !== null),
    checkBack: await checkBackFor(record), canNotify: worker() !== null,
    canStartPrivateCheck: !privateCheck && released?.seal === record.seal,
    privateCheck,
  };
}

export async function startPrivateCheck(record: FinishedRecord) {
  const target = privateStageWorker();
  if (!target) return "unavailable";
  const store = getStore();
  const released = await findReleasedDemoRecord(store, record.id);
  if (!released || released.seal !== record.seal) return "not_released";
  if (await readPrivateCheck(store, released)) return "already_recorded";

  try {
    const response = await fetch(target.url + "/tel/private-check", {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { authorization: "Bearer " + target.key, "content-type": "application/json" },
      body: JSON.stringify({ recordId: released.id }),
    });
    if (response.status === 503 || response.status === 429) return "unavailable";
    if (response.status === 200) {
      const reply: unknown = await response.json();
      if (reply && typeof reply === "object" && "ref" in reply && typeof reply.ref === "string" && PRIVATE_REF.test(reply.ref)) {
        return "accepted";
      }
    }
  } catch {
    // The worker may already have sent the request to the carrier.
  }
  return "unknown";
}

export async function notify(record: FinishedRecord, decision: Decision) {
  const target = worker();
  if (!target) return "unavailable";
  // A timeout can follow carrier acceptance. Never let a repeated tap ring twice.
  const key = prefix + record.id + ":notification:" + decision.ref;
  const store = getStore();
  if (!await store.setIfAbsent(key, "pending")) {
    return await store.get(key) === "accepted" ? "accepted" : "unknown";
  }
  try {
    const notificationId = createHmac("sha256", getConfig().sessionSecret)
      .update(JSON.stringify(["case-notification:v1", record.seal, decision])).digest("hex");
    const response = await fetch(target.url + "/tel/decision", {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { authorization: "Bearer " + target.key, "content-type": "application/json" },
      body: JSON.stringify({ notificationId, sessionId: record.id, lang: record.lang, ledgerHead: record.head, decision: decision.decision }),
    });
    const reply = await response.json();
    if (response.ok && typeof reply.ref === "string") {
      await store.set(key, "accepted");
      return "accepted";
    }
    const refused = ["phone unavailable", "voice unavailable", "key not set", "the carrier did not take the call"].includes(reply.error);
    if (response.status === 429 || refused) {
      await store.del(key);
      return "unavailable";
    }
  } catch {
    // Keep the reservation when delivery of the request itself is uncertain.
  }
  return "unknown";
}
