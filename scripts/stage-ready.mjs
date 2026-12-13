import { readFile } from "node:fs/promises";
import { probe, stageOrigin } from "../src/telephony/stage-probe.mjs";

const fail = (message) => ({ ready: false, message });

export async function checkStage(stage, key) {
  if (!stageOrigin(stage?.appUrl) || !stageOrigin(stage?.workerUrl)) {
    return fail("No valid stage tunnel addresses. Start the stage first.");
  }
  if (!key) return fail("TEL_WORKER_KEY is missing. Run the check with the stage environment.");
  const app = await probe(stage.appUrl, "/api/tel/ready", key);
  if (!app) return fail("The app tunnel did not return a signed response.");
  if (app === "forbidden") return fail("The app rejected TEL_WORKER_KEY.");
  const status = app.status;
  if (status.worker === "forbidden") return fail("TEL_WORKER_KEY is missing or different on the worker.");
  if (status.worker !== "connected") return fail("The worker tunnel did not answer. Check TEL_WORKER_URL.");

  const problems = [];
  const details = ["App and worker tunnels reached. TEL_WORKER_KEY matches."];
  if (status.workerUrl !== stage.workerUrl || status.publicUrl !== stage.workerUrl) {
    problems.push("TEL_WORKER_URL and TEL_PUBLIC_URL must both match the current worker tunnel.");
  }
  if (!status.session) problems.push("SESSION_SECRET is missing or differs between app and worker.");
  if (!status.speech) problems.push("Check MOCK, OPENAI_API_KEY and SARVAM_API_KEY. Live signing requires both active speech keys to match on both sides.");
  if (status.carrier) details.push("Plivo settings present. No credentials verified with Plivo and no call placed.");
  else problems.push("Check Plivo settings (PLIVO_AUTH_ID, PLIVO_AUTH_TOKEN, PLIVO_FROM_NUMBER, CALL_TEST_TO and MOCK).");
  const { appStore, workerStore } = status;
  for (const [service, store] of [["App", appStore], ["Worker", workerStore]]) {
    if (store?.kind !== "memory" && store?.kind !== "redis") {
      problems.push(`${service} store status unknown.`);
      continue;
    }
    const name = store.kind === "redis" ? "Redis" : "memory";
    if (store.available === true) details.push(`${service} store is ${name}.`);
    else problems.push(`${service} ${name} store unavailable.`);
  }
  if (appStore?.kind !== workerStore?.kind) {
    problems.push("App and worker use different store types.");
  } else if (appStore?.kind === "redis" && appStore.available && workerStore.available && !status.sameRedis) {
    problems.push("App and worker use different Redis endpoints.");
  } else if (appStore?.kind === "memory") {
    details.push("Each in-memory store is local to its process and resets on restart.");
  }
  if (!Number.isSafeInteger(status.left) || status.left < 0) problems.push("Calls left today unknown.");
  else if (status.left === 0) problems.push("0 calls left today (UTC).");
  else details.push(`${status.left} ${status.left === 1 ? "call" : "calls"} left today (UTC).`);
  return { ready: problems.length === 0, message: [...details, ...problems].join("\n") };
}

if (import.meta.main) {
  const stage = await readFile(".next/stage.json", "utf8").then(JSON.parse).catch(() => null);
  const status = await checkStage(stage, process.env.TEL_WORKER_KEY?.trim());
  process.stdout.write(`${status.ready ? "READY" : "NOT READY"}\n${status.message}\n`);
  if (!status.ready) process.exitCode = 1;
}
