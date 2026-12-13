import { describe, expect, it } from "vitest";
import { DISCLOSURE_HI, streamXml } from "./xml";

describe("answer XML (R-TEL-6, R-TEL-16)", () => {
  const xml = streamXml("https://samjha.example", "abc.123.sig");

  it("R-TEL-16: the first thing said is the disclosure: automated, a demonstration, press zero for a person", () => {
    expect(xml.indexOf("<Speak")).toBeLessThan(xml.indexOf("<Stream"));
    expect(xml).toContain(DISCLOSURE_HI);
    for (const words of ["स्वचालित सहायक", "प्रदर्शन", "शून्य दबाइए"]) expect(DISCLOSURE_HI).toContain(words);
  });

  it("R-TEL-6: streams to our ticket's path, two-way 8 kHz mu-law, then redirects to answer", () => {
    expect(xml).toContain(
      '<Stream bidirectional="true" keepCallAlive="true" audioTrack="inbound" contentType="audio/x-mulaw;rate=8000">wss://samjha.example/api/tel/stream/abc.123.sig</Stream>',
    );
    expect(xml).toMatch(/<\/Stream><Redirect method="POST">https:\/\/samjha\.example\/api\/tel\/answer<\/Redirect><\/Response>$/);
  });

  it("R-TEL-6: refuses an origin that is not plain https", () => {
    expect(() => streamXml("http://samjha.example", "t")).toThrow(Error);
    expect(() => streamXml("https://a.example/x", "t")).toThrow(Error);
  });
});
