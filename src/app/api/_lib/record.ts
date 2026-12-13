import { createHmac, timingSafeEqual } from "node:crypto";
import { appendTurn, ledgerHead, verifyLedger } from "@/core/ledger";
import { BANK_LOAN, GOLD_LOAN, SECOND_LOAN } from "@/core/loan";
import {
  LANGS, type CoachingFlag, type FactId, type FactProgress, type IdentityOutcome, type InsuranceChoice, type Lang,
  type OfflineHeldAnswer,
  type SessionState, type SessionStatus, type Turn,
} from "@/core/types";
import { getConfig } from "@/lib/config";
import { recordFactOrder } from "./record-fact-order";
import { getStore, STORE_PREFIX, type Store } from "./store";

export type FinishedOutcome = Exclude<SessionStatus, "active">;

export interface FinishedRecord {
  version: 1;
  id: string;
  branch: "Patna" | "Gaya";
  product: "Microfinance" | "Gold loan" | "Bank loan";
  lang: Lang;
  channel: "app" | "phone";
  outcome: FinishedOutcome;
  insurance: InsuranceChoice | null;
  identity?: Pick<IdentityOutcome, "case" | "next" | "faceMatched">;
  coachingFlags: Pick<CoachingFlag, "seq" | "factId">[];
  facts: Pick<FactProgress, "factId" | "status" | "failures">[];
  /** Answers held on the device offline and graded on reconnect (R-OFF-5). Absent when none were. Never decides release. */
  offlineHeld?: OfflineHeldAnswer[];
  startedAt: string;
  endedAt: string;
  demo: true;
  seeded: boolean;
  ledger: Turn[];
  head: string;
  seal: string;
}

interface Ending {
  channel: FinishedRecord["channel"];
  outcome?: FinishedOutcome;
  endedAt?: string;
  seeded?: boolean;
}

const INDEX = `${STORE_PREFIX.record}finished`;
const recordKey = (id: string) => `${STORE_PREFIX.record}finished:${id}`;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const LABEL = { samjha: "Issued line", borrower: "Borrower response", system: "System event" };

function approved<T extends string>(value: T, allowed: readonly NoInfer<T>[]): T {
  if (!allowed.includes(value)) throw new Error("Invalid record metadata");
  return value;
}

function timestamp(value: string): string {
  if (!TIMESTAMP.test(value) || !Number.isFinite(Date.parse(value))) throw new Error("Invalid record time");
  return value;
}

// The device reports heldAt, so anything that is not a clean time is kept as "unknown", never dropped.
function heldTime(value: string): string {
  return TIMESTAMP.test(value) && Number.isFinite(Date.parse(value)) ? value : "unknown";
}

function offlineHeld(state: SessionState): Pick<FinishedRecord, "offlineHeld"> {
  if (!state.offlineHeld?.length) return {};
  const facts = state.facts.map(({ factId }) => factId);
  return {
    offlineHeld: state.offlineHeld.map(({ factId, heldAt, gradedAt }) => ({
      factId: approved(factId, facts), heldAt: heldTime(heldAt), gradedAt: timestamp(gradedAt),
    })),
  };
}

function count(value: number, turns: number): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > turns) throw new Error("Invalid record count");
  return value;
}

function recordProduct({ loan, signing }: SessionState): FinishedRecord["product"] {
  let id = loan.id;
  if (signing?.insurance === "removed" && Number.isSafeInteger(signing.revision) && signing.revision > 0) {
    const suffix = `-r${signing.revision}`;
    if (id.endsWith(suffix)) id = id.slice(0, -suffix.length);
  }
  if (id === GOLD_LOAN.id) return "Gold loan";
  if (id === BANK_LOAN.id) return "Bank loan";
  return "Microfinance";
}

// The original hashes commit to free-form speech. Rebuild a separate chain from
// allowlisted events so neither the words nor recogniser readings enter the store.
function eventLedger(source: Turn[], allowedFacts: readonly FactId[]): Turn[] {
  if (!source.length || !verifyLedger(source)) throw new Error("Invalid source ledger");
  let ledger: Turn[] = [];
  for (const turn of source) {
    const speaker = approved(turn.speaker, ["samjha", "borrower", "system"]);
    const factId = turn.factId === null ? null : approved(turn.factId, allowedFacts);
    const verdict = turn.verdict === null ? null : approved(turn.verdict,
      ["pass", "fail", "partial", "readback", "void", "noise", "question", "disambiguate"]);
    const label = [LABEL[speaker], factId?.replaceAll("_", " "), verdict].filter(Boolean).join(" · ");
    ledger = appendTurn(ledger, {
      ts: timestamp(turn.ts), speaker, lang: approved(turn.lang, LANGS), factId, verdict,
      textOrig: label, textEn: label,
      ...(turn.channel && { channel: approved(turn.channel, ["voice", "phone", "sample", "typed"]) }),
    });
  }
  return ledger;
}

