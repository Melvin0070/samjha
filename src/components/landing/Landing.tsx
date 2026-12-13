import Image from "next/image";
import Link from "next/link";
import { SEED_LOAN as loan } from "@/core/loan";
import type { FactId } from "@/core/types";
import { Wordmark } from "../AppHeader";
import { factFace, LANG_OPTIONS } from "../facts";
import { Journey } from "./journey";
import { LandingFilm } from "./landing-film";
import { BUILT, ENDINGS, NEXT, UNDERSTANDING } from "./overview";
import { SigningPreview } from "./signing-preview";
import { WaveEdge } from "./wave-edge";
import styles from "./landing.module.css";

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const principal = money.format(loan.principal);
const cash = money.format(loan.cashInHand);
const deductions = money.format(loan.fee + loan.insurancePremium);

const SAMPLE_TERMS: { factId: FactId; passed: boolean }[] = [
  { factId: "cash_in_hand", passed: true },
  { factId: "instalment", passed: true },
  { factId: "weeks", passed: true },
  { factId: "total", passed: true },
  { factId: "insurance", passed: true },
  { factId: "penalty", passed: false },
];

function DemoLink({ label = "Try the signing demo", quiet = false }: { label?: string; quiet?: boolean }) {
  return <Link href="/demo" className={quiet ? "key key-quiet" : "key"}>{label}</Link>;
}

function Scene({ src, position = "center" }: { src: string; position?: string }) {
  return <Image className={styles.art} src={src} alt="" fill sizes="(min-width: 800px) 60vw, 100vw" style={{ objectPosition: position }} />;
}

