import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Landing as Home } from "./Landing";

it("R-VOICE-15 shows the illustrative cash amount and links to the voice demo", () => {
  const html = renderToStaticMarkup(createElement(Home));
  expect(html).toContain('href="/demo"');
  expect(html).toContain("₹38,600");
  expect(html).toContain("Illustrative");
  expect(html).toContain('href="#signing-preview"');
  expect(html).toContain("Explore the signing check");
});

it("R-VOICE-15 exposes the signing steps and recorded Bhojpuri prompt", () => {
  const html = renderToStaticMarkup(createElement(Home));
  expect(html).toContain("Play Bhojpuri question");
  expect(html).toContain("/audio/bho/ask.cash_in_hand.mp3");
  expect(html.match(/aria-pressed=/g)).toHaveLength(3);
  expect(html).toContain("0 of 6 terms passed");
});

it("R-VOICE-15 offers the film without loading an iframe before activation", () => {
  const html = renderToStaticMarkup(createElement(Home));
  expect(html).toContain("Play the film");
  expect(html).toContain("https://www.youtube.com/watch?v=a8tjQftM6BY");
  expect(html).not.toContain("<iframe");
});
