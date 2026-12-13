import type { CheckResult } from "./grader-checks";
import { numberToWords, parseNumbers } from "./numbers";
import {
  type Clause,
  type ClauseFactId,
  FACT_ORDER,
  type FactId,
  type Lang,
  type Loan,
  MAX_CHECK_FACTS,
  type Weekday,
} from "./types";

/**
 * P-FACT-1, P-FACT-2: a check is built from the loan's data alone. The six-fact
 * floor comes first, then the clauses the loan carries. Nothing here, or in any
 * check logic, may name a kind of loan; a loan differs only by its data.
 */

const CLAUSE_IDS: ReadonlySet<FactId> = new Set<ClauseFactId>(["can_lose", "others_owe", "can_change"]);

export function isClauseFact(factId: FactId): factId is ClauseFactId {
  return CLAUSE_IDS.has(factId);
}

/** The facts this loan's check asks, in order. */
export function checkFacts(loan: Loan): FactId[] {
  const facts = [...FACT_ORDER, ...(loan.clauses ?? []).map((c) => c.factId)];
  if (facts.length > MAX_CHECK_FACTS) {
    throw new Error(`Loan ${loan.id} asks ${facts.length} facts; the most is ${MAX_CHECK_FACTS}`);
  }
  return facts;
}

export function clauseOf(loan: Loan, factId: FactId): Clause | undefined {
  return loan.clauses?.find((c) => c.factId === factId);
}

const CLAUSE_LINE_RE = /^(explain|ask)\.(.+)$/;

/** The clause line for `explain.<id>` or `ask.<id>`, when the loan carries that clause. */
function clauseLine(lineId: string, loan: Loan): { clause: Clause; part: "explain" | "ask" } | null {
  const m = CLAUSE_LINE_RE.exec(lineId);
  const clause = m?.[2] ? clauseOf(loan, m[2] as FactId) : undefined;
  return clause && m ? { clause, part: m[1] as "explain" | "ask" } : null;
}

export function clauseLineText(lang: Lang, lineId: string, loan: Loan): string | null {
  const hit = clauseLine(lineId, loan);
  return hit ? hit.clause[hit.part][lang] : null;
}

export function clauseLineEnglish(lineId: string, loan: Loan): string | null {
  const hit = clauseLine(lineId, loan);
  if (!hit) return null;
  return hit.part === "explain" ? hit.clause.explainEn : hit.clause.askEn;
}

function wordsIn(text: string, words: readonly string[]): boolean {
  const lower = text.toLowerCase();
  return words.some((w) => lower.includes(w.toLowerCase()));
}

/** A clause concept is shown when her answer holds one of its words. */
export function analyseClause(content: string, loan: Loan, factId: FactId, concept: string): CheckResult {
  const words = clauseOf(loan, factId)?.concepts[concept] ?? [];
  return { found: wordsIn(content, words), contradicted: false, rejected: null };
}

/** R-ASK-1: a question about a clause is answered from that clause's own line. */
export function clauseAnswer(question: string, loan: Loan, lang: Lang): { text: string; textEn: string } | null {
  for (const clause of loan.clauses ?? []) {
    if (Object.values(clause.concepts).some((words) => wordsIn(question, words))) {
      return { text: clause.explain[lang], textEn: clause.explainEn };
    }
  }
  return null;
}

// Cadence. A monthly loan reuses every weekly line and the weekly grader: Samjha's
// lines have their week words turned to month words, and her answer has month
// and week words swapped before grading, so "हर हफ्ते" is still a wrong rate.

export function isMonthly(loan: Loan): boolean {
  return loan.cadence === "month";
}

const TO_MONTH: readonly [RegExp, string][] = [
  [/हफ्तों|हफ़्तों/gu, "महीनों"],
  [/हफ्ते|हफ़्ते/gu, "महीने"],
  [/हफ्ता|हफ़्ता/gu, "महीना"],
  [/\bweekly\b/gu, "monthly"],
  [/\bweeks\b/gu, "months"],
  [/\bweek\b/gu, "month"],
];

/** Samjha's line in the loan's own cadence. */
export function inCadence(text: string, loan: Loan): string {
  if (!isMonthly(loan)) return text;
  let out = text;
  for (const [re, to] of TO_MONTH) out = out.replace(re, to);
  return out;
}

const SWAP_RE = /हफ्त|हफ़्त|हप्त|सप्ताह|hafta|hafte|weekly|weeks?|महीन|महिन|mahina|mahine|monthly|months?/giu;
const SWAP: Record<string, string> = {
  हफ्त: "महीन", "हफ़्त": "महीन", हप्त: "महीन", सप्ताह: "महीने", hafta: "mahina", hafte: "mahine",
  weekly: "monthly", week: "month", weeks: "months",
  महीन: "हफ्त", महिन: "हफ्त", mahina: "hafta", mahine: "hafte", monthly: "weekly", month: "week", months: "weeks",
};

const DATE_RE = /(\S+)\s*(?:तारीख|तारिख|तारीक|tarikh|tareekh|date)/giu;
const ANY_OTHER_DAY: Record<Weekday, Weekday> = { mon: "tue", tue: "wed", wed: "thu", thu: "fri", fri: "sat", sat: "sun", sun: "mon" };
const HINDI_DAYS: Record<Weekday, string> = {
  mon: "सोमवार", tue: "मंगलवार", wed: "बुधवार", thu: "गुरुवार", fri: "शुक्रवार", sat: "शनिवार", sun: "रविवार",
};

/**
 * Her answer as the weekly grader reads it. Week and month words swap, and a
 * date of the month becomes the loan's weekday when it is the due date, or
 * another weekday when it is not, so the day half is graded the same way.
 */
export function asWeekly(content: string, loan: Loan): string {
  if (!isMonthly(loan)) return content;
  const swapped = content.replace(SWAP_RE, (m) => SWAP[m.toLowerCase()] ?? SWAP[m] ?? m);
  return swapped.replace(DATE_RE, (_m, n: string) => {
    const date = parseNumbers(n)[0];
    const day = date === loan.instalmentDate ? loan.instalmentDay : ANY_OTHER_DAY[loan.instalmentDay];
    return HINDI_DAYS[day];
  });
}

const DATE_WORD: Record<Lang, string> = { hi: "तारीख", bho: "तारीख", mai: "तारीख" };

/** The due day in Samjha's lines: a weekday, or the date of the month. */
export function dueDayWord(lang: Lang, loan: Loan, weekday: string): string {
  if (!isMonthly(loan) || loan.instalmentDate === undefined) return weekday;
  return `${numberToWords(loan.instalmentDate, lang)} ${DATE_WORD[lang]}`;
}

export function dueDayEnglish(loan: Loan, weekday: string): string {
  if (!isMonthly(loan) || loan.instalmentDate === undefined) return weekday;
  return `date ${loan.instalmentDate} of the month`;
}
