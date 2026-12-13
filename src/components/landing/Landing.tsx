import Link from "next/link";
import { SEED_LOAN as loan } from "@/core/loan";
import { rupees, WEEKDAY_EN } from "../facts";
import { LandingFilm } from "./landing-film";
import { SigningPreview } from "./signing-preview";
import styles from "./landing.module.css";

const principal = rupees(loan.principal);
const cash = rupees(loan.cashInHand);
const fee = rupees(loan.fee);
const insurance = rupees(loan.insurancePremium);
const deductions = rupees(loan.fee + loan.insurancePremium);
const instalment = rupees(loan.instalment);
const weekday = WEEKDAY_EN[loan.instalmentDay];

const signingStages = [
  { title: "Hear the terms", detail: "Samjha reads one term at a time in Hindi, Bhojpuri or Maithili.", art: styles.hear },
  { title: "Say them back", detail: "Sunita answers in her own words. When something’s unclear, Samjha explains it another way.", art: styles.replyArt },
  { title: "Release or pause", detail: "The server checks every answer. If a term still doesn’t pass, release stays locked for branch review.", art: styles.pause },
];

const capabilities = [
  { title: "Start with the actual figures", detail: "Samjha explains the amount in hand, the repayment schedule and the charges from the loan record.", icon: "₹", sample: ["Amount in hand", cash, `After ${deductions} in deductions`] },
  { title: "Ask more than yes or no", detail: "A bare ‘yes’ doesn’t pass. Ask her to explain back what she’ll receive or owe.", icon: "?", sample: ["Samjha asks", "How much will you receive in hand?"] },
  { title: "Hear her own choice", detail: "Ask whether she chose the optional insurance. An unclear answer isn’t consent.", icon: "↔", sample: ["Optional insurance", insurance, "Her choice, asked separately"] },
  { title: "Know when to pause", detail: "If a term stays unclear after retries, the loan stays locked and the branch reviews it.", icon: "Ⅱ", sample: ["Release status", "Needs branch review", "Release locked"] },
  { title: "Check the record later", detail: "A completed check leaves a sealed record of its outcome and decisions, not raw audio.", icon: "≡", sample: ["Signing record", "Outcome · Choices · Flags"] },
  { title: "Use the phone when it fits", detail: "The phone check uses the same grading rules as the app.", icon: "◖", sample: ["Phone check", "Listen. Answer aloud."] },
];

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
            <p>Samjha reads the loan terms aloud. She says them back in her own words.</p>
            <div className={styles.heroActions}><DemoLink /><a href="#film">Watch the film ↓</a></div>
            <small>Illustrative loan. No real payout.</small>
          </div>
          <div className={styles.heroArt} aria-hidden="true" />
          <ul className={styles.activity} aria-label="Illustrative signing exchange">
            <li><span aria-hidden="true">01</span><div><strong>Sunita’s first answer</strong><br />{principal} — the full loan amount.</div></li>
            <li><span aria-hidden="true">02</span><div><strong>Samjha explains</strong><br />The fee and insurance come off first.</div></li>
            <li><span aria-hidden="true">03</span><div><strong>Sunita says it back</strong><br /><q>I’ll get {cash} in hand.</q></div></li>
          </ul>
          <a className={styles.scrollCue} href="#signing-preview">Explore the signing check <span aria-hidden="true">↓</span></a>
          <small className={styles.photoCredit}>Photo illustration, not a borrower · <a href="https://commons.wikimedia.org/wiki/File:Heritage_resting_on_her_sholders,_the_future_in_her_hands.jpg">JyotiPN</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a> · cropped</small>
        </section>
        <section id="signing-preview" className={styles.walkthrough} aria-labelledby="walkthrough-title">
          <header className={styles.sectionIntro}>
            <p className={styles.kicker}>Interactive product preview</p>
            <h2 id="walkthrough-title">One conversation.<br />A clear next step.</h2>
            <p>Hear the signing question, then follow Sunita’s answer from the full loan amount to what she’ll actually receive.</p>
          </header>
          <div className={styles.workspace}>
            <div className={styles.windowBar}>
              <span className={styles.windowDots} aria-hidden="true"><i /><i /><i /></span>
              <span>Samjha / Signing workspace</span>
            </div>
            <SigningPreview principal={principal} cash={cash} fee={fee} insurance={insurance} />
          </div>
          <p className={styles.caption}>Sunita’s sample signing · No session is started</p>
        </section>
        <section id="how-it-works" className={styles.journey} aria-labelledby="flow-title">
          <header className={styles.sectionIntro}>
            <p className={styles.kicker}>How it works</p>
            <h2 id="flow-title">From the first explanation<br />to the release decision.</h2>
            <p>A signature doesn’t tell you what someone understood. Hearing her explain it back does.</p>
          </header>
          <ol className={styles.journeyCards}>
            {signingStages.map(({ title, detail, art }, index) => (
              <li key={title} className={`${styles.journeyCard} ${art}`}>
                <span className={styles.stepNumber} aria-hidden="true">0{index + 1}</span>
                <div><h3>{title}</h3><p>{detail}</p></div>
              </li>
            ))}
          </ol>
        </section>
        <section id="for-lenders" className={styles.lenders} aria-labelledby="lenders-title">
          <header className={styles.sectionIntro}>
            <p className={styles.kicker}>For lending teams</p>
            <h2 id="lenders-title">Know when to release.<br />And when to pause.</h2>
            <p>Samjha explains the terms. The server checks the answers and keeps release locked if the check hasn’t passed.</p>
          </header>
          <ul className={styles.capabilityGrid}>
            {capabilities.map(({ title, detail, icon, sample }) => (
              <li key={title} className={styles.capability}>
                <div className={styles.capabilityHeading}>
                  <span aria-hidden="true">{icon}</span>
                  <h3>{title}</h3>
                </div>
                <p>{detail}</p>
                <div className={styles.specimen}>
                  <span>{sample[0]}</span><strong>{sample[1]}</strong>
                  {sample[2] && <small>{sample[2]}</small>}
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section className={styles.examples} aria-labelledby="example-title">
          <header className={styles.sectionIntro}>
            <p className={styles.kicker}>Inside the sample loan</p>
            <h2 id="example-title">What Sunita receives.<br />What she pays back.</h2>
            <p>Every figure below comes from the illustrative loan used in the signing demo.</p>
          </header>
          <dl className={styles.loanCards}>
            <div><dt>Cash in hand</dt><dd><strong>{cash}</strong><p>{principal} loan less {fee} fee and {insurance} insurance in this example.</p></dd></div>
            <div><dt>Weekly payment</dt><dd><strong>{instalment}</strong><p>Every {weekday} for {loan.weeks} weeks. A missed week adds a {rupees(loan.latePenaltyPerWeek)} charge.</p></dd></div>
            <div><dt>Total repayment</dt><dd><strong>{rupees(loan.totalRepayment)}</strong><p>All scheduled payments combined, without late charges.</p></dd></div>
          </dl>
        </section>
        <section id="film" className={styles.cinema} aria-labelledby="film-title">
          <header className={styles.sectionIntro}>
            <p className={styles.kicker}>The Samjha film</p>
            <h2 id="film-title">See the signing moment.</h2>
            <p>Watch the film, then try the same signing check yourself.</p>
          </header>
          <LandingFilm />
        </section>
        <section className={styles.cta} aria-labelledby="cta-title">
          <div className={styles.ctaCopy}>
            <p className={styles.label}>Try it as a borrower</p>
            <h2 id="cta-title">Would you sign<br />this loan?</h2>
            <p>Go through Sunita’s signing check. No real loan or payout.</p>
            <DemoLink />
          </div>
        </section>
      </main>
      <footer className={styles.footer}>
        <div className={styles.footerNav}>
          <small>Illustrative loan. No real borrower data.</small>
          <nav aria-label="Footer navigation"><a href="#how-it-works">How it works</a><a href="#film">Watch the film</a><Link href="/demo">Try demo</Link></nav>
        </div>
        <Link href="/" className={styles.footerBrand}>Samjha</Link>
      </footer>
    </div>
  );
}
