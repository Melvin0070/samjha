import { describe, expect, it } from "vitest";
import { ANSWER_GRACE_MS, continuesAnswer, decideAnswer, heardOverRecording, MIN_ANSWER_MS, RECORDING_ECHO_MS } from "./answer";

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

describe("continuesAnswer", () => {
  it("R-VOICE-7: an answer the turn detection split at a pause is taken as one answer", () => {
    expect(continuesAnswer(2000, 2000 + ANSWER_GRACE_MS)).toBe(true);
    expect(continuesAnswer(2000, 2100)).toBe(true);
  });

  it("R-VOICE-7: speech after a longer silence, or with no answer paused, starts a new turn", () => {
    expect(continuesAnswer(2000, 2001 + ANSWER_GRACE_MS)).toBe(false);
    expect(continuesAnswer(null, 2000)).toBe(false);
  });
});

describe("heardOverRecording", () => {
  it("R-VOICE-9: a recording's own start echoing into the microphone is not taken for her answer", () => {
    expect(heardOverRecording(1000, 1000 + RECORDING_ECHO_MS)).toBe(false);
  });

  it("R-VOICE-8: she can still interrupt a recording once it is under way, or speak when none plays", () => {
    expect(heardOverRecording(1000, 1001 + RECORDING_ECHO_MS)).toBe(true);
    expect(heardOverRecording(null, 1000)).toBe(true);
  });
});
