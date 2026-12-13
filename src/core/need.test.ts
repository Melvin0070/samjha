import { describe, expect, it } from "vitest";
import { SECOND_LOAN, SEED_LOAN } from "./loan";
import {
  AFFORD_WORDS, asksAmount, keepWords, NEED_LINES, needEnglish, needTags, needText, privateTarget,
  readAmountChoice, readNeedAmount, readSayBack, readStillWants, SEED_HOUSEHOLD, SEED_NEED, type StatedNeed,
} from "./need";
import { LANGS } from "./types";

const need = (patch: Partial<StatedNeed>): StatedNeed => ({ ...SEED_NEED, ...patch });

describe("her need, kept in her words (R-NEED-7)", () => {
  it("R-NEED-7: answers are kept as said, never graded", () => {
    expect(keepWords("  सिलाई   मशीन के लिए ")).toBe("सिलाई मशीन के लिए");
  });

  it("R-NEED-7: the amount is read by the parser and asked again when recognisers disagree", () => {
    expect(readNeedAmount(["तीस हज़ार"])).toBe(30000);
    expect(readNeedAmount(["तीस हज़ार", "30000 rupaye"])).toBe(30000);
    expect(readNeedAmount(["तीस हज़ार", "तेरह हज़ार"])).toBeNull();
    expect(readNeedAmount(["बीस या तीस हज़ार"])).toBeNull();
    expect(readNeedAmount(["पता नहीं"])).toBeNull();
  });

  it("R-NEED-7: repaying another loan and someone else using or repaying are tagged, nothing more", () => {
    expect(needTags(SEED_NEED)).toEqual([]);
    expect(needTags(need({ purpose: "पुराना लोन चुकाने के लिए" }))).toContain("repays_loan");
    expect(needTags(need({ purpose: "कर्जा उतारे खातिर" }))).toContain("repays_loan");
    expect(needTags(need({ user: "मेरे पति" }))).toContain("other_user");
    expect(needTags(need({ repayer: "बेटा भरेगा" }))).toContain("other_repayer");
    expect(needTags(need({ repayer: "मैं और मेरे पति" }))).not.toContain("other_repayer");
  });
});

describe("the amount at signing (R-NEED-7)", () => {
  it("R-NEED-7: asked only when the sanctioned amount is more than she needs", () => {
    expect(asksAmount(SEED_LOAN, SEED_NEED)).toBe(true);
    expect(asksAmount(SEED_LOAN, need({ amount: 40000 }))).toBe(false);
    expect(asksAmount(SEED_LOAN, need({ amount: null }))).toBe(false);
    expect(asksAmount(SEED_LOAN, null)).toBe(false);
  });

  it("R-NEED-7: her figure or words for less choose the lower amount", () => {
    expect(readAmountChoice("तीस हज़ार", SEED_LOAN, SEED_NEED)).toBe("lower");
    expect(readAmountChoice("कम वाला", SEED_LOAN, SEED_NEED)).toBe("lower");
    expect(readAmountChoice("चालीस हज़ार", SEED_LOAN, SEED_NEED)).toBe("sanctioned");
    expect(readAmountChoice("पूरा", SEED_LOAN, SEED_NEED)).toBe("sanctioned");
    expect(readAmountChoice("तीस या चालीस", SEED_LOAN, SEED_NEED)).toBe("unclear");
    expect(readAmountChoice("पचीस हज़ार", SEED_LOAN, SEED_NEED)).toBe("unclear");
    expect(readAmountChoice("", SEED_LOAN, SEED_NEED)).toBe("unclear");
  });

  for (const lang of LANGS) {
    it(`R-NEED-7: ${lang} says both figures from the loan, for any loan`, () => {
      for (const loan of [SEED_LOAN, SECOND_LOAN]) {
        const n = need({ amount: 20000 });
        const text = needText(lang, loan, "amountChoice", n);
        expect(text).not.toBe(needText(lang, loan === SEED_LOAN ? SECOND_LOAN : SEED_LOAN, "amountChoice", n));
        expect(needEnglish(loan, "amountChoice", n)).toContain(`₹${loan.principal}`);
        expect(needEnglish(loan, "amountChoice", n)).toContain("₹20000");
      }
    });
  }
});

describe("the private check (R-NEED-7)", () => {
  it("R-NEED-7: the household total and lender count are graded only on the lender's figure", () => {
    const total = privateTarget("household_total", SEED_HOUSEHOLD);
    expect(readSayBack("पंद्रह सौ बीस", total)).toBe("right");
    expect(readSayBack("1520 rupaye har hafte", total)).toBe("right");
    expect(readSayBack("आठ सौ सत्तर", total)).toBe("wrong");
    expect(readSayBack("आठ सौ सत्तर और पंद्रह सौ बीस", total)).toBe("wrong");
    expect(readSayBack("पता नहीं", total)).toBe("no_figure");
    expect(readSayBack("दो", privateTarget("lenders", SEED_HOUSEHOLD))).toBe("right");
  });

  it("R-NEED-7: only a plain yes means she still wants it", () => {
    expect(readStillWants("हाँ")).toBe("yes");
    expect(readStillWants("नहीं")).toBe("no");
    expect(readStillWants("पता नहीं")).toBe("unclear");
  });

  it("R-NEED-7: no line says whether she can afford the loan", () => {
    for (const lang of LANGS) {
      for (const line of NEED_LINES) {
        const text = needText(lang, SEED_LOAN, line, SEED_NEED, SEED_HOUSEHOLD);
        expect(text, `${lang} ${line}`).not.toMatch(AFFORD_WORDS);
        expect(text.trim(), `${lang} ${line}`).not.toBe("");
      }
    }
    for (const line of NEED_LINES) expect(needEnglish(SEED_LOAN, line, SEED_NEED, SEED_HOUSEHOLD)).not.toMatch(AFFORD_WORDS);
    expect("Can you afford this?").toMatch(AFFORD_WORDS);
    expect("यह लोन आपके लिए बहुत ज़्यादा है").toMatch(AFFORD_WORDS);
  });
});
