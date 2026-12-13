// Rings the team's one test phone and connects it to the media worker.
// Run: npm run tel:call -- hi     (needs TEL_PUBLIC_URL and a running worker)
// It rings only CALL_TEST_TO, whose owner asked for it, and prints the number masked.

import { LANGS, type Lang } from "@/core/types";
import { callRequest, maskNumber } from "@/telephony/outbound";

const env = process.env;
const need = (name: string): string => {
  const value = env[name]?.trim() ?? "";
  if (value === "") {
    throw new Error(`${name} is not set`);
  }
  return value;
};
const e164 = (number: string): string => {
  const digits = number.replace(/\D/g, "");
  return `+${digits.length === 10 ? `91${digits}` : digits}`;
};

async function main(): Promise<void> {
  const arg = process.argv[2];
  const lang: Lang = LANGS.includes(arg as Lang) ? (arg as Lang) : "hi";
  const publicUrl = need("TEL_PUBLIC_URL").replace(/\/$/, "");
  const to = e164(need("CALL_TEST_TO"));
  const request = callRequest({
    authId: need("PLIVO_AUTH_ID"),
    authToken: need("PLIVO_AUTH_TOKEN"),
    from: e164(need("PLIVO_FROM_NUMBER")),
    to,
    answerUrl: `${publicUrl}/tel/answer/${lang}`,
    hangupUrl: `${publicUrl}/tel/hangup`,
  });
  const response = await fetch(request.url, request.init);
  const body = (await response.json().catch(() => ({}))) as { message?: string; error?: string };
  process.stdout.write(`${response.status} ${body.message ?? body.error ?? ""} (ringing ${maskNumber(to)}, ${lang})\n`);
  if (!response.ok) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
