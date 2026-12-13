import { describe, expect, it } from "vitest";
import { FRAME_SAMPLES, MULAW_SILENCE } from "./audio";
import { checkpointMessage, clearAudioMessage, MAX_CHUNK_BYTES, padToFrames, playAudioMessages } from "./frames";

const MAX_MESSAGE_BYTES = 16 * 1024;

describe("outgoing stream messages (R-TEL-2)", () => {
  it("R-TEL-2: pads a clip to whole 20 ms frames with silence", () => {
    const out = padToFrames(new Uint8Array(FRAME_SAMPLES + 1).fill(1));
    expect(out.length).toBe(FRAME_SAMPLES * 2);
    expect(out[out.length - 1]).toBe(MULAW_SILENCE);
  });

  it("R-TEL-2: splits a long clip into playAudio messages of at most 16 KB that rebuild the clip", () => {
    const clip = new Uint8Array(MAX_CHUNK_BYTES * 3 + 5).map((_, i) => i % 251);
    const msgs = playAudioMessages(clip);
    expect(msgs).toHaveLength(4);
    const bytes: number[] = [];
    for (const m of msgs) {
      expect(m.length).toBeLessThanOrEqual(MAX_MESSAGE_BYTES);
      const parsed = JSON.parse(m);
      expect(parsed.event).toBe("playAudio");
      expect(parsed.media).toMatchObject({ contentType: "audio/x-mulaw", sampleRate: 8000 });
      bytes.push(...Buffer.from(parsed.media.payload, "base64"));
    }
    expect(bytes.length % FRAME_SAMPLES).toBe(0);
    expect(bytes.slice(0, clip.length)).toEqual([...clip]);
  });

  it("R-TEL-2: checkpoint and clearAudio carry the stream id", () => {
    expect(JSON.parse(checkpointMessage("s1", "greeting"))).toEqual({ event: "checkpoint", streamId: "s1", name: "greeting" });
    expect(JSON.parse(clearAudioMessage("s1"))).toEqual({ event: "clearAudio", streamId: "s1" });
  });
});
