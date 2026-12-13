import { mulawEncode, TEL_RATE } from "./audio";

const DURATION_MS = 180;
const TONE_HZ = 520;
const PEAK_PCM = 4800;
const SAMPLES = (TEL_RATE * DURATION_MS) / 1000;

// A soft envelope avoids a click at either end of the tone.
export const GRADING_CUE = mulawEncode(Int16Array.from({ length: SAMPLES }, (_, index) => {
  const envelope = Math.sin((Math.PI * index) / SAMPLES) ** 2;
  return Math.round(PEAK_PCM * envelope * Math.sin((2 * Math.PI * TONE_HZ * index) / TEL_RATE));
}));
