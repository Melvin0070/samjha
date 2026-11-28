import { describe, expect, it } from "vitest";
import { LEXICON_COLLISIONS, numberToWords, parseNumbers } from "./numbers";
import { DEVANAGARI_UNITS } from "./numbers-lexicon";
import { LANGS } from "./types";

const CASES: [string, number[]][] = [
  // Acceptance test 1 forms
  ["आठ सौ सत्तर", [870]],
  ["eight seventy", [870]],
  ["870", [870]],
  ["आठ सौ", [800]],
  // Devanagari words, Hindi / Bhojpuri / Maithili
  ["आठ सौ सत्तर, मंगल के", [870]],
  ["आठ सय सत्तरि, मंगल दिन", [870]],
  ["आठ सै सत्तर", [870]],
  ["अड़तीस हज़ार छह सौ", [38600]],
  ["अड़तीस हजार छः सौ", [38600]],
  ["अड़तीस हजार छव सौ", [38600]],
  ["अडतीस हजार छौ सौ", [38600]],
  ["अरतीस हजार छह सय", [38600]],
  ["पैंतालीस हज़ार दो सौ चालीस", [45240]],
  ["पैंतालीस हजार दू सौ चालीस", [45240]],
  ["पैतालीस हजार दुई सय चालीस", [45240]],
  ["बावन हफ्ता", [52]],
  ["बाउन हफ्ता", [52]],
  ["पचास रुपया", [50]],
  ["चालीस हज़ार", [40000]],
  ["तीन दिन", [3]],
  ["सत्तर", [70]],
  ["सत्तरि", [70]],
  ["छह", [6]],
  ["छः", [6]],
  ["छव", [6]],
  ["पाँच सौ", [500]],
  ["पांच सौ", [500]],
  ["निन्यानवे", [99]],
  ["उन्नीस", [19]],
  ["एगारह", [11]],
  ["पन्द्रह", [15]],
  ["पंद्रह", [15]],
  ["चौंसठ", [64]],
  ["चौसठ", [64]],
  ["एक लाख", [100000]],
  ["दो लाख पचास हज़ार", [250000]],
  // Latin transliteration
  ["aath sau sattar", [870]],
  ["aath sau sattari", [870]],
  ["aath say sattari", [870]],
  ["aath sau satar", [870]],
  ["adtees hazaar chhav sau", [38600]],
  ["artis hajaar chhe sau", [38600]],
  ["adtis hajar chhah sau", [38600]],
  ["paintalees hazaar do sau chalees", [45240]],
  ["baawan hafta", [52]],
  ["bavan", [52]],
  ["bawan hafte", [52]],
  ["pachaas rupaye", [50]],
  ["pachas", [50]],
  ["chaalis hazaar", [40000]],
  ["teen din", [3]],
  // Multipliers, fractions
  ["साढ़े आठ सौ", [850]],
  ["साढे तीन हजार", [3500]],
  ["saadhe aath sau", [850]],
  ["डेढ़ सौ", [150]],
  ["डेढ हजार", [1500]],
  ["dedh hazaar", [1500]],
  ["ढाई सौ", [250]],
  ["dhai hazaar", [2500]],
  ["सवा सौ", [125]],
  ["sawa do lakh", [225000]],
  ["पौने नौ सौ", [875]],
  ["paune nau sau", [875]],
  ["sau rupaya", [100]],
  ["हज़ार", [1000]],
  // Digits in both scripts, formatting
  ["८७०", [870]],
  ["३८,६००", [38600]],
  ["38,600", [38600]],
  ["45,240", [45240]],
  ["1,00,000", [100000]],
  ["₹870", [870]],
  ["₹ 38,600", [38600]],
  ["870/-", [870]],
  ["Rs. 870", [870]],
  ["870रुपया", [870]],
  ["52 हफ्ते", [52]],
  ["1.5 lakh", [150000]],
  // English words and shorthand
  ["eight hundred seventy", [870]],
  ["eight hundred and seventy", [870]],
  ["forty five thousand two hundred forty", [45240]],
  ["forty-five thousand two hundred forty", [45240]],
  ["thirty eight thousand six hundred", [38600]],
  ["thirty eight six hundred", [38600]],
  ["fifty two weeks", [52]],
  ["fifty", [50]],
  ["twelve fifty", [1250]],
  ["seventy eight hundred", [7800]],
  ["one lakh", [100000]],
  // Mixed script / code-mix
  ["38 हज़ार 600", [38600]],
  ["38 hazaar 600", [38600]],
  ["aath sau 70", [870]],
  ["आठ सौ 70", [870]],
  ["45 हज़ार 240", [45240]],
  ["हर हफ्ता eight seventy, मंगल को", [870]],
  ["आठ सत्तर", [870]],
  // Several numbers, order preserved
  ["चालीस हज़ार का लोन, हाथ में अड़तीस हज़ार छह सौ", [40000, 38600]],
  ["870 ya 800", [870, 800]],
  ["आठ सौ सत्तर या आठ सौ", [870, 800]],
  ["आठ सौ सत्तर… आठ सौ सत्तर", [870, 870]],
  ["आठ सौ सत्तर आठ सौ सत्तर", [870, 870]],
  ["चालीस हज़ार अड़तीस हज़ार", [40000, 38000]],
  ["पचास पचास", [50, 50]],
  ["दो तीन", [2, 3]],
  ["870 और 52 हफ्ता", [870, 52]],
  ["870 800", [870, 800]],
  // Words that only look like numbers
  ["bol do", []],
  ["पास कर दो", []],
  ["दे दो", []],
  ["दो सौ", [200]],
  ["do sau", [200]],
  ["I say yes", []],
  ["पता नहीं", []],
  ["", []],
  ["हाँ", []],
  // ASR and typing quirks
  ["आठ सो सत्तर", [870]],
  ["सो जाओ", []],
  ["छ: सौ", [600]],
  ["８７０", [870]],
];

