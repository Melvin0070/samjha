"use client";

import { useCallback, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { FactProgress, StatedNeed } from "@/core/types";
import type { SessionResponse, SessionView } from "@/lib/api-types";
import type { Conversation, Turn } from "@/agent/conversation";
import type { Story } from "@/agent/stories";
import { useLiveConversation } from "@/agent/useLiveConversation";
import type { LiveFailure } from "@/agent/useLiveConversation";
import { useReplayConversation } from "@/agent/useReplayConversation";
import { useSigningMic } from "@/agent/useSigningMic";
import { FactPicture } from "./FactPicture";
import { shownFact, signingPhase } from "./signing-view";
import { factFace, rupees, verdictTone } from "./facts";
import { openAmounts, outcomeOf } from "./flow/steps";
import { CheckIcon, ListenIcon, MicIcon, OfficerIcon } from "./icons";
import { JudgeView } from "./JudgeView";
import { OfficerPanel } from "./OfficerPanel";
import { TalkKey } from "./TalkKey";
import type { TalkState } from "./TalkKey";

const METER_BARS = 5;

function firstName(name: string): string {
  return name.split(" ")[0] ?? name;
}

const FAILURE_TEXT: Record<LiveFailure, string> = {
  mic: "Microphone blocked. Use the officer panel.",
  key: "Live voice: key not set. Use the officer panel.",
  connection: "Live voice did not connect. Use the officer panel.",
};

const TURN_LABEL: Record<Turn, string> = {
  connecting: "Connecting the voice",
  samjha: "Samjha is speaking",
  her: "Listening for her answer",
  listening: "She is speaking",
  thinking: "Checking the answer",
  done: "Finished",
};

const HOLD_STATE: Record<Turn, TalkState> = {
  connecting: "wait",
  samjha: "ready",
  her: "ready",
  listening: "listening",
  thinking: "thinking",
  done: "wait",
};

function beadState(fact: FactProgress, isCurrent: boolean): string {
  if (fact.status !== "pending") return fact.status;
  return isCurrent ? "current" : "pending";
}

function Beads({ view, done }: { view: SessionView; done: boolean }) {
  const passed = view.facts.filter((f) => f.status === "passed").length;
  const current = shownFact(view).index;
  const consent = view.signing?.phase === "consent";
  const isCurrentBead = (f: FactProgress, i: number) => (!done && consent && i === current ? "current" : beadState(f, !done && i === view.factIndex));
  return (
    <ol className="beads" aria-label={`${passed} of ${view.facts.length} terms said back`}>
      {view.facts.map((f, i) => (
        <li key={f.factId} className="bead" data-state={isCurrentBead(f, i)} />
      ))}
    </ol>
  );
}

function orbFace(turn: Turn): ReactNode {
  if (turn === "listening") {
    return (
      <span className="meter">
        {Array.from({ length: METER_BARS }, (_, i) => (
          <i key={i} />
        ))}
      </span>
    );
  }
  if (turn === "thinking" || turn === "connecting") {
    return (
      <span className="dots">
        <i />
        <i />
        <i />
      </span>
    );
  }
  return turn === "samjha" ? <ListenIcon /> : <MicIcon />;
}

/** Shows whose turn it is. Not a control: in the open conversation she only speaks (R-VOICE-1). */
function VoiceOrb({ turn }: { turn: Turn }) {
  const state = turn === "her" ? "ready" : turn;
  // A changed aria-label is not announced; changed text inside a live region is.
  return (
    <>
      <div className="key talk-key orb" data-state={state} aria-hidden="true">
        {orbFace(turn)}
      </div>
      <p className="visually-hidden" aria-live="polite" aria-atomic="true">
        {TURN_LABEL[turn]}
      </p>
    </>
  );
}

interface ViewProps {
  conversation: Conversation;
  rootRef: React.RefObject<HTMLDivElement | null>;
  onFinish: (view: SessionView, token: string) => void;
  onExit: () => void;
  /** No voice and no recording: the officer answers from the panel, so it opens first (R-FAIL-15). */
  typedOnly?: boolean;
  /** Her application answers, when she gave them before this check. */
  need: StatedNeed | null;
}

function ConversationView({ conversation, rootRef, onFinish, onExit, need, typedOnly = false }: ViewProps) {
  const [panelOpen, setPanelOpen] = useState(typedOnly);
  const closePanel = useCallback(() => setPanelOpen(false), []);
  const { view, turn, mode, channel, heard, lastVerdict, officerNote, notice } = conversation;
  const lang = view.lang;
  const done = turn === "done";
  const { factId } = shownFact(view);
  const amounts = openAmounts(view, need);
  const chose = need?.amount && outcomeOf(view, need).kind === "reissue" ? need.amount : null;
  // R-NEED-9: while she chooses between two amounts, the figure is those two and not the first term. After, it is hers.
  let face = factFace(factId, view.loan);
  if (amounts) {
    face = { english: "Amount she wants", figure: `${rupees(amounts.wanted)} / ${rupees(amounts.sanctioned)}`, note: "", officer: "Asked for / sanctioned" };
  } else if (chose) {
    face = { english: "Amount she wants", figure: rupees(chose), note: "", officer: "Asked for" };
  }
  const tone = verdictTone(lastVerdict);
  const attention = officerNote ?? notice;
  const live = channel === "live";

  let action: ReactNode = <VoiceOrb turn={turn} />;
  if (done) {
    action = (
      <button type="button" className="key key-wide" onClick={() => onFinish(view, conversation.token)}>
        Hand back to officer
      </button>
    );
  } else if (conversation.dropped) {
    action = (
      <button type="button" className="key key-wide" onClick={conversation.reconnect}>
        Reconnect
      </button>
    );
  } else if (typedOnly) {
    action = (
      <button type="button" className="key key-wide" onClick={() => setPanelOpen(true)}>
        Answer from the officer panel
      </button>
    );
  } else if (live && mode === "hold") {
    action = (
      <>
        <TalkKey
          state={HOLD_STATE[turn]}
          disabled={turn === "thinking" || turn === "connecting"}
          onStart={conversation.holdStart}
          onEnd={conversation.holdEnd}
        />
        <p className="talk-hint">hold while only she speaks</p>
      </>
    );
  }

  const switchToHold = conversation.switchToHold;
  if (switchToHold && live && mode === "open" && !done && !conversation.dropped) {
    action = (
      <>
        {action}
        <button type="button" className="key key-quiet key-small" onClick={switchToHold}>
          <MicIcon />
          Hold-to-talk
        </button>
      </>
    );
  }

  const channelText = live ? "Live voice." : "Recording, graded live.";
  const modeText = live && mode === "hold" ? " Hold-to-talk." : "";

  return (
    <div className="session" data-turn={turn} ref={rootRef}>
      <div className="phone">
        <header className="talk">
          <div className="phone-top">
            <Beads view={view} done={done} />
            <button type="button" className="key key-quiet key-small phone-only" onClick={() => setPanelOpen(true)}>
              <OfficerIcon />
              Officer
            </button>
          </div>
          {attention && (
            <p className="alert phone-only" data-tone={officerNote ? undefined : "info"} role="status">
              {attention}
            </p>
          )}
        </header>

        <section className="fact" data-fact={factId} aria-label={`${face.english}: ${face.figure}`} key={factId}>
          <FactPicture factId={factId} />
          <p className="fact-figure" data-choice={amounts ? "yes" : undefined}>
            <span className="fact-number figure">{face.figure}</span>
            <span className="fact-note" lang={lang}>
              {face.note}
            </span>
          </p>
        </section>

        <section className="talk" aria-label="Samjha">
          <div className="voice">
            <span className="bars" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <p className="caption" lang={lang} aria-live="polite">
              {conversation.caption ?? " "}
            </p>
          </div>
          {heard !== null && (
            <div className="heard" data-tone={tone} aria-live="polite">
              {tone === "pass" && <CheckIcon />}
              <p className="heard-text" lang={lang}>
                सुना: {heard === "" ? "…" : heard}
              </p>
              {lastVerdict === "void" && (
                <p className="heard-void">
                  <span lang="hi">सिर्फ़ {firstName(view.loan.borrowerName)} जी बोलें</span> (only the borrower should speak)
                </p>
              )}
            </div>
          )}
        </section>

        <div className="talk">{action}</div>
      </div>

      <OfficerPanel
        open={panelOpen}
        onClose={closePanel}
        factId={factId}
        loanId={view.loan.id}
        face={face}
        lang={lang}
        done={done}
        disabled={turn === "thinking" || turn === "listening" || turn === "connecting"}
        officerNote={officerNote}
        notice={notice}
        meta={`${channelText}${modeText}`}
        micAvailable={live && !conversation.dropped}
        phase={signingPhase(view)}
        amounts={amounts}
        onSample={conversation.answerWithSample}
        onText={conversation.answerWithText}
        onExit={onExit}
        judge={<JudgeView conversation={conversation} />}
      />
    </div>
  );
}

interface ScreenProps {
  initial: SessionResponse;
  need: StatedNeed | null;
  onFinish: (view: SessionView, token: string) => void;
  onExit: () => void;
}

function LiveConversation({ initial, need, onFinish, onExit, onFailure }: ScreenProps & { onFailure: (r: LiveFailure) => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const onLevel = useCallback((level: number) => {
    rootRef.current?.style.setProperty("--level", level.toFixed(3));
  }, []);
  const conversation = useLiveConversation(initial, onLevel, onFailure);
  return <ConversationView conversation={conversation} need={need} rootRef={rootRef} onFinish={onFinish} onExit={onExit} />;
}

function SigningLiveConversation({ initial, need, onFinish, onExit, onFailure }: ScreenProps & { onFailure: (r: LiveFailure) => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const onLevel = useCallback((level: number) => {
    rootRef.current?.style.setProperty("--level", level.toFixed(3));
  }, []);
  const conversation = useSigningMic(initial, onLevel, onFailure);
  return <ConversationView conversation={conversation} need={need} rootRef={rootRef} onFinish={onFinish} onExit={onExit} />;
}

function RecordedConversation({ initial, need, onFinish, onExit, story, startNotice }: ScreenProps & { story: Story | null; startNotice: string | null }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const conversation = useReplayConversation(initial, story, startNotice);
  return <ConversationView conversation={conversation} need={need} rootRef={rootRef} onFinish={onFinish} onExit={onExit} typedOnly={story === null} />;
}

/** `story` null means the live voice; a story plays a recorded conversation (R-RUN-2). */
export function ConversationScreen({ initial, need, story, onFinish, onExit, noVoice = false }: ScreenProps & { story: Story | null; noVoice?: boolean }) {
  // R-FAIL-15: with no live-voice key the check starts on typed answers instead of failing to connect.
  const [failure, setFailure] = useState<LiveFailure | null>(noVoice ? "key" : null);
  if (story) {
    return <RecordedConversation initial={initial} need={need} story={story} startNotice={null} onFinish={onFinish} onExit={onExit} />;
  }
  if (failure) {
    return <RecordedConversation initial={initial} need={need} story={null} startNotice={FAILURE_TEXT[failure]} onFinish={onFinish} onExit={onExit} />;
  }
  if (initial.view.signing) {
    return <SigningLiveConversation initial={initial} need={need} onFinish={onFinish} onExit={onExit} onFailure={setFailure} />;
  }
  return <LiveConversation initial={initial} need={need} onFinish={onFinish} onExit={onExit} onFailure={setFailure} />;
}
