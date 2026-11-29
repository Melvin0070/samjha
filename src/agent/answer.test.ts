import { describe, expect, it } from "vitest";
import { decideAnswer, MIN_ANSWER_MS } from "./answer";

describe("decideAnswer", () => {
  it("R-FAIL-2: speech long enough to be an answer is sent for grading, interrupted or not", () => {
    expect(decideAnswer(MIN_ANSWER_MS, true, false)).toBe("submit");
    expect(decideAnswer(MIN_ANSWER_MS * 4, true, true)).toBe("submit");
  });

  it("R-FAIL-2: a cough that cut Samjha off gets the lines again, not silence", () => {
    expect(decideAnswer(MIN_ANSWER_MS - 1, true, true)).toBe("say-again");
  });

  it("R-FAIL-2: a cough while she was being listened to changes nothing", () => {
    expect(decideAnswer(MIN_ANSWER_MS - 1, true, false)).toBe("ignore");
  });

  it("R-FAIL-2: with no audio captured there is nothing to send, however long the turn", () => {
    expect(decideAnswer(MIN_ANSWER_MS * 4, false, false)).toBe("ignore");
    expect(decideAnswer(MIN_ANSWER_MS * 4, false, true)).toBe("say-again");
  });
});
