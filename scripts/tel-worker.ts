// Starts the phone channel's media worker. Run: npm run tel:worker
// It needs a public https address that Plivo can reach (TEL_PUBLIC_URL), which
// in development is a tunnel to this port.

import { getStore } from "@/app/api/_lib/store";
import { getConfig } from "@/lib/config";
import { e164 } from "@/telephony/outbound";
import { openAiSpeak } from "@/telephony/speak";
import { createWorker } from "@/telephony/worker";

const DEFAULT_PORT = 8787;
const env = process.env;
const port = Number.parseInt(env.PORT ?? "", 10) || DEFAULT_PORT;
const publicUrl = (env.TEL_PUBLIC_URL ?? `http://127.0.0.1:${port}`).replace(/\/$/, "");
const config = getConfig();
const authToken = config.mock ? "" : (env.PLIVO_AUTH_TOKEN?.trim() ?? "");

const say = (entry: Record<string, unknown>): void => {
  process.stdout.write(`${JSON.stringify({ t: new Date().toISOString(), ...entry })}\n`);
};

const server = createWorker({
  authToken,
  publicUrl,
  secret: config.sessionSecret,
  store: getStore(),
  speak: config.openaiKey
    ? openAiSpeak({ apiKey: config.openaiKey, model: env.TEL_TTS_MODEL?.trim() || "gpt-4o-mini-tts", voice: env.TEL_TTS_VOICE?.trim() || "marin" })
    : undefined,
  strictStream: env.TEL_STRICT_STREAM === "1",
  callKey: env.TEL_WORKER_KEY?.trim() || undefined,
  carrier: env.PLIVO_AUTH_ID?.trim() ? { authId: env.PLIVO_AUTH_ID.trim(), from: e164(env.PLIVO_FROM_NUMBER ?? "") } : undefined,
  demoPhone: e164(env.CALL_TEST_TO ?? ""),
  flow: env.TEL_FLOW === "signing" ? "signing" : undefined,
  loanId: env.TEL_LOAN?.trim() || undefined,
  log: say,
});

server.listen({ port, host: env.STAGE_APP_URL ? env.HOSTNAME : undefined }, () => {
  say({ at: "worker", port, publicUrl, carrier: authToken === "" ? "key not set" : "plivo", speech: config.openaiKey ? "openai" : "clips only", fromApp: env.TEL_WORKER_KEY?.trim() ? "on" : "off" });
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
