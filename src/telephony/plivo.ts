// Plivo's side of the wire: the XML it fetches and the JSON messages on its
// audio stream. Pure. The format is written down in this folder's AGENTS.md;
// what a real call has not confirmed is treated as unknown here.

const TEL_MIME = "audio/x-mulaw";
const TEL_RATE = 8000;
/** Plivo takes 64 KB a message; a second of audio at a time stays far inside it. */
export const PLAY_CHUNK_BYTES = 8000;

const XML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
const XML_UNSAFE = /[&<>"']/g;

function xml(text: string): string {
  return text.replace(XML_UNSAFE, (ch) => XML_ESCAPES[ch] ?? ch);
}

/**
 * Answers a call with a two-way stream. The Redirect runs when the stream ends
 * while the call is still up, which brings the call back for a new stream.
 * Plivo filters the room's noise out of her side before it reaches us, so a
 * noisy group meeting is less likely to be heard as her voice.
 */
export function streamXml(streamUrl: string, answerUrl: string): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<Response>",
    `<Stream bidirectional="true" keepCallAlive="true" audioTrack="inbound" contentType="${TEL_MIME};rate=${TEL_RATE}" noiseCancellation="true">${xml(streamUrl)}</Stream>`,
    `<Redirect method="POST">${xml(answerUrl)}</Redirect>`,
    "</Response>",
  ].join("");
}

/** The last rung (R-TEL-21): one recorded line, played by the carrier itself, then the call ends. */
export function callbackXml(clipUrl: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Play>${xml(clipUrl)}</Play><Hangup/></Response>`;
}

/** Ends the call without a word: used when nothing may be spoken. */
export function hangupXml(): string {
  return '<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>';
}

export type CarrierEvent =
  | { type: "start"; callId: string; streamId: string }
  | { type: "media"; payload: Uint8Array }
  | { type: "key"; digit: string }
  | { type: "played"; name: string }
  | { type: "cleared" }
  | { type: "stop" };

type Json = Record<string, unknown>;

function record(value: unknown): Json | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function startOf(message: Json): CarrierEvent | null {
  const start = record(message.start);
  const callId = text(start?.callId);
  const streamId = text(start?.streamId) ?? text(message.streamId);
  return callId && streamId ? { type: "start", callId, streamId } : null;
}

function mediaOf(message: Json): CarrierEvent | null {
  const media = record(message.media);
  const payload = text(media?.payload);
  // With audioTrack="inbound" only her side arrives; anything else is dropped so Samjha never hears itself.
  const track = text(media?.track);
  if (!payload || (track !== null && track !== "inbound")) {
    return null;
  }
  return { type: "media", payload: new Uint8Array(Buffer.from(payload, "base64")) };
}

/** One text message from the stream, or null when it is not one we act on. */
export function readCarrier(raw: string): CarrierEvent | null {
  let message: Json | null;
  try {
    message = record(JSON.parse(raw));
  } catch {
    return null;
  }
  if (!message) {
    return null;
  }
  switch (message.event) {
    case "start":
      return startOf(message);
    case "media":
      return mediaOf(message);
    case "dtmf": {
      const digit = text(record(message.dtmf)?.digit);
      return digit ? { type: "key", digit } : null;
    }
    case "playedStream": {
      const name = text(message.name);
      return name ? { type: "played", name } : null;
    }
    case "clearedAudio":
      return { type: "cleared" };
    case "stop":
      return { type: "stop" };
    default:
      return null;
  }
}

/** Raw μ-law, in messages small enough for the carrier, then a mark it will acknowledge once all of it has played. */
export function playMessages(audio: Uint8Array, streamId: string, mark: string): string[] {
  const messages: string[] = [];
  for (let at = 0; at < audio.length; at += PLAY_CHUNK_BYTES) {
    const payload = Buffer.from(audio.subarray(at, at + PLAY_CHUNK_BYTES)).toString("base64");
    messages.push(JSON.stringify({ event: "playAudio", media: { contentType: TEL_MIME, sampleRate: TEL_RATE, payload } }));
  }
  messages.push(JSON.stringify({ event: "checkpoint", streamId, name: mark }));
  return messages;
}

export function clearMessage(streamId: string): string {
  return JSON.stringify({ event: "clearAudio", streamId });
}
