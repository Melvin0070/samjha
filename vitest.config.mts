import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Keys exported in a developer's shell would send tests to paid services or a
// shared store. Tests run keyless, as CI does; one that needs a key stubs it.
const KEYLESS_ENV = {
  OPENAI_API_KEY: "",
  SARVAM_API_KEY: "",
  KV_REST_API_URL: "",
  KV_REST_API_TOKEN: "",
  UPSTASH_REDIS_REST_URL: "",
  UPSTASH_REDIS_REST_TOKEN: "",
  TEL_WORKER_URL: "",
  TEL_WORKER_KEY: "",
};

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["src/**/*.test.ts", "evals/**/*.test.ts"], env: KEYLESS_ENV },
});
