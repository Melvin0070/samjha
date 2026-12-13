import { followupEnabled } from "@/app/api/_lib/case-followup";
import { REVIEWERS } from "@/app/api/_lib/record-review";
import { AppHeader } from "@/components/AppHeader";
import { LetterReview } from "@/components/compliance/LetterReview";
import { getConfig } from "@/lib/config";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sanction letter review · Samjha" };

export default function LenderPage() {
  const { openaiKey, serverless } = getConfig();
  const canReadPhoto = Boolean(process.env.STAGE_APP_URL && !serverless && openaiKey && followupEnabled());
  return (
    <main className="page">
      <AppHeader current="lender" />
      <h1 className="page-title">Review a sanction letter</h1>
      <p className="page-lead">Demo only. Saving a draft cannot start a signing check or change the payout account.</p>
      <LetterReview reviewers={REVIEWERS} canReadPhoto={canReadPhoto} />
    </main>
  );
}