function mac(domain: "id" | "seal", value: unknown): string {
  return createHmac("sha256", getConfig().sessionSecret)
    .update(`finished-record:v1:${domain}:`).update(JSON.stringify(value)).digest("base64url");
}

export function verifyFinishedRecord(record: FinishedRecord): { valid: boolean; brokenTurn: number | null } {
  const { seal, ...body } = record;
  if (!verifyLedger(body.ledger)) {
    for (const [i] of body.ledger.entries()) {
      if (!verifyLedger(body.ledger.slice(0, i + 1))) return { valid: false, brokenTurn: i };
    }
  }
  const expected = Buffer.from(mac("seal", body));
  const given = Buffer.from(seal);
  const valid = body.head === ledgerHead(body.ledger) && expected.length === given.length && timingSafeEqual(expected, given);
  return { valid, brokenTurn: null };
}

export async function readRecord(store: Store, id: string): Promise<FinishedRecord | null> {
  const raw = await store.get(recordKey(id));
  if (raw === null) return null;
  const record = JSON.parse(raw) as FinishedRecord;
  if (record.id !== id || !verifyFinishedRecord(record).valid) throw new Error("Invalid stored record");
  return record;
}

export function buildFinishedRecord(state: SessionState, ending: Ending): FinishedRecord | null {
  const outcome = ending.outcome ?? state.status;
  if (outcome === "active") return null;
  const allowedFacts = recordFactOrder(state.loan);
  if (allowedFacts === null) throw new Error("Invalid record metadata");
  const ledger = eventLedger(state.ledger, allowedFacts);
  const channel = approved(ending.channel, ["app", "phone"]);
  const seeded = ending.seeded === true;
  // A branch revision reuses the session id. A retry may have a later timestamp.
  const id = mac("id", [state.id, channel, state.signing?.revision ?? 0, outcome, seeded]);

  const secondLoan = state.loan.id === SECOND_LOAN.id || state.loan.id.startsWith(`${SECOND_LOAN.id}-r`);
  const identity = state.identity;
  const body: Omit<FinishedRecord, "seal"> = {
    version: 1, id, channel, seeded, demo: true,
    branch: secondLoan ? "Gaya" : "Patna", product: recordProduct(state),
    lang: approved(state.lang, LANGS),
    outcome: approved(outcome, ["passed", "branch_review", "changed", "declined", "not_finished"]),
    insurance: state.signing ? approved(state.signing.insurance,
      ["pending", "chosen", "not_chosen", "removed", "not_offered"]) : null,
    ...(identity && { identity: {
      case: approved(identity.case, ["live", "doubtful", "refused", "no_camera", "model_failed"]),
      next: approved(identity.next, ["continue", "person"]),
      faceMatched: false,
    } }),
    coachingFlags: state.coachingFlags.map(({ seq, factId }) => ({
      seq: count(seq, ledger.length), factId: approved(factId, allowedFacts),
    })),
    facts: state.facts.map(({ factId, status, failures }) => ({
      factId: approved(factId, allowedFacts), status: approved(status, ["pending", "passed", "failed"]),
      failures: count(failures, ledger.length),
    })),
    ...offlineHeld(state),
    startedAt: ledger[0].ts, endedAt: timestamp(ending.endedAt ?? ledger[ledger.length - 1].ts),
    ledger, head: ledgerHead(ledger),
  };
  return { ...body, seal: mac("seal", body) };
}

export async function saveFinishedRecord(
  state: SessionState, ending: Ending, store: Store = getStore(),
): Promise<FinishedRecord | null> {
  const record = buildFinishedRecord(state, ending);
  if (!record) return null;
  const { id } = record;
  const existing = await readRecord(store, id);
  if (existing) return existing;
  // Publish the id first. An interrupted write leaves a harmless empty index
  // entry, whereas a body written first could be permanently undiscoverable.
  await store.append(INDEX, id);
  if (await store.setIfAbsent(recordKey(id), JSON.stringify(record))) return record;
  const winner = await readRecord(store, id);
  if (!winner) throw new Error("Finished record unavailable");
  return winner;
}

export async function listFinishedRecords(store: Store = getStore()): Promise<FinishedRecord[]> {
  const ids = new Set(await store.list(INDEX));
  const records = await Promise.all([...ids].map((id) => readRecord(store, id)));
  return records.filter((record) => record !== null).sort((a, b) => Date.parse(b.endedAt) - Date.parse(a.endedAt));
}
