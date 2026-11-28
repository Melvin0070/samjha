import type { HealthResponse } from "@/lib/api-types";
import type { ProviderName, ProviderStatus } from "@/providers/types";

type Layer = keyof HealthResponse["providers"];

export const LAYERS: readonly { layer: Layer; title: string; fallback: string }[] = [
  { layer: "asr", title: "Speech", fallback: "using browser + samples" },
  { layer: "tts", title: "Voice", fallback: "using recorded lines + browser voice" },
  { layer: "llm", title: "Meaning", fallback: "using rule-based check" },
  { layer: "coaching", title: "Coaching check", fallback: "using transcript check" },
];

const PROVIDER_NAME: Record<ProviderName, string> = {
  sarvam: "Sarvam",
  openai: "OpenAI",
  browser: "Browser",
  prerendered: "Recorded lines",
  rules: "Rules",
  mock: "Mock",
};

export function providerName(name: ProviderName): string {
  return PROVIDER_NAME[name] ?? name;
}

export function chipText(title: string, fallback: string, status: ProviderStatus): string {
  if (status.keyNotSet) return `${title}: key not set · ${fallback}`;
  return `${title}: ${providerName(status.active)}`;
}
