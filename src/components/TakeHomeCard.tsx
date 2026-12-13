"use client";

import { useEffect, useState } from "react";

const SPACES = /\s/g;

const LINES: ReadonlyArray<{ lang: string; text: string }> = [
  { lang: "hi", text: "यह नंबर कभी भी मिलाइए, अपना कर्ज़ सुनिए और सवाल पूछिए। जवाब AI देगा। किसी इंसान से बात के लिए 0 दबाइए।" },
  { lang: "bho", text: "ई नंबर पर कबो फोन करीं, आपन करजा सुनीं आ सवाल पूछीं। जवाब AI दी। आदमी से बात करे खातिर 0 दबाईं।" },
  { lang: "mai", text: "ई नंबर पर कखनो फोन करू, अपन कर्ज सुनू आ प्रश्न पूछू। उत्तर AI देत। मनुक्ख सँ गप लेल 0 दबाउ।" },
  { lang: "en", text: "Call this number anytime to hear your loan and ask questions. An AI answers; press 0 for a person." },
];

/** The number she takes home after signing (R-CALL-13). Hidden when the server has none. */
export function TakeHomeCard() {
  const [number, setNumber] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/take-home")
      .then((r) => (r.ok ? r.json() : { number: null }))
      .then((body: { number: string | null }) => { if (live) setNumber(body.number); })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);
  if (!number) return null;
  return (
    <section className="take-home pop" aria-labelledby="take-home-h">
      <h2 id="take-home-h" className="section-title">Your loan, on call</h2>
      <a className="take-home-number figure" href={`tel:${number.replace(SPACES, "")}`}>{number}</a>
      {LINES.map((l) => <p key={l.lang} lang={l.lang}>{l.text}</p>)}
      <button type="button" className="link-btn take-home-print" onClick={() => window.print()}>Print paper card</button>
    </section>
  );
}
