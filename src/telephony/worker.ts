// The media worker (ADR 0013): one always-on Node process that answers Plivo's
// webhooks and holds the audio stream of each call. It is the only file here
// that touches a socket. It decides nothing: every message becomes a call on
// `Call`, and the judge is the same engine the app uses.

import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, type WebSocket } from "ws";
import { STORE_PREFIX, type Store } from "@/app/api/_lib/store";
import { LANGS, type Lang } from "@/core/types";
import { mulawDecode, TEL_RATE, wavOf } from "./audio";
import { Call, PERSON_LINE, type CallDeps, type CallLog, type Line } from "./call";
import { lineClip, signingClip } from "./clips";
import type { PlivoRequest } from "./outbound";
import { callPlan, callView, linkCall, placeCall, reviseAndRing, type PlaceDeps } from "./place";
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
  nowMs?: () => number;
  /** One line per event; never a number, never audio. */
  log?: (entry: Record<string, unknown>) => void;
}

const ANSWER_PATH = /^\/tel\/answer\/(hi|bho|mai)(?:\/([\w-]{8,64}))?$/;
const CALL_PATH = "/tel/call";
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
const TICKET_USED_PREFIX = `${STORE_PREFIX.call}ticket:`;
const MS_PER_SEC = 1000;
const HTTP_OK = 200;
const HTTP_BAD = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_TOO_LARGE = 413;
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

const sendRequest = async (request: PlivoRequest): Promise<boolean> => (await fetch(request.url, request.init)).ok;

