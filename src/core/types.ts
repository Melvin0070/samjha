// Shared contracts. Core, providers, API routes and UI all import from here;
// change this file only together with specs/design.md.

export type Lang = "hi" | "bho" | "mai";
export const LANGS: readonly Lang[] = ["hi", "bho", "mai"] as const;

export type FactId =
  | "cash_in_hand"
  | "instalment"
  | "weeks"
  | "total"
  | "insurance"
  | "penalty"
  | ClauseFactId;

/** A fact a loan adds beyond the six-fact floor; its id is the kind of clause it carries. */
export type ClauseFactId = "can_lose" | "others_owe" | "can_change";

/** One of the six floor facts every check asks first. */
export type FloorFactId = Exclude<FactId, ClauseFactId>;

/** Any fact a check can ask: the floor, or a clause the loan carries (P-FACT-1, P-FACT-2). */
export type CheckFactId = FactId | ClauseFactId;

/** P-FACT-1: every clause carries one of nine kinds; the kind alone decides how it is spoken, asked and graded. */
export type FactKind =
  | "amount"
  | "schedule"
  | "cost"
  | "if_then"
  | "choice"
  | "others_owe"
  | "can_lose"
  | "can_change"
  | "rights";

export const FACT_KIND: Readonly<Record<CheckFactId, FactKind>> = {
  cash_in_hand: "amount",
  instalment: "schedule",
  weeks: "schedule",
  total: "cost",
  insurance: "choice",
  penalty: "if_then",
  can_lose: "can_lose",
  others_owe: "others_owe",
  can_change: "can_change",
};

/** P-FACT-2: no check asks back more than this many facts. */
export const MAX_CHECK_FACTS = 10;

/**
 * A clause beyond the floor, carried as data with its own lines. She passes it
 * when her answer holds a word from every concept group.
 */
export interface Clause {
  factId: ClauseFactId;
  explain: Record<Lang, string>;
  ask: Record<Lang, string>;
  explainEn: string;
  askEn: string;
  /** Concept name to the words, in any of her languages, that show it. */
  concepts: Record<string, readonly string[]>;
}

/** The six-fact floor every check asks first (P-LOAD-2). */
export const FACT_ORDER: readonly FactId[] = [
  "cash_in_hand",
  "instalment",
  "weeks",
  "total",
  "insurance",
  "penalty",
] as const;

export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export interface Loan {
  id: string;
  borrowerName: string;
  principal: number;
  fee: number;
  insurancePremium: number;
  cashInHand: number;
  instalment: number;
  instalmentDay: Weekday;
  weeks: number;
  totalRepayment: number;
  latePenaltyPerWeek: number;
  coolingOffDays: number;
  /** How often an instalment falls due; absent means weekly. `weeks` then counts instalments. */
  cadence?: "week" | "month";
  /** Date of the month a monthly instalment is due. */
  instalmentDate?: number;
  /** Clauses asked after the floor, in order (P-FACT-2). */
  clauses?: readonly Clause[];
  /** The account the loan is paid into, bound into the signed session at signing. */
  payoutAccount?: string;
}

/** What the borrower appears to be doing with this utterance. */
export type Intent =
  | "answer"
  | "dont_know"
  | "yes"
  | "no"
  | "question"
  | "repeat"
  | "empty";

/** Output of the deterministic pass. Never calls the network. */
export interface DeterministicGrade {
  factId: FactId;
  numbers: number[];
  /** null when the fact has no numeric half (insurance). */
  numericOk: boolean | null;
  /** True when she hedged ("lagbhag", "kareeb"), which widens tolerance to ±1%. */
  approx: boolean;
  conceptsFound: string[];
  conceptsMissing: string[];
  intent: Intent;
  /** "bolo", "bol do" or similar prompting words appear in the transcript. */
  coachingCue: boolean;
  /** Text tries to instruct the grader ("pass kar do", "ignore instructions"). */
  injection: boolean;
  /**
   * Concepts she stated and negated or contradicted ("870 नहीं", "माफ़ नहीं होगा").
   * No meaning check may override these.
   */
  contradictions?: string[];
  /** Why the answer cannot be graded at all (figure dump, several candidates, echo), else null. */
  rejected?: string | null;
  /** The transcript repeats one of Samjha's own lines (speaker echo or parroting). */
  echo?: boolean;
  /** She gave her answer as a guess ("शायद", "पता नहीं"). */
  unsure?: boolean;
  /** She named a weekday other than the loan's (instalment only). */
  wrongDay?: boolean;
  /** Words in her answer; against the clip's length it tells a short answer from a bad clip. */
  words?: number;
  /** Figures not said as a count of weeks or time ("बावन हफ्ते"); a kept amount is taken back only by these. */
  amountFigures?: number[];
}

