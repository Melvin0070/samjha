import { describe, expect, it } from "vitest";
import { SECOND_LOAN, SEED_LOAN } from "./loan";
import { parseNumbers } from "./numbers";
import { findSample, sampleAnswers } from "./samples";
import { gradeText } from "./fixtures";
import {
  answerFromRecord,
  askRecord,
  cannedReexplain,
  LINE_IDS,
  lineEnglish,
  lineText,
  lineTextFor,
  readbackText,
} from "./script";
import { FACT_ORDER, LANGS } from "./types";

const ASCII_DIGIT_RE = /\d/;
const DEVANAGARI_RE = /[ऀ-ॿ]/;
const LATIN_LETTER_RE = /[A-Za-z]/;

describe("R-VOICE-5 fixed lines", () => {
  it("R-VOICE-5: every line exists in Devanagari for hi, bho and mai with numbers as words", () => {
    for (const lang of LANGS) {
      for (const id of LINE_IDS) {
        const text = lineText(lang, id);
        expect(text, `${lang}/${id}`).toMatch(DEVANAGARI_RE);
        expect(text, `${lang}/${id}`).not.toMatch(ASCII_DIGIT_RE);
        expect(text, `${lang}/${id}`).not.toMatch(LATIN_LETTER_RE);
      }
    }
  });

  it("R-VOICE-5: every line has an English gloss", () => {
    for (const id of LINE_IDS) {
      expect(lineEnglish(id).length).toBeGreaterThan(0);
    }
  });

  it("R-VOICE-5: lines are built from the loan record", () => {
    const loan = { ...SEED_LOAN, instalment: 950 };
    expect(parseNumbers(lineTextFor("bho", "explain.instalment", loan))).toEqual([950]);
    expect(parseNumbers(lineText("bho", "explain.cash_in_hand"))).toEqual([40000, 38600, 800, 600]);
  });

  it("R-VOICE-2: the greeting says this checks Samjha's explaining, not her", () => {
    expect(lineText("bho", "greeting")).toContain("ई रउआ के जाँच ना ह, हमरा समझावे के जाँच ह");
  });

  it("R-VOICE-3: every ask line is an open question", () => {
    for (const lang of LANGS) {
      for (const f of FACT_ORDER) {
        expect(lineText(lang, `ask.${f}`)).toMatch(/\?$/);
      }
    }
  });

  it("R-VOICE-6: the all-passed line names the cooling-off period", () => {
    expect(lineText("bho", "all_passed")).toContain("तीन दिन");
  });

  it("R-VOICE-5: unknown line ids throw", () => {
    expect(() => lineText("hi", "nope")).toThrow(Error);
  });
});

describe("R-FAIL-1 canned re-explanations", () => {
  it("R-FAIL-1: attempts 1 and 2 differ and end by asking again", () => {
    for (const lang of LANGS) {
      for (const f of FACT_ORDER) {
        const first = cannedReexplain(f, lang, 1, [], SEED_LOAN);
        const second = cannedReexplain(f, lang, 2, [], SEED_LOAN);
        expect(first, `${lang}/${f}`).not.toBe(second);
        expect(first.endsWith(lineText(lang, `ask.${f}`))).toBe(true);
        expect(first).not.toMatch(ASCII_DIGIT_RE);
      }
    }
  });

  it("R-FAIL-1: the monthly framing for the instalment", () => {
    expect(cannedReexplain("instalment", "bho", 1, ["amount", "day"], SEED_LOAN)).toContain(
      "महीना में लगभग तीन हज़ार आठ सौ",
    );
  });

  it("R-GRADE-5: only the owed half is re-explained", () => {
    const text = cannedReexplain("instalment", "bho", 1, ["day"], SEED_LOAN);
    expect(text).toContain("मंगल");
    expect(parseNumbers(text)).toEqual([1]);
  });
});

describe("R-FAIL-3 read-back", () => {
  it("R-FAIL-3: reads her number back in words", () => {
    expect(readbackText("bho", 870)).toBe("रउआ कहनी आठ सौ सत्तर, सही बा?");
    expect(readbackText("mai", 870)).toContain("आठ सय सत्तरि");
  });
});

