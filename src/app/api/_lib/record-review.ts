import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { SEED_LOAN } from "@/core/loan";
import { loanProblem } from "@/core/loan-validation";
import type { Loan } from "@/core/types";
import { getConfig } from "@/lib/config";
import { fetchProvider } from "@/providers/http";
import { STORE_PREFIX } from "./store";

type Figures = Omit<Loan, "id" | "borrowerName">;
export interface LetterDraft {
  id: string;
  source: "example" | "photo";
  figures: Figures;
  problem: string | null;
}

export const REVIEWERS = ["Anita Rao", "Meera Das"];
export const REVIEW_TTL_SECONDS = 15 * 60;
export const draftKey = (id: string) => `${STORE_PREFIX.record}letter:${id}`;

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const FIELDS: (keyof Figures)[] = [
  "principal", "fee", "insurancePremium", "cashInHand", "instalment", "instalmentDay",
  "weeks", "totalRepayment", "latePenaltyPerWeek", "coolingOffDays",
];

export function exampleFigures(): Figures {
  return Object.fromEntries(FIELDS.map((name) => [name, SEED_LOAN[name]])) as Figures;
}

export function hasFigures(value: unknown): value is Figures {
  if (!value || typeof value !== "object" || Object.keys(value).length !== FIELDS.length) return false;
  const fields = value as Record<string, unknown>;
  return FIELDS.every((name) => {
    const part = fields[name];
    return name === "instalmentDay" ? typeof part === "string" && DAYS.includes(part) : Number.isSafeInteger(part);
  });
}

export function sumsProblem(figures: Figures): string | null {
  return loanProblem({ ...figures, id: "draft", borrowerName: "" });
}

export async function readPhoto(): Promise<unknown> {
  const { openaiKey, openaiModel } = getConfig();
  // Public demo visitors can send only this synthetic letter to the reader.
  const image = await readFile(join(process.cwd(), "public", "sanction-example.png"));
  const properties = Object.fromEntries(FIELDS.map((name) => [
    name, name === "instalmentDay" ? { enum: [...DAYS, null], type: ["string", "null"] } : { type: ["integer", "null"] },
  ]));
  const response = await fetchProvider("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${openaiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: openaiModel,
      store: false,
      instructions: "Transcribe only the printed loan figures in rupees, weeks and days. Use null for missing or unclear fields. Never infer, calculate or correct a number.",
      input: [{ role: "user", content: [{ type: "input_image", image_url: `data:image/png;base64,${image.toString("base64")}` }] }],
      text: { format: { type: "json_schema", name: "letter", strict: true,
        schema: { type: "object", properties, required: FIELDS, additionalProperties: false } } },
    }),
  });
  const data = await response.json() as { output?: { content?: { type: string; text?: string }[] }[] };
  for (const item of data.output ?? []) {
    const text = item.content?.find((part) => part.type === "output_text")?.text;
    if (text) return JSON.parse(text);
  }
  return null;
}