function send(response: ServerResponse, status: number, body: string, type = "text/plain"): void {
  response.writeHead(status, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store" });
  response.end(body);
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
  const live = new Map<string, Call>();
  /** Work a dropped stream was still finishing; whoever touches that call's record next waits for it. */
  const draining = new Map<string, Promise<void>>();
  const drain = (callId: string, call: Call): void => {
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
      if (call) {
        call.closed();
        await call.idle();
      } else {
        await draining.get(callId);
        await sealCall(config.store, callId, "hung_up", new Date(nowMs()).toISOString());
      }
      log({ at: "hangup" });
      send(response, HTTP_OK, "ok");
      return;
    }
    const [, lang, ref] = ANSWER_PATH.exec(path) as unknown as [string, Lang, string | undefined];
    if (ref) {
      await linkCall(config.store, ref, callId);
    }
    const saved = await savedCall(config.store, callId);
    if (saved && (saved.outcome !== "active" || saved.endReason !== null)) {
      // The Redirect after a finished check lands here: the call ends without another word.
      send(response, HTTP_OK, hangupXml(), "text/xml");
      return;
    }
    // R-TEL-21: two streams offered and neither opened. The carrier plays the line itself and the call ends.
    if (answerRung(await streamsFailed(config.store, callId)) === "callback") {
      const now = new Date(nowMs()).toISOString();
      await askForCallback(config.store, callId, lang, now);
      await sealCall(config.store, callId, "no_answer_possible", now);
      log({ at: "answer", lang, rung: "callback" });
      send(response, HTTP_OK, callbackXml(`${config.publicUrl}/tel/clip/${lang}/person.wav`), "text/xml");
      return;
    }
    const ticket = mintTicket(config.secret, callId, nowMs());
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

  async function ask(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const body = await readBody(request);
    let asked: { sessionId?: unknown; lang?: unknown; ledgerHead?: unknown; flow?: unknown; revise?: unknown } = {};
    try {
      asked = JSON.parse(body ?? "") as typeof asked;
    } catch {
      asked = {};
    }
    const lang = LANGS.find((known) => known === asked.lang);
    const flowKnown = asked.flow === undefined || asked.flow === "signing";
    if (!lang || !flowKnown || typeof asked.sessionId !== "string" || typeof asked.ledgerHead !== "string") {
      send(response, HTTP_BAD, JSON.stringify({ error: "not a session" }), "application/json");
      return;
    }
    const deps: PlaceDeps = {
      store: config.store,
      nowMs,
      newRef: () => crypto.randomUUID(),
      publicUrl: config.publicUrl,
      carrier: config.carrier && config.authToken !== "" ? { ...config.carrier, authToken: config.authToken } : null,
      demoPhone: config.demoPhone ?? "",
      send: config.sendRequest ?? sendRequest,
    };
    const placed =
      typeof asked.revise === "string"
        ? await reviseAndRing(deps, { sessionId: asked.sessionId, ref: asked.revise })
        : await placeCall(deps, { sessionId: asked.sessionId, lang, ledgerHead: asked.ledgerHead, ...(asked.flow === "signing" && { flow: "signing" as const }) });
    log({ at: "ask", lang, ok: placed.ok, ...(placed.ok ? {} : { status: placed.status }) });
    send(response, placed.ok ? HTTP_OK : placed.status, JSON.stringify(placed.ok ? { ref: placed.ref } : { error: placed.error }), "application/json");
  }

  async function view(response: ServerResponse, ref: string): Promise<void> {
    const seen = await callView(config.store, ref, nowMs());
    send(response, seen ? HTTP_OK : HTTP_NOT_FOUND, JSON.stringify(seen ?? { error: "no such call" }), "application/json");
  }

  function onStream(socket: WebSocket, callId: string, lang: Lang): void {
    const line = new SocketLine(socket);
    let call: Call | null = null;
    const end = (): void => {
      if (call) {
        if (live.get(callId) === call) {
          live.delete(callId);
        }
        // The stream is gone; whether she hung up is told by the hang-up webhook. Until then the check can be picked up.
        drain(callId, call);
      }
      call = null;
    };
    socket.on("message", (data, isBinary) => {
      if (isBinary) {
        return;
      }
      const event = readCarrier(data.toString());
      if (!event) {
        return;
      }
      if (event.type === "start") {
        if (call || event.callId !== callId) {
          // The ticket was signed for another call.
          socket.close(WS_POLICY);
          return;
        }
        line.streamId = event.streamId;
        streamOpened(config.store, callId).catch(() => undefined);
        const earlier = live.get(callId);
        if (earlier) {
          // A new stream for a call whose old one has not closed yet: the old one stops first.
          live.delete(callId);
          drain(callId, earlier);
        }
        const opened = new Call({
          callId,
          lang,
          line,
          store: config.store,
          clip: lineClip,
          spoken: signingClip,
          plan: async () => (await callPlan(config.store, callId)) ?? { flow: config.flow },
          speak: config.speak,
          now: () => new Date(nowMs()).toISOString(),
          newId: () => crypto.randomUUID(),
          log: (entry: CallLog) => log({ at: "call", ...entry, heard: undefined }),
        });
        call = opened;
        live.set(callId, opened);
        (draining.get(callId) ?? Promise.resolve())
          .then(() => opened.start())
          .catch(() => socket.close(WS_POLICY));
        return;
      }
      if (!call) {
        return;
      }
      switch (event.type) {
        case "media":
          call.media(event.payload);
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
    const mac = ticket.slice(ticket.lastIndexOf(".") + 1);
    // A ticket opens one stream: a copied address is worth nothing.
    const first = await config.store.setIfAbsent(`${TICKET_USED_PREFIX}${mac}`, "1", (TICKET_TTL_MS / MS_PER_SEC) * 2);
    if (!first) {
      refuse("ticket used");
      return;
    }
    log({ at: "stream", lang, signed });
    sockets.handleUpgrade(request, socket, head, (ws) => onStream(ws, callId, lang as Lang));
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
      webhook(request, response, path).catch(() => send(response, HTTP_FORBIDDEN, "forbidden"));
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
    const seen = VIEW_PATH.exec(path)?.[1];
    if ((path === CALL_PATH || seen) && fromApp(request)) {
      if (request.method === "POST" && path === CALL_PATH) {
        ask(request, response).catch(() => send(response, HTTP_FORBIDDEN, "forbidden"));
        return;
      }
      if (request.method === "GET" && seen) {
        view(response, seen).catch(() => send(response, HTTP_NOT_FOUND, "not found"));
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
