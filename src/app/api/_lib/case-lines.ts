import { forbiddenSpeech } from "@/core/forbidden-speech";
import { numberToWords, parseNumbers } from "@/core/numbers";
import type { Lang } from "@/core/types";
import { readYesNo, type YesNo } from "@/core/yes-no";
import type { Prompt } from "@/lib/api-types";
import type { CaseSummary } from "./cases";
import { issuedPrompt } from "./prompts";

export type CaseResponse =
  | { status: "history"; cases: CaseSummary[] }
  | { status: "unclear" | "cancelled"; prompt: Prompt }
  | { status: "draft"; draftId: string; amount: number; prompt: Prompt }
  | { status: "filed"; case: CaseSummary; prompt: Prompt };

const EXTRA = /\b(?:extra|additional|overcharged?|bribe|zyada|jyada)\b|एक्स्ट्रा|एक्सट्रा|अतिरिक्त|ज़्यादा|ज्यादा|बेसी|अधिक|घूस|रिश्वत|ऊपर से|ऊपर सँ/iu;
const NEGATED = /\b(?:no|not|never|nahi|nahin|without)\b|नहीं|नही|नहि|नइखे|नै/iu;
const SIGNED_AMOUNT = /[−+\-]\s*₹?\s*\p{N}|\bminus\b|माइनस/iu;
const YES = /^(?:(?:जी|ji|jee)\s+)?(?:हाँ|हां|हँ|हा|हओ|haan|haa|han|ha|hanji|yes)(?:\s+(?:जी|ji|jee))?[.!।]*$/iu;
const NO = /^(?:(?:जी|ji|jee)\s+)?(?:नहीं|नही|नहि|ना|नै|नइखे|nahin|nahi|nai|na|no)(?:\s+(?:जी|ji|jee))?[.!।]*$/iu;
const MAX_DEMO_CHARGE = 99_999;

export function reportedAmount(text: string): number | null {
  if (!EXTRA.test(text) || NEGATED.test(text) || SIGNED_AMOUNT.test(text) || forbiddenSpeech(text)) return null;
  const amounts = parseNumbers(text);
  const amount = amounts[0];
  return amounts.length === 1 && Number.isSafeInteger(amount) && amount > 0 && amount <= MAX_DEMO_CHARGE ? amount : null;
}

export function confirmation(text: string): YesNo {
  const answer = text.trim().normalize("NFC");
  const reading = readYesNo(answer);
  if (reading === "yes" && YES.test(answer)) return "yes";
  if (reading === "no" && NO.test(answer)) return "no";
  return "unclear";
}

export function casePrompt(lang: Lang, action: "report" | "confirm" | "cancelled" | number | CaseSummary): Prompt {
  let lines: Record<Lang, string>;
  if (typeof action === "number") {
    const amount = numberToWords(action, lang);
    lines = {
      hi: `आपसे ${amount} रुपये ज़्यादा माँगे गए। क्या मैं इसकी शिकायत दर्ज करूँ?`,
      bho: `रउआ से ${amount} रुपइया बेसी माँगल गइल। का हम एकर शिकायत दर्ज करीं?`,
      mai: `अहाँ सँ ${amount} टाका बेसी माँगल गेल। की हम एकर शिकायत दर्ज करी?`,
    };
  } else if (typeof action === "object") {
    const ref = [...action.ref].map((digit) => numberToWords(Number(digit), lang)).join(" ");
    const date = new Intl.DateTimeFormat("hi-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" }).format(new Date(action.dueBy));
    lines = {
      hi: `यह सिर्फ़ डेमो है। शिकायत किसी को नहीं भेजी गई। शिकायत नंबर ${ref}। शिकायत निवारण विभाग में जवाब की आखिरी तारीख ${date} है।`,
      bho: `ई खाली डेमो बा। शिकायत केहू के नइखे भेजल गइल। शिकायत नंबर ${ref}। शिकायत निवारण विभाग में जवाब के आखिरी तारीख ${date} बा।`,
      mai: `ई खाली डेमो अछि। शिकायत ककरो नहि पठाओल गेल। शिकायत नंबर ${ref}। शिकायत निवारण विभाग मे जवाबक आखिरी तारीख ${date} अछि।`,
    };
  } else {
    lines = {
      report: { hi: "कितने रुपये ज़्यादा माँगे गए? फिर से कहिए।", bho: "केतना रुपइया बेसी माँगल गइल? फेर से कहीँ।", mai: "कतेक टाका बेसी माँगल गेल? फेर सँ कहू।" },
      confirm: { hi: "अभी शिकायत दर्ज नहीं हुई। सिर्फ़ हाँ या नहीं कहिए।", bho: "अभी शिकायत दर्ज नइखे भइल। खाली हाँ भा ना कहीं।", mai: "अखन शिकायत दर्ज नहि भेल। खाली हँ वा नहि कहू।" },
      cancelled: { hi: "शिकायत दर्ज नहीं की गई।", bho: "शिकायत दर्ज ना भइल।", mai: "शिकायत दर्ज नहि भेल।" },
    }[action];
  }
  if (forbiddenSpeech(lines[lang])) throw new Error("Unsafe case line");
  return issuedPrompt(lines[lang], lang, null);
}
