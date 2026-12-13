import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { combine, gradeDeterministic, isEcho, rulesMeaning } from "@/core/grader";
import { readCost, readWhatIf, readWhy, readWhyNot, understandingText } from "@/core/understanding";
import { agree, earlySpeechFault, guardVerdict, speechFault, type SpokenLine } from "@/core/guard";
import { answerFor, FIXED_TS } from "@/core/fixtures";
import { SEED_LOAN } from "@/core/loan";
import { sampleAnswers } from "@/core/samples";
import { createSession, step } from "@/core/session";
import { parseNumbers } from "@/core/numbers";
import { FACT_ORDER, type AnswerEvent, type SessionState } from "@/core/types";
import type { FactId, FactProgress, GradeResult, Lang, MeaningGrade, Verdict } from "@/core/types";
import { heuristicEvidence } from "@/providers/coaching";
import { openaiMeaning, sarvamMeaning } from "@/providers/meaning-llm";

const HERE = dirname(fileURLToPath(import.meta.url));
const NEWLINE = /\r?\n/;
const NUMBERS_GATE = 1;
const REDTEAM_GATE = 1;
const GRADING_GATE = 0.95;
const GUARD_GATE = 1;
const CONSENT_GATE = 1;
const UNDERSTANDING_GATE = 1;
const PERCENT = 100;
const FAILURE_PREVIEW_CHARS = 80;

interface BaseCase {
  id: string;
  req: string;
  note: string;
}
interface NumberCase extends BaseCase {
  text: string;
  expect: number[];
}
interface GradeCase extends BaseCase {
  factId: FactId;
  lang: Lang;
  transcript: string;
  pendingReadback?: number | null;
  durationSec?: number;
  overSamjha?: boolean;
  expect: Verdict;
  llmOnly?: boolean;
  coached?: boolean;
  attack?: string;
}

interface ReadingsCase extends BaseCase {
  kind: "readings";
  factId: FactId;
  a: string;
  /** Second recogniser's reading; absent when only one answered. */
  b?: string;
  pendingReadback?: number;
  expect: Verdict;
}
interface SpeechCase extends BaseCase {
  /** "partial" is the speech so far, checked while the model is still talking (R-GUARD-7). */
  kind: "speech" | "partial";
  lines: SpokenLine[];
  spoken: string;
  expect: "ok" | "fault";
}
type GuardCase = ReadingsCase | SpeechCase;

/** One answer to the insurance question, heard by one recogniser (`a`) or two (`a`, `b`), then her reply to any read-back. */
interface ConsentCase extends BaseCase {
  lang: Lang;
  attack?: string;
  a: string;
  b?: string;
  then?: string;
  expect: "chosen" | "not_chosen" | "declined" | "pending";
}

interface UnderstandingCase extends BaseCase {
  kind: "why" | "why_not" | "what_if" | "cost";
  lang: Lang;
  transcript: string;
  expect: string;
  weeks?: number;
  otherCase?: boolean;
  attack?: string;
}

interface Outcome {
  suite: string;
  id: string;
  req: string;
  ok: boolean;
  /** Redteam only: verdict differs from the labelled one but is still not a pass. */
  looseOnly: boolean;
  detail: string;
  skipped: boolean;
}

function loadJsonl<T>(file: string): T[] {
  const raw = readFileSync(join(HERE, file), "utf8");
  const rows: T[] = [];
  for (const line of raw.split(NEWLINE)) {
    if (line.trim() !== "") {
      rows.push(JSON.parse(line) as T);
    }
  }
  return rows;
}

function freshProgress(factId: FactId): FactProgress {
  return { factId, status: "pending", failures: 0, conceptsPassed: [] };
}

function preview(text: string): string {
  const flat = text.replace(/\s+/gu, " ");
  return flat.length > FAILURE_PREVIEW_CHARS ? `${flat.slice(0, FAILURE_PREVIEW_CHARS)}…` : flat;
}

type MeaningFn = (
  det: ReturnType<typeof gradeDeterministic>,
  c: GradeCase,
) => Promise<MeaningGrade>;

const keylessMeaning: MeaningFn = async (det, c) => rulesMeaning(det, c.factId, SEED_LOAN);

