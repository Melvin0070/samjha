// The media worker (ADR 0013): one always-on Node process that answers Plivo's
// webhooks and holds the audio stream of each call. It is the only file here
// that touches a socket. It decides nothing: every message becomes a call on
// `Call`, and the judge is the same engine the app uses.

import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, type WebSocket } from "ws";
import { hearAll } from "@/app/api/_lib/hear";
import type { FinishedRecord } from "@/app/api/_lib/record";
import { savePrivateCheck } from "@/app/api/_lib/record-private-check";
import { STORE_PREFIX, StoreUnavailableError, type Store } from "@/app/api/_lib/store";
import { LOANS, SEED_LOAN } from "@/core/loan";
import { LANGS, type Lang } from "@/core/types";
import { getAsrSources } from "@/providers/registry";
import type { AsrProvider } from "@/providers/types";
import { mulawDecode, TEL_RATE, wavOf } from "./audio";
import { CALLBACK_UNAVAILABLE_LINE } from "./callback-unavailable";
import { Call, PERSON_LINE, type CallDeps, type CallLog, type Line } from "./call";
import { DEFAULT_FLOW, KEY_PERSON } from "./call-flow";
import { lineClip, signingClip } from "./clips";
import { DECISION_PREFIX, decisionCalls } from "./decision";
import { createInboundAdmission } from "./inbound";
import { InboundDemo } from "./inbound-demo";
import { bookOfficerCallback, hasOfficerCallback, listOfficerCallbacks } from "./officer-callbacks";
import { e164, type PlivoRequest } from "./outbound";
import { callPlan, callView, linkCall, placeCall, reviseAndRing, type PlaceDeps } from "./place";
import { PrivateCheckCall } from "./private-check-call";
import { TakeHomeCall } from "./take-home-call";
import { loadUnopenedPrivateCheck, openPrivateCheck, placePrivateCheck, PRIVATE_CHECK_PREFIX } from "./private-check-invites";
import { answerRung, askForCallback, streamOpened, streamsFailed } from "./reattach";
import { callbackXml, clearMessage, hangupXml, playMessages, readCarrier, streamXml } from "./plivo";
import { savedCall, sealCall } from "./seal";
import { verifyV3 } from "./signature";
import { challenge, reply } from "./stage-probe.mjs";
import { workerStatus } from "./stage-status";
import { mintTicket, readTicket, TICKET_TTL_MS } from "./ticket";

export interface WorkerConfig {
  /** Plivo's auth token. Empty means "key not set": every webhook is refused. */
  authToken: string;
  /** The address Plivo reaches us at, as Plivo writes it: `https://host`, no trailing slash. */
  publicUrl: string;
  /** Signs stream tickets. */
  secret: string;
  store: Store;
  speak?: CallDeps["speak"];
  privateAsr?: readonly AsrProvider[];
  /** Refuse a stream whose upgrade request Plivo did not sign. Off until a real call shows what Plivo signs through our proxy. */
  strictStream?: boolean;
  /** Lets the app ask for a call and read it. Unset: those routes do not exist. */
  callKey?: string;
  /** The account and number calls are placed from. The token is `authToken`. */
  carrier?: { authId: string; from: string };
  /** The one phone a call from the app rings (R-TEL-15). */
  demoPhone?: string;
  sendRequest?: (request: PlivoRequest) => Promise<boolean>;
  /** The check a call runs when no request from the app named one. */
  flow?: "signing";
  /** R-TEL-35: the loan such a call is on (`TEL_LOAN`); absent, the seed loan. */
  loanId?: string;
  nowMs?: () => number;
  mediaTimeoutMs?: number;
  /** One line per event; never a number, never audio. */
  log?: (entry: Record<string, unknown>) => void;
}

