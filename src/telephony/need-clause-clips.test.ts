import { expect, it } from "vitest";
import { BANK_LOAN, GOLD_LOAN, SEED_LOAN } from "@/core/loan";
import { NEED_LINES, needText, PRIVATE_LINES, SEED_HOUSEHOLD, SEED_NEED } from "@/core/need";
import { LANGS } from "@/core/types";
import { signingClip } from "./clips";

it.each(LANGS)("R-TEL-33: the fixed %s need and clause prompts have phone clips, without public household figures", (lang) => {
  for (const line of NEED_LINES) {
    const text = needText(lang, SEED_LOAN, line, SEED_NEED, SEED_HOUSEHOLD);
    const clip = signingClip(lang, text);
    if (PRIVATE_LINES.includes(line)) expect(clip, line).toBeNull();
    else expect(clip?.length ?? 0, line).toBeGreaterThan(0);
  }
  for (const loan of [GOLD_LOAN, BANK_LOAN]) {
    for (const clause of loan.clauses ?? []) {
      expect(signingClip(lang, clause.explain[lang])?.length ?? 0, `${clause.factId} explanation`).toBeGreaterThan(0);
      expect(signingClip(lang, clause.ask[lang])?.length ?? 0, `${clause.factId} question`).toBeGreaterThan(0);
    }
  }
});
