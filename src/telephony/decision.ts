import { STORE_PREFIX } from "@/app/api/_lib/store";
import { forbiddenSpeech } from "@/core/forbidden-speech";
import type { Lang } from "@/core/types";
import type { CallDeps } from "./call";
import { lineClip } from "./clips";
import { NOTICE_LINE } from "./notice";
import { placeCall, type PlaceDeps, type Placed } from "./place";

const LINES = {
  upheld: {
    hi: "यह डेमो है। शिकायत निवारण विभाग ने आपकी शिकायत सही मानी है।",
    bho: "ई डेमो बा। शिकायत निवारण विभाग रउआ शिकायत सही मानले बा।",
    mai: "ई डेमो अछि। शिकायत निवारण विभाग अहाँक शिकायत सही मानलक अछि।",
  },
  not_upheld: {
    hi: "यह डेमो है। शिकायत निवारण विभाग ने आपकी शिकायत स्वीकार नहीं की है।",
    bho: "ई डेमो बा। शिकायत निवारण विभाग रउआ शिकायत स्वीकार नइखे कइले।",
    mai: "ई डेमो अछि। शिकायत निवारण विभाग अहाँक शिकायत स्वीकार नहि कयलक अछि।",
  },
};
type Decision = keyof typeof LINES;
const WAIT_MS = 3 * 60_000;
const SESSION_ID = /^[\w-]{8,64}$/;
const HEX_DIGEST = /^[a-f0-9]{64}$/;
export const DECISION_PREFIX = "notice_";

export function noticeLine(lang: Lang, decision: Decision): string {
  return LINES[decision][lang];
}

export async function prepareNotice(lang: Lang, decision: Decision, speak: CallDeps["speak"]) {
  const opening = lineClip(lang, NOTICE_LINE);
  const text = noticeLine(lang, decision);
  if (!opening || !speak || forbiddenSpeech(text)) return null;
  const line = await speak(text, lang).catch(() => null);
  return line?.length ? Buffer.concat([opening, line]) : null;
}

// Keep only generated demo lines in the worker. An expired or lost announcement
// must hang up silently instead of starting the ordinary six-term check.
export function decisionCalls(speak: CallDeps["speak"]) {
  const clips = new Map<string, { lang: Lang; audio: Uint8Array }>();
  return {
    take(ref: string, lang: Lang) {
      const clip = clips.get(ref);
      return clip?.lang === lang ? clip.audio : null;
    },
    finish(ref: string) { clips.delete(ref); },
    async place(deps: PlaceDeps, lang: Lang, body: Record<string, unknown>): Promise<Placed> {
      const { decision, sessionId, ledgerHead, notificationId } = body;
      if (Object.keys(body).length !== 5 || typeof notificationId !== "string" || !HEX_DIGEST.test(notificationId) || (decision !== "upheld" && decision !== "not_upheld")
        || typeof sessionId !== "string" || !SESSION_ID.test(sessionId)
        || typeof ledgerHead !== "string" || !HEX_DIGEST.test(ledgerHead)) {
        return { ok: false, status: 400, error: "invalid notification" };
      }
      if (!deps.carrier || !deps.demoPhone) return { ok: false, status: 503, error: "phone unavailable" };
      const key = STORE_PREFIX.call + "decision:" + notificationId;
      const ref = DECISION_PREFIX + deps.newRef();
      if (!await deps.store.setIfAbsent(key, ref)) {
        return { ok: false, status: 409, error: "notification already requested" };
      }
      let possiblySent = false;
      const send: PlaceDeps["send"] = async (request) => {
        // After a transport error the carrier might already be ringing the phone.
        // Only an explicit refusal can release this claim once sending starts.
        possiblySent = true;
        possiblySent = await deps.send(request);
        return possiblySent;
      };
      try {
        const audio = await prepareNotice(lang, decision, speak);
        if (!audio) return { ok: false, status: 503, error: "voice unavailable" };
        clips.set(ref, { lang, audio });
        setTimeout(() => clips.delete(ref), WAIT_MS).unref();
        return await placeCall({ ...deps, newRef: () => ref, send }, { sessionId, ledgerHead, lang });
      } finally {
        if (!possiblySent) {
          clips.delete(ref);
          await deps.store.del(key);
        }
      }
    },
  };
}
