// The live voice against a scripted session: a fake peer connection replays the
// events the voice model sends, so the relay and the speech check are tested
// without a microphone or a network.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prompt } from "@/lib/api-types";
import { RealtimeVoice } from "./realtime";
import type { VoiceHandlers } from "./realtime";
import { SpeechWatch } from "./speech-watch";

type Listener = (event: { data: string }) => void;

class FakeChannel {
  readyState = "open";
  readonly sent: Record<string, unknown>[] = [];
  private onMessage: Listener | null = null;

  addEventListener(type: string, listener: Listener): void {
    if (type === "open") {
      queueMicrotask(() => listener({ data: "" }));
    } else if (type === "message") {
      this.onMessage = listener;
    }
  }

  send(raw: string): void {
    this.sent.push(JSON.parse(raw) as Record<string, unknown>);
  }

  /** The voice model sends an event. */
  emit(event: Record<string, unknown>): void {
    this.onMessage?.({ data: JSON.stringify(event) });
  }

  sentTypes(): unknown[] {
    return this.sent.map((event) => event.type);
  }

  close(): void {
    this.readyState = "closed";
  }
}

class FakePeer {
  static last: FakePeer;
  connectionState = "connected";
  readonly channel = new FakeChannel();
  ontrack: unknown = null;
  private onState: (() => void) | null = null;

  constructor() {
    FakePeer.last = this;
  }

  addTrack(): void {
    // The scripted session carries no audio.
  }

  createDataChannel(): FakeChannel {
    return this.channel;
  }

  async createOffer(): Promise<{ type: string; sdp: string }> {
    return { type: "offer", sdp: "offer-sdp" };
  }

  async setLocalDescription(): Promise<void> {
    // Nothing to negotiate.
  }

  async setRemoteDescription(): Promise<void> {
    // Nothing to negotiate.
  }

  addEventListener(_type: string, listener: () => void): void {
    this.onState = listener;
  }

  lose(): void {
    this.connectionState = "failed";
    this.onState?.();
  }

  stutter(): void {
    this.connectionState = "disconnected";
    this.onState?.();
  }

  recover(): void {
    this.connectionState = "connected";
    this.onState?.();
  }

  close(): void {
    this.connectionState = "closed";
  }
}

class FakeAudio {
  autoplay = false;
  srcObject: unknown = null;

  pause(): void {
    // No playback in the scripted session.
  }
}

const TOKEN = "signed-session-token";
const REISSUED = "token-with-call-id";
const LINE: Prompt = { text: "हर मंगलवार आठ सौ सत्तर रुपये भरने हैं।", audioUrl: null, lang: "hi", freedom: "verbatim" };
const DELTA = "response.output_audio_transcript.delta";
const DONE = "response.output_audio_transcript.done";

interface Session {
  voice: RealtimeVoice;
  channel: FakeChannel;
  peer: FakePeer;
  watch: SpeechWatch;
  events: string[];
  faults: string[];
  fetchMock: ReturnType<typeof vi.fn>;
}

/** Connects a voice whose handlers do what the conversation hook does with them. */
async function connect(): Promise<Session> {
  const fetchMock = vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ sdp: "answer-sdp", token: REISSUED, speechCheck: "server" }),
  }));
  vi.stubGlobal("fetch", fetchMock);
  const watch = new SpeechWatch();
  const events: string[] = [];
  const faults: string[] = [];
  let voice: RealtimeVoice | null = null;
  const stopOn = (fault: { reason: string } | null) => {
    if (fault) {
      faults.push(fault.reason);
      voice?.stopSpeaking();
    }
  };
  const handlers: VoiceHandlers = {
    onSpeechStart: () => events.push("speech-start"),
    onSpeechStop: () => events.push("speech-stop"),
    onSpeaking: (speaking) => events.push(speaking ? "speaking" : "quiet"),
    onSpeakingText: (soFar) => stopOn(watch.heardSoFar(soFar)),
    onSpoken: (transcript) => stopOn(watch.heardAll(transcript)),
    onStoppedByServer: () => events.push("stopped-by-server"),
    onDropped: () => events.push("dropped"),
    onSayFailed: () => events.push("say-failed"),
  };
  const stream = { getAudioTracks: () => [] } as unknown as MediaStream;
  voice = await RealtimeVoice.connect(stream, TOKEN, handlers);
  const peer = FakePeer.last;
  return { voice, channel: peer.channel, peer, watch, events, faults, fetchMock };
}

function say(session: Session, lines: Prompt[]): void {
  session.watch.expect(lines);
  session.voice.say("instructions for this turn");
}

