// Browser side of the live conversation. Audio flows over WebRTC straight to the
// voice model; this class only relays control events. It never decides anything
// about her answer: that comes back from /api/turn.

import type { ListenMode, RealtimeResponse } from "@/lib/api-types";

const SESSION_URL = "/api/realtime";
const HTTP_SERVICE_UNAVAILABLE = 503;
const CONNECT_TIMEOUT_MS = 15_000;
/** A connection that says "disconnected" often comes back by itself; only after this is it treated as lost. */
const DISCONNECT_GRACE_MS = 4000;
const CHANNEL_LABEL = "oai-events";
const OPEN_TIMEOUT_MS = 12_000;

export interface VoiceHandlers {
  onSpeechStart: () => void;
  onSpeechStop: () => void;
  /** True while Samjha's audio is playing. */
  onSpeaking: (speaking: boolean) => void;
  /** Transcript so far of what the model is saying, as it is written. */
  onSpeakingText: (soFar: string) => void;
  /** Full transcript of what the model just said. */
  onSpoken: (transcript: string) => void;
  /** The server's watch on the call stopped the speech (R-GUARD-8). */
  onStoppedByServer: () => void;
  onDropped: () => void;
}

export class VoiceKeyNotSetError extends Error {
  constructor() {
    super("Realtime key not set");
    this.name = "VoiceKeyNotSetError";
  }
}

interface ServerEvent {
  type?: string;
  transcript?: string;
  delta?: string;
  response?: { status?: string };
}

const OPEN_LISTENING = {
  type: "semantic_vad",
  eagerness: "auto",
  create_response: false,
  interrupt_response: true,
};

