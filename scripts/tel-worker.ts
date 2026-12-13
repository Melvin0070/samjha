// Starts the phone channel's media worker. Run: npm run tel:worker
// It needs a public https address that Plivo can reach (TEL_PUBLIC_URL), which
// in development is a tunnel to this port.

import { getStore } from "@/app/api/_lib/store";
import { getConfig } from "@/lib/config";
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
  log: say,
});

server.listen(port, () => {
  say({ at: "worker", port, publicUrl, carrier: authToken === "" ? "key not set" : "plivo", speech: config.openaiKey ? "openai" : "clips only" });
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