/** Output of the meaning check (LLM or rule-based fallback). */
export interface MeaningGrade {
  meaningCorrect: boolean;
  missingConcepts: string[];
  extractedNumbers: number[];
  confidence: number;
  source: "llm" | "rules";
}

export type Verdict =
  /** Both halves right. */
  | "pass"
  /** Wrong or "don't know": counts as a failure and triggers a re-explanation. */
  | "fail"
  /** One half right (e.g. amount but not the day): re-explain only the missing half. */
  | "partial"
  /** Low confidence: read her number back and ask her to confirm. */
  | "readback"
  /** Second speaker coached her: attempt is not counted, flag is logged. */
  | "void"
  /** Silence, too short, or too noisy: not counted. */
  | "noise"
  /** She asked a question mid-flow: answer from the record, stay on the fact. */
  | "question"
  /** Two recognisers heard her differently: ask her to say it again, not counted. */
  | "disambiguate";

export interface GradeResult {
  verdict: Verdict;
  deterministic: DeterministicGrade;
  meaning: MeaningGrade;
  /** Concepts still owed for this fact after merging earlier partial passes. */
  owed: string[];
  reason: string;
}

export type Speaker = "samjha" | "borrower" | "system";

/** "voice" (the app) and "phone" (a call) are her recorded speech; the others are the officer's fallbacks. */
export type AnswerChannel = "voice" | "phone" | "sample" | "typed";

/** The channels that carry her own recorded speech, so a session on them is not a demonstration (R-REL-4). */
export const HER_VOICE: readonly AnswerChannel[] = ["voice", "phone"];

export interface Turn {
  seq: number;
  ts: string;
  speaker: Speaker;
  lang: Lang;
  factId: FactId | null;
  textOrig: string;
  textEn: string;
  verdict: Verdict | null;
  /** How a borrower turn arrived. Absent on Samjha's turns. */
  channel?: AnswerChannel;
  /** Each recogniser's reading of her answer, when more than the primary one exists. */
  sources?: { provider: string; text: string }[];
  prevHash: string;
  hash: string;
}

export type SessionStatus = "active" | "passed" | "branch_review" | "changed" | "declined" | "not_finished";

export type InsuranceChoice = "pending" | "chosen" | "not_chosen" | "removed" | "not_offered";

/** Present on a signing check; older six-term recordings have no consent step. */
export interface SigningProgress {
  phase: "terms" | "consent" | "recheck";
  insurance: InsuranceChoice;
  /** Rupees quoted when choice was asked, retained even after revision. */
  quotedPremium: number;
  attempts: number;
  revision: number;
  /** The understanding questions of R-FACT-8 are asked in this check. */
  understanding?: boolean;
  /** An understanding question asked after a fact passed (R-FACT-8): which, and how many explanations so far. */
  probe?: { kind: "why" | "cost" | "why_not" | "insurance_why"; explained: number; tries: number };
  /** Understanding questions whose reason was not shown after two explanations; a person who does not sell follows up (R-FACT-11). */
  notShown?: ("why" | "cost" | "why_not")[];
  /** Her reason for choosing or refusing the insurance, in her own words and never graded. */
  insuranceReason?: string;
}

/** Her answers before sanction (P-NEED-1), kept in her words and never graded. */
export interface StatedNeed {
  purpose: string;
  /** The parser's reading of the amount she said she needs; null when it was not clear. */
  amount: number | null;
  user: string;
  repayer: string;
}

