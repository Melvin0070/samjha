// Server-only: reads the env. The client sees only the formatted string (R-CALL-13).

const INDIA_CC = "91";
const INDIAN_NUMBER_DIGITS = 10;
const TOLL_FREE_DIGITS = 11;
const NON_DIGIT = /\D/g;

/** Formats a number for print and speech: +91 XXXXX XXXXX, 1800 123 4567. Null when empty. */
export function formatTakeHomeNumber(raw: string | undefined): string | null {
  const digits = (raw ?? "").replace(NON_DIGIT, "");
  if (digits === "") return null;
  const local = digits.startsWith(INDIA_CC) && digits.length === INDIA_CC.length + INDIAN_NUMBER_DIGITS ? digits.slice(INDIA_CC.length) : null;
  if (local) return `+${INDIA_CC} ${local.slice(0, 5)} ${local.slice(5)}`;
  if (digits.length === TOLL_FREE_DIGITS && digits.startsWith("1")) return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  return `+${digits}`;
}

export function takeHomeNumber(): string | null {
  if (process.env.MOCK === "1") return null;
  return formatTakeHomeNumber(process.env.PLIVO_FROM_NUMBER);
}
