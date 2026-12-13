// Plivo XML for the answer route (R-TEL-6, R-TEL-16). Pure: the caller passes the origin and ticket.

const XML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};
const XML_SPECIAL = /[&<>"']/g;

export function escapeXml(text: string): string {
  return text.replace(XML_SPECIAL, (ch) => XML_ESCAPES[ch]);
}

/**
 * The first thing every call hears (R-TEL-16): an automated assistant, how to reach
 * a person, and that this is a demonstration (R-REL-4). Fixed text composed here,
 * spoken by the carrier, so no model speaks it (R-TEL-8).
 * shortcut: carrier speech, not a recorded clip; render a clip when the next paid audio run happens.
 */
export const DISCLOSURE_HI =
  "नमस्ते. यह समझा है, एक स्वचालित सहायक. यह एक प्रदर्शन कॉल है. किसी व्यक्ति से बात करने के लिए शून्य दबाइए.";
export const DISCLOSURE_LANGUAGE = "hi-IN";

/** For a number on no loan (R-TEL-20): the check runs on an example loan, and nothing about a real one is said. */
export const DEMO_NOTICE_HI = "आपका नंबर किसी ऋण से जुड़ा नहीं है. यह जाँच एक उदाहरण ऋण पर होगी.";

const speakLine = (text: string): string =>
  `<Speak voice="WOMAN" language="${DISCLOSURE_LANGUAGE}">${escapeXml(text)}</Speak>`;

const HTTPS_ORIGIN = /^https:\/\/[^/?#]+$/;

/** `spoken` is said before the stream opens: the disclosure on a call's first stream, nothing on a re-attach. */
export function streamXml(origin: string, ticket: string, spoken: readonly string[] = [DISCLOSURE_HI]): string {
  if (!HTTPS_ORIGIN.test(origin)) throw new Error("PUBLIC_BASE_URL must be an https origin");
  const wss = `wss://${origin.slice("https://".length)}/api/tel/stream/${encodeURIComponent(ticket)}`;
  const answer = `${origin}/api/tel/answer`;
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<Response>`,
    ...spoken.map(speakLine),
    `<Stream bidirectional="true" keepCallAlive="true" audioTrack="inbound" contentType="audio/x-mulaw;rate=8000">${escapeXml(wss)}</Stream>`,
    `<Redirect method="POST">${escapeXml(answer)}</Redirect>`,
    `</Response>`,
  ].join("");
}

/** Said, then the call ends: used when the phone layer cannot run. */
export function hangupXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>`;
}
