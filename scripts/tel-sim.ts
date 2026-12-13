// A whole call with no carrier and no keys, printed as it happens (R-TEL-18).
// Run: npm run tel:sim            (Hindi, six right answers)
//      npm run tel:sim -- bho hard (Bhojpuri, with a wrong answer, an interruption, a silence and a key)

import { sampleId } from "@/core/samples";
import { lineEnglish } from "@/core/script";
import { FACT_ORDER, LANGS, type Lang } from "@/core/types";
import { simulateCall, type CallerMove, type SimResult } from "@/telephony/sim";

process.env.MOCK = "1";

const [langArg, mode] = process.argv.slice(2);
const lang: Lang = LANGS.includes(langArg as Lang) ? (langArg as Lang) : "hi";
const right = (index: number): CallerMove => ({ do: "answer", sample: sampleId(FACT_ORDER[index], lang, "correct") });
const INTERRUPT_AFTER_MS = 2500;

const easy: CallerMove[] = FACT_ORDER.map((_, index) => right(index));
const hard: CallerMove[] = [
  { do: "answer", sample: sampleId(FACT_ORDER[0], lang, "wrong") },
  right(0),
  { do: "interrupt", sample: sampleId(FACT_ORDER[1], lang, "correct"), afterMs: INTERRUPT_AFTER_MS },
  { do: "silent" },
  right(2),
  { do: "key", digit: "1" },
  right(3),
  right(4),
  right(5),
];

const print = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

function show(out: SimResult): void {
  for (const entry of out.log) {
    switch (entry.type) {
      case "said":
        print(`SAMJHA  ${entry.lines.join(" + ")}${entry.fallback ? "  (recorded line in place of new speech)" : ""}`);
        for (const id of entry.lines) {
          if (id !== "dynamic" && id !== "reexplain" && id !== "readback") {
            print(`        "${lineEnglish(id)}"`);
          }
        }
        break;
      case "heard":
        print(`HER     ${entry.heard === "" ? "(silence)" : entry.heard}`);
        print(`JUDGE   ${entry.factId}: ${entry.verdict}${entry.overSamjha ? "  (she spoke over Samjha)" : ""}`);
        break;
      case "stopped":
        print(`        Samjha stopped speaking at ${(entry.atMs / 1000).toFixed(1)} s`);
        break;
      case "key":
        print(`KEY     ${entry.ask}`);
        break;
      case "resumed":
        print(`        picked up at term ${entry.factIndex + 1}`);
        break;
      case "ended":
        print(`END     ${entry.reason}; the check is ${entry.outcome}`);
        break;
      default:
        break;
    }
  }
  print(`\n${(out.clockMs / 1000).toFixed(0)} s of call, ${out.played.length} lines played, ${out.played.filter((p) => p.cleared).length} cut short by her.`);
}

simulateCall({ lang, moves: mode === "hard" ? hard : easy })
  .then(show)
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
