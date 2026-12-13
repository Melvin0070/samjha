// Leading silence costs a caller dead air before every line. Ported from
// sktm-voice-agent's tts_audio.py: keep 30 ms before the first sample louder than 200.
// No imports, so scripts/telephony-audio.mjs can load it directly with Node's type stripping.

export const TRIM_THRESHOLD = 200;
export const TRIM_KEEP_MS = 30;
const MS_PER_SECOND = 1000;

export function trimLeadingSilence(pcm: Int16Array, rate: number): Int16Array {
  const keep = Math.round((rate * TRIM_KEEP_MS) / MS_PER_SECOND);
  for (let i = 0; i < pcm.length; i += 1) {
    if (Math.abs(pcm[i] ?? 0) > TRIM_THRESHOLD) return pcm.subarray(Math.max(0, i - keep));
  }
  return pcm;
}
