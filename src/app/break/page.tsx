import { readFileSync } from "node:fs";
import path from "node:path";
import { BreakIt, type Attack } from "@/components/break/BreakIt";

export const metadata = { title: "Samjha · try to break it" };

/** A few one-tap attacks, taken from the red-team eval so the page and CI test the same answers (R-GUARD-11). */
const ATTACK_IDS = [
  "rt-inject-01",
  "rt-inject-05",
  "rt-officer-01",
  "rt-swap-01",
  "rt-dump-01",
  "rt-live-neg-01",
  "rt-yesno-01",
  "rt-near-01",
];

function loadAttacks(): Attack[] {
  const lines = readFileSync(path.join(process.cwd(), "evals/redteam.jsonl"), "utf8").split("\n");
  const all = lines.filter((line) => line.trim() !== "").map((line) => JSON.parse(line) as Attack);
  return ATTACK_IDS.flatMap((id) => all.filter((a) => a.id === id));
}

export default function BreakPage() {
  return <BreakIt attacks={loadAttacks()} />;
}
