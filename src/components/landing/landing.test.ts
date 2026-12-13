import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Landing as Home } from "./Landing";

it("R-VOICE-15 shows the illustrative cash amount and links to the voice demo", () => {
  const html = renderToStaticMarkup(createElement(Home));
  expect(html).toContain('href="/demo"');
  expect(html).toContain("₹38,600");
  expect(html).toContain("Illustrative");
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

it("R-VOICE-16 shows the whole product, and keeps what is not built apart from what is", () => {
  const html = renderToStaticMarkup(createElement(Home));
  for (const text of ["She refuses the insurance", "The same check on a call", "she can still ask", "It never decides", "Show that she is there", "The loan is ₹40,000. Why", "Ring in to hear the sample loan", "When something goes wrong"]) {
    expect(html).toContain(text);
  }
  for (const href of ["/break", "/compliance", "/lender"]) expect(html).toContain(`href="${href}"`);
  const built = html.slice(html.indexOf("What is built today"), html.indexOf("Not built yet"));
  for (const planned of ["WhatsApp", "photo", "payout"]) expect(built).not.toContain(planned);
  expect(html.slice(html.indexOf("Not built yet"))).toContain("WhatsApp");
});
