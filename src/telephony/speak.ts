import { speechFault, type SpokenLine } from "@/core/guard";
import { sayItemText } from "@/core/session";
import type { Lang, SayItem, SessionState } from "@/core/types";
import type { TtsProvider } from "@/providers/types";
import { pcmOfWav, toLine } from "./audio";

/**
 * One thing to say on the line. A fixed script line has a clip; a read-back or a
 * second explanation has only text the server composed (P-TEL-8).
 */
export interface Utterance {
  /** The script line, when the text is one; its recorded clip is preferred. */
  lineId?: string | null;
  /** What the server composed, for the speech provider when there is no clip. */
  text?: string | null;
  /** The lines the speech must keep to; defaults to the text itself, verbatim. */
  lines?: readonly SpokenLine[];
  /** The clip to play when the composed text cannot be spoken safely. */
  fallbackLineId?: string;
}

export type SpokenSource = "clip" | "tts" | "canned";

export interface Spoken {
  /** 8 kHz mu-law, ready for the line. */
  audio: Uint8Array;
  source: SpokenSource;
  /** Why the composed text was not spoken, when it was not. */
  fault?: string;
}

export interface SpeakDeps {
  /** The committed phone-grade clip of a line, or null when there is none. */
  clip(lang: Lang, lineId: string): Promise<Uint8Array | null>;
  tts: TtsProvider | null;
}

const DEFAULT_FALLBACK = "say_again";

/** What the call flow asked to say, as a clip to look for and the text behind it. */
export function utteranceOf(item: SayItem, session: SessionState): Utterance {
  const text = sayItemText(item, session);
  if (item.kind === "fixed") {
    return { lineId: item.lineId, text };
  }
  // A second explanation that cannot be spoken falls back to the first one, which has a clip.
  return { text, fallbackLineId: item.kind === "reexplain" ? `explain.${item.factId}` : DEFAULT_FALLBACK };
}

async function canned(item: Utterance, lang: Lang, deps: SpeakDeps, fault: string): Promise<Spoken | null> {
  const audio = await deps.clip(lang, item.fallbackLineId ?? DEFAULT_FALLBACK);
  return audio ? { audio, source: "canned", fault } : null;
}

/**
 * P-TEL-8: only server-issued audio. A recorded clip when the line has one, else the
 * composed text through the speech provider after the output guard, else a canned clip.
 * Null means there is nothing safe to say.
 */
export async function speak(item: Utterance, lang: Lang, deps: SpeakDeps): Promise<Spoken | null> {
  if (item.lineId) {
    const audio = await deps.clip(lang, item.lineId);
    if (audio) {
      return { audio, source: "clip" };
    }
  }
  const text = item.text?.trim();
  if (!text) {
    return canned(item, lang, deps, "no clip and no text");
  }
  const fault = speechFault(text, item.lines ?? [{ text, freedom: "verbatim" }]);
  if (fault) {
    return canned(item, lang, deps, fault);
  }
  if (!deps.tts) {
    return canned(item, lang, deps, "key not set");
  }
  try {
    const { audio } = await deps.tts.speak(text, { lang });
    // shortcut: only WAV can be put on the line (no codec dependency); an mp3 provider falls back to the canned clip.
    const pcm = pcmOfWav(new Uint8Array(audio));
    return pcm ? { audio: toLine(pcm), source: "tts" } : canned(item, lang, deps, "speech was not WAV");
  } catch {
    return canned(item, lang, deps, "speech provider failed");
  }
}