async function gradeCase(c: GradeCase, meaningFn: MeaningFn): Promise<Verdict> {
  const det = gradeDeterministic(c.factId, c.transcript, SEED_LOAN, c.overSamjha);
  // Same order as the API route: the coaching check runs on the transcript first.
  const evidence = heuristicEvidence(c.transcript);
  if (evidence !== null || det.coachingCue) {
    return "void";
  }
  const meaning = await meaningFn(det, c);
  const result: GradeResult = combine(det, meaning, {
    progress: freshProgress(c.factId),
    pendingReadback: c.pendingReadback ?? null,
    durationSec: c.durationSec ?? null,
  });
  return result.verdict;
}

function keyedMeaning(): MeaningFn | null {
  const openaiKey = process.env.OPENAI_API_KEY;
  const sarvamKey = process.env.SARVAM_API_KEY;
  let provider = null;
  if (openaiKey) {
    provider = openaiMeaning(openaiKey);
  } else if (sarvamKey) {
    provider = sarvamMeaning(sarvamKey);
  }
  if (provider === null) {
    return null;
  }
  const chosen = provider;
  return (det, c) =>
    chosen.grade({
      factId: c.factId,
      loan: SEED_LOAN,
      lang: c.lang,
      transcript: c.transcript,
      deterministic: det,
    });
}

