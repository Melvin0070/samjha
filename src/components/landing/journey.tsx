"use client";

import Image from "next/image";
import { useState } from "react";
import styles from "./landing.module.css";

const STEPS = [
  {
    name: "Hear",
    title: "Hear the terms",
    text: "Samjha reads one loan term aloud at a time in Hindi, Bhojpuri, or Maithili.",
    art: "/scenes/hear.webp",
  },
  {
    name: "Say back",
    title: "Say them back",
    text: "She answers in her own words. If she misses something, Samjha explains it again.",
    art: "/scenes/say.webp",
  },
  {
    name: "Release",
    title: "Release or pause",
    text: "She says the terms back and makes her own choice about optional insurance. If a term remains unclear after retries, the branch reviews it.",
    art: "/scenes/release.webp",
  },
] as const;

export function Journey() {
  const [open, setOpen] = useState(0);
  return (
    <ol className={styles.journey}>
      {STEPS.map((step, i) => (
        <li key={step.name} data-open={open === i ? "yes" : "no"}>
          <Image src={step.art} alt="" fill sizes="(min-width: 800px) 70vw, 100vw" />
          <button type="button" aria-expanded={open === i} aria-controls={`journey-${i}`} onClick={() => setOpen(i)}>
            <span className={styles.journeyName}><span>{i + 1}</span>{step.name}</span>
          </button>
          <div id={`journey-${i}`} className={styles.journeyText} hidden={open !== i}>
            <h3>{step.title}</h3>
            <p>{step.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
