"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Lang } from "@/core/types";
import type { AskResponse, SessionView } from "@/lib/api-types";
import { isKeyNotSet, postAsk } from "@/client/api";
import { unlockAudio } from "@/client/audio";
import { usePlayer } from "@/client/usePlayer";
import { toWav } from "@/client/wav";

/** Questions a borrower actually asks after signing, for the officer to try without a microphone. */
const EXAMPLES: Record<Lang, { text: string; en: string }[]> = {
  hi: [
    { text: "एजेंट पाँच सौ एक्स्ट्रा माँग रहा है, सही है?", en: "The agent is asking for ₹500 extra. Is that right?" },
    { text: "देर हुई तो कितना लगेगा?", en: "How much if I am late?" },
    { text: "बीमा क्या है?", en: "What is the insurance?" },
  ],
  bho: [
    { text: "एजेंट पाँच सौ एक्स्ट्रा माँगत बा, सही बा?", en: "The agent is asking for ₹500 extra. Is that right?" },
    { text: "देर भइल त केतना लागी?", en: "How much if I am late?" },
    { text: "बीमा का ह?", en: "What is the insurance?" },
  ],
  mai: [
    { text: "एजेंट पाँच सय एक्स्ट्रा माँगैत अछि, सही अछि?", en: "The agent is asking for ₹500 extra. Is that right?" },
    { text: "देरी भेल त कतेक लागत?", en: "How much if I am late?" },
    { text: "बीमा की अछि?", en: "What is the insurance?" },
  ],
};

const TOPIC_EN: Record<string, string> = {
  extra_charge: "Not in her loan terms",
  unknown: "Not in the record: ask the branch",
  unclear: "Not heard clearly",
};

type Phase = "idle" | "starting" | "recording" | "asking";

/** A question is a sentence, not a speech; this also keeps the clip under the server's size limit. */
const MAX_QUESTION_MS = 20_000;
/** A recording smaller than this is a tap, not a question. */
const MIN_QUESTION_BYTES = 3000;

interface Props {
  view: SessionView;
  token: string;
  onBack: () => void;
}

/**
 * Ask Samjha (R-ASK-1..4): after the check, she asks about her loan by voice and
 * is answered from her own record. Nothing here needs reading: one large key to
 * ask, and the answer is spoken.
 */
