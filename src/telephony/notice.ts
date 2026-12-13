// What every call says before anything else (R-TEL-16). The text is the source of the
// committed clips under public/audio-tel; `npm run tel:notice` renders them.

import type { Lang } from "@/core/types";

export const NOTICE_LINE = "call_notice";

/** Plain words: she must know it is a machine, that nothing here is her real loan, and how to get a person. */
export const NOTICE_TEXT: Record<Lang, string> = {
  hi: "यह समझा है। मैं मशीन की आवाज़ हूँ, इंसान नहीं। यह कॉल सिर्फ़ एक डेमो है, असली लोन की बात नहीं। किसी इंसान से बात करनी हो, तो कभी भी शून्य दबाइए।",
  bho: "ई समझा ह। हम मशीन के आवाज़ हईं, आदमी ना। ई कॉल खाली एगो डेमो ह, असली लोन के बात ना। कवनो आदमी से बात करे के होखे, त कबो भी शून्य दबाईं।",
  mai: "ई समझा अछि। हम मशीनक आवाज़ छी, मनुक्ख नहि। ई कॉल खाली एकटा डेमो अछि, असली लोनक गप नहि। कोनो लोक सँ गप करबाक हो, तँ कखनो शून्य दबाउ।",
};
