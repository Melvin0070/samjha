"use client";

import Image from "next/image";
import { useState } from "react";
import type { LetterDraft } from "@/app/api/_lib/record-review";
import { rupees, WEEKDAY_EN } from "../facts";

interface Props {
  reviewers: string[];
  canReadPhoto: boolean;
}

interface Receipt {
  id: string;
  reviewer: string;
  reviewedAt: string;
}

const REVIEW = "/api/records/review";

async function submit<T>(path: string, body: object, officerCode?: string): Promise<T> {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (officerCode) headers.set("Authorization", `Bearer ${officerCode}`);
  const response = await fetch(path, { method: "POST", headers, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "The review request failed.");
  return data;
}

function Figures({ draft }: { draft: LetterDraft }) {
  const f = draft.figures;
  const rows = [
    ["Principal", rupees(f.principal)], ["Processing fee", rupees(f.fee)],
    ["Insurance premium", rupees(f.insurancePremium)], ["Cash in hand", rupees(f.cashInHand)],
    ["Weekly instalment", rupees(f.instalment)], ["Collection day", WEEKDAY_EN[f.instalmentDay]],
    ["Number of weeks", f.weeks], ["Total repayment", rupees(f.totalRepayment)],
    ["Late penalty per missed week", rupees(f.latePenaltyPerWeek)], ["Cooling-off period", `${f.coolingOffDays} days`],
  ];
  return (
    <>
      <h2 className="text-xl font-semibold">{draft.source === "photo" ? "Extracted figures" : "Prefilled example"}</h2>
      <dl className="mt-2">
        {rows.map(([name, value]) => (
          <div key={name} className="flex justify-between gap-4 border-b border-(--line) py-1.5">
            <dt className="text-(--fg-soft)">{name}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {draft.problem ? <p className="pt-3 text-(--sindoor-soft)" role="alert">{draft.problem}</p> : (
        <div className="mt-3 text-sm text-(--tota-soft)">
          <p>Cash in hand · {rupees(f.principal)} − {rupees(f.fee)} − {rupees(f.insurancePremium)} = {rupees(f.cashInHand)}</p>
          <p>Total repayment · {rupees(f.instalment)} × {f.weeks} = {rupees(f.totalRepayment)}</p>
        </div>
      )}
    </>
  );
}

export function LetterReview({ reviewers, canReadPhoto }: Props) {
  const [draft, setDraft] = useState<LetterDraft | null>(null);
  const [reviewer, setReviewer] = useState("");
  const [officerCode, setOfficerCode] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function review(source: LetterDraft["source"]) {
    setError("");
    setReviewer("");
    setOfficerCode("");
    setBusy(true);
    try {
      setDraft(await submit<LetterDraft>(REVIEW, { source }, source === "photo" ? officerCode.trim() : undefined));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open the draft.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!draft || !reviewer || draft.problem || busy) return;
    setError("");
    setBusy(true);
    try {
      setReceipt(await submit<Receipt>(`${REVIEW}/confirm`, { id: draft.id, reviewer, confirmed: true }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the draft.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mb-10 grid items-start gap-6 md:grid-cols-2" aria-label="Illustrative lender review">
      <a href="/sanction-example.png" target="_blank" rel="noopener noreferrer">
        <Image unoptimized width={860} height={1050} src="/sanction-example.png" className="w-full" alt="Open the illustrative sanction letter in a new tab" />
      </a>
      <div className="pop flex flex-col gap-4 p-5">
        {draft ? <Figures draft={draft} /> : (
          <>
            <h2 className="text-xl font-semibold">Training copy</h2>
            <p>Compare the letter with the candidate figures. This demo accepts only the supplied synthetic letter.</p>
            <button type="button" disabled={busy} className="key" onClick={() => void review("example")}>Open prefilled example</button>
            <p className="text-sm text-(--fg-soft)">The example uses saved figures. It skips image extraction.</p>
            {canReadPhoto && (
              <>
                <label>
                  Officer code
                  <input type="password" autoComplete="off" value={officerCode} disabled={busy}
                    className="mt-1 block w-full border border-(--fg-soft) bg-(--ground) p-3"
                    onChange={(event) => setOfficerCode(event.currentTarget.value)} />
                </label>
                <button type="button" className="key key-quiet" disabled={busy || !officerCode.trim()} onClick={() => void review("photo")}>Read the image with OpenAI</button>
                <p className="text-sm text-(--fg-soft)">This sends the sample image to OpenAI and uses paid API credit.</p>
              </>
            )}
          </>
        )}
        {draft && !draft.problem && !receipt && (
          <>
            <label>
              Demo reviewer · no sign-in
              <select value={reviewer} disabled={busy} className="mt-1 block w-full border border-(--fg-soft) bg-(--ground) p-3"
                onChange={(event) => setReviewer(event.currentTarget.value)}>
                <option value="">Choose a reviewer</option>
                {reviewers.map((name) => <option key={name}>{name}</option>)}
              </select>
            </label>
            <button type="button" className="key" disabled={!reviewer || busy} onClick={() => void save()}>Confirm figures and save draft</button>
          </>
        )}
        {receipt && <p role="status" className="text-(--tota-soft)">Reviewed draft saved by {receipt.reviewer} · {new Date(receipt.reviewedAt).toLocaleString()}</p>}
        {busy && <p role="status">Working…</p>}
        {error && <p role="alert" className="text-(--sindoor-soft)">{error}</p>}
        {draft && <button type="button" disabled={busy} className="link-btn self-start"
          onClick={() => { setDraft(null); setReceipt(null); setError(""); }}>Back to the letter</button>}
      </div>
    </section>
  );
}
