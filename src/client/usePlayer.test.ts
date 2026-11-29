import { describe, expect, it } from "vitest";
import { speechDeadline } from "./usePlayer";

describe("speechDeadline", () => {
  it("R-RUN-2: a browser voice that never reports the end of a line is given up on, later for longer lines", () => {
    const short = speechDeadline("हाँ");
    const long = speechDeadline("हर मंगलवार आठ सौ सत्तर रुपये भरने हैं, बावन हफ्ते तक।");
    expect(Number.isFinite(short)).toBe(true);
    expect(short).toBeGreaterThan(0);
    expect(long).toBeGreaterThan(short);
  });
});
