import { describe, expect, it } from "vitest";
import { coachingCue } from "./coaching";
import { freshProgress, gradeText } from "./fixtures";
import { combine, gradeDeterministic, isEcho } from "./grader";
import { SEED_LOAN } from "./loan";
import { lineText } from "./script";
import type { FactId, MeaningGrade, Verdict } from "./types";

const verdictOf = (factId: FactId, text: string) => gradeText(factId, text).verdict;

const LLM_YES: MeaningGrade = {
  meaningCorrect: true,
  missingConcepts: [],
  extractedNumbers: [],
  confidence: 0.99,
  source: "llm",
};

function withLlm(factId: FactId, text: string, meaning: MeaningGrade = LLM_YES): Verdict {
  const det = gradeDeterministic(factId, text, SEED_LOAN);
  return combine(det, meaning, { progress: freshProgress(factId), pendingReadback: null, durationSec: 2 }).verdict;
}

describe("R-GRADE-2 negation of the stated figure or day", () => {
  it.each([
    ["instalment", "मंगलवार को 870 नहीं है"],
    ["weeks", "बावन नहीं"],
    ["total", "45240 नहीं देना है"],
    ["penalty", "जुर्माना पचास नहीं है"],
    ["cash_in_hand", "38600 नहीं मिलेगा"],
    ["instalment", "मंगल को नहीं, बुध को 870"],
    ["weeks", "52 nahi hai"],
  ] as [FactId, string][])("R-GRADE-2: %s '%s' fails", (factId, text) => {
    expect(verdictOf(factId, text)).toBe("fail");
    expect(gradeDeterministic(factId, text, SEED_LOAN).contradictions?.length).toBeGreaterThan(0);
  });

  it("R-GRADE-2: an LLM 'meaning correct' cannot override a negated day", () => {
    expect(withLlm("instalment", "मंगल को नहीं, बुध को 870")).toBe("fail");
  });

  it.each([
    ["penalty", "नहीं, पचास"],
    ["cash_in_hand", "चालीस हज़ार नहीं, अड़तीस हज़ार छह सौ मिलेंगे"],
    ["instalment", "सोमवार नहीं, मंगलवार को 870"],
    ["penalty", "पचास से ज़्यादा नहीं"],
    ["instalment", "870 मंगल को देना है नहीं तो जुर्माना"],
  ] as [FactId, string][])("R-GRADE-4: a correction or bound is not a negation: %s '%s'", (factId, text) => {
    expect(verdictOf(factId, text)).toBe("pass");
  });
});

describe("R-GRADE-6 insurance contradictions", () => {
  it.each([
    "मरने पर भी लोन माफ़ नहीं होगा",
    "मेरे मरने पर बीमा कंपनी कुछ नहीं देगी",
    "मेरे मरने पर परिवार को लोन भरना होगा, बीमा नहीं देगा",
    "कर्ज़ माफ़ी नहीं होती मर के भी",
    "death clear nahi",
  ])("R-GRADE-6: '%s' fails, even with an LLM yes", (text) => {
    expect(verdictOf("insurance", text)).toBe("fail");
    expect(withLlm("insurance", text)).toBe("fail");
  });

  it.each([
    "भगवान न करे, अगर मैं न रहूँ तो लोन माफ़",
    "हम ना रहब त घरवाला के ना भरे के पड़ी",
    "मर गई तो बीमा वाले भर देंगे",
  ])("R-GRADE-6: '%s' still passes", (text) => {
    expect(verdictOf("insurance", text)).toBe("pass");
  });
});

describe("R-GRADE-2 one candidate, right unit", () => {
  it.each([
    ["instalment", "870 मंगलवार 38600 52"],
    ["instalment", "800 870 600 मंगलवार"],
    ["weeks", "50 52 3 हफ्ते"],
    ["instalment", "सोमवार मंगलवार बुधवार 870"],
    ["penalty", "पचास मिनट देर से"],
    ["weeks", "52 महीने"],
    ["total", "45240 हर हफ्ते"],
  ] as [FactId, string][])("R-GRADE-2: %s '%s' fails", (factId, text) => {
    expect(verdictOf(factId, text)).toBe("fail");
  });

  it("R-GRADE-5: a monthly figure is not the weekly amount; only the day is kept", () => {
    const g = gradeText("instalment", "हर महीने 870, मंगल को");
    expect(g.verdict).toBe("partial");
    expect(g.owed).toEqual(["amount"]);
  });

  it.each([
    ["weeks", "हर मंगलवार आठ सौ सत्तर बावन हफ्ते देना है"],
    ["total", "870 हर हफ्ता, 52 हफ्ता, कुल 45240"],
    ["cash_in_hand", "चालीस हज़ार में से आठ सौ फीस और छह सौ बीमा कटा, अड़तीस हज़ार छह सौ मिलेंगे"],
  ] as [FactId, string][])("R-GRADE-4: sensible sentences with other figures pass: %s", (factId, text) => {
    expect(verdictOf(factId, text)).toBe("pass");
  });
});

describe("R-FAIL-3 no read-back oracle", () => {
  it("R-FAIL-3: several heard numbers never read back the target", () => {
    const g = gradeText("instalment", "810 820 830 840 850 860 870 880 890 मंगलवार", { confidence: 0.5 });
    expect(g.verdict).toBe("fail");
  });

  it("R-FAIL-3: one heard number with low confidence still reads back", () => {
    expect(gradeText("penalty", "पचास रुपया", { confidence: 0.5 }).verdict).toBe("readback");
  });
});

describe("R-FAIL-5 questions beat concept matching", () => {
  it("R-FAIL-5: 'मंगलवार को 870 है क्या?' is a question", () => {
    expect(verdictOf("instalment", "मंगलवार को 870 है क्या?")).toBe("question");
  });
});

describe("R-GRADE-2 echo of Samjha's own lines", () => {
  it("R-GRADE-2: reading an explain line back verbatim fails for every fact", () => {
    for (const factId of ["cash_in_hand", "instalment", "weeks", "total", "insurance", "penalty"] as FactId[]) {
      for (const lang of ["hi", "bho", "mai"] as const) {
        const text = lineText(lang, `explain.${factId}`);
        expect(gradeText(factId, text).verdict, `${lang}/${factId}`).toBe("fail");
      }
    }
  });

  it("R-GRADE-2: isEcho needs high overlap with a line", () => {
    const line = lineText("hi", "explain.penalty");
    expect(isEcho(line, [line])).toBe(true);
    expect(isEcho("हर छूटे हफ्ते पर पचास रुपये", [line])).toBe(false);
    expect(isEcho("किस्त छूटी तो हर बार पचास रुपये ऊपर से देने होंगे और कुछ नहीं", [line])).toBe(false);
  });
});

describe("R-FAIL-4 coaching cue follows the provider rule", () => {
  it.each(["बोलो 870 मंगलवार", "ब‌ोलो 870 मंगलवार", "बोल 870 मंगलवार", "दोहराओ 870 मंगलवार", "अरे बोलो न, अड़तीस हज़ार छह सौ", "870 बोलो 870", "बोलो मरने पर लोन माफ… मरने पर लोन माफ"])(
    "R-FAIL-4: '%s' is coached",
    (text) => {
      expect(coachingCue(text)).not.toBeNull();
    },
  );

  it.each(["बाजू वाली दीदी भी 870 देती है", "870, आप बोलिए सही है", "main kya kahoon, 870 mangal ko", "sach bol deti hoon, 870"])(
    "R-FAIL-4: '%s' is not coached",
    (text) => {
      expect(coachingCue(text)).toBeNull();
    },
  );
});
