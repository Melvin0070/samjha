import { lineText, readbackText } from "@/core/script";
import type { SayItem, SessionState } from "@/core/types";
import type { Prompt } from "@/lib/api-types";
import { getMeaning } from "@/providers/registry";
import { rulesProvider } from "@/providers/meaning-rules";
import { publicUrlIfExists } from "./public-files";

async function resolveOne(item: SayItem, state: SessionState): Promise<Prompt> {
  const { lang, loan } = state;
  switch (item.kind) {
    case "fixed":
      return {
        text: lineText(lang, item.lineId),
        audioUrl: publicUrlIfExists(`/audio/${lang}/${item.lineId}.mp3`),
        lang,
        freedom: "verbatim",
      };
    case "readback":
      return { text: readbackText(lang, item.value), audioUrl: null, lang, freedom: "verbatim" };
    case "dynamic":
      return { text: item.text, audioUrl: null, lang, freedom: "verbatim" };
    case "reexplain": {
      const input = { factId: item.factId, loan, lang, attempt: item.attempt, owed: item.owed };
      let text: string;
      try {
        text = await getMeaning().reexplain(input);
      } catch {
        text = await rulesProvider.reexplain(input);
      }
      return { text, audioUrl: null, lang, freedom: "rephrase" };
    }
    default:
      throw new Error("unknown say item");
  }
}

export function resolvePrompts(items: SayItem[], state: SessionState): Promise<Prompt[]> {
  return Promise.all(items.map((item) => resolveOne(item, state)));
}
