import { createHmac } from "node:crypto";
import type { Loan } from "@/core/types";
import { SEED_LOAN } from "@/core/loan";
import { STORE_PREFIX, type Store } from "@/app/api/_lib/store";

const SHOWN_DIGITS = 2;
const NON_DIGIT = /\D/g;

/** The only form a caller's number may take in a log, a URL, the record or the store's values (R-TEL-20). */
export function maskNumber(raw: string): string {
  const digits = raw.replace(NON_DIGIT, "");
  if (digits.length <= SHOWN_DIGITS) {
    return "*".repeat(digits.length);
  }
  return "*".repeat(digits.length - SHOWN_DIGITS) + digits.slice(-SHOWN_DIGITS);
}

/**
 * Store key for a number, keyed with the server secret so the few billion mobile numbers
 * cannot be hashed and matched by anyone who lists keys. Last 10 digits so +91 and 0 prefixes agree.
 */
export function callerKey(raw: string, secret: string): string {
  const digits = raw.replace(NON_DIGIT, "").slice(-10);
  return `${STORE_PREFIX.call}caller:${createHmac("sha256", secret).update(digits).digest("hex")}`;
}

/** Links a number to a loan, the way a lender's records would. */
export async function linkCaller(store: Store, raw: string, loan: Loan, secret: string): Promise<void> {
  await store.set(callerKey(raw, secret), JSON.stringify(loan));
}

export interface CallerLookup {
  loan: Loan;
  /** True when the number is on no loan: she gets a demonstration on the seed loan and is told so. */
  demo: boolean;
  masked: string;
}

/** Preloads the loan before the first line, so the call never asks who she is (R-TEL-20). */
export async function lookupCaller(store: Store, raw: string, secret: string): Promise<CallerLookup> {
  const masked = maskNumber(raw);
  const stored = await store.get(callerKey(raw, secret));
  if (stored === null) {
    return { loan: SEED_LOAN, demo: true, masked };
  }
  return { loan: JSON.parse(stored) as Loan, demo: false, masked };
}