const ANSWER_PATH = /^\/tel\/answer\/(hi|bho|mai)(?:\/([\w-]{8,64}))?$/;
const CALL_PATH = "/tel/call";
const CALLBACKS_PATH = "/tel/callbacks";
const DECISION_PATH = "/tel/decision";
const PRIVATE_CHECK_PATH = "/tel/private-check";
const DECISION_MARK = "decision";
const NOTICE_WAIT_MS = 60_000;
const VIEW_PATH = /^\/tel\/call\/([\w-]{8,64})$/;
const CLIP_PATH = /^\/tel\/clip\/(hi|bho|mai)\/person\.wav$/;
const BEARER = /^Bearer (.+)$/;
const HANGUP_PATH = "/tel/hangup";
const STREAM_PATH = /^\/tel\/stream\/(hi|bho|mai)\/([\w.-]+)$/;
const READY_PATH = "/tel/ready";
const HEALTH_PATH = "/healthz";
const HTTP_SCHEME = /^http/;
const MAX_FORM_BYTES = 16 * 1024;
/** Her side of a stream sends about 50 small messages a second; anything far larger is not a carrier. */
const MAX_MESSAGE_BYTES = 64 * 1024;
const TICKET_ISSUED_PREFIX = `${STORE_PREFIX.call}issued:`;
const STOPPED_PREFIX = `${STORE_PREFIX.call}stopped:`;
const TICKET_USED_PREFIX = `${STORE_PREFIX.call}ticket:`;
const MS_PER_SEC = 1000;
const MEDIA_TIMEOUT_MS = 10_000;
const CARRIER_TIMEOUT_MS = 8_000;
const STOPPED_SEC = 24 * 60 * 60;
const HTTP_OK = 200;
const HTTP_BAD = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_TOO_LARGE = 413;
const HTTP_UNAVAILABLE = 503;
const WS_POLICY = 1008;
const WS_NORMAL = 1000;

const header = (request: IncomingMessage, name: string): string => {
  const value = request.headers[name];
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
};

function readBody(request: IncomingMessage): Promise<string | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_FORM_BYTES) {
        resolve(null);
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    request.on("error", () => resolve(null));
  });
}

async function readForm(request: IncomingMessage): Promise<Record<string, string> | null> {
  const body = await readBody(request);
  if (body === null) {
    return null;
  }
  const form: Record<string, string> = {};
  for (const [name, value] of new URLSearchParams(body)) {
    form[name] = value;
  }
  return form;
}

async function sendRequest(request: PlivoRequest): Promise<boolean> {
  const response = await fetch(request.url, { ...request.init, signal: AbortSignal.timeout(CARRIER_TIMEOUT_MS), redirect: "error" });
  await response.body?.cancel();
  if (response.status >= 500) throw new Error("Carrier result unknown");
  return response.ok;
}

const ticketMac = (ticket: string) => ticket.slice(ticket.lastIndexOf(".") + 1);