describe("live voice against a scripted session", () => {
  beforeEach(() => {
    vi.stubGlobal("RTCPeerConnection", FakePeer);
    vi.stubGlobal("Audio", FakeAudio);
    vi.stubGlobal("window", { setTimeout, clearTimeout });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("R-RUN-4: connects by posting its offer and session token to our server, never to the model", async () => {
    const { fetchMock } = await connect();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { body: string; headers: Record<string, string> }];
    expect(url).toBe("/api/realtime");
    expect(JSON.parse(init.body)).toEqual({ token: TOKEN, sdp: "offer-sdp" });
    expect(JSON.stringify(init.headers).toLowerCase()).not.toContain("authorization");
  });

  it("R-GUARD-1: asks the model to speak only with the turn's instructions", async () => {
    const session = await connect();
    say(session, [LINE]);
    expect(session.channel.sent).toEqual([
      { type: "response.create", event_id: "say-1", response: { instructions: "instructions for this turn" } },
    ]);
  });

  it("R-GUARD-7: a figure it was not given stops the speech before the sentence ends", async () => {
    const session = await connect();
    say(session, [LINE]);
    session.channel.emit({ type: DELTA, delta: "हर मंगलवार आठ सौ " });
    expect(session.faults).toEqual([]);
    session.channel.emit({ type: DELTA, delta: "सत्रह रुपये भर" });
    expect(session.faults).toHaveLength(1);
    expect(session.faults[0]).toContain("817");
    expect(session.channel.sentTypes()).toEqual(["response.create", "response.cancel", "output_audio_buffer.clear"]);
    // The cancelled response still reports its transcript; it is not judged twice.
    session.channel.emit({ type: DONE, transcript: "हर मंगलवार आठ सौ सत्रह रुपये भर" });
    expect(session.faults).toHaveLength(1);
  });

  it("R-GUARD-6: the line as written passes, split however the model writes it", async () => {
    const session = await connect();
    say(session, [LINE]);
    for (const delta of ["हर मंग", "लवार आठ ", "सौ सत्", "तर रुपये भरने हैं।"]) {
      session.channel.emit({ type: DELTA, delta });
    }
    session.channel.emit({ type: DONE, transcript: LINE.text });
    expect(session.faults).toEqual([]);
    expect(session.channel.sentTypes()).toEqual(["response.create"]);
  });

  it("R-GUARD-6: a dropped figure is caught when the speech ends", async () => {
    const session = await connect();
    say(session, [LINE]);
    session.channel.emit({ type: DELTA, delta: "हर मंगलवार रुपये भरने हैं। " });
    expect(session.faults).toEqual([]);
    session.channel.emit({ type: DONE, transcript: "हर मंगलवार रुपये भरने हैं।" });
    expect(session.faults[0]).toContain("left out");
  });

  it("R-GUARD-7: each response is judged against its own transcript, not the last one's", async () => {
    const session = await connect();
    say(session, [LINE]);
    session.channel.emit({ type: DELTA, delta: "हर मंगलवार आठ सौ सत्तर रुपये " });
    session.channel.emit({ type: DONE, transcript: LINE.text });
    const ask: Prompt = { ...LINE, text: "कितने हफ्ते भरना है?" };
    say(session, [ask]);
    session.channel.emit({ type: DELTA, delta: "कितने हफ्ते " });
    expect(session.faults).toEqual([]);
  });

  it("R-VOICE-8: when she interrupts, the rest of that response is not judged", async () => {
    const session = await connect();
    say(session, [LINE]);
    session.channel.emit({ type: "input_audio_buffer.speech_started" });
    session.watch.clear();
    session.voice.stopSpeaking();
    session.channel.emit({ type: DONE, transcript: "हर मंगलवार" });
    expect(session.events).toContain("speech-start");
    expect(session.faults).toEqual([]);
  });

  it("R-VOICE-7: her turn start and end and Samjha's playback are relayed", async () => {
    const session = await connect();
    session.channel.emit({ type: "output_audio_buffer.started" });
    session.channel.emit({ type: "output_audio_buffer.stopped" });
    session.channel.emit({ type: "input_audio_buffer.speech_started" });
    session.channel.emit({ type: "input_audio_buffer.speech_stopped" });
    session.channel.emit({ type: "something.new" });
    expect(session.events).toEqual(["speaking", "quiet", "speech-start", "speech-stop"]);
  });

  it("R-FAIL-8: hold mode turns the model's turn detection off, and open turns it back on without auto-reply", async () => {
    const session = await connect();
    session.voice.setMode("hold");
    session.voice.beginHeldTurn();
    session.voice.endHeldTurn();
    session.voice.setMode("open");
    const [hold, begin, end, open] = session.channel.sent as { type: string; session?: { audio: { input: { turn_detection: Record<string, unknown> | null } } } }[];
    expect(hold.session?.audio.input.turn_detection).toBeNull();
    expect([begin.type, end.type]).toEqual(["input_audio_buffer.clear", "input_audio_buffer.commit"]);
    expect(open.session?.audio.input.turn_detection).toMatchObject({ create_response: false, interrupt_response: true });
  });

  it("R-FAIL-9: a lost connection is reported once, and not when we closed it ourselves", async () => {
    const lost = await connect();
    lost.peer.lose();
    expect(lost.events).toEqual(["dropped"]);
    const closed = await connect();
    closed.voice.close();
    closed.peer.lose();
    expect(closed.events).toEqual([]);
  });

  it("R-GUARD-8: a response the server's watch cancelled is reported; our own stop and her interruption are not", async () => {
    const cancelled = { type: "response.done", response: { status: "cancelled" } };
    const byServer = await connect();
    say(byServer, [LINE]);
    byServer.channel.emit(cancelled);
    expect(byServer.events).toContain("stopped-by-server");

    const byUs = await connect();
    say(byUs, [LINE]);
    byUs.voice.stopSpeaking();
    byUs.channel.emit(cancelled);
    expect(byUs.events).not.toContain("stopped-by-server");

    const byHer = await connect();
    say(byHer, [LINE]);
    byHer.channel.emit({ type: "input_audio_buffer.speech_started" });
    byHer.channel.emit(cancelled);
    expect(byHer.events).not.toContain("stopped-by-server");
  });

  it("R-GUARD-8: speech the server cut by clearing its audio is reported once, even with no cancelled response", async () => {
    const session = await connect();
    say(session, [LINE]);
    session.channel.emit({ type: "response.done", response: { status: "completed" } });
    session.channel.emit({ type: "output_audio_buffer.cleared" });
    session.channel.emit({ type: "response.done", response: { status: "cancelled" } });
    expect(session.events.filter((e) => e === "stopped-by-server")).toHaveLength(1);
  });

  it("R-GUARD-8: the end of a response we stopped is not taken for a server stop of the next one", async () => {
    const session = await connect();
    say(session, [LINE]);
    session.voice.stopSpeaking();
    say(session, [LINE]);
    // The stopped response reports its end after the next one was asked for.
    session.channel.emit({ type: "response.done", response: { status: "cancelled" } });
    expect(session.events).not.toContain("stopped-by-server");
    session.channel.emit({ type: "response.created" });
    session.channel.emit({ type: "response.done", response: { status: "cancelled" } });
    expect(session.events).toContain("stopped-by-server");
  });

  it("R-FAIL-9: a connection that only stutters is not reported as lost", async () => {
    vi.useFakeTimers();
    try {
      const session = await connect();
      session.peer.stutter();
      vi.advanceTimersByTime(1000);
      session.peer.recover();
      vi.advanceTimersByTime(10_000);
      expect(session.events).not.toContain("dropped");
      session.peer.stutter();
      vi.advanceTimersByTime(10_000);
      expect(session.events).toEqual(["dropped"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("R-GUARD-8: the token the server re-issued for the call is kept for the next turn", async () => {
    const { voice } = await connect();
    expect(voice.sessionToken).toBe(REISSUED);
  });

  it("R-RUN-3: a server without a realtime key is told apart from a refused connection", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })));
    const stream = { getAudioTracks: () => [] } as unknown as MediaStream;
    const handlers = {} as VoiceHandlers;
    await expect(RealtimeVoice.connect(stream, TOKEN, handlers)).rejects.toThrow("Realtime key not set");
  });

  it("R-GUARD-6: a response the model refused to start is reported, so the checked line is played instead", async () => {
    const session = await connect();
    say(session, [LINE]);
    session.channel.emit({ type: "error", error: { code: "conversation_already_has_active_response", event_id: "say-1" } });
    expect(session.events).toEqual(["speaking", "quiet", "say-failed"]);
  });

  it("R-GUARD-6: an error about a cancel with nothing playing changes nothing", async () => {
    const session = await connect();
    say(session, [LINE]);
    session.channel.emit({ type: "response.created" });
    session.voice.stopSpeaking();
    session.channel.emit({ type: "error", error: { code: "response_cancel_not_active" } });
    expect(session.events).toEqual(["speaking", "quiet"]);
  });
});