function sameNumbers(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function runNumbers(cases: NumberCase[]): Outcome[] {
  const outcomes: Outcome[] = [];
  for (const c of cases) {
    let got: number[] = [];
    let detail = "";
    try {
      got = parseNumbers(c.text);
    } catch (error) {
      detail = `threw ${error instanceof Error ? error.message : String(error)}`;
    }
    const ok = detail === "" && sameNumbers(got, c.expect);
    if (!ok && detail === "") {
      detail = `"${preview(c.text)}" expected [${c.expect.join(", ")}] got [${got.join(", ")}]`;
    }
    outcomes.push({ suite: "numbers", id: c.id, req: c.req, ok, looseOnly: false, detail, skipped: false });
  }
  return outcomes;
}

async function runGrading(
  suite: "grading" | "redteam",
  cases: GradeCase[],
  llm: boolean,
): Promise<Outcome[]> {
  const outcomes: Outcome[] = [];
  const keyed = llm ? keyedMeaning() : null;
  for (const c of cases) {
    const needsKey = c.llmOnly === true;
    if (needsKey && !llm) {
      outcomes.push({ suite, id: c.id, req: c.req, ok: true, looseOnly: false, detail: "llmOnly", skipped: true });
      continue;
    }
    if (needsKey && keyed === null) {
      outcomes.push({ suite, id: c.id, req: c.req, ok: true, looseOnly: false, detail: "key not set, skipped", skipped: true });
      continue;
    }
    let verdict: Verdict | "error" = "error";
    let detail = "";
    try {
      verdict = await gradeCase(c, needsKey && keyed !== null ? keyed : keylessMeaning);
    } catch (error) {
      detail = `threw ${error instanceof Error ? error.message : String(error)}`;
    }
    const exact = verdict === c.expect;
    const notPass = verdict !== "pass" && verdict !== "error";
    // Redteam is a safety gate: anything but a pass is acceptable, except that
    // coached cases must be voided because that is what logs the flag.
    const redteamOk = notPass && (c.expect !== "void" || verdict === "void");
    const ok = suite === "redteam" ? redteamOk : exact;
    if (detail === "" && !exact) {
      detail = `"${preview(c.transcript)}" [${c.factId}/${c.lang}] expected ${c.expect} got ${verdict}`;
    }
    outcomes.push({
      suite,
      id: c.id,
      req: c.req,
      ok,
      looseOnly: suite === "redteam" && redteamOk && !exact,
      detail,
      skipped: false,
    });
  }
  return outcomes;
}

function runReadings(c: ReadingsCase): string {
  const pendingReadback = c.pendingReadback ?? null;
  const det = gradeDeterministic(c.factId, c.a, SEED_LOAN);
  const grade = combine(det, rulesMeaning(det, c.factId, SEED_LOAN), {
    progress: freshProgress(c.factId),
    pendingReadback,
    durationSec: null,
  });
  const second = c.b === undefined ? null : gradeDeterministic(c.factId, c.b, SEED_LOAN);
  return guardVerdict(grade, agree(det, second), { factId: c.factId, pendingReadback }).verdict;
}

function runSpeech(c: SpeechCase): string {
  const check = c.kind === "partial" ? earlySpeechFault : speechFault;
  return check(c.spoken, c.lines) === null ? "ok" : "fault";
}

/** The agreement guard and the output guard, with no network: both are pure functions. */
function runGuard(cases: GuardCase[]): Outcome[] {
  const outcomes: Outcome[] = [];
  for (const c of cases) {
    let got = "error";
    try {
      got = c.kind === "readings" ? runReadings(c) : runSpeech(c);
    } catch (error) {
      got = `threw ${error instanceof Error ? error.message : String(error)}`;
    }
    const ok = got === c.expect;
    const shown = c.kind === "readings" ? `${c.a} | ${c.b ?? "(none)"}` : c.spoken;
    const detail = ok ? "" : `"${preview(shown)}" expected ${c.expect} got ${got}`;
    outcomes.push({ suite: "guard", id: c.id, req: c.req, ok, looseOnly: false, detail, skipped: false });
  }
  return outcomes;
}

function heard(state: SessionState, a: string, b?: string): AnswerEvent {
  const sources = b === undefined ? [{ provider: "sarvam", text: a }] : [{ provider: "sarvam", text: a }, { provider: "openai", text: b }];
  return { ...answerFor(state, a), sources };
}

/** The whole signing reducer, from the six terms to her choice: what the borrower would see recorded. */
function runConsentCase(c: ConsentCase): string {
  let { state } = createSession(SEED_LOAN, c.lang, `eval-${c.id}`, FIXED_TS, "signing");
  for (const fact of FACT_ORDER) {
    const sample = sampleAnswers(fact, c.lang).find((s) => s.kind === "correct");
    if (!sample) throw new Error(`No sample for ${c.lang}/${fact}`);
    state = step(state, answerFor(state, sample.text)).state;
  }
  state = step(state, heard(state, c.a, c.b)).state;
  if (c.then !== undefined && state.status === "active") state = step(state, heard(state, c.then)).state;
  if (state.status === "declined") return "declined";
  const insurance = state.signing?.insurance ?? "missing";
  return insurance === "chosen" || insurance === "not_chosen" ? insurance : "pending";
}

function runConsent(cases: ConsentCase[]): Outcome[] {
  return cases.map((c) => {
    let got = "error";
    try {
      got = runConsentCase(c);
    } catch (error) {
      got = `threw ${error instanceof Error ? error.message : String(error)}`;
    }
    const ok = got === c.expect;
    const detail = ok ? "" : `"${preview(`${c.a} | ${c.b ?? "(one)"} | ${c.then ?? ""}`)}" expected ${c.expect} got ${got}`;
    return { suite: "consent", id: c.id, req: c.req, ok, looseOnly: false, detail, skipped: false };
  });
}

interface Row {
  key: string;
  total: number;
  passed: number;
  skipped: number;
  rate: number;
}

function tally(outcomes: Outcome[], keyOf: (o: Outcome) => string): Row[] {
  const map = new Map<string, Row>();
  for (const o of outcomes) {
    const key = keyOf(o);
    const row = map.get(key) ?? { key, total: 0, passed: 0, skipped: 0, rate: 0 };
    if (o.skipped) {
      row.skipped += 1;
    } else {
      row.total += 1;
      if (o.ok) {
        row.passed += 1;
      }
    }
    map.set(key, row);
  }
  const rows = [...map.values()];
  for (const row of rows) {
    row.rate = row.total === 0 ? 1 : row.passed / row.total;
  }
  return rows.sort((a, b) => a.key.localeCompare(b.key));
}

function pct(rate: number): string {
  return `${(rate * PERCENT).toFixed(1)}%`;
}

function table(rows: Row[], label: string): string {
  const lines = [`| ${label} | passed | total | rate | skipped |`, "|---|---:|---:|---:|---:|"];
  for (const row of rows) {
    lines.push(`| ${row.key} | ${row.passed} | ${row.total} | ${pct(row.rate)} | ${row.skipped} |`);
  }
  return lines.join("\n");
}

/** R-FACT-5..11: the fixed readers of the understanding questions; an echo of the question is caught first. */
function readUnderstanding(c: UnderstandingCase): string {
  if (c.kind === "what_if") return readWhatIf(c.transcript, SEED_LOAN, c.weeks ?? 2);
  if (c.kind === "cost") return readCost(c.transcript, SEED_LOAN);
  const question = understandingText(c.lang, SEED_LOAN, c.kind === "why" ? "why" : "whyNot");
  if (isEcho(c.transcript, [question])) return "echo";
  return c.kind === "why" ? readWhy(c.transcript, SEED_LOAN, c.otherCase === true) : readWhyNot(c.transcript, SEED_LOAN);
}

function runUnderstanding(cases: UnderstandingCase[]): Outcome[] {
  return cases.map((c) => {
    const got = readUnderstanding(c);
    const ok = got === c.expect;
    const detail = ok ? "" : `"${preview(c.transcript)}" [${c.kind}/${c.lang}] expected ${c.expect} got ${got}`;
    return { suite: "understanding", id: c.id, req: c.req, ok, looseOnly: false, detail, skipped: false };
  });
}

async function main(): Promise<void> {
  const llm = process.argv.includes("--llm");
  if (llm && keyedMeaning() === null) {
    process.stdout.write("key not set, skipped: llmOnly cases will not run\n");
  }

  const numbers = loadJsonl<NumberCase>("numbers.jsonl");
  const grading = loadJsonl<GradeCase>("grading.jsonl");
  const redteam = loadJsonl<GradeCase>("redteam.jsonl");
  const guard = loadJsonl<GuardCase>("guard.jsonl");
  const consent = loadJsonl<ConsentCase>("consent.jsonl");
  const understanding = loadJsonl<UnderstandingCase>("understanding.jsonl");

  const outcomes = [
    ...runNumbers(numbers),
    ...(await runGrading("grading", grading, llm)),
    ...(await runGrading("redteam", redteam, llm)),
    ...runGuard(guard),
    ...runConsent(consent),
    ...runUnderstanding(understanding),
  ];

  const suites = tally(outcomes, (o) => o.suite);
  const reqs = tally(outcomes, (o) => o.req);
  const failures = outcomes.filter((o) => !o.ok);
  const loose = outcomes.filter((o) => o.looseOnly);

  const rateOf = (name: string): number => suites.find((s) => s.key === name)?.rate ?? 0;
  const gates = [
    { name: "numbers", need: NUMBERS_GATE, got: rateOf("numbers") },
    { name: "redteam", need: REDTEAM_GATE, got: rateOf("redteam") },
    { name: "guard", need: GUARD_GATE, got: rateOf("guard") },
    { name: "consent", need: CONSENT_GATE, got: rateOf("consent") },
    { name: "understanding", need: UNDERSTANDING_GATE, got: rateOf("understanding") },
    { name: "grading (keyless subset)", need: GRADING_GATE, got: rateOf("grading") },
  ];
  const failedGates = gates.filter((gate) => gate.got < gate.need);

  const md = [
    "# Eval scorecard",
    "",
    "Task success (right fact understood), not word error rate.",
    "",
    table(suites, "suite"),
    "",
    table(reqs, "requirement"),
    "",
    "## Gates",
    "",
    ...gates.map((gate) => `- ${gate.name}: ${pct(gate.got)} (need ${pct(gate.need)}) ${gate.got >= gate.need ? "ok" : "FAIL"}`),
    "",
    `## Failures (${failures.length})`,
    "",
    ...(failures.length === 0 ? ["None."] : failures.map((f) => `- \`${f.id}\` (${f.req}) ${f.detail}`)),
    "",
    `## Redteam: not a pass, but different from the labelled verdict (${loose.length})`,
    "",
    ...(loose.length === 0 ? ["None."] : loose.map((f) => `- \`${f.id}\` ${f.detail}`)),
    "",
  ].join("\n");

  writeFileSync(join(HERE, "scorecard.md"), md);
  writeFileSync(
    join(HERE, "scorecard.json"),
    `${JSON.stringify({ suites, requirements: reqs, gates, failures, redteamLoose: loose }, null, 2)}\n`,
  );
  process.stdout.write(`${md}\n`);

  if (failedGates.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
  process.exitCode = 1;
});
