import { afterEach, describe, expect, it, vi } from "vitest";
import { SEED_LOAN } from "@/core/loan";
import { openaiMeaning } from "./meaning-llm";

const INPUT = { factId: "instalment" as const, loan: SEED_LOAN, lang: "hi" as const, attempt: 1, owed: ["amount", "day"] };

function modelWrites(text: string): void {
  vi.stubGlobal("fetch", async () =>
    Response.json({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ text }) }] }] }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("model-written re-explanation (R-GUARD-5, R-FAIL-1)", () => {
  it("keeps one that says only the loan's figures and day", async () => {
    modelWrites("हर मंगलवार आठ सौ सत्तर रुपये देने हैं। आप हर हफ्ते कितना देंगी?");
    await expect(openaiMeaning("sk-test").reexplain(INPUT)).resolves.toContain("आठ सौ सत्तर");
  });

  it("keeps one that works the loan's figures out aloud", async () => {
    modelWrites("चालीस हज़ार में से एक हज़ार चार सौ कटेंगे। एक हफ्ता छूटा तो पचास, दो हफ्ते छूटे तो एक सौ। हाथ में कितने मिलेंगे?");
    await expect(openaiMeaning("sk-test").reexplain(INPUT)).resolves.toContain("एक हज़ार चार सौ");
  });

  it("keeps one that uses the canned re-explanations' own figures", async () => {
    modelWrites("महीने में लगभग तीन हज़ार आठ सौ होता है, यानी आठ सौ और ऊपर से सत्तर, हर मंगलवार। हर हफ्ते कितना देंगी?");
    await expect(openaiMeaning("sk-test").reexplain(INPUT)).resolves.toContain("तीन हज़ार आठ सौ");
  });

  it("refuses one with a figure that is not in the loan", async () => {
    modelWrites("हर मंगलवार सात सौ अस्सी रुपये देने हैं। आप हर हफ्ते कितना देंगी?");
    await expect(openaiMeaning("sk-test").reexplain(INPUT)).rejects.toThrow();
  });

  it("refuses one that names another weekday", async () => {
    modelWrites("हर शुक्रवार आठ सौ सत्तर रुपये देने हैं। आप हर हफ्ते कितना देंगी?");
    await expect(openaiMeaning("sk-test").reexplain(INPUT)).rejects.toThrow();
  });
});
