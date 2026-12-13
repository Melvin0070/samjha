import { answerFor } from "@/core/fixtures";
import { SECOND_LOAN, SEED_LOAN } from "@/core/loan";
import { sampleAnswers } from "@/core/samples";
import { createSession, step } from "@/core/session";
import { signingSample } from "@/core/signing-samples";
import { FACT_ORDER, type Loan } from "@/core/types";
import { buildFinishedRecord, type FinishedRecord } from "./record";

const MS_PER_SECOND = 1000;
const FIRST_ANSWERS = FACT_ORDER.map((id) => sampleAnswers(id, "hi").find((sample) => sample.kind === "correct")!.text);
const SECOND_ANSWERS = [
  "चौबीस हज़ार एक सौ मिलेगा", "पाँच सौ साठ रुपये शुक्रवार को", "पचास हफ्ते",
  "अट्ठाईस हज़ार लौटाने हैं", "मर गई तो लोन माफ हो जाएगा", "तीस रुपये",
];

interface Example {
  id: string;
  loan: Loan;
  channel: FinishedRecord["channel"];
  start: string;
  seconds: number;
  answers: string[];
  signing?: boolean;
  hangup?: boolean;
}

const examples: Example[] = [
  { id: "choice", loan: SEED_LOAN, channel: "app", start: "11:10", seconds: 240, signing: true,
    answers: [...FIRST_ANSWERS, signingSample("hi", "consent").text] },
  { id: "terms", loan: SEED_LOAN, channel: "phone", start: "11:00", seconds: 180, answers: FIRST_ANSWERS },
  { id: "review", loan: SEED_LOAN, channel: "app", start: "10:50", seconds: 300,
    answers: ["बोलो अड़तीस हज़ार छह सौ", "पता नहीं", "पता नहीं", "पता नहीं"] },
  { id: "second", loan: SECOND_LOAN, channel: "app", start: "10:40", seconds: 210, answers: SECOND_ANSWERS },
  { id: "declined", loan: SECOND_LOAN, channel: "app", start: "10:30", seconds: 45, signing: true,
    answers: ["मुझे लोन नहीं चाहिए"] },
  { id: "hangup", loan: SECOND_LOAN, channel: "phone", start: "10:20", seconds: 90,
    answers: SECOND_ANSWERS.slice(0, 2), hangup: true },
];

// Replay illustrative answers through the keyless judge once. No seeded session
// enters the app's session registry, the release route or the store.
const sessions = examples.map(({ id, loan, channel, start, seconds, answers, signing, hangup }) => {
  const startMs = Date.parse(`2026-12-12T${start}:00+05:30`);
  const at = (fraction: number) => new Date(startMs + seconds * MS_PER_SECOND * fraction).toISOString();
  let { state } = createSession(loan, "hi", `example-${id}`, at(0), signing ? "signing" : undefined);
  for (const [index, text] of answers.entries()) {
    const ts = at((index + 1) / (answers.length + 1));
    state = step(state, { ...answerFor(state, text), ts, channel: channel === "phone" ? "phone" : "sample" }).state;
  }
  return { state, channel, hangup, endedAt: at(1) };
});

export function complianceExamples(): FinishedRecord[] {
  return sessions.map(({ state, channel, hangup, endedAt }) => {
    const record = buildFinishedRecord(state, {
      channel, endedAt, seeded: true, outcome: hangup ? "not_finished" : undefined,
    });
    if (!record) throw new Error("Incomplete compliance example");
    return record;
  });
}
