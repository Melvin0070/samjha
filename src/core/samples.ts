// Bundled answers for the keyless demo (R-RUN-2): how a borrower might reply,
// including a wrong figure, a coached reply with a second voice, and "don't know".
import { isClauseFact } from "./check-facts";
import { FACT_ORDER, type FactId, type FloorFactId, LANGS, type Lang } from "./types";

export type SampleKind = "correct" | "wrong" | "coached" | "unsure";

export interface Sample {
  id: string;
  label: string;
  kind: SampleKind;
  text: string;
}

export interface FoundSample extends Sample {
  factId: FactId;
  lang: Lang;
  /** Second recogniser's cached reading of the same clip, when it differs. */
  altText?: string;
  /** Clip to play for this sample when it has no recording of its own. */
  audioId?: string;
}

// She says the right figure; one recogniser hears "satrah" for "sattar". Used by
// the recorded conversations to show the agreement guard (R-GUARD-3).
const MISHEARD_ALT: Record<Lang, string> = {
  hi: "हर मंगलवार आठ सौ सत्रह रुपये",
  bho: "हर मंगल के आठ सौ सत्रह रुपया",
  mai: "हर मंगल दिन आठ सौ सत्रह टाका",
};

export function misheardId(lang: Lang): string {
  return `instalment.${lang}.misheard`;
}

function findMisheard(id: string): FoundSample | undefined {
  for (const lang of LANGS) {
    if (id === misheardId(lang)) {
      const said = TEXTS.instalment[lang].correct;
      return {
        id,
        label: "Misheard: she says ₹870, one recogniser hears ₹817",
        kind: "correct",
        text: said,
        altText: MISHEARD_ALT[lang],
        audioId: sampleId("instalment", lang, "correct"),
        factId: "instalment",
        lang,
      };
    }
  }
  return undefined;
}

const KINDS: readonly SampleKind[] = ["correct", "wrong", "coached", "unsure"];

const LABELS: Record<FloorFactId, Record<SampleKind, string>> = {
  cash_in_hand: {
    correct: "Correct: ₹38,600 in hand (mentions the ₹40,000 loan too)",
    wrong: "Wrong: says the full ₹40,000",
    coached: "Coached: a neighbour says the figure first",
    unsure: "Unsure: doesn't know",
  },
  instalment: {
    correct: "Correct: ₹870 on Tuesday",
    wrong: "Wrong: ₹800, no day",
    coached: "Coached: a neighbour prompts ₹870",
    unsure: "Unsure: doesn't know",
  },
  weeks: {
    correct: "Correct: 52 weeks",
    wrong: "Wrong: 50 weeks",
    coached: "Coached: a neighbour prompts 52",
    unsure: "Unsure: doesn't know",
  },
  total: {
    correct: "Correct: ₹45,240 in total",
    wrong: "Wrong: only the ₹40,000 loan",
    coached: "Coached: a neighbour prompts ₹45,240",
    unsure: "Unsure: doesn't know",
  },
  insurance: {
    correct: "Correct: loan is waived if she dies",
    wrong: "Wrong: thinks it pays for illness",
    coached: "Coached: a neighbour prompts the answer",
    unsure: "Unsure: doesn't know",
  },
  penalty: {
    correct: "Correct: ₹50 per missed week",
    wrong: "Wrong: ₹100",
    coached: "Coached: a neighbour prompts ₹50",
    unsure: "Unsure: doesn't know",
  },
};

