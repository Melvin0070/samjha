import Link from "next/link";
import { SEED_LOAN as loan } from "@/core/loan";
import { rupees, WEEKDAY_EN } from "../facts";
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
	{ label: "Loan", value: rupees(loan.principal) },
	{ label: "Fee", value: rupees(loan.fee) },
	{
		label: "Insurance cut from the loan",
		value: rupees(loan.insurancePremium),
	},
	{ label: "In hand", value: rupees(loan.cashInHand) },
	{
		label: "Repayment",
		value: `${rupees(loan.instalment)} every ${WEEKDAY_EN[loan.instalmentDay]}, ${loan.weeks} times`,
	},
	{
		label: "She returns more than she gets",
		value: rupees(loan.totalRepayment - loan.cashInHand),
	},
];

export function Landing() {
	return (
		<main className={styles.page}>
			<header className={styles.hero}>
				<div>
					<p className={styles.brand}>Samjha</p>
					<h1 className={styles.title}>
						Say your loan back before you sign it.
					</h1>
					<p className={styles.lede}>
						A woman in a microfinance group hears a two-page loan statement read
						out in three minutes, then presses her thumb on a page she cannot
						read.
					</p>
					<div className={styles.actions}>
						<Link className={styles.primary} href="/demo">
							Try the demo
						</Link>
						<a
							className={styles.secondary}
							href={REPO_URL}
							rel="noreferrer"
							target="_blank"
						>
							Source on GitHub
						</a>
					</div>
				</div>
				<figure
					aria-label="An example exchange at signing"
					className={styles.exchange}
				>
					<p className={styles.speaker}>Samjha asks</p>
					<p className={styles.bubble}>How much money will reach your hand?</p>
					<p className={styles.speaker}>Sunita says</p>
					<p className={`${styles.bubble} ${styles.reply}`}>
						{rupees(loan.principal)}
					</p>
					<p className={`${styles.verdict} ${styles.notYet}`}>
						Not yet. {rupees(loan.principal)} is the loan. The fee and insurance
						come off first.
					</p>
					<p className={styles.speaker}>Explained again, she says</p>
					<p className={`${styles.bubble} ${styles.reply}`}>
						{rupees(loan.cashInHand)}
					</p>
					<p className={`${styles.verdict} ${styles.yes}`}>
						Said back. Next term.
					</p>
				</figure>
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
				This is a demonstration. Sunita and her figures are illustrative. No
				real borrowers or lenders are involved.
			</aside>
		</main>
	);
}
