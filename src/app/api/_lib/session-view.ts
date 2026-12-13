import { verifyLedger } from "@/core/ledger";
import type { SessionState } from "@/core/types";
import type { SessionView } from "@/lib/api-types";
import { sealLedgerHead } from "@/lib/token";

export function toView(state: SessionState): SessionView {
  return {
    id: state.id,
    loan: state.loan,
    lang: state.lang,
    status: state.status,
    factIndex: state.factIndex,
    facts: state.facts,
    coachingFlags: state.coachingFlags,
    reviewReason: state.reviewReason,
    ...(state.signing && { signing: state.signing }),
    ledger: state.ledger,
    ledgerValid: verifyLedger(state.ledger),
    demo: state.demo === true,
    ledgerSeal: sealLedgerHead(state.ledger),
  };
}