function send(response: ServerResponse, status: number, body: string, type = "text/plain"): void {
  response.writeHead(status, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store" });
  response.end(body);
}

function sendFailure(response: ServerResponse, error: unknown, fallbackStatus: number, fallback: string): void {
  if (error instanceof StoreUnavailableError) {
    send(response, HTTP_UNAVAILABLE, JSON.stringify({ error: "store unavailable", layer: "phone" }), "application/json");
    return;
  }
  send(response, fallbackStatus, fallback);
}

class SocketLine implements Line {
  private readonly socket: WebSocket;
  streamId = "";

  constructor(socket: WebSocket) {
    this.socket = socket;
  }

  play(audio: Uint8Array, mark: string): void {
    for (const message of playMessages(audio, this.streamId, mark)) {
      this.socket.send(message);
    }
  }

  clear(): void {
    this.socket.send(clearMessage(this.streamId));
  }

  /** Closing the stream sends the call on to the Redirect, which finds the check over and hangs up. */
  hangup(): void {
    this.socket.close(WS_NORMAL);
  }
}

export function createWorker(config: WorkerConfig): Server {
  const nowMs = config.nowMs ?? Date.now;
  const log = config.log ?? (() => undefined);
  type LiveCall = Call | InboundDemo | PrivateCheckCall | TakeHomeCall;
  const live = new Map<string, LiveCall>();
  const notices = decisionCalls(config.speak);
  // Resolved at first use, not at startup: reading providers here caches the app config before the env is final.
  const privateAsr = (): readonly AsrProvider[] => {
    const sources = config.privateAsr ?? (process.env.STAGE_APP_URL ? getAsrSources() : []);
    return [...new Map(sources.map((source) => [source.name, source])).values()];
  };
  const takeHomeAsr = (): readonly AsrProvider[] => {
    const sources = config.privateAsr ?? getAsrSources();
    return [...new Map(sources.map((source) => [source.name, source])).values()];
  };
  const privateReady = () => !!process.env.STAGE_APP_URL && !!config.speak && privateAsr().length >= 2;
  const inbound = createInboundAdmission(config.store, nowMs);
  const streamEnds = new Map<string, () => void>();
  /** Work a dropped stream was still finishing; whoever touches that call's record next waits for it. */
  const draining = new Map<string, Promise<void>>();
  const drain = (callId: string, call: LiveCall): void => {
    const done = Promise.all([draining.get(callId), call.dropped().catch(() => undefined)]).then(() => {
      if (draining.get(callId) === done) {
        draining.delete(callId);
      }
    });
    draining.set(callId, done);
  };
  const socketUrl = config.publicUrl.replace(HTTP_SCHEME, "ws");
  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });

  const signedByCarrier = (request: IncomingMessage, method: "GET" | "POST", url: string, params: Record<string, string>): boolean =>
    verifyV3(config.authToken, {
      method,
      url,
      params,
      nonce: header(request, "x-plivo-signature-v3-nonce"),
      signature: header(request, "x-plivo-signature-v3"),
    });

  async function webhook(request: IncomingMessage, response: ServerResponse, path: string): Promise<void> {
    const form = await readForm(request);
    if (!form) {
      send(response, HTTP_TOO_LARGE, "too large");
      return;
    }
    // R-TEL-6: nothing is said to a caller the carrier did not sign for.
    if (!signedByCarrier(request, "POST", `${config.publicUrl}${request.url ?? path}`, form)) {
      log({ at: "webhook", path: path.startsWith("/tel/answer") ? "answer" : "hangup", refused: "signature" });
      send(response, HTTP_FORBIDDEN, "forbidden");
      return;
    }
    const callId = form.CallUUID ?? "";
    if (callId === "") {
      send(response, HTTP_FORBIDDEN, "forbidden");
      return;
    }
    if (path === HANGUP_PATH) {
      const call = live.get(callId);
      call?.closed();
      const finished = call?.idle() ?? (async () => {
        await draining.get(callId);
        await sealCall(config.store, callId, "hung_up", new Date(nowMs()).toISOString());
      })();
      await Promise.all([finished, inbound.finish(callId)]);
      log({ at: "hangup" });
      send(response, HTTP_OK, "ok");
      return;
    }
    const [, lang, ref] = ANSWER_PATH.exec(path) as unknown as [string, Lang, string | undefined];
    await draining.get(callId);
    const privateRef = ref?.startsWith(PRIVATE_CHECK_PREFIX) ? ref : null;
    if (privateRef && (!privateReady() || !config.demoPhone || form.Direction?.toLowerCase() !== "outbound" ||
      e164(form.To ?? "") !== config.demoPhone || !await loadUnopenedPrivateCheck(config.store, privateRef, lang))) {
      send(response, HTTP_OK, hangupXml(), "text/xml");
      return;
    }
    const saved = await savedCall(config.store, callId);
    if (await hasOfficerCallback(config.store, callId)) {
      await sealCall(config.store, callId, "asked_for_person", new Date(nowMs()).toISOString());
      await inbound.finish(callId);
      send(response, HTTP_OK, hangupXml(), "text/xml");
      return;
    }
    if ((await config.store.get(STOPPED_PREFIX + callId)) || (saved && (saved.outcome !== "active" || saved.endReason !== null))) {
      await inbound.finish(callId);
      if (saved) await sealCall(config.store, callId, saved.pendingEnd ?? "finished", new Date(nowMs()).toISOString());
      // The Redirect after a finished check lands here: the call ends without another word.
      send(response, HTTP_OK, hangupXml(), "text/xml");
      return;
    }
    if (ref) {
      const linked = await linkCall(config.store, ref, callId);
      const plan = linked ? await callPlan(config.store, callId, ref) : null;
      if (!plan || (!saved && plan.lost) || (ref.startsWith(DECISION_PREFIX) && !notices.take(ref, lang))) {
        send(response, HTTP_OK, hangupXml(), "text/xml");
        return;
      }
    } else if ((await inbound.admit(callId)) === null) {
      send(response, HTTP_OK, hangupXml(), "text/xml");
      return;
    }
    // R-TEL-21: two streams offered and neither opened. The carrier plays the line itself and the call ends.
    if (!privateRef && answerRung(await streamsFailed(config.store, callId)) === "callback") {
      const now = new Date(nowMs()).toISOString();
      await askForCallback(config.store, callId, lang, now);
      await sealCall(config.store, callId, "no_answer_possible", now);
      await inbound.finish(callId);
      log({ at: "answer", lang, rung: "callback" });
      send(response, HTTP_OK, callbackXml(`${config.publicUrl}/tel/clip/${lang}/person.wav`), "text/xml");
      return;
    }
    const ticket = mintTicket(config.secret, callId, nowMs());
    // A signed ticket alone cannot recover an admission or an outbound reference after a memory restart.
    const readout = !ref && form.Direction?.toLowerCase() !== "outbound";
    await config.store.set(TICKET_ISSUED_PREFIX + ticketMac(ticket), `${lang}:${ref ?? ""}:${readout ? "readout" : ""}`, TICKET_TTL_MS / MS_PER_SEC);
    const streamUrl = `${socketUrl}/tel/stream/${lang}/${ticket}`;
    log({ at: "answer", lang, resumed: saved !== null });
    send(response, HTTP_OK, streamXml(streamUrl, `${config.publicUrl}${path}`), "text/xml");
  }

  // R-TEL-15: only the app, which has checked the session, may ask for a call or read one.
  const fromApp = (request: IncomingMessage): boolean => {
    const given = Buffer.from(BEARER.exec(header(request, "authorization"))?.[1] ?? "");
    const wanted = Buffer.from(config.callKey ?? "");
    return wanted.length > 0 && given.length === wanted.length && timingSafeEqual(given, wanted);
  };

  const placeDeps = (): PlaceDeps => ({
    store: config.store, nowMs, newRef: () => crypto.randomUUID(), publicUrl: config.publicUrl,
    carrier: config.carrier && config.authToken !== "" ? { ...config.carrier, authToken: config.authToken } : null,
    demoPhone: config.demoPhone ?? "", send: config.sendRequest ?? sendRequest,
  });

  async function askPrivate(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (!privateReady()) return send(response, HTTP_UNAVAILABLE, JSON.stringify({ error: "phone unavailable" }), "application/json");
    const raw = await readBody(request);
    let body: unknown;
    try { body = JSON.parse(raw ?? ""); } catch { body = null; }
    if (!body || typeof body !== "object" || Object.keys(body).length !== 1 || !("recordId" in body) || typeof body.recordId !== "string") {
      send(response, HTTP_BAD, JSON.stringify({ error: "invalid private check request" }), "application/json");
      return;
    }
    const result = await placePrivateCheck(placeDeps(), body.recordId);
    send(response, result.ok ? HTTP_OK : result.status, JSON.stringify(result.ok ? { ref: result.ref } : { error: result.error }), "application/json");
  }

  async function ask(request: IncomingMessage, response: ServerResponse, notification: boolean): Promise<void> {
    const body = await readBody(request);
    let asked: { sessionId?: unknown; lang?: unknown; ledgerHead?: unknown; flow?: unknown; loanId?: unknown; revise?: unknown } = {};
    try {
      asked = JSON.parse(body ?? "") as typeof asked;
    } catch {
      asked = {};
    }
    const lang = LANGS.find((known) => known === asked.lang);
    const flowKnown = asked.flow === undefined || asked.flow === "signing";
    const loanKnown = asked.loanId === undefined || (typeof asked.loanId === "string" && Object.hasOwn(LOANS, asked.loanId));
    if (!lang || !flowKnown || !loanKnown || typeof asked.sessionId !== "string" || typeof asked.ledgerHead !== "string") {
      send(response, HTTP_BAD, JSON.stringify({ error: "not a session" }), "application/json");
      return;
    }
    const deps = placeDeps();
    if (notification) {
      const result = await notices.place(deps, lang, asked);
      send(response, result.ok ? HTTP_OK : result.status, JSON.stringify(result.ok ? { ref: result.ref } : { error: result.error }), "application/json");
      return;
    }
    const placed =
      typeof asked.revise === "string"
        ? await reviseAndRing(deps, { sessionId: asked.sessionId, ref: asked.revise })
        : await placeCall(deps, { sessionId: asked.sessionId, lang, ledgerHead: asked.ledgerHead, ...(asked.flow === "signing" && { flow: "signing" as const }), ...(typeof asked.loanId === "string" && { loanId: asked.loanId }) });
    log({ at: "ask", lang, ok: placed.ok, ...(placed.ok ? {} : { status: placed.status }) });
    send(response, placed.ok ? HTTP_OK : placed.status, JSON.stringify(placed.ok ? { ref: placed.ref } : { error: placed.error }), "application/json");
  }

  async function view(response: ServerResponse, ref: string): Promise<void> {
    const seen = await callView(config.store, ref, nowMs());
    send(response, seen ? HTTP_OK : HTTP_NOT_FOUND, JSON.stringify(seen ?? { error: "no such call" }), "application/json");
  }

  function onStream(socket: WebSocket, callId: string, lang: Lang, ref: string, readout: boolean, deadline: number | null, privateRecord: FinishedRecord | null): void {
    const line = new SocketLine(socket);
    let call: LiveCall | null = null;
    let decisionCallback = false;
    let ending = false;

    async function timeout(reason: "media_timeout" | "call_limit"): Promise<void> {
      if (ending) return;
      ending = true;
      try {
        const stopped = config.store.set(STOPPED_PREFIX + callId, "1", STOPPED_SEC);
        const closed = call?.timeout(reason);
        const finished = deadline === null ? undefined : inbound.finish(callId);
        await Promise.allSettled([stopped, closed, finished]);
      } finally {
        line.hangup();
      }
    }

    function scheduleTimeout(ms: number, reason: "media_timeout" | "call_limit"): NodeJS.Timeout {
      return setTimeout(() => {
        timeout(reason).catch(() => line.hangup());
      }, ms).unref();
    }

    const mediaBudget = config.mediaTimeoutMs ?? MEDIA_TIMEOUT_MS;
    let mediaTimer = scheduleTimeout(mediaBudget, "media_timeout");
    const deadlineTimer = deadline === null ? undefined : scheduleTimeout(Math.max(0, deadline - nowMs()), "call_limit");

    const end = (): void => {
      ending = true;
      clearTimeout(mediaTimer);
      clearTimeout(deadlineTimer);
      if (streamEnds.get(callId) === supersede) streamEnds.delete(callId);
      if (call) {
        if (call.phase === "ended" && deadline !== null) {
          inbound.finish(callId).catch(() => undefined);
        }
        if (live.get(callId) === call) {
          live.delete(callId);
        }
        // The stream is gone; whether she hung up is told by the hang-up webhook. Until then the check can be picked up.
        drain(callId, call);
      }
      call = null;
    };
    function supersede(): void {
      end();
      line.hangup();
    }
    streamEnds.get(callId)?.();
    streamEnds.set(callId, supersede);
    socket.on("message", (data, isBinary) => {
      if (isBinary || ending) {
        return;
      }
      const event = readCarrier(data.toString());
      if (!event) {
        return;
      }
      if (event.type === "start") {
        if (call || line.streamId || event.callId !== callId) {
          // The ticket was signed for another call.
          socket.close(WS_POLICY);
          return;
        }
        line.streamId = event.streamId;
        if (privateRecord) {
          const speak = config.speak;
          if (!speak) return line.hangup();
          call = new PrivateCheckCall({
            lang, line, speak,
            hear: async (clip, locale) => {
              const sources = privateAsr();
              const results = await hearAll(sources, clip, { lang: locale });
              return results.length === sources.length ? results.map((source) => source.text) : [];
            },
            finish: (outcome) => savePrivateCheck(config.store, privateRecord, outcome, new Date(nowMs()).toISOString()),
          });
          live.set(callId, call);
          call.start();
          return;
        }
        streamOpened(config.store, callId).catch(() => undefined);
        if (ref.startsWith(DECISION_PREFIX)) {
          const clip = notices.take(ref, lang);
          if (!clip) return line.hangup();
          clearTimeout(mediaTimer);
          mediaTimer = scheduleTimeout(NOTICE_WAIT_MS, "media_timeout");
          line.play(clip, DECISION_MARK);
          return;
        }
        const bookCallback = () => bookOfficerCallback(config.store, callId, lang, new Date(nowMs()).toISOString());
        const complete = async () => {
          await Promise.allSettled([config.store.set(STOPPED_PREFIX + callId, "1", STOPPED_SEC), inbound.finish(callId)]);
        };
        const speak = config.speak;
        const sources = readout && speak ? takeHomeAsr() : [];
        // Caller ID never selects a loan in this build: the take-home number speaks the configured loan.
        const opened = readout && speak && sources.length >= 2 ? new TakeHomeCall({
          lang,
          line,
          loan: (config.loanId && LOANS[config.loanId]) || SEED_LOAN,
          speak,
          hear: async (clip, locale) => {
            const results = await hearAll(sources, clip, { lang: locale });
            return results.length === sources.length ? results.map((source) => source.text) : [];
          },
          bookCallback,
          complete,
          said: (entry) => log({ at: "take-home", lang, ...entry }),
        }) : readout ? new InboundDemo({
          line,
          clip: (id) => lineClip(lang, id),
          bookCallback,
          complete,
          said: (lines) => log({ at: "demo", type: "said", lang, lines }),
        }) : new Call({
          callId,
          lang,
          line,
          store: config.store,
          clip: lineClip,
          spoken: signingClip,
          plan: async () => {
            if (!ref) return { flow: config.flow, ...(config.loanId && { loanId: config.loanId }) };
            return (await callPlan(config.store, callId, ref)) ?? { lost: true };
          },
          bookCallback,
          speak: config.speak,
          now: () => new Date(nowMs()).toISOString(),
          newId: () => crypto.randomUUID(),
          log: (entry: CallLog) => log({ at: "call", ...entry, heard: undefined }),
        });
        call = opened;
        live.set(callId, opened);
        (draining.get(callId) ?? Promise.resolve())
          .then(async () => {
            if (await hasOfficerCallback(config.store, callId)) {
              line.hangup();
              return;
            }
            await opened.start();
          })
          .catch(() => socket.close(WS_POLICY));
        return;
      }
      if (!call) {
        if (!line.streamId || !ref.startsWith(DECISION_PREFIX)) return;
        const finalMark = decisionCallback ? CALLBACK_UNAVAILABLE_LINE : DECISION_MARK;
        if (event.type === "stop" || (event.type === "played" && event.name === finalMark)) {
          notices.finish(ref);
          line.hangup();
        } else if (event.type === "key" && event.digit === KEY_PERSON && !decisionCallback) {
          decisionCallback = true;
          notices.finish(ref);
          line.clear();
          const book = () => bookOfficerCallback(config.store, callId, lang, new Date(nowMs()).toISOString());
          book().catch(() => book()).then(() => line.hangup(), () => {
            if (ending) return;
            const clip = lineClip(lang, CALLBACK_UNAVAILABLE_LINE);
            if (!clip) return line.hangup();
            line.play(clip, CALLBACK_UNAVAILABLE_LINE);
            clearTimeout(mediaTimer);
            const durationMs = Math.ceil(clip.length * MS_PER_SEC / TEL_RATE);
            mediaTimer = setTimeout(() => line.hangup(), durationMs + DEFAULT_FLOW.ackGraceMs).unref();
          });
        }
        return;
      }
      switch (event.type) {
        case "media":
          if (event.payload.length === 0) break;
          clearTimeout(mediaTimer);
          mediaTimer = scheduleTimeout(mediaBudget, "media_timeout");
          if (call instanceof Call || call instanceof PrivateCheckCall || call instanceof TakeHomeCall) call.media(event.payload);
          break;
        case "played":
          call.played(event.name);
          break;
        case "key":
          call.key(event.digit);
          break;
        case "stop":
          socket.close(WS_NORMAL);
          break;
        default:
          break;
      }
    });
    socket.on("close", end);
    socket.on("error", end);
  }

  async function upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    const refuse = (why: string): void => {
      log({ at: "stream", refused: why });
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
    };
    const path = (request.url ?? "").split("?")[0];
    const match = STREAM_PATH.exec(path);
    if (!match) {
      refuse("path");
      return;
    }
    const [, lang, ticket] = match;
    const callId = readTicket(config.secret, ticket, nowMs());
    if (!callId) {
      refuse("ticket");
      return;
    }
    const signed = signedByCarrier(request, "GET", `${socketUrl}${request.url ?? path}`, {});
    if (config.strictStream && !signed) {
      refuse("signature");
      return;
    }
    const mac = ticketMac(ticket);
    const issued = await config.store.get(TICKET_ISSUED_PREFIX + mac);
    const [issuedLang, ref = "", opener] = (issued ?? "").split(":");
    if (issuedLang !== lang || (await config.store.get(STOPPED_PREFIX + callId)) || await hasOfficerCallback(config.store, callId)) {
      refuse("no admission");
      return;
    }
    const deadline = ref ? null : await inbound.deadline(callId);
    const admitted = ref ? await callPlan(config.store, callId, ref) : deadline !== null;
    if (!admitted) {
      refuse("no admission");
      return;
    }
    // A ticket opens one stream: a copied address is worth nothing.
    const first = await config.store.setIfAbsent(`${TICKET_USED_PREFIX}${mac}`, "1", (TICKET_TTL_MS / MS_PER_SEC) * 2);
    if (!first) {
      refuse("ticket used");
      return;
    }
    let privateRecord: FinishedRecord | null = null;
    if (ref.startsWith(PRIVATE_CHECK_PREFIX)) {
      if (!signed || !privateReady()) { refuse("no private admission"); return; }
      privateRecord = await loadUnopenedPrivateCheck(config.store, ref, lang as Lang);
      if (!privateRecord || !await openPrivateCheck(config.store, ref)) { refuse("no private admission"); return; }
    }
    log({ at: "stream", lang, signed });
    sockets.handleUpgrade(request, socket, head, (ws) => onStream(ws, callId, lang as Lang, ref, opener === "readout", deadline, privateRecord));
  }

  const server = createServer((request, response) => {
    const path = (request.url ?? "").split("?")[0];
    if (request.method === "GET" && path === READY_PATH && process.env.STAGE_APP_URL) {
      const nonce = challenge(config.callKey, path, header(request, "authorization"));
      if (!nonce) {
        send(response, HTTP_FORBIDDEN, "forbidden");
        return;
      }
      workerStatus(config, nonce, nowMs())
        .then((status) => send(response, HTTP_OK, JSON.stringify(reply(config.callKey, nonce, status)), "application/json"))
        .catch(() => send(response, HTTP_FORBIDDEN, "forbidden"));
      return;
    }
    if (request.method === "GET" && path === HEALTH_PATH) {
      const carrier = config.authToken === "" ? "key not set" : "plivo";
      send(response, HTTP_OK, JSON.stringify({ ok: true, carrier, calls: live.size, langs: LANGS }), "application/json");
      return;
    }
    if (request.method === "POST" && (ANSWER_PATH.test(path) || path === HANGUP_PATH)) {
      webhook(request, response, path).catch((error) => sendFailure(response, error, HTTP_FORBIDDEN, "forbidden"));
      return;
    }
    if (request.method === "POST" && path === PRIVATE_CHECK_PATH && fromApp(request)) {
      askPrivate(request, response).catch((error) => sendFailure(response, error, HTTP_FORBIDDEN, "forbidden"));
      return;
    }
    const person = request.method === "GET" ? CLIP_PATH.exec(path)?.[1] : undefined;
    const clip = person ? lineClip(person as Lang, PERSON_LINE) : null;
    if (clip) {
      // The one committed line the carrier may fetch: the same words the call would have said itself.
      response.writeHead(HTTP_OK, { "Content-Type": "audio/wav", "Cache-Control": "public, max-age=3600" });
      response.end(wavOf(mulawDecode(clip), TEL_RATE));
      return;
    }
    if (request.method === "GET" && path === CALLBACKS_PATH && fromApp(request)) {
      response.setHeader("Cache-Control", "no-store");
      listOfficerCallbacks(config.store)
        .then((callbacks) => send(response, HTTP_OK, JSON.stringify({ callbacks }), "application/json"))
        .catch(() => send(response, HTTP_UNAVAILABLE, JSON.stringify({ error: "Callback requests unavailable" }), "application/json"));
      return;
    }
    const seen = VIEW_PATH.exec(path)?.[1];
    if ((path === CALL_PATH || path === DECISION_PATH || seen) && fromApp(request)) {
      if (request.method === "POST" && (path === CALL_PATH || path === DECISION_PATH)) {
        ask(request, response, path === DECISION_PATH).catch((error) => sendFailure(response, error, HTTP_FORBIDDEN, "forbidden"));
        return;
      }
      if (request.method === "GET" && seen) {
        view(response, seen).catch((error) => sendFailure(response, error, HTTP_NOT_FOUND, "not found"));
        return;
      }
    }
    send(response, HTTP_NOT_FOUND, "not found");
  });
  server.on("upgrade", (request, socket, head) => {
    upgrade(request, socket, head).catch(() => socket.destroy());
  });
  server.on("close", () => sockets.close());
  return server;
}
