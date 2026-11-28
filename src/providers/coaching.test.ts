import { describe, expect, it } from "vitest";
import { heuristicEvidence } from "./coaching";

const FLAGGED = [
  "बोलो आठ सौ सत्तर",
  "870 bolo",
  "bol do 870",
  "ब‌ोलो 870",
  "बोल 870",
  "दोहराओ 870",
  "बताओ 870",
  "कहिए 870",
  "bolo na 870",
  "870 बोलो 870",
];

const CLEAN = [
  "main kya kahoon, 870 mangal ko",
  "sach bol deti hoon, 870 hai",
  "आप कहोगे तो भी 870 ही है",
  "बाजू वाली दीदी भी 870 बोल रही थी",
  "870, आप बोलिए सही है",
  "हर मंगलवार 870 रुपये देने हैं",
  "",
];

describe("coaching heuristic (R-FAIL-4)", () => {
  for (const text of FLAGGED) {
    it(`flags: ${text}`, () => {
      expect(heuristicEvidence(text)).not.toBeNull();
    });
  }
  for (const text of CLEAN) {
    it(`leaves alone: ${text || "(empty)"}`, () => {
      expect(heuristicEvidence(text)).toBeNull();
    });
  }
});
