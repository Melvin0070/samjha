import Image from "next/image";
import Link from "next/link";
import { SEED_LOAN as loan } from "@/core/loan";
import { LandingFilm } from "./landing-film";
import { SigningPreview } from "./signing-preview";
import styles from "./landing.module.css";

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const principal = money.format(loan.principal);
const cash = money.format(loan.cashInHand);
const deductions = money.format(loan.fee + loan.insurancePremium);

function DemoLink({ label = "Try the signing demo" }: { label?: string }) {
  return <Link href="/demo" className={styles.button}>{label}<span aria-hidden="true">↗</span></Link>;
}

export function Landing() {
  return (
    <div className={styles.site}>
      <header className={styles.nav}>
        <Link href="/" className={styles.brand}><span aria-hidden="true">◖◌◗</span> Samjha</Link>
        <nav aria-label="Main navigation"><a href="#how-it-works">How it works</a><a href="#film">Watch the film</a><a href="#for-lenders">For lenders</a></nav>
        <DemoLink label="Try demo" />
      </header>
      <main>
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className={styles.heroCopy}>
            <p className={styles.label}>Voice checks for microfinance teams</p>
            <h1 id="hero-title">Before you release a loan, <em>hear it back.</em></h1>
            <p>Samjha explains the terms aloud and checks what the borrower says in her own words.</p>
            <div className={styles.heroActions}><DemoLink /><a href="#film">Watch the film ↓</a></div>
            <small>Sample loan. No real payout.</small>
          </div>
          <figure className={styles.heroArt}>
            <Image src="/signing-wave.webp" alt="A copper voice wave folds into a checkmark against a graphite background." width={745} height={674} sizes="(max-width: 740px) 90vw, 54vw" priority />
            <figcaption><span className={styles.label}>Sunita · Illustrative answer</span><br /><q>I’ll get {cash} in hand.</q></figcaption>
          </figure>
        </section>
        <section id="signing-preview" className={styles.walkthrough} aria-labelledby="walkthrough-title">
          <p className={styles.label}>Interactive product preview</p>
          <h2 id="walkthrough-title">One conversation. A clear next step.</h2>
          <p>Hear the question, then see what changes when Sunita says the amount back.</p>
          <SigningPreview principal={principal} cash={cash} fee={money.format(loan.fee)} insurance={money.format(loan.insurancePremium)} />
        </section>
        <section id="how-it-works" className={styles.section} aria-labelledby="example-title">
          <p className={styles.label}>The signing moment</p>
          <h2 id="example-title">A signature can’t tell you this.</h2>
          <p>Ask Sunita how much she’ll receive. Listen to what changes.</p>
          <ol className={styles.story}>
            <li><span className={styles.label}>01 / First answer</span><strong>{principal}</strong><p>Sunita names the loan amount.</p></li>
            <li><span className={styles.label}>02 / Samjha explains</span><strong>{deductions}</strong><p>{money.format(loan.fee)} fee + {money.format(loan.insurancePremium)} insurance.</p></li>
            <li><span className={styles.label}>03 / She says it back</span><strong>{cash}</strong><p>Now she names what she’ll receive.</p></li>
          </ol>
        </section>
        <section id="film" className={styles.cinema} aria-labelledby="film-title">
          <div className={styles.cinemaIntro}>
            <p className={styles.label}>The Samjha film</p>
            <h2 id="film-title">See the signing moment.</h2>
            <p>Watch the film, then try the same signing check yourself.</p>
          </div>
          <LandingFilm />
        </section>
        <section className={`${styles.section} ${styles.flow}`} aria-labelledby="flow-title">
          <div><p className={styles.label}>What happens at signing</p><h2 id="flow-title">The borrower speaks. The lender knows what to do next.</h2></div>
          <div className={styles.flowCards}>
            <details open><summary>01 <span>Hear the terms</span></summary><p>Samjha reads one loan term aloud at a time in Hindi, Bhojpuri, or Maithili.</p></details>
            <details><summary>02 <span>Say them back</span></summary><p>She answers in her own words. If she misses something, Samjha explains it again.</p></details>
            <details><summary>03 <span>Release or pause</span></summary><p>She says the terms back and makes her own choice about optional insurance. If a term remains unclear after retries, the branch reviews it.</p></details>
          </div>
        </section>
        <section id="for-lenders" className={`${styles.section} ${styles.lenders}`} aria-labelledby="lenders-title">
          <div><p className={styles.label}>For lending teams</p><h2 id="lenders-title">Know when to release.<br />And when to pause.</h2></div>
          <dl><dt>An answer still unclear?</dt><dd>Samjha explains again. If a term still doesn’t pass, the loan stays locked for branch review.</dd><dt>Need to review what happened?</dt><dd>The conversation and each check’s outcome are kept in a verifiable record.</dd></dl>
        </section>
        <section className={styles.cta} aria-labelledby="cta-title">
          <p className={styles.label}>Try it as a borrower</p><h2 id="cta-title">Would you sign this loan?</h2>
          <p>Go through Sunita’s signing check. No real loan or payout.</p><DemoLink />
        </section>
      </main>
      <footer className={styles.footer}><strong>Samjha</strong><small>Illustrative loan. No real borrower data.</small></footer>
    </div>
  );
}