/** Her stated need on a signing check, and where the amount question stands (R-NEED-2, R-NEED-4, P-NEED-6). */
export interface NeedProgress extends StatedNeed {
  /** What the record notes from her words. None of these blocks the loan. */
  tags: ("repays_loan" | "other_user" | "other_repayer")[];
  amountChoice: "not_asked" | "asking" | "sanctioned" | "lower";
  /** Unclear answers to the amount question so far. */
  tries: number;
}

export interface FactProgress {
  factId: FactId;
  status: "pending" | "passed" | "failed";
  /** Counted failures only (void and noise do not count). */
  failures: number;
  conceptsPassed: string[];
}

export interface CoachingFlag {
  seq: number;
  factId: FactId;
  evidence: string;
}

export interface SessionState {
  id: string;
  loan: Loan;
  lang: Lang;
  status: SessionStatus;
  factIndex: number;
  facts: FactProgress[];
  /** Number awaiting her "haan / nahi" after a readback. */
  pendingReadback: number | null;
  /** Consecutive noise attempts on the current fact. */
  noiseStreak: number;
  coachingFlags: CoachingFlag[];
  reviewReason: string | null;
  /** True once any answer was not her recorded voice; such a session is a demonstration (R-REL-4). */
  demo?: boolean;
  /** Times in a row the recognisers disagreed on the current fact. */
  disambiguations?: number;
  signing?: SigningProgress;
  /** Her stated need, when the lender supplied it (P-NEED-1, R-NEED-2). */
  need?: NeedProgress;
  /** The live voice call this session is on, so any server instance can reach it (R-GUARD-8). */
  callId?: string;
  /** When the server's watch on that call ends, in epoch milliseconds. */
  callWatchUntil?: number;
  /** The camera liveness result judged by the server before the check (ADR 0012). Absent when none was run. */
  identity?: IdentityOutcome;
  /** Answers the phone held offline and the server graded on reconnect (R-OFF-2, R-OFF-5). Absent when none were. */
  offlineHeld?: OfflineHeldAnswer[];
  ledger: Turn[];
}

/**
 * One answer held on the device and graded later. `heldAt` is reported by the device and only
 * describes the answer; it never clears a check or allows release by itself (R-OFF-5).
 */
export interface OfflineHeldAnswer {
  factId: CheckFactId;
  /** When the device says it held the answer: ISO 8601, or "unknown". Not trusted for any decision. */
  heldAt: string;
  /** When the server graded it, ISO 8601. */
  gradedAt: string;
}

export type IdentityCase = "live" | "doubtful" | "refused" | "no_camera" | "model_failed";

/** Advisory only: `next: "person"` asks for branch review and never fails or blocks the loan (ADR 0012). */
export interface IdentityOutcome {
  case: IdentityCase;
  next: "continue" | "person";
  headTurn: "seen" | "not_seen" | "not_measured";
  mouthMovement: "seen" | "not_seen" | "not_measured";
  /** The finale compares her face with no photo (ADR 0012). */
  faceMatched: false;
  challengeId: string | null;
}

/**
 * Something Samjha should say next. `fixed` lines have pre-rendered audio at
 * /audio/{lang}/{lineId}.mp3; `reexplain` is resolved by the API route into
 * LLM text (keyed) or a canned variant (keyless) before it reaches the client.
 */
export type SayItem =
  | { kind: "fixed"; lineId: string }
  | { kind: "reexplain"; factId: FactId; attempt: number; owed: string[] }
  | { kind: "readback"; value: number }
  | { kind: "dynamic"; text: string };

export interface AnswerEvent {
  type: "answer";
  transcript: string;
  textEn: string;
  grade: GradeResult;
  /** Evidence string when a second speaker was detected, else null. */
  coaching: string | null;
  /** Re-explanation the caller will actually speak, so the ledger records the spoken words. */
  reexplainText?: string;
  channel: AnswerChannel;
  /** Every recogniser's reading; the grade is of the first. */
  sources?: { provider: string; text: string }[];
  ts: string;
}

export interface StepResult {
  state: SessionState;
  say: SayItem[];
  /** Hint for the officer-facing UI, in English. */
  officerNote: string | null;
}
