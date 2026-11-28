import type { DeterministicGrade, FactId, Lang, Loan, MeaningGrade } from "@/core/types";

export type ProviderName = "sarvam" | "openai" | "browser" | "prerendered" | "rules" | "mock";

export interface ProviderStatus {
  /** Provider that will serve this layer right now. */
  active: ProviderName;
  /** True when no server key is set and the keyless fallback is in use. */
  keyNotSet: boolean;
  note: string;
}

export interface AsrResult {
  text: string;
  /** English gloss for the bilingual transcript; "" if unavailable. */
  textEn: string;
  provider: ProviderName;
  durationSec: number | null;
}

export interface AsrProvider {
  name: ProviderName;
  /** No hint about the expected answer is ever passed in: a biased recogniser "hears" the right figure. */
  transcribe(audio: Blob, opts: { lang: Lang }): Promise<AsrResult>;
}

export interface TtsProvider {
  name: ProviderName;
  /** Returns encoded audio and its MIME type. */
  speak(text: string, opts: { lang: Lang }): Promise<{ audio: ArrayBuffer; mime: string }>;
}

export interface MeaningProvider {
  name: ProviderName;
  grade(input: {
    factId: FactId;
    loan: Loan;
    lang: Lang;
    transcript: string;
    deterministic: DeterministicGrade;
  }): Promise<MeaningGrade>;
  reexplain(input: {
    factId: FactId;
    loan: Loan;
    lang: Lang;
    attempt: number;
    owed: string[];
  }): Promise<string>;
  translate(text: string, lang: Lang): Promise<string>;
}

export interface CoachingDetector {
  name: ProviderName;
  /** Evidence string if a second speaker prompted her, else null. */
  detect(input: { audio: Blob | null; transcript: string; lang: Lang }): Promise<string | null>;
}