function waitForOpen(channel: RTCDataChannel): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("Voice connection timed out")), OPEN_TIMEOUT_MS);
    channel.addEventListener(
      "open",
      () => {
        window.clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

export class RealtimeVoice {
  private readonly pc: RTCPeerConnection;
  private readonly channel: RTCDataChannel;
  private readonly player: HTMLAudioElement;
  private readonly handlers: VoiceHandlers;
  /** Some sessions do not report playback, so the end of a response is the fallback signal. */
  private playbackReported = false;
  private spokenSoFar = "";
  /** Why a response might end cancelled without the server's doing: we stopped it, or she spoke over it. */
  private stoppedHere = false;
  /** The session token as the server re-issued it for this call, when it did. */
  readonly sessionToken: string | null;
  private closed = false;
  private droppedReported = false;
  private graceTimer: ReturnType<typeof setTimeout> | null = null;

  private constructor(
    pc: RTCPeerConnection,
    channel: RTCDataChannel,
    player: HTMLAudioElement,
    handlers: VoiceHandlers,
    sessionToken: string | null,
  ) {
    this.sessionToken = sessionToken;
    this.pc = pc;
    this.channel = channel;
    this.player = player;
    this.handlers = handlers;
    channel.addEventListener("message", (e: MessageEvent<string>) => this.onMessage(e.data));
    pc.addEventListener("connectionstatechange", () => this.onConnectionState());
  }

  private onConnectionState(): void {
    const state = this.pc.connectionState;
    if (this.graceTimer !== null) {
      clearTimeout(this.graceTimer);
      this.graceTimer = null;
    }
    if (state === "failed") {
      this.reportDropped();
    } else if (state === "disconnected") {
      this.graceTimer = setTimeout(() => this.reportDropped(), DISCONNECT_GRACE_MS);
    }
  }

  private reportDropped(): void {
    if (!(this.closed || this.droppedReported)) {
      this.droppedReported = true;
      this.handlers.onDropped();
    }
  }

  static async connect(stream: MediaStream, token: string, handlers: VoiceHandlers): Promise<RealtimeVoice> {
    const pc = new RTCPeerConnection();
    try {
      const player = new Audio();
      player.autoplay = true;
      pc.ontrack = (e) => {
        player.srcObject = e.streams[0] ?? null;
      };
      for (const track of stream.getAudioTracks()) {
        pc.addTrack(track, stream);
      }
      const channel = pc.createDataChannel(CHANNEL_LABEL);
      const opened = waitForOpen(channel);
      // Awaited below; marked handled here so a failure earlier in connect does not leave it unhandled.
      opened.catch(() => undefined);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      // The token goes in the body: it grows with the record and outgrows a header within one check.
      const res = await fetch(SESSION_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, sdp: offer.sdp }),
        signal: AbortSignal.timeout(CONNECT_TIMEOUT_MS),
      });
      if (!res.ok) {
        if (res.status === HTTP_SERVICE_UNAVAILABLE) {
          throw new VoiceKeyNotSetError();
        }
        throw new Error(`Voice connection refused (${res.status})`);
      }
      const answer = (await res.json()) as RealtimeResponse;
      await pc.setRemoteDescription({ type: "answer", sdp: answer.sdp });
      await opened;
      return new RealtimeVoice(pc, channel, player, handlers, answer.token ?? null);
    } catch (error) {
      pc.close();
      throw error;
    }
  }

  private send(event: Record<string, unknown>): void {
    if (this.channel.readyState === "open") {
      this.channel.send(JSON.stringify(event));
    }
  }

  private onMessage(raw: string): void {
    let event: ServerEvent;
    try {
      event = JSON.parse(raw) as ServerEvent;
    } catch {
      return;
    }
    switch (event.type) {
      case "input_audio_buffer.speech_started":
        this.stoppedHere = true;
        this.handlers.onSpeechStart();
        break;
      case "input_audio_buffer.speech_stopped":
        this.handlers.onSpeechStop();
        break;
      case "output_audio_buffer.started":
        this.playbackReported = true;
        this.handlers.onSpeaking(true);
        break;
      case "output_audio_buffer.stopped":
        this.playbackReported = true;
        this.handlers.onSpeaking(false);
        break;
      case "output_audio_buffer.cleared":
        this.playbackReported = true;
        this.handlers.onSpeaking(false);
        // Speech that had finished generating is cut by clearing its audio, with no cancelled response to see.
        this.reportServerStop();
        break;
      case "response.created":
        // A new response is under way: what stopped the last one no longer explains how this one ends.
        this.stoppedHere = false;
        break;
      case "response.output_audio_transcript.delta":
        this.spokenSoFar += event.delta ?? "";
        this.handlers.onSpeakingText(this.spokenSoFar);
        break;
      case "response.output_audio_transcript.done":
        this.spokenSoFar = "";
        this.handlers.onSpoken(event.transcript ?? "");
        break;
      case "response.done":
        if (!this.playbackReported) {
          this.handlers.onSpeaking(false);
        }
        if (event.response?.status === "cancelled") {
          this.reportServerStop();
        }
        break;
      default:
        break;
    }
  }

  /** Once per response, and only when neither we nor she stopped it. */
  private reportServerStop(): void {
    if (!this.stoppedHere) {
      this.stoppedHere = true;
      this.handlers.onStoppedByServer();
    }
  }

  /** Asks the model to speak. Its instructions carry the server's lines for this turn. */
  say(instructions: string): void {
    this.spokenSoFar = "";
    this.handlers.onSpeaking(true);
    this.send({ type: "response.create", response: { instructions } });
  }

  stopSpeaking(): void {
    this.stoppedHere = true;
    this.send({ type: "response.cancel" });
    this.send({ type: "output_audio_buffer.clear" });
    this.handlers.onSpeaking(false);
  }

  /** "hold" turns off the model's own turn detection; the key then marks her turn (R-FAIL-8). */
  setMode(mode: ListenMode): void {
    const turnDetection = mode === "open" ? OPEN_LISTENING : null;
    this.send({
      type: "session.update",
      session: { type: "realtime", audio: { input: { turn_detection: turnDetection } } },
    });
  }

  beginHeldTurn(): void {
    this.send({ type: "input_audio_buffer.clear" });
  }

  endHeldTurn(): void {
    this.send({ type: "input_audio_buffer.commit" });
  }

  close(): void {
    this.closed = true;
    if (this.graceTimer !== null) {
      clearTimeout(this.graceTimer);
    }
    this.player.pause();
    this.player.srcObject = null;
    this.channel.close();
    this.pc.close();
  }
}
