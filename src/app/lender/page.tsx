import Link from "next/link";
import { followupEnabled } from "@/app/api/_lib/case-followup";
import { REVIEWERS } from "@/app/api/_lib/record-review";
import { LetterReview } from "@/components/compliance/LetterReview";
import { getConfig } from "@/lib/config";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sanction letter review · Samjha" };

export default function LenderPage() {
  const { openaiKey, serverless } = getConfig();
  const canReadPhoto = Boolean(process.env.STAGE_APP_URL && !serverless && openaiKey && followupEnabled());
  return (
    <main className="page">
      <header className="brand">
        <span className="brand-mark" lang="hi">समझा</span>
        <span className="brand-name">Samjha</span>
        <Link href="/compliance" className="link-btn ml-auto">Back to compliance</Link>
      </header>
      <h1 className="mb-2 text-3xl font-semibold">Review a sanction letter</h1>
      <p className="mb-6 text-(--fg-soft)">Demo only. Saving a draft cannot start a signing check or change the payout account.</p>
      <LetterReview reviewers={REVIEWERS} canReadPhoto={canReadPhoto} />
    </main>
  );
}
