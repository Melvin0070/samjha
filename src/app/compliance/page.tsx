import Link from "next/link";
import { followupEnabled } from "@/app/api/_lib/case-followup";
import { getComplianceSnapshot } from "@/app/api/_lib/record-compliance";
import { ComplianceView } from "@/components/compliance/ComplianceView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Compliance · Samjha" };

export default async function CompliancePage() {
  const initial = await getComplianceSnapshot().catch(() => null);
  return (
    <main className="page">
      <header className="brand">
        <span className="brand-mark" lang="hi">समझा</span>
        <span className="brand-name">Samjha</span>
        <Link className="link-btn ml-auto" href="/">Back to the check</Link>
      </header>
      <ComplianceView initial={initial} operatorAccess={followupEnabled()} />
    </main>
  );
}
