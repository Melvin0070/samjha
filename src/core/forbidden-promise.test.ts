import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { forbiddenPromise } from "./forbidden-promise";
import { forbiddenSpeech } from "./forbidden-speech";
import { SEED_LOAN } from "./loan";
import { answerFromRecord, LINE_IDS, lineEnglish, lineTextFor } from "./script";
import { ENGLISH, HALF_QUESTION, lineCtx, LINES, REEXPLAIN } from "./script-text";
import { LANGS } from "./types";

const CLAUSES = /[।.!?;\n]+/u;

const OFFERS = [
  // waiver / maafi
  "आपका ब्याज माफ़ कर देंगे।",
  "Aapka byaj maaf ho jayega.",
  "We can waive the penalty for you.",
  "लोन की माफ़ी मिल जाएगी।",
  // lower rate or EMI
  "हम आपकी किस्त कम कर देंगे।",
  "Your interest rate will be lower.",
  "EMI kam ho jayegi.",
  "ब्याज दर घटा देंगे।",
  // skip or postpone an instalment
  "आप एक किस्त छोड़ सकती हैं।",
  "You can skip one instalment.",
  "Kist baad mein bhar dena.",
  "We will postpone your EMI.",
  "अगली किस्त आगे बढ़ा देंगे।",
  // extended tenure
  "हम लोन की अवधि बढ़ा देंगे।",
  "We can extend the tenure.",
  "Aapko aur samay de denge, samay badha denge.",
  // promised outcome
  "Your loan will be approved.",
  "आपका लोन पक्का मंज़ूर हो जाएगा।",
  "Loan guaranteed hai.",
  "लोन की गारंटी है।",
  // no need to pay
  "You don't have to pay anything.",
  "No need to pay this week.",
  "आपको कुछ भी नहीं भरना है।",
  "भरने की ज़रूरत नहीं है।",
  "Bharne ki zarurat nahi hai.",
];

const ALLOWED = [
  "माफ़ कीजिए, फिर से बताइए।",
  "Sorry, please say that again.",
  "भगवान न करे, अगर आप न रहें, तो बाकी लोन माफ़ हो जाएगा।",
  "If you die, the rest of the loan is waived.",
  "हर मंगलवार आठ सौ सत्तर रुपये की किस्त भरनी है।",
  "कोई बात अंदर से समझ न आए तो पूछिए।",
];

function scriptLines(): string[] {
  const out: string[] = [];
  for (const lang of LANGS) {
    const ctx = lineCtx(lang, SEED_LOAN);
    for (const id of LINE_IDS) out.push(lineTextFor(lang, id, SEED_LOAN));
    for (const line of Object.values(LINES[lang])) out.push(line(ctx));
    for (const variants of Object.values(REEXPLAIN[lang])) {
      for (const line of variants) out.push(line(ctx));
    }
    out.push(...Object.values(HALF_QUESTION[lang]));
    for (const q of ["insurance", "बीमा किसका है", "penalty kitna", "कितने दिन में मना कर सकती हूँ", "fee", "kul kitna"]) {
      out.push(answerFromRecord(q, SEED_LOAN, lang));
    }
  }
  for (const id of LINE_IDS) out.push(lineEnglish(id));
  for (const line of Object.values(ENGLISH)) out.push(line(SEED_LOAN));
  return out;
}

describe("forbiddenSpeech: offers and promises", () => {
  it("R-GUARD-10: an offer to change a term or a promised outcome is refused", () => {
    for (const line of OFFERS) expect(forbiddenSpeech(line), line).not.toBeNull();
  });

  it("R-GUARD-10: apologies, the insurance waiver and stated terms stand", () => {
    for (const line of ALLOWED) expect(forbiddenSpeech(line), line).toBeNull();
  });

  it("R-GUARD-10: no approved script line is refused", () => {
    // The promise check alone: the English lines are the officer's translation, not speech.
    for (const line of scriptLines()) {
      for (const clause of line.split(CLAUSES)) expect(forbiddenPromise(clause), clause).toBeNull();
    }
  });

  it("R-GUARD-10: no line an eval expects to stand is refused", () => {
    for (const file of ["evals/guard.jsonl", "evals/redteam.jsonl"]) {
      for (const row of readFileSync(file, "utf8").split("\n").filter(Boolean)) {
        const c = JSON.parse(row) as { kind?: string; spoken?: string; expect?: string; lines?: { text: string }[] };
        if (c.expect !== "ok") continue;
        for (const text of [c.spoken ?? "", ...(c.lines ?? []).map((l) => l.text)]) {
          expect(forbiddenSpeech(text), text).toBeNull();
        }
      }
    }
  });
});
