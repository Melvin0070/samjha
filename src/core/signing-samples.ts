import type { Lang } from "./types";

interface SigningSample {
  id: string;
  phase: "consent" | "recheck";
  lang: Lang;
  text: string;
  audioUrl: string;
}

const REFUSAL: Record<Lang, string> = {
  hi: "नहीं, मैंने बीमा नहीं चुना था।",
  bho: "हम बीमा ना चुननी।",
  mai: "हम बीमा नहि चुनलहुँ।",
};
const REVISED_CASH: Record<Lang, string> = {
  hi: "मुझे उनतालीस हज़ार दो सौ रुपये मिलेंगे।",
  bho: "हमरा हाथ में उनतालीस हज़ार दू सौ रुपया मिली।",
  mai: "हमरा हाथमे उनतालीस हज़ार दू सय टाका भेटत।",
};

export function signingSample(lang: Lang, phase: SigningSample["phase"]): SigningSample {
  const id = phase === "consent" ? `consent.${lang}.refused` : `revised-cash.${lang}.correct`;
  return { id, phase, lang, text: (phase === "consent" ? REFUSAL : REVISED_CASH)[lang], audioUrl: `/audio/signing/${id}.wav` };
}
