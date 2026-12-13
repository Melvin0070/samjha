import { describe, expect, it } from "vitest";
import { readYesNo } from "./yes-no";

describe("readYesNo (R-CONSENT-11)", () => {
  it.each([
    "हाँ", "हां जी", "जी", "जी हाँ, सही है", "हँ, ठीक बा", "हँ सही अछि", "haan ji", "Haan, sahi hai", "yes", "Yes, that's right", "बिल्कुल",
  ])("reads %s as yes", (text) => expect(readYesNo(text)).toBe("yes"));

  it.each([
    "नहीं", "जी नहीं", "ना, गलत बा", "नहि, गलत अछि", "नै", "nahi", "Nahin ji galat hai", "no", "No, that's wrong", "I never asked for insurance", "बीमा नहीं चाहिए मुझे",
  ])("reads %s as no", (text) => expect(readYesNo(text)).toBe("no"));

  it.each([
    "", "   ", "हाँ नहीं", "haan... nahi", "yes no", "हाँ?", "क्या?", "kya matlab", "what do you mean", "पता नहीं", "मालूम नहीं", "pata nahi", "I don't know", "not sure", "शायद", "maybe yes", "बोलो हाँ", "bol do haan", "say yes", "उसने कहा कि हाँ बोल दो", "hmm", "ई का ह",
  ])("reads %s as unclear", (text) => expect(readYesNo(text)).toBe("unclear"));
});
