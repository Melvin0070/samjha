import { describe, expect, it } from "vitest";
import { heuristicEvidence } from "./coaching";

describe("coaching heuristic (R-FAIL-4)", () => {
  it("flags a prompt word next to a number", () => {
    expect(heuristicEvidence("बोलो आठ सौ सत्तर")).not.toBeNull();
    expect(heuristicEvidence("870 bolo")).not.toBeNull();
    expect(heuristicEvidence("bol do 870")).not.toBeNull();
  });

  it("flags the same number repeated across a prompt word", () => {
    expect(heuristicEvidence("870 बोलो 870")).not.toBeNull();
  });

  it("leaves a plain answer alone", () => {
    expect(heuristicEvidence("हर मंगलवार 870 रुपये देने हैं")).toBeNull();
    expect(heuristicEvidence("")).toBeNull();
  });
});
