import { sampleId } from "@/core/samples";
import type { FactId, Lang } from "@/core/types";
import type { CallerMove } from "./sim";

const answers: Record<Lang, { why: string; cost: string; whyNot: string; reason: string }> = {
  hi: { why: "फीस और बीमा पहले कट जाते हैं", cost: "छह हज़ार छह सौ चालीस", whyNot: "नहीं दूँगी, जुर्माना तो पचास ही है", reason: "घर में बच्चे छोटे हैं" },
  bho: { why: "फीस आ बीमा पहिले कट जाला", cost: "छव हज़ार छव सौ चालीस", whyNot: "ना देब, जुर्माना खाली पचास बा", reason: "घर में लइका छोट बा" },
  mai: { why: "फीस आ बीमा पहिने कटि जाइत अछि", cost: "छह हज़ार छह सय चालीस", whyNot: "नहि देब, जुर्माना खाली पचास अछि", reason: "घरमे बच्चा छोट अछि" },
};

export function signingTermAnswers(lang: Lang): CallerMove[] {
  const right = (fact: FactId): CallerMove => ({ do: "answer", sample: sampleId(fact, lang, "correct") });
  const { why, cost, whyNot } = answers[lang];
  return [
    right("cash_in_hand"), { do: "answer", text: why },
    right("instalment"), right("weeks"), right("total"), { do: "answer", text: cost },
    right("insurance"), { do: "answer", sample: `whatif.${lang}.correct` }, { do: "answer", text: whyNot },
  ];
}

export function signingReasonAnswer(lang: Lang) {
  return { do: "answer", text: answers[lang].reason } as const;
}
