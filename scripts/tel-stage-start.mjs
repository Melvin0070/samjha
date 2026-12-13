import { spawn } from "node:child_process";
import { once } from "node:events";
import { cpSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";

const HOST = "127.0.0.1";
const STATE = ".next/stage.json";
const QUICK_TUNNEL = /(?:^|\s)(https:\/\/[a-z0-9-]+\.trycloudflare\.com)(?=\s|$)/u;
const TUNNEL_TIMEOUT_MS = 60_000;
const SERVER_TIMEOUT_MS = 30_000;
const PROBE_INTERVAL_MS = 200;
const SHUTDOWN_MS = 3_000;
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"];

function tunnelAddress(child) {
  return new Promise((resolve) => {
    for (const input of [child.stdout, child.stderr]) {
      createInterface({ input }).on("line", (line) => {
        const address = line.match(QUICK_TUNNEL)?.[1];
        if (address) resolve(address);
      });
    }
  });
}

async function waitForServer(url, signal) {
  while (!signal.aborted) {
    try {
      const response = await fetch(url, { signal, redirect: "error" });
      await response.body?.cancel();
      if (response.ok) return;
    } catch {
      // A freshly spawned server may not yet be listening.
    }
    await delay(PROBE_INTERVAL_MS, null, { signal });
  }
}

function terminate(child, signal) {
  if (!child.pid) return;
  try {
    // The Next build and tsx spawn their own children. Stop the entire process group.
    process.kill(-child.pid, signal);
  } catch (error) {
    if (error.code !== "ESRCH") throw error;
  }
}

export async function startStage({ appPort = 3000, workerPort = 8787 } = {}) {
  const children = new Set();
  const reservations = [];
  const stopped = Promise.withResolvers();
  const shutdown = new AbortController();
  const interrupt = new Error("Stage stopped.");
  const stop = () => stopped.reject(interrupt);
  let published = false;
  let timer;

  function launch(name, command, args, options = {}) {
    const child = spawn(command, args, { detached: true, stdio: "inherit", ...options });
    children.add(child);
    child.once("error", (error) => stopped.reject(new Error(`Cannot launch ${name} (${command}, ${error.code}).`)));
    child.once("close", (code, signal) => {
      children.delete(child);
      if (name !== "build" || code !== 0) stopped.reject(new Error(`${name} exited (${signal ?? code}).`));
    });
    return child;
  }

  async function wait(task, timeout, reason) {
    if (timeout) timer = setTimeout(() => stopped.reject(new Error(reason)), timeout);
    try {
      return await Promise.race([task, stopped.promise]);
    } finally {
      clearTimeout(timer);
    }
  }

  async function reserve(port) {
    // A quick tunnel must never expose an unrelated service already using the port.
    const server = createServer((socket) => socket.destroy());
    reservations.push(server);
    server.listen(port, HOST);
    await wait(once(server, "listening"));
    return server.address().port;
  }

  function tunnel(name, port) {
    const child = launch(name, "cloudflared", ["tunnel", "--url", `http://${HOST}:${port}`], {
      stdio: ["ignore", "pipe", "pipe"],
      env: { PATH: process.env.PATH, HOME: process.env.HOME },
    });
    return tunnelAddress(child);
  }

  for (const signal of SIGNALS) process.on(signal, stop);
  try {
    appPort = await reserve(appPort);
    workerPort = await reserve(workerPort);
    rmSync(STATE, { force: true });
    const env = { ...process.env, NODE_ENV: "production" };
    const build = launch("build", "next", ["build"], { env });
    await wait(once(build, "close"));
    cpSync("public", ".next/standalone/public", { recursive: true });
    cpSync(".next/static", ".next/standalone/.next/static", { recursive: true });

    process.stdout.write("Opening app and worker tunnels…\n");
    const [appUrl, workerUrl] = await wait(Promise.all([
      tunnel("app tunnel", appPort), tunnel("worker tunnel", workerPort),
    ]), TUNNEL_TIMEOUT_MS, "Timed out waiting for cloudflared quick tunnel URLs.");
    if (appUrl === workerUrl) throw new Error("The app and worker need different tunnel addresses.");

    const shared = { ...env, HOSTNAME: HOST, STAGE_APP_URL: appUrl, TEL_PUBLIC_URL: workerUrl, TEL_WORKER_URL: workerUrl };
    for (const server of reservations) server.close();
    launch("app", process.execPath, [".next/standalone/server.js"], {
      env: { ...shared, PORT: String(appPort) },
    });
    launch("worker", "tsx", ["scripts/tel-worker.ts"], { env: { ...shared, PORT: String(workerPort) } });
    await wait(Promise.all([
      waitForServer(`http://${HOST}:${appPort}/api/health`, shutdown.signal),
      waitForServer(`http://${HOST}:${workerPort}/healthz`, shutdown.signal),
    ]), SERVER_TIMEOUT_MS, "Timed out waiting for the local app and worker.");
    writeFileSync(STATE, JSON.stringify({ appUrl, workerUrl }), { mode: 0o600, flag: "wx" });
    published = true;
    process.stdout.write(`App     ${appUrl}\nWorker  ${workerUrl}\nCheck with envkit run -- npm run stage:ready. Ctrl-C stops all four processes.\n`);
    await stopped.promise;
  } catch (error) {
    if (error !== interrupt) throw error;
  } finally {
    shutdown.abort();
    for (const server of reservations) if (server.listening) server.close();
    for (const child of children) terminate(child, "SIGTERM");
    if (published) rmSync(STATE, { force: true });
    const force = setTimeout(() => {
      for (const child of children) terminate(child, "SIGKILL");
    }, SHUTDOWN_MS);
    await Promise.allSettled([...children].map((child) => once(child, "close")));
    clearTimeout(force);
    for (const signal of SIGNALS) process.off(signal, stop);
  }
}

if (import.meta.main) {
  try {
    await startStage();
  } catch (error) {
    process.stderr.write(`Stage stopped. ${error.message}\n`);
    process.exitCode = 1;
  }
}