describe("R-GRADE-1 parseNumbers", () => {
  it.each(CASES)("R-GRADE-1: %s → %j", (text, expected) => {
    expect(parseNumbers(text)).toEqual(expected);
  });

  it("R-GRADE-1: has no conflicting spellings in the lexicon", () => {
    expect(LEXICON_COLLISIONS).toEqual([]);
  });

  it("R-GRADE-1: reads every canonical Devanagari word 0–99", () => {
    for (const [value, words] of DEVANAGARI_UNITS.entries()) {
      expect(parseNumbers(words[0] ?? "")).toEqual([value]);
    }
  });
});

describe("R-VOICE-5 numberToWords", () => {
  it.each([
    [870, "hi", "आठ सौ सत्तर"],
    [870, "bho", "आठ सौ सत्तर"],
    [870, "mai", "आठ सय सत्तरि"],
    [38600, "hi", "अड़तीस हज़ार छह सौ"],
    [38600, "bho", "अड़तीस हज़ार छव सौ"],
    [45240, "bho", "पैंतालीस हज़ार दू सौ चालीस"],
    [52, "hi", "बावन"],
    [0, "hi", "शून्य"],
    [100000, "hi", "एक लाख"],
  ] as const)("R-VOICE-5: %d in %s → %s", (n, lang, words) => {
    expect(numberToWords(n, lang)).toBe(words);
  });

  it("R-VOICE-5: round-trips through the parser for every language", () => {
    const values = [3, 50, 52, 600, 800, 870, 1400, 3800, 5240, 38600, 40000, 45240, 125000];
    for (const lang of LANGS) {
      for (const v of values) {
        expect(parseNumbers(numberToWords(v, lang))).toEqual([v]);
      }
    }
  });

  it("R-VOICE-5: rejects negative numbers", () => {
    expect(() => numberToWords(-1, "hi")).toThrow(Error);
  });
});