export function Landing() {
  return (
    <div className={styles.site}>
      <header className={styles.nav}>
        <Wordmark />
        <nav aria-label="Main navigation"><a href="#how-it-works">How it works</a><a href="#for-lenders">For lenders</a><a href="#features">Features</a><a href="#film">Film</a></nav>
        <Link href="/demo" className="key key-small">Try demo</Link>
      </header>
      <main>
        <section className={styles.hero} aria-labelledby="hero-title">
          <Image
            className={styles.heroArt} src="/scenes/hero.webp" fill sizes="100vw" preload
            alt="A painted rooftop in a Bihar village. A woman in an orange sari speaks to a phone on a small table, with mustard fields behind her."
          />
          <div className={styles.heroCopy}>
            <h1 id="hero-title">Before you release a loan, hear it back.</h1>
            <p>Samjha explains the terms aloud and checks what the borrower says in her own words.</p>
            <div className={styles.actions}><DemoLink quiet /><a className={styles.glassKey} href="#film">Watch the film</a></div>
          </div>
          <figure className={styles.exchangeStack}>
            <figcaption className="visually-hidden">Illustrative exchange with a sample borrower</figcaption>
            <p><b>Samjha</b><span>How much will you receive in hand?</span></p>
            <p><b>Sunita</b><span>{principal}.</span><i className="tag" data-tone="retry">Explain again</i></p>
            <p><b>Sunita</b><span>I’ll get {cash} in hand.</span><i className="tag" data-tone="pass">Pass</i></p>
          </figure>
          <WaveEdge side="bottom" />
        </section>

        <section id="signing-preview" className={styles.section} aria-labelledby="walkthrough-title">
          <div className={styles.intro}>
            <h2 id="walkthrough-title">One conversation. <em>A clear next step.</em></h2>
            <p>Hear the question, then see what changes when Sunita says the amount back.</p>
          </div>
          <SigningPreview principal={principal} cash={cash} fee={money.format(loan.fee)} insurance={money.format(loan.insurancePremium)} />
        </section>

        <section className={styles.section} aria-labelledby="example-title">
          <div className={styles.intro}>
            <h2 id="example-title">A signature can’t tell you <em>what she understood.</em></h2>
            <p>Ask Sunita how much she’ll receive. Listen to what changes.</p>
          </div>
          <ol className={styles.story}>
            <li><span>She first says</span><strong>{principal}</strong><p>Sunita names the loan amount.</p></li>
            <li><span>Samjha explains</span><strong>−{deductions}</strong><p>{money.format(loan.fee)} fee and {money.format(loan.insurancePremium)} insurance come out first.</p></li>
            <li><span>She says it back</span><strong>{cash}</strong><p>Now she names what she’ll receive.</p></li>
          </ol>
          <p className={styles.rule}>
            Since 1 October 2024, RBI has asked lenders for an acknowledgement that the borrower understood her Key Facts Statement.{" "}
            <a href="https://rbi.org.in/Scripts/NotificationUser.aspx?Id=12663&Mode=0" target="_blank" rel="noopener noreferrer">Read the circular</a>
          </p>
        </section>

        <section id="how-it-works" className={styles.wide} aria-labelledby="flow-title">
          <div className={styles.intro}>
            <h2 id="flow-title">The borrower speaks. <em>The lender knows what to do next.</em></h2>
          </div>
          <Journey />
        </section>

        <section className={styles.section} aria-labelledby="questions-title">
          <div className={styles.intro}>
            <h2 id="questions-title">Not a memory test. <em>She has to understand it.</em></h2>
            <p>Besides the figures, the live check asks what they mean. If she gets the wrong idea, Samjha explains with an everyday example and asks about a different case.</p>
          </div>
          <ul className={styles.questions}>
            {UNDERSTANDING.map(({ sort, ask, shows }) => (
              <li key={sort}><span>{sort}</span><q>{ask}</q><p>{shows}</p></li>
            ))}
          </ul>
        </section>

        <section className={styles.section} aria-labelledby="endings-title">
          <div className={styles.intro}>
            <h2 id="endings-title">She can say no. <em>The loan changes, not her answer.</em></h2>
            <p>A check does not have to end in a release. Each ending tells the branch what to do.</p>
          </div>
          <dl className={styles.endings}>
            {ENDINGS.map((ending) => (
              <div key={ending.when}>
                <dt>{ending.when}</dt>
                <dd>{ending.then}</dd>
                <dd><span className="tag" data-tone={ending.tone}>{ending.state}</span></dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="for-lenders" className={styles.section} aria-labelledby="lenders-title">
          <div className={styles.intro}>
            <h2 id="lenders-title">Know when to release. <em>And when to pause.</em></h2>
            <p>The branch sees every term, every answer and the one thing left to do.</p>
          </div>
          <div className={styles.bento}>
            <article>
              <h3>Six terms, <em>one at a time.</em></h3>
              <p>The demo loan stays locked until she has said each one back.</p>
              <div className={styles.frame}>
                <Scene src="/scenes/field.webp" position="60% 80%" />
                <dl className={styles.glass}>
                  {SAMPLE_TERMS.map(({ factId, passed }) => {
                    const face = factFace(factId, loan);
                    return (
                      <div key={factId}>
                        <dt>{face.english}</dt>
                        <dd lang={factId === "insurance" ? "hi" : undefined}>{face.figure}</dd>
                        <dd><span className="tag" data-tone={passed ? "pass" : "retry"}>{passed ? "Pass" : "Asking"}</span></dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
              <small>Illustrative loan and answers.</small>
            </article>
            <article>
              <h3>In her language, <em>not the form’s.</em></h3>
              <p>She hears and answers in the language she speaks at home.</p>
              <div className={styles.frame}>
                <Scene src="/scenes/say.webp" position="50% 40%" />
                <ul className={`${styles.glass} ${styles.languages}`}>
                  {LANG_OPTIONS.map((o) => <li key={o.lang}><span lang={o.lang}>{o.native}</span><small>{o.english}</small></li>)}
                </ul>
              </div>
            </article>
            <article>
              <h3>Still unclear? <em>A person decides.</em></h3>
              <p>Samjha explains again. If a term still doesn’t pass, the loan stays locked for branch review.</p>
              <div className={styles.frame}>
                <Scene src="/scenes/desk.webp" position="40% 50%" />
                <div className={`${styles.glass} ${styles.note}`}>
                  <span className="tag" data-tone="bad">Needs branch review</span>
                  <p>Release is locked.</p>
                </div>
              </div>
            </article>
            <article>
              <h3>A record you can check, <em>turn by turn.</em></h3>
              <p>The conversation and each check’s outcome are sealed. Change one word in a copy and the seal breaks.</p>
              <div className={styles.frame}>
                <Scene src="/scenes/river.webp" position="70% 70%" />
                <ul className={`${styles.glass} ${styles.seals}`}>
                  <li><span>Original record</span><span className="tag" data-tone="pass">Seal verified</span></li>
                  <li><span>Copy with one word changed</span><span className="tag" data-tone="bad">Seal broken</span></li>
                </ul>
              </div>
            </article>
            <article>
              <h3>No smartphone? <em>The same check on a call.</em></h3>
              <p>She says all six terms back by voice alone. No screen, no key to press.</p>
              <div className={styles.frame}>
                <Scene src="/scenes/hear.webp" position="60% 60%" />
                <ul className={`${styles.glass} ${styles.seals}`}>
                  <li><span>On the officer’s phone</span><span>Voice and pictures</span></li>
                  <li><span>On an ordinary call</span><span>Voice only</span></li>
                  <li><span>When the signal drops</span><span>Recorded check, graded later</span></li>
                </ul>
              </div>
            </article>
            <article>
              <h3>After the money, <em>she can still ask.</em></h3>
              <p>Samjha answers from her own record. An extra charge becomes a complaint with a number and a date.</p>
              <div className={styles.frame}>
                <Scene src="/scenes/release.webp" position="50% 60%" />
                <div className={`${styles.glass} ${styles.note}`}>
                  <p>“They want ₹200 more this week.”</p>
                  <span className="tag" data-tone="pass">Agreed amount read back</span>
                </div>
              </div>
            </article>
          </div>
        </section>

        <section className={styles.section} aria-labelledby="judge-title">
          <div className={styles.judge}>
            <div>
              <h2 id="judge-title">The voice asks. <em>It never decides.</em></h2>
              <p>The AI voice only speaks lines the server gives it. It cannot pass an answer or release a loan.</p>
              <Link href="/break" className="key key-quiet">Try to break it</Link>
            </div>
            <ol>
              <li><strong>Two recognisers listen.</strong><p>If they disagree on what she said, she is asked again.</p></li>
              <li><strong>Fixed rules grade the figures.</strong><p>A number parser built for Hindi, Bhojpuri and Maithili, not a model’s opinion.</p></li>
              <li><strong>The voice is watched.</strong><p>If it says a figure the server did not give it, it is stopped and the checked line plays.</p></li>
              <li><strong>The server holds the lock.</strong><p>It checks the sealed record again before any release, and allows only one.</p></li>
            </ol>
          </div>
        </section>

        <section id="features" className={styles.section} aria-labelledby="features-title">
          <div className={styles.intro}>
            <h2 id="features-title">What is built today.</h2>
            <p>Everything here is built and runs on illustrative loans.</p>
          </div>
          <div className={styles.features}>
            {BUILT.map((group) => (
              <section key={group.title}>
                <h3>{group.title}</h3>
                <ul>{group.items.map((item) => <li key={item}>{item}</li>)}</ul>
                <Link href={group.href} prefetch={false}>{group.link}</Link>
              </section>
            ))}
          </div>
          <div className={styles.next}>
            <h3>Not built yet</h3>
            <ul>{NEXT.map((item) => <li key={item}>{item}</li>)}</ul>
          </div>
        </section>

        <section id="film" className={styles.section} aria-labelledby="film-title">
          <div className={styles.intro}>
            <h2 id="film-title">See the signing moment.</h2>
            <p>Watch the film, then try the same signing check yourself.</p>
          </div>
          <LandingFilm />
        </section>

        <section className={styles.cta} aria-labelledby="cta-title">
          <h2 id="cta-title">Would you sign this loan?</h2>
          <p>Go through Sunita’s signing check. No real loan or payout.</p>
          <DemoLink />
        </section>
      </main>
      <footer className={styles.footer}>
        <Scene src="/scenes/river.webp" position="50% 100%" />
        <WaveEdge side="top" />
        <span className={styles.giant} lang="hi" aria-hidden="true">समझा</span>
        <div className={styles.footerRow}>
          <small>Samjha. Illustrative loan. No real borrower data.</small>
          <nav aria-label="Footer"><Link href="/demo">Demo</Link><Link href="/break">Try to break it</Link><Link href="/compliance" prefetch={false}>Compliance</Link><Link href="/lender" prefetch={false}>Letters</Link></nav>
        </div>
      </footer>
    </div>
  );
}
