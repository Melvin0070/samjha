"use client";

import { useEffect, useState } from "react";
import type { ComplianceGroup, ComplianceSnapshot } from "@/app/api/_lib/record-compliance";
import type { FinishedOutcome, FinishedRecord } from "@/app/api/_lib/record";
import { FollowupPanel } from "../cases/FollowupPanel";
import { SealCheck } from "./SealCheck";
import { elapsed, outcomes } from "./display";
import styles from "./compliance.module.css";

const REFRESH_MS = 5000;
const READ_TIMEOUT_MS = 8000;
const outcomeKeys = Object.keys(outcomes) as FinishedOutcome[];
const time = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

const dueDate = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric",
});
const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

function useRecords(initial: ComplianceSnapshot | null) {
  const [data, setData] = useState(initial);
  const [failed, setFailed] = useState(!initial);
  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function refresh() {
      if (loading || document.hidden) return;
      loading = true;
      try {
        const response = await fetch("/api/compliance", {
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(READ_TIMEOUT_MS)]),
        });
        if (!response.ok) throw new Error("Record read failed");
        setData(await response.json());
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        loading = false;
      }
    }
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      controller.abort();
    };
  }, []);
  return { data, failed };
}

function Branches({ groups }: { groups: ComplianceGroup[] }) {
  return (
    <table className={styles.table} aria-label="Checks by branch and product">
      <thead>
        <tr>
          <th>Branch / product</th>
          <th>Checks</th>
          {outcomeKeys.map((key) => <th key={key}>{outcomes[key]}</th>)}
          <th>Insurance not chosen</th><th>Coaching flags</th><th>Identity referrals</th><th>Held offline</th><th>Median time</th>
        </tr>
      </thead>
      <tbody>
        {groups.map((group) => (
          <tr key={`${group.branch}-${group.product}-${group.seeded}`}>
            <th scope="row">
              {group.branch} <span className="tag">{group.seeded ? "Seeded demo" : "Demo"}</span>
              <small>{group.product}</small>
            </th>
            <td data-label="Checks">{group.total}</td>
            {outcomeKeys.map((key) => <td key={key} data-label={outcomes[key]}>{group.outcomes[key]}</td>)}
            <td data-label="Insurance not chosen">{group.notChosen}</td>
            <td data-label="Coaching flags">{group.coachingFlags}</td>
            <td data-label="Identity referrals">{group.identityReferrals}</td>
            <td data-label="Held offline">{group.offline}</td>
            <td data-label="Median time">{elapsed(group.medianMs)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** R-OFF-5: a flag for the reviewer only. The held time is what the phone reported. */
function OfflineHeld({ held }: { held: NonNullable<FinishedRecord["offlineHeld"]> }) {
  return (
    <section aria-label="Answers held offline">
      <h3>Answers held offline</h3>
      <p className={styles.meta}>Held on the phone without signal, graded by the server on reconnect. Held times are reported by the phone.</p>
      <ul>
        {held.map((item) => (
          <li key={`${item.factId}-${item.gradedAt}`}>
            {item.factId.replaceAll("_", " ")} · held{" "}
            {item.heldAt === "unknown" ? "at an unknown time" : <time dateTime={item.heldAt}>{time.format(new Date(item.heldAt))} IST</time>}
            {" "}· graded <time dateTime={item.gradedAt}>{time.format(new Date(item.gradedAt))} IST</time>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ComplianceView({ initial, operatorAccess }: { initial: ComplianceSnapshot | null; operatorAccess?: boolean }) {
  const { data, failed } = useRecords(initial);
  const [selectedId, select] = useState<string>();
  const records = data?.records ?? [];
  const selected = records.find((record) => record.id === selectedId) ?? records[0];
  const selectedCases = selected ? (data?.casesByRecord[selected.id] ?? []) : [];
  const completed = records.filter((record) => !record.seeded).length;

  return (
    <div className={styles.view}>
      <div className={styles.line}>
        <h1>Compliance</h1>
        {data && <p className={styles.meta}>{data.store === "memory" ? "App memory · clears on restart" : "Shared store"}</p>}
      </div>
      {failed && <p className="alert" role="alert">
        {data ? "Showing the last available records." : "Could not load the records."} Retrying automatically.
      </p>}
      {data && <>
        <p className={styles.meta}>{completed} completed here · {records.length - completed} seeded examples · All checks are demonstrations.</p>
        {data.groups.length > 0 && <Branches groups={data.groups} />}
        {!selected && <p>No checks have finished yet.</p>}
        {selected && <section>
          <h2>Check a seal</h2>
          <div className={styles.desk}>
            <div className={styles.list} role="group" aria-label="Finished checks, newest first">
              {records.map((record) => (
                <button key={record.id} aria-pressed={record.id === selected.id} onClick={() => select(record.id)}>
                  <span className={styles.line}>
                    <strong>{record.branch} · {outcomes[record.outcome]}</strong>
                    <span className="tag">{record.seeded ? "Seeded demo" : "Demo"}</span>
                    {record.identity?.next === "person" && <span className="tag">Identity referral</span>}
                    {record.offlineHeld && <span className="tag">Held offline</span>}
                  </span>
                  <span className={styles.line}>
                    <time dateTime={record.endedAt}>{time.format(new Date(record.endedAt))} IST</time>
                    <span>{record.channel === "phone" ? "Phone" : "App"} · {elapsed(Date.parse(record.endedAt) - Date.parse(record.startedAt))}</span>
                  </span>
                </button>
              ))}
            </div>
            <SealCheck key={selected.id} record={selected} onInteract={() => select(selected.id)} />
          </div>
          {selected.offlineHeld && <OfflineHeld held={selected.offlineHeld} />}
          {selectedCases.length > 0 && (
            <section aria-label="Sealed complaint addenda">
              <h3>Sealed complaint addenda</h3>
              <ul>
                {selectedCases.map((complaint) => (
                  <li key={complaint.ref}>
                    {complaint.ref} · Grievance desk · {rupees.format(complaint.amount)} extra charge reported · Due{" "}
                    <time dateTime={complaint.dueBy}>{dueDate.format(new Date(complaint.dueBy))}</time>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {operatorAccess && !selected.seeded && (selectedCases.length > 0 || selected.outcome === "passed") &&
            <FollowupPanel key={selected.id} record={selected} cases={selectedCases} onInteract={() => select(selected.id)} />}
        </section>}
      </>}
    </div>
  );
}
