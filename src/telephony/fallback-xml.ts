import type { SessionState } from "@/core/types";

const XML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
const XML_SPECIAL = /[&<>"']/g;
const RECORD_MAX_SEC = 20;
const RECORD_SILENCE_SEC = 3;

function esc(s: string): string {
  return s.replace(XML_SPECIAL, (c) => XML_ESCAPES[c] ?? c);
}

/** One line played, one answer recorded, then back to `action` to grade it with the same engine (R-TEL-14). */
export function playAndRecordXml(clipUrl: string, action: string): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?><Response>` +
    `<Play>${esc(clipUrl)}</Play>` +
    `<Record action="${esc(action)}" method="POST" fileFormat="wav" maxLength="${RECORD_MAX_SEC}" ` +
    `timeout="${RECORD_SILENCE_SEC}" playBeep="false" finishOnKey="none"/>` +
    `</Response>`
  );
}

/** The last rung: say a person will call back, then hang up. The request is recorded by the caller (R-TEL-14). */
export function callbackXml(clipUrl: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Play>${esc(clipUrl)}</Play><Hangup/></Response>`;
}

/** A hang-up mid-check: keep everything as it stands and mark it not finished; nothing passes (R-TEL-17). */
export function sealOnHangup(session: SessionState): SessionState {
  if (session.status !== "active") {
    return session;
  }
  return { ...session, status: "not_finished" };
}
