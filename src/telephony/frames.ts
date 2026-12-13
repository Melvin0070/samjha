// Messages we send Plivo on the stream. Pattern from sktm-voice-agent's serializer:
// pad to whole 20 ms frames, and split so no message passes 16 KB of base64.
import { FRAME_SAMPLES, MULAW_SILENCE } from "./audio";

/** Raw bytes per message: 12 KB of μ-law is 16 KB of base64, a whole number of frames. */
export const MAX_CHUNK_BYTES = FRAME_SAMPLES * 76;

export function padToFrames(ulaw: Uint8Array): Uint8Array {
  const rem = ulaw.length % FRAME_SAMPLES;
  if (rem === 0) return ulaw;
  const out = new Uint8Array(ulaw.length + FRAME_SAMPLES - rem).fill(MULAW_SILENCE);
  out.set(ulaw);
  return out;
}

export function playAudioMessages(ulaw: Uint8Array): string[] {
  const padded = padToFrames(ulaw);
  const messages: string[] = [];
  for (let at = 0; at < padded.length; at += MAX_CHUNK_BYTES) {
    const payload = Buffer.from(padded.subarray(at, at + MAX_CHUNK_BYTES)).toString("base64");
    messages.push(
      JSON.stringify({
        event: "playAudio",
        media: { contentType: "audio/x-mulaw", sampleRate: 8000, payload },
      }),
    );
  }
  return messages;
}

export function checkpointMessage(streamId: string, name: string): string {
  return JSON.stringify({ event: "checkpoint", streamId, name });
}

export function clearAudioMessage(streamId: string): string {
  return JSON.stringify({ event: "clearAudio", streamId });
}
