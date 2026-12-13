import { createHash } from "node:crypto";
import { LOANS } from "@/core/loan";
import type { Clause, ClauseFactId, Loan } from "@/core/types";
import { draftKey } from "./record-review";
import { getStore, STORE_PREFIX } from "./store";

/** One compliance approval of one clause's exact wording (R-LOAD-16). */
export interface ClauseApproval {
  loanId: string;
  factId: ClauseFactId;
  version: number;
  approvedBy: string;
  /** SHA-256 of the clause's lines; any change to the wording voids the approval. */
  lineHash: string;
}

// Illustrative approvals for the demo loans. The wording still awaits native-speaker
// review (T2); a new wording needs a new version with its new hash.
export const CLAUSE_APPROVALS: readonly ClauseApproval[] = [
  { loanId: "loan-meena-003", factId: "can_lose", version: 1, approvedBy: "Meera Das", lineHash: "4942cfba117cb5ca80f98fcd85fdeb19cafed9c37d02e6db8bcb95061f00a636" },
  { loanId: "loan-kavita-004", factId: "can_change", version: 1, approvedBy: "Meera Das", lineHash: "d2ba41d2da30e7f5415d1f8cb2ea5586e187f8bf59a2efcd1791e3db78c9cd84" },
  { loanId: "loan-kavita-004", factId: "others_owe", version: 1, approvedBy: "Meera Das", lineHash: "9c7bce84078e503feab76deba3fd7eb8ba735aae895427dcec9d488599a40f0e" },
];

// Illustrative, masked payout accounts. Never a full account number.
export const PAYOUT_ACCOUNTS: Readonly<Record<string, string>> = {
  "loan-sunita-001": "XXXX-XX-0417",
  "loan-rekha-002": "XXXX-XX-2290",
  "loan-meena-003": "XXXX-XX-5531",
  "loan-kavita-004": "XXXX-XX-8806",
};

export function clauseHash(clause: Clause): string {
  const { explain, ask, explainEn, askEn, concepts } = clause;
  return createHash("sha256").update(JSON.stringify({ explain, ask, explainEn, askEn, concepts })).digest("hex");
}

export function approvalOf(loanId: string, clause: Clause): ClauseApproval | undefined {
  const hash = clauseHash(clause);
  return CLAUSE_APPROVALS.find((a) => a.loanId === loanId && a.factId === clause.factId && a.lineHash === hash);
}

/** Clauses the loan carries that compliance has not approved in this exact wording. */
export function heldClauses(loan: Loan): ClauseFactId[] {
  return (loan.clauses ?? []).filter((c) => !approvalOf(loan.id, c)).map((c) => c.factId);
}

/** The loan as a check may run it: approved clauses only, payout account bound (R-LOAD-16, R-LOAD-17). */
export function boundLoan(loan: Loan): Loan {
  const held = new Set(heldClauses(loan));
  const clauses = loan.clauses?.filter((c) => !held.has(c.factId));
  const payoutAccount = PAYOUT_ACCOUNTS[loan.id];
  return {
    ...loan,
    ...(clauses ? { clauses } : {}),
    ...(payoutAccount ? { payoutAccount } : {}),
  };
}

export const payoutKey = (loanId: string) => `${STORE_PREFIX.record}payout:${loanId}`;

/** The lender's payout account now: a stored change wins over the book. */
export async function currentPayout(loanId: string): Promise<string | undefined> {
  return (await getStore().get(payoutKey(loanId))) ?? PAYOUT_ACCOUNTS[loanId];
}

const TERM_FIELDS = [
  "principal", "fee", "insurancePremium", "cashInHand", "instalment", "instalmentDay",
  "weeks", "totalRepayment", "latePenaltyPerWeek", "coolingOffDays",
] as const satisfies readonly (keyof Loan)[];

/** Figures that differ between the signed terms and the lender's (R-LOAD-18). */
export function changedTerms(signed: Loan, lender: Pick<Loan, (typeof TERM_FIELDS)[number]>): string[] {
  return TERM_FIELDS.filter((field) => signed[field] !== lender[field]);
}

/** The lender's loan as booked, for comparison at release. */
export function bookedLoan(loanId: string): Loan | undefined {
  return Object.hasOwn(LOANS, loanId) ? LOANS[loanId] : undefined;
}

const REVISION_SUFFIX = /-r\d+$/u;
const DOCUMENT_ID = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/u;

/**
 * Why the lender's side forbids release, or null (R-LOAD-16..18). `payoutAccount`
 * and `documentId` come from the release request and are untrusted.
 */
export async function lenderProblem(
  signed: Loan, insuranceRemoved: boolean, payoutAccount: unknown, documentId: unknown,
): Promise<string | null> {
  const bookId = signed.id.replace(REVISION_SUFFIX, "");
  const booked = bookedLoan(bookId);
  if (!booked) return "loan is not on the lender's book";
  const held = heldClauses(booked);
  if (held.length > 0) return `clause awaiting compliance approval: ${held.join(", ")}`;
  if (!signed.payoutAccount) return "no payout account was bound at signing";
  if (payoutAccount !== undefined && payoutAccount !== signed.payoutAccount) {
    return "payout account differs from the one bound at signing";
  }
  if (await currentPayout(bookId) !== signed.payoutAccount) {
    return "payout account changed after the check started";
  }
  let lender: Pick<Loan, (typeof TERM_FIELDS)[number]> = booked;
  if (documentId !== undefined) {
    if (typeof documentId !== "string" || !DOCUMENT_ID.test(documentId)) return "document id is not valid";
    const raw = await getStore().get(`${draftKey(documentId)}:reviewed`);
    if (!raw) return "document has no confirmed review";
    lender = (JSON.parse(raw) as { figures: Loan }).figures;
  }
  // A branch revision that removed insurance (R-TEL-23) is the only agreed change to the lender's terms.
  if (insuranceRemoved) lender = { ...lender, insurancePremium: 0, cashInHand: lender.principal - lender.fee };
  const changed = changedTerms(signed, lender);
  return changed.length > 0 ? `loan terms differ at release: ${changed.join(", ")}` : null;
}
