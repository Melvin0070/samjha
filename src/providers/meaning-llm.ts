import { gradeDeterministic } from "@/core/grader";
import { parseNumbers } from "@/core/numbers";
import { derived } from "@/core/script-text";
import type { Loan, MeaningGrade } from "@/core/types";
import { getConfig, MODELS } from "@/lib/config";
import { sanitizeGloss } from "@/lib/sanitize";
import { fetchProvider } from "./http";
import {
  GRADE_SCHEMA,
  GRADE_SCHEMA_NAME,
  gradeSystemPrompt,
  gradeUserPrompt,
  reexplainSystemPrompt,
  reexplainUserPrompt,
  TEXT_SCHEMA,
  TEXT_SCHEMA_NAME,
  translateSystemPrompt,
  translateUserPrompt,
} from "./meaning-prompt";
import type { MeaningProvider, ProviderName } from "./types";

const URL_OPENAI = "https://api.openai.com/v1/responses";
const URL_SARVAM = "https://api.sarvam.ai/v1/chat/completions";
const SARVAM_MAX_TOKENS = 2048;
const MAX_REEXPLAIN_CHARS = 400;
const DEVANAGARI = /[ऀ-ॿ]/;
const JSON_SPAN = /\{[\s\S]*\}/;
/** Counting words below this ("तीन दिन", "एक बार") are not claims about the loan's figures. */
const SMALLEST_FIGURE = 10;
/** "Two weeks missed is a hundred": a few weeks of instalment or penalty is still the loan's own figure. */
const MAX_WEEKS_MULTIPLE = 4;

/**
 * Figures a correct re-explanation may say: the loan's own, a sum or difference of two of
 * its lump sums (the deductions, the interest), or a few weeks of a weekly one. Weekly
 * figures are not combined, so a near-miss instalment such as 870 − 50 is still refused.
 */
function recordFigures(loan: Loan): Set<number> {
  const sums = [loan.principal, loan.fee, loan.insurancePremium, loan.cashInHand, loan.totalRepayment];
  // The canned re-explanations' own figures (≈ a month's instalments, 800 + 70, 50 + 2) are on the record too.
  const d = derived(loan);
  const figures = new Set([
    ...sums,
    loan.instalment,
    loan.weeks,
    loan.latePenaltyPerWeek,
    d.monthly,
    d.instalmentHundreds,
    d.instalmentRest,
    d.instalmentShortOfThousand,
    d.weeksRound,
    d.weeksOverFifty,
  ]);
  for (const a of sums) {
    for (const b of sums) {
      figures.add(a + b);
      figures.add(Math.abs(a - b));
    }
  }
  for (let weeks = 2; weeks <= MAX_WEEKS_MULTIPLE; weeks += 1) {
    figures.add(loan.instalment * weeks);
    figures.add(loan.latePenaltyPerWeek * weeks);
  }
  return figures;
}

/**
 * A re-explanation becomes the line the voice is told to say, and the speech
 * check holds the voice to that line's figures, not the loan's. So a figure or
 * weekday the model invented would be spoken as fact unchecked; such a line is
 * refused and the canned one, which is always right, stands in.
 */
function staysOnRecord(text: string, loan: Loan): boolean {
  const figures = recordFigures(loan);
  const strayFigure = parseNumbers(text).some((n) => n >= SMALLEST_FIGURE && !figures.has(n));
  return !strayFigure && gradeDeterministic("instalment", text, loan).wrongDay !== true;
}

type Schema = Record<string, unknown>;
/** Returns the model's raw text, which must be a JSON object for the schema. */
type Transport = (system: string, user: string, name: string, schema: Schema, effort?: Effort) => Promise<string>;
/**
 * How hard the model thinks. The grade keeps the model's default; the gloss and
 * the re-explanation decide nothing and she is waiting on them, so they get less.
 */
type Effort = "none" | "low";

function openaiTransport(apiKey: string): Transport {
  return async (system, user, name, schema, effort) => {
    const res = await fetchProvider(URL_OPENAI, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: getConfig().openaiModel,
        instructions: system,
        input: user,
        store: false,
        ...(effort ? { reasoning: { effort } } : {}),
        text: { format: { type: "json_schema", name, schema, strict: true } },
      }),
    });
    const data = (await res.json()) as {
      output?: { type: string; content?: { type: string; text?: string }[] }[];
    };
    for (const item of data.output ?? []) {
      for (const part of item.content ?? []) {
        if (part.type === "output_text" && part.text) {
          return part.text;
        }
      }
    }
    throw new Error("openai returned no text");
  };
}

function sarvamTransport(apiKey: string): Transport {
  return async (system, user, name, schema) => {
    const res = await fetchProvider(URL_SARVAM, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "api-subscription-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODELS.sarvamChat,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        max_tokens: SARVAM_MAX_TOKENS,
        reasoning_effort: "low",
        response_format: { type: "json_schema", json_schema: { name, schema, strict: true } },
      }),
    });
    const data = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("sarvam returned no text");
    }
    return content;
  };
}

function parseObject(raw: string): Record<string, unknown> {
  const span = JSON_SPAN.exec(raw)?.[0] ?? raw;
  const parsed: unknown = JSON.parse(span);
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("model output is not an object");
  }
  return parsed as Record<string, unknown>;
}

function toGrade(obj: Record<string, unknown>): MeaningGrade {
  const confidence = Number(obj.confidence);
  const missing = Array.isArray(obj.missing_concepts) ? obj.missing_concepts : [];
  const numbers = Array.isArray(obj.extracted_numbers) ? obj.extracted_numbers : [];
  if (typeof obj.meaning_correct !== "boolean" || Number.isNaN(confidence)) {
    throw new Error("model output missing required fields");
  }
  return {
    meaningCorrect: obj.meaning_correct,
    missingConcepts: missing.filter((m): m is string => typeof m === "string"),
    extractedNumbers: numbers.filter((n): n is number => typeof n === "number"),
    confidence: Math.min(1, Math.max(0, confidence)),
    source: "llm",
  };
}

async function textOut(transport: Transport, system: string, user: string, effort: Effort): Promise<string> {
  const raw = await transport(system, user, TEXT_SCHEMA_NAME, TEXT_SCHEMA, effort);
  const text = parseObject(raw).text;
  return typeof text === "string" ? text.trim() : "";
}

function llmMeaning(name: ProviderName, transport: Transport): MeaningProvider {
  return {
    name,
    async grade(input) {
      const raw = await transport(
        gradeSystemPrompt(),
        gradeUserPrompt(input),
        GRADE_SCHEMA_NAME,
        GRADE_SCHEMA,
      );
      return toGrade(parseObject(raw));
    },
    async reexplain(input) {
      const text = await textOut(
        transport,
        reexplainSystemPrompt(input.lang),
        reexplainUserPrompt(input),
        "low",
      );
      if (!DEVANAGARI.test(text) || text.length > MAX_REEXPLAIN_CHARS || !staysOnRecord(text, input.loan)) {
        throw new Error("re-explanation rejected");
      }
      return text;
    },
    async translate(text) {
      if (text.trim() === "") {
        return "";
      }
      return sanitizeGloss(
        await textOut(transport, translateSystemPrompt(), translateUserPrompt(text), "none"),
      );
    },
  };
}

export function openaiMeaning(apiKey: string): MeaningProvider {
  return llmMeaning("openai", openaiTransport(apiKey));
}

export function sarvamMeaning(apiKey: string): MeaningProvider {
  return llmMeaning("sarvam", sarvamTransport(apiKey));
}
