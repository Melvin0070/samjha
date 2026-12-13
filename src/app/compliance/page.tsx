import { followupEnabled } from "@/app/api/_lib/case-followup";
import { getComplianceSnapshot } from "@/app/api/_lib/record-compliance";
import { AppHeader } from "@/components/AppHeader";
import { ComplianceView } from "@/components/compliance/ComplianceView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Compliance · Samjha" };

export default async function CompliancePage() {
  const initial = await getComplianceSnapshot().catch(() => null);
  return (
    <main className="page">
      <AppHeader current="compliance" />
      <ComplianceView initial={initial} operatorAccess={followupEnabled()} />
    </main>
  );
}
