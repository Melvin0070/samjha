# 0007. People decide; nothing automated blocks her or chases her

Applies to the planned consent, identity and helpline work (`P-CONSENT-*`, `P-ID-*`, `P-HELP-*`). Extends the rule already in R-FAIL-6 and R-REL-3, that a failing check goes to branch review.

## Context

The full product (`docs/product.md`) adds three automated judgements about a borrower: whether she chose an add-on, whether the face and voice are hers, and what she needs from the helpline. Each can be wrong, and is likelier to be wrong for exactly the women Samjha is for. Bhojpuri and Maithili recognition is unproven at a noisy meeting, and face matching on cheap phones in poor light fails older, darker-skinned women more often.

Three outside rules point the same way:

- RBI's FREE-AI report (August 2025) asks for human oversight of medium- and high-risk tasks, AI disclosure, and a human on request.
- Bihar's 2026 Act counts "automated recovery systems" as agents.
- RBI's 2027 mis-selling rule puts the check-back with a team that does not sell.

The field officer also carries a risk. If consent and identity results read as reports on named staff, the field team will resist the check, or route around it.

## Decision

- **Failure goes to a person, never to an automatic no.** A failed or uncertain identity check, a consent answer that is `unclear`, and repeated recogniser disagreement all route to branch review. None of them fails her loan on its own.
- **Not chosen means the add-on goes, not the loan.** It is held back until a person at the branch removes it or she chooses it in a fresh session.
- **Consent goes to compliance as patterns.** Results are reported by branch and product, never as reports on a named officer. Coaching flags stay as they are today: on the record, which the officer cannot clear.
- **The helpline routes; people decide.** Every case is filed for a person at the lender to decide. It says it is an AI and offers a human.
- **The helpline never collects.** It never asks for money, a PIN or an OTP, and it never calls about repayment. This is enforced in the output guard, which cuts any line containing a forbidden ask, not left to the prompt.
- **The camera is open and refusable.** Refusing it falls back to fingerprint e-KYC and never ends the check.

## Consequences

- A borrower is never refused by a model. The cost is a branch-review queue, which the pilot measures (time per borrower, pass within two tries).
- Compliance gets less detail per officer than it might want. It can still open any single record, which carries the coaching flags.
- The helpline cannot "resolve" anything on its own, so its value depends on the lender's grievance desk acting within 30 days. Pilot target: every complaint gets a reference number and a human decision within 30 days.
- Some fraud will reach branch review rather than being stopped outright. That is the intended trade.