export function AskScreen({ view, token, onBack }: Props) {
  const lang = view.lang;
  const { play, skip } = usePlayer();
  const [phase, setPhase] = useState<Phase>("idle");
  const [reply, setReply] = useState<AskResponse | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const limitRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const releaseMic = useCallback(() => {
    if (limitRef.current !== null) {
      window.clearTimeout(limitRef.current);
      limitRef.current = null;
    }
    for (const track of streamRef.current?.getTracks() ?? []) {
      track.stop();
    }
    streamRef.current = null;
    recorderRef.current = null;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Leaving mid-question: nothing is sent, and the recorder must not call back into a screen that is gone.
      if (recorderRef.current) {
        recorderRef.current.onstop = null;
      }
      releaseMic();
    };
  }, [releaseMic]);

  const ask = useCallback(
    async (question: Parameters<typeof postAsk>[1]) => {
      setPhase("asking");
      setNotice(null);
      try {
        const answer = await postAsk(token, question);
        // Left while the answer was on its way: it must not be spoken over the next screen.
        if (!mountedRef.current) {
          return;
        }
        setReply(answer);
        void play([answer.answer]);
      } catch (err) {
        setNotice(
          isKeyNotSet(err, "asr")
            ? "Speech key not set: type the question or use an example."
            : "Could not answer that. Try again.",
        );
      } finally {
        setPhase("idle");
      }
    },
    [play, token],
  );

  const startRecording = useCallback(async () => {
    skip([]);
    setNotice(null);
    // Not "idle" while the microphone is being opened, so a second tap cannot open a second one.
    setPhase("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return;
      }
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => chunks.push(event.data);
      recorder.onstop = () => {
        const recorded = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        releaseMic();
        if (recorded.size < MIN_QUESTION_BYTES) {
          setPhase("idle");
          setNotice("That was too short. Tap Ask, let her speak, then tap again.");
          return;
        }
        setPhase("asking");
        // WAV, so that both recognisers accept it; if the browser cannot convert, one reading is still an answer.
        void toWav(recorded)
          .catch(() => recorded)
          .then((blob) => ask({ kind: "audio", blob }));
      };
      recorderRef.current = recorder;
      recorder.start();
      limitRef.current = window.setTimeout(() => {
        if (recorder.state === "recording") {
          recorder.stop();
        }
      }, MAX_QUESTION_MS);
      setPhase("recording");
    } catch {
      releaseMic();
      setPhase("idle");
      setNotice("Microphone not available: type the question or use an example.");
    }
  }, [ask, releaseMic, skip]);

  const onKey = () => {
    // The answer is spoken after awaits, outside this tap, which iOS allows only once primed here.
    unlockAudio();
    if (phase === "recording") {
      // The phase changes only when onstop fires, so a quick second tap finds it already stopping.
      if (recorderRef.current?.state === "recording") {
        recorderRef.current.stop();
      }
    } else if (phase === "idle") {
      void startRecording();
    }
  };

  const keyLabel = {
    idle: "Ask",
    starting: "Opening the microphone…",
    recording: "Stop and send",
    asking: "Checking her record…",
  }[phase];

  return (
    <div className="result-grid">
      <div className="result-main">
        <header className="verdict" data-scene="ask">
          <div className="verdict-card">
          <h1>Ask Samjha</h1>
          <p>She asks about her loan by voice. Every answer comes from her own record, never from a guess.</p>
          <p>
            <span lang="hi">{view.loan.borrowerName}</span>
          </p>
          </div>
        </header>

        <section className="dock" aria-live="polite">
          <button type="button" className="key key-voice key-wide" disabled={phase === "asking" || phase === "starting"} aria-pressed={phase === "recording"} onClick={onKey}>
            {keyLabel}
          </button>
          {notice && (
            <p className="release-note" data-ok="no">
              {notice}
            </p>
          )}
          <button type="button" className="link-btn" onClick={onBack}>
            Back to the result
          </button>
        </section>

        <section aria-labelledby="ask-examples-h">
          <h2 id="ask-examples-h" className="section-title">
            Or try a question
          </h2>
          <ul className="stack">
            {EXAMPLES[lang].map((example) => (
              <li key={example.text} className="stack-item">
                <button type="button" className="ask-example" disabled={phase !== "idle"} onClick={() => {
                    unlockAudio();
                    void ask({ kind: "text", text: example.text });
                  }}>
                  <span lang={lang}>{example.text}</span>
                </button>
                <span className="stack-label">{example.en}</span>
              </li>
            ))}
          </ul>
          <form
            className="ask-typed"
            onSubmit={(event) => {
              event.preventDefault();
              unlockAudio();
              if (typed.trim() !== "" && phase === "idle") {
                void ask({ kind: "text", text: typed });
                setTyped("");
              }
            }}
          >
            <label htmlFor="ask-typed-input" className="section-title">
              Or type her question
            </label>
            <input id="ask-typed-input" value={typed} onChange={(event) => setTyped(event.target.value)} maxLength={300} />
            <button type="submit" className="link-btn" disabled={phase !== "idle" || typed.trim() === ""}>
              Send
            </button>
          </form>
        </section>
      </div>

      <section className="result-side" aria-labelledby="ask-answer-h" aria-live="polite">
        <div>
          <div className="ledger-head">
            <h2 id="ask-answer-h" className="section-title">
              Answer
            </h2>
            {reply && TOPIC_EN[reply.topic] && (
              <span className="tag" data-tone={reply.topic === "extra_charge" ? "bad" : "warn"}>
                {TOPIC_EN[reply.topic]}
              </span>
            )}
          </div>
          {reply ? (
            <ol className="ledger">
              <li className="turn" data-speaker="borrower">
                <div className="turn-meta">
                  <span>She asked</span>
                </div>
                <p lang={lang}>{reply.heard || "…"}</p>
              </li>
              <li className="turn" data-speaker="samjha">
                <div className="turn-meta">
                  <span>Samjha, from her record</span>
                </div>
                <p lang={lang}>{reply.answer.text}</p>
                <p className="turn-en">{reply.answerEn}</p>
              </li>
            </ol>
          ) : (
            <p className="release-note">Nothing asked yet.</p>
          )}
        </div>
      </section>
    </div>
  );
}