describe("R-FAIL-5 answers from the record", () => {
  it("R-FAIL-5: an extra charge is refused from the record", () => {
    const text = answerFromRecord("agent paanch sau extra maang raha hai, sahi hai?", SEED_LOAN, "bho");
    expect(text).toBe("ना। राउर किस्त आठ सौ सत्तर बा, देर भइला पर खाली पचास। ऊपर से कुछ जनि दीं।");
  });

  it("R-FAIL-5: a question about insurance gets the insurance line", () => {
    expect(answerFromRecord("बीमा का ह?", SEED_LOAN, "bho")).toBe(lineText("bho", "explain.insurance"));
  });

  it("R-FAIL-5: a question about refusing gets the cooling-off period", () => {
    expect(answerFromRecord("हम मना कर सकेनी?", SEED_LOAN, "bho")).toContain("तीन दिन");
  });

  it("R-FAIL-5: anything not in the record goes to the branch", () => {
    expect(answerFromRecord("ब्याज दर का बा?", SEED_LOAN, "bho")).toBe("ई बात ब्रांच से पूछीं।");
    expect(answerFromRecord("what is the interest rate?", SEED_LOAN, "hi")).toBe("यह बात ब्रांच से पूछिए।");
  });
});

describe("R-RUN-2 bundled sample answers", () => {
  const expected = { correct: "pass", wrong: "fail", coached: "void", unsure: "fail" } as const;

  for (const factId of FACT_ORDER) {
    for (const lang of LANGS) {
      for (const sample of sampleAnswers(factId, lang)) {
        it(`R-RUN-2: ${sample.id} grades as ${expected[sample.kind]}`, () => {
          expect(gradeText(factId, sample.text).verdict).toBe(expected[sample.kind]);
        });
      }
    }
  }

  it("R-RUN-2: findSample resolves ids", () => {
    expect(findSample("instalment.bho.correct")).toMatchObject({ factId: "instalment", lang: "bho", kind: "correct" });
    expect(findSample("nope")).toBeUndefined();
  });
});

describe("askRecord (Ask Samjha)", () => {
  it("R-ASK-2: a charge that is not in her record is refused, with what she does owe", () => {
    const a = askRecord("एजेंट पाँच सौ एक्स्ट्रा माँग रहा है, सही है?", SEED_LOAN, "hi");
    expect(a.topic).toBe("extra_charge");
    expect(a.text).toContain("आठ सौ सत्तर");
    expect(a.text).toContain("पचास");
    expect(a.textEn).toContain("Do not pay anything extra");
    expect(a.lineId).toBeNull();
  });

  it("R-ASK-2: any amount that is not one of her loan's figures is treated the same way", () => {
    expect(askRecord("हर हफ्ते 900 देना है क्या?", SEED_LOAN, "hi").topic).toBe("extra_charge");
    expect(askRecord("एट हंड्रेड नाइंटी देना पड़ेगा?", SEED_LOAN, "hi").topic).toBe("extra_charge");
  });

  it("R-ASK-1: one of her own figures is answered from the term it belongs to", () => {
    expect(askRecord("870 देना है, सही है?", SEED_LOAN, "hi").lineId).toBe("explain.instalment");
    expect(askRecord("पचास रुपये क्यों?", SEED_LOAN, "hi").lineId).toBe("explain.penalty");
  });

  it("R-ASK-1: a counting word in the question is not mistaken for a charge", () => {
    const a = askRecord("एक बात बताइए, बीमा क्या है?", SEED_LOAN, "hi");
    expect(a.topic).toBe("insurance");
    expect(a.lineId).toBe("explain.insurance");
  });

  it("R-ASK-3: what the record cannot answer goes to the branch", () => {
    const a = askRecord("मेरी बेटी की शादी कब होगी?", SEED_LOAN, "bho");
    expect(a.topic).toBe("unknown");
    expect(a.textEn).toBe("Please ask the branch about this.");
  });

  it("R-ASK-1: the answer is in the language of her check, for every language", () => {
    for (const lang of ["hi", "bho", "mai"] as const) {
      expect(askRecord("agent 500 extra maang raha hai", SEED_LOAN, lang).text).toBe(
        answerFromRecord("agent 500 extra maang raha hai", SEED_LOAN, lang),
      );
    }
  });
});

describe("askRecord on a second loan", () => {
  it("R-ASK-2: the first loan's instalment is a charge the second borrower does not owe", () => {
    const a = askRecord("एजेंट 870 माँग रहा है, सही है?", SECOND_LOAN, "hi");
    expect(a.topic).toBe("extra_charge");
    expect(a.text).toContain("पाँच सौ साठ");
    expect(a.text).toContain("तीस");
  });

  it("R-ASK-1: her own instalment is answered from her record", () => {
    expect(askRecord("560 देना है?", SECOND_LOAN, "hi").lineId).toBe("explain.instalment");
  });
});
