import { getConfig } from "@/lib/config";
import { openaiAsr } from "./asr-openai";
import { sarvamAsr } from "./asr-sarvam";
import { heuristicCoaching } from "./coaching";
import { firstSuccess } from "./http";
import { openaiMeaning, sarvamMeaning } from "./meaning-llm";
import { rulesProvider } from "./meaning-rules";
import { sarvamTts } from "./tts-sarvam";
import type {
  AsrProvider,
  CoachingDetector,
  MeaningProvider,
  ProviderStatus,
  TtsProvider,
} from "./types";

function asrChain(): AsrProvider[] {
  const { sarvamKey, openaiKey } = getConfig();
  const chain: AsrProvider[] = [];
  if (sarvamKey) {
    chain.push(sarvamAsr(sarvamKey));
  }
  if (openaiKey) {
    chain.push(openaiAsr(openaiKey));
  }
  return chain;
}

/** null when no ASR key is set; the route then answers 503 for audio uploads. */
export function getAsr(): AsrProvider | null {
  const chain = asrChain();
  if (chain.length === 0) {
    return null;
  }
  return {
    name: chain[0].name,
    transcribe: (audio, opts) => firstSuccess(chain, (p) => p.transcribe(audio, opts)),
  };
}

export function getTts(): TtsProvider | null {
  const { sarvamKey } = getConfig();
  return sarvamKey ? sarvamTts(sarvamKey) : null;
}

function meaningChain(): MeaningProvider[] {
  const { sarvamKey, openaiKey } = getConfig();
  const chain: MeaningProvider[] = [];
  if (openaiKey) {
    chain.push(openaiMeaning(openaiKey));
  }
  if (sarvamKey) {
    chain.push(sarvamMeaning(sarvamKey));
  }
  chain.push(rulesProvider);
  return chain;
}

export function getMeaning(): MeaningProvider {
  const chain = meaningChain();
  return {
    name: chain[0].name,
    grade: (input) => firstSuccess(chain, (p) => p.grade(input)),
    reexplain: (input) => firstSuccess(chain, (p) => p.reexplain(input)),
    translate: async (text, lang) => {
      try {
        return await firstSuccess(chain, (p) => p.translate(text, lang));
      } catch {
        return "";
      }
    },
  };
}

export function getCoaching(): CoachingDetector {
  return heuristicCoaching;
}

export function providerStatus(): {
  asr: ProviderStatus;
  tts: ProviderStatus;
  llm: ProviderStatus;
  coaching: ProviderStatus;
} {
  const { sarvamKey, openaiKey } = getConfig();
  const asr = asrChain()[0];
  const llm = meaningChain()[0];
  return {
    asr: asr
      ? { active: asr.name, keyNotSet: false, note: "Sarvam saaras:v4, then OpenAI" }
      : { active: "browser", keyNotSet: true, note: "key not set; browser speech, samples or typed text" },
    tts: sarvamKey
      ? { active: "sarvam", keyNotSet: false, note: "Sarvam bulbul:v4-flash" }
      : { active: "prerendered", keyNotSet: true, note: "key not set; pre-rendered audio, then browser speech" },
    llm:
      openaiKey || sarvamKey
        ? { active: llm.name, keyNotSet: false, note: "OpenAI, then Sarvam, then rules" }
        : { active: "rules", keyNotSet: true, note: "key not set; rule-based grading and canned re-explanations" },
    coaching: {
      active: "rules",
      keyNotSet: !sarvamKey,
      note: "transcript heuristic; Sarvam diarization not implemented",
    },
  };
}
