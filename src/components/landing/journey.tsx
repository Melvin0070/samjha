"use client";

import Image from "next/image";
import { useState } from "react";
import styles from "./landing.module.css";

const STEPS = [
  {
    name: "Need",
    title: "Start with what she needs",
    text: "Four open questions: what it is for, how much, who will use it, who will repay. If the loan is larger than she asked for, Samjha says both figures and asks which she wants.",
    art: "/scenes/field.webp",
  },
  {
    name: "Camera",
    title: "Show that she is there",
    text: "Samjha says the camera is next and why, and she can refuse. She turns her head and opens her mouth. No picture leaves the phone, and her face is not matched to any photo.",
    art: "/scenes/hero.webp",
  },
  {
    name: "Hear",
    title: "Hear the terms",
    text: "Samjha reads one loan term aloud at a time in Hindi, Bhojpuri or Maithili, and shows it as a picture.",
    art: "/scenes/hear.webp",
  },
  {
    name: "Say back",
    title: "Say them back",
    text: "She answers in her own words. If she misses something, Samjha explains it again. If someone prompts her, that answer does not count.",
    art: "/scenes/say.webp",
  },
  {
    name: "Choose",
    title: "Choose the insurance, or refuse it",
    text: "Insurance is asked as its own question, apart from the loan. If she refuses, the branch takes it off and she confirms the new cash in hand.",
    art: "/scenes/desk.webp",
  },
  {
    name: "Release",
    title: "Release or pause",
    text: "Release opens only after every term passes. If a term is still unclear after retries, a branch person takes over.",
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
