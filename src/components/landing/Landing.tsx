import Link from "next/link";
import styles from "./landing.module.css";

const REPO_URL = "https://github.com/Melvin0070/samjha";

const STEPS = [
  {
    title: "She hears the terms",
    body: "At signing, each term of the loan is spoken to her, one at a time.",
  },
  {
    title: "She says them back",
    body: "In her own words, in Hindi, Bhojpuri or Maithili. The server grades every answer.",
  },
  {
    title: "Only then is the loan released",
    body: "A wrong or unsure answer gets a second explanation. The loan waits until she has said each term back.",
  },
];

const SUNITA_TERMS = [
  { label: "Loan", value: "₹40,000" },
  { label: "Fee", value: "₹800" },
  { label: "Insurance cut from the loan", value: "₹600" },
  { label: "In hand", value: "₹38,600" },
  { label: "Repayment", value: "₹870 every Tuesday, 52 times" },
  { label: "She returns more than she gets", value: "₹6,640" },
];

export function Landing() {
  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <p className={styles.brand}>Samjha</p>
        <h1 className={styles.title}>Say your loan back before you sign it.</h1>
        <p className={styles.lede}>
          A woman in a microfinance group hears a two-page loan statement read out in three
          minutes, then presses her thumb on a page she cannot read.
        </p>
        <div className={styles.actions}>
          <Link className={styles.primary} href="/demo">
            Try the demo
          </Link>
          <a className={styles.secondary} href={REPO_URL} rel="noreferrer" target="_blank">
            Source on GitHub
          </a>
        </div>
      </header>

      <section aria-labelledby="how" className={styles.section}>
        <h2 className={styles.heading} id="how">
          How it works
        </h2>
        <ol className={styles.steps}>
          {STEPS.map((step, index) => (
            <li className={styles.step} key={step.title}>
              <span aria-hidden="true" className={styles.stepNumber}>
                {index + 1}
              </span>
              <h3 className={styles.stepTitle}>{step.title}</h3>
              <p className={styles.stepBody}>{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="example" className={styles.section}>
        <h2 className={styles.heading} id="example">
          An example: Sunita Devi
        </h2>
        <p className={styles.stepBody}>
          Before her loan is released, Sunita says each of these back aloud.
        </p>
        <dl className={styles.terms}>
          {SUNITA_TERMS.map((term) => (
            <div className={styles.term} key={term.label}>
              <dt className={styles.termLabel}>{term.label}</dt>
              <dd className={styles.termValue}>{term.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <aside aria-label="Notice" className={styles.notice}>
        This is a demonstration. Sunita and her figures are illustrative. No real borrowers or
        lenders are involved.
      </aside>
    </main>
  );
}