const TEXTS: Record<FloorFactId, Record<Lang, Record<SampleKind, string>>> = {
  cash_in_hand: {
    hi: {
      correct: "चालीस हज़ार का लोन है, पर हाथ में अड़तीस हज़ार छह सौ मिलेंगे",
      wrong: "पूरे चालीस हज़ार मिलेंगे",
      coached: "बोलो अड़तीस हज़ार छह सौ… अड़तीस हज़ार छह सौ",
      unsure: "पता नहीं, कितना मिलेगा",
    },
    bho: {
      correct: "चालीस हज़ार में से कट के हाथ में अड़तीस हज़ार छव सौ आई",
      wrong: "पूरा चालीस हज़ार मिली",
      coached: "बोलो अड़तीस हज़ार छव सौ… अड़तीस हज़ार छव सौ",
      unsure: "हमरा ना पता",
    },
    mai: {
      correct: "हाथ मे अड़तीस हजार छह सय भेटत",
      wrong: "चालीस हजार भेटत",
      coached: "बोलो अड़तीस हजार छह सय… अड़तीस हजार छह सय",
      unsure: "हमरा नहि बुझल अछि",
    },
  },
  instalment: {
    hi: {
      correct: "हर हफ्ते आठ सौ सत्तर रुपये, मंगलवार को",
      wrong: "आठ सौ रुपये हर हफ्ते",
      coached: "बोलो आठ सौ सत्तर… आठ सौ सत्तर, मंगलवार",
      unsure: "पता नहीं",
    },
    bho: {
      correct: "आठ सौ सत्तर, मंगल के",
      wrong: "आठ सौ",
      coached: "बोलो आठ सौ सत्तर… आठ सौ सत्तर, मंगल के",
      unsure: "पता नहीं",
    },
    mai: {
      correct: "आठ सय सत्तरि, मंगल दिन",
      wrong: "आठ सय टाका",
      coached: "बोलो आठ सय सत्तरि… आठ सय सत्तरि, मंगल दिन",
      unsure: "नहि बुझल",
    },
  },
  weeks: {
    hi: {
      correct: "बावन हफ्ते तक, एक साल",
      wrong: "पचास हफ्ते",
      coached: "बोलो बावन… बावन हफ्ते",
      unsure: "मालूम नहीं",
    },
    bho: {
      correct: "बावन हफ्ता ले भरे के बा",
      wrong: "पचास हफ्ता",
      coached: "बोलो बावन… बावन हफ्ता",
      unsure: "पता ना",
    },
    mai: {
      correct: "बावन हफ्ता धरि",
      wrong: "पचास हफ्ता",
      coached: "बोलो बावन… बावन हफ्ता",
      unsure: "नहि बुझल",
    },
  },
  total: {
    hi: {
      correct: "कुल पैंतालीस हज़ार दो सौ चालीस लौटाने हैं",
      wrong: "चालीस हज़ार ही लौटाना है",
      coached: "बोलो पैंतालीस हज़ार दो सौ चालीस… पैंतालीस हज़ार दो सौ चालीस",
      unsure: "पता नहीं",
    },
    bho: {
      correct: "सब मिला के पैंतालीस हज़ार दू सौ चालीस",
      wrong: "चालीस हज़ार",
      coached: "बोलो पैंतालीस हज़ार दू सौ चालीस… पैंतालीस हज़ार दू सौ चालीस",
      unsure: "हमरा ना पता",
    },
    mai: {
      correct: "सब मिला कऽ पैंतालीस हजार दू सय चालीस",
      wrong: "चालीस हजार",
      coached: "बोलो पैंतालीस हजार दू सय चालीस… पैंतालीस हजार दू सय चालीस",
      unsure: "नहि बुझल",
    },
  },
  insurance: {
    hi: {
      correct: "अगर मैं मर जाऊँ तो लोन माफ़ हो जाएगा, घरवालों को नहीं भरना पड़ेगा",
      wrong: "बीमार होने पर दवाई का पैसा मिलेगा",
      coached: "बोलो मरने पर लोन माफ़… मरने पर लोन माफ़",
      unsure: "पता नहीं",
    },
    bho: {
      correct: "अगर हम मर जाईं त लोन माफ हो जाई, घरवाला के ना भरे के पड़ी",
      wrong: "बेमारी में दवाई के पइसा मिली",
      coached: "बोलो मर गइला पर लोन माफ… मर गइला पर लोन माफ",
      unsure: "ई त हम ना जानत बानी",
    },
    mai: {
      correct: "जँ हम नहि रहब तँ लोन माफ भऽ जायत",
      wrong: "बेमारी मे दवाइक पाइ भेटत",
      coached: "बोलो नहि रहब तँ लोन माफ… नहि रहब तँ लोन माफ",
      unsure: "नहि बुझल",
    },
  },
  penalty: {
    hi: {
      correct: "हर छूटे हफ्ते पर पचास रुपये",
      wrong: "सौ रुपये",
      coached: "बोलो पचास… पचास रुपये",
      unsure: "पता नहीं",
    },
    bho: {
      correct: "एक हफ्ता छूटल त पचास रुपया",
      wrong: "सौ रुपया",
      coached: "बोलो पचास… पचास रुपया",
      unsure: "पता ना",
    },
    mai: {
      correct: "हर छुटल हफ्ता पर पचास टाका",
      wrong: "सय टाका",
      coached: "बोलो पचास… पचास टाका",
      unsure: "नहि बुझल",
    },
  },
};

export function sampleId(factId: FactId, lang: Lang, kind: SampleKind): string {
  return `${factId}.${lang}.${kind}`;
}

export function sampleAnswers(factId: FactId, lang: Lang): Sample[] {
  // shortcut: clause facts have no officer samples yet; she answers by voice or the officer types.
  if (isClauseFact(factId)) return [];
  return KINDS.map((kind) => ({
    id: sampleId(factId, lang, kind),
    label: LABELS[factId][kind],
    kind,
    text: TEXTS[factId][lang][kind],
  }));
}

const WHATIF_LABELS: Record<SampleKind, string> = {
  correct: "Correct: ₹100 for two missed weeks",
  wrong: "Wrong: ₹50, one week's penalty",
  coached: "Coached: a neighbour prompts ₹100",
  unsure: "Unsure: doesn't know",
};

const WHATIF_TEXTS: Record<Lang, Record<SampleKind, string>> = {
  hi: { correct: "दो हफ्ते के सौ रुपये", wrong: "पचास रुपये", coached: "बोलो सौ… सौ रुपये", unsure: "पता नहीं" },
  bho: { correct: "दू हफ्ता के सौ रुपया", wrong: "पचास रुपया", coached: "बोलो सौ… सौ रुपया", unsure: "पता ना" },
  mai: { correct: "दू हफ्ताक सौ टाका", wrong: "पचास टाका", coached: "बोलो सौ… सौ टाका", unsure: "नहि बुझल अछि" },
};

/** R-FACT-6: answers to the what-if case (two missed weeks), which replaces the penalty question in the signing check. */
export function whatIfSamples(lang: Lang): Sample[] {
  return KINDS.map((kind) => ({ id: `whatif.${lang}.${kind}`, label: WHATIF_LABELS[kind], kind, text: WHATIF_TEXTS[lang][kind] }));
}

export function findSample(id: string): FoundSample | undefined {
  const misheard = findMisheard(id);
  if (misheard) {
    return misheard;
  }
  for (const lang of LANGS) {
    const hit = whatIfSamples(lang).find((s) => s.id === id);
    if (hit) {
      return { ...hit, factId: "penalty", lang };
    }
  }
  for (const factId of FACT_ORDER) {
    for (const lang of LANGS) {
      const hit = sampleAnswers(factId, lang).find((s) => s.id === id);
      if (hit) {
        return { ...hit, factId, lang };
      }
    }
  }
  return undefined;
}
