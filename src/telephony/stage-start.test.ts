import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it, vi } from "vitest";

const launcher = pathToFileURL(join(process.cwd(), "scripts/tel-stage-start.mjs")).href;
const tunnelUrl = (port: string) => `https://test-${port}.trycloudflare.com`;
const role = `
const fs = require("node:fs");
const { PORT, NODE_ENV, HOSTNAME, STAGE_APP_URL, TEL_PUBLIC_URL, TEL_WORKER_URL, TEL_WORKER_KEY } = process.env;
fs.writeFileSync(process.argv[1].endsWith("tsx") ? "worker.json" : "app.json", JSON.stringify({ PORT, NODE_ENV, HOSTNAME, STAGE_APP_URL, TEL_PUBLIC_URL, TEL_WORKER_URL, TEL_WORKER_KEY }));
require("node:http").createServer((_, res) => res.end("ok")).listen(+PORT, "127.0.0.1");
`;

function rehearsal({ failBuild = false } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "samjha-stage-"));
  const file = (name: string) => join(cwd, name);
  const read = (name: string) => JSON.parse(readFileSync(file(name), "utf8"));
  function executable(name: string, body: string) {
    writeFileSync(file(name), `#!/usr/bin/env node\n${body}`, { mode: 0o700 });
  }
  mkdirSync(file("public"));
  writeFileSync(file("public/audio"), "clip");
  executable("next", `
    if (process.argv[2] !== "build" || ${failBuild}) process.exit(2);
    const fs = require("node:fs");
    fs.mkdirSync(".next/standalone", { recursive: true });
    fs.mkdirSync(".next/static");
    fs.writeFileSync(".next/static/style.css", "");
    fs.writeFileSync(".next/standalone/server.js", ${JSON.stringify(role)});
  `);
  executable("tsx", `if (process.argv[2] !== "scripts/tel-worker.ts") process.exit(2);\n${role}`);
  executable("cloudflared", `
    const fs = require("node:fs");
    if (!fs.existsSync(".next/standalone/server.js")) process.exit(2);
    const { port } = new URL(process.argv.at(-1));
    fs.writeFileSync(port + ".pid", String(process.pid));
    process.stderr.write("https://ignored.trycloudflare.com.example\\n");
    process.stderr.write("INF | https://test-" + port + ".trycloudflare.com |\\n");
    setInterval(() => {}, 1000);
  `);
  const child = spawn(process.execPath, ["--input-type=module", "-e",
    `import { startStage } from "${launcher}"; await startStage({ appPort: 0, workerPort: 0 });`,
  ], {
    cwd,
    env: { NODE_ENV: "test", PATH: `${cwd}:${process.env.PATH}`, TEL_WORKER_URL: "stale", TEL_PUBLIC_URL: "stale", TEL_WORKER_KEY: "sk-test" },
  });
  const closed = once(child, "close");
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => { output += chunk; });
  const stop = async () => {
    if (child.exitCode === null) child.kill();
    await closed;
    rmSync(cwd, { recursive: true, force: true });
  };
  const started = () => vi.waitFor(() => expect(existsSync(file(".next/stage.json")), output).toBe(true), { timeout: 3000 });
  return { child, closed, read, file, started, output: () => output, stop };
}

it("R-TEL-24 builds production assets, passes both fresh addresses and removes them on shutdown", async () => {
  const stage = rehearsal();
  try {
    await stage.started();
    const app = stage.read("app.json");
    const worker = stage.read("worker.json");
    const appUrl = tunnelUrl(app.PORT);
    const workerUrl = tunnelUrl(worker.PORT);
    expect(appUrl).not.toBe(workerUrl);
    for (const server of [app, worker]) {
      expect(server).toMatchObject({
        NODE_ENV: "production", HOSTNAME: "127.0.0.1", STAGE_APP_URL: appUrl, TEL_PUBLIC_URL: workerUrl,
        TEL_WORKER_URL: workerUrl, TEL_WORKER_KEY: "sk-test",
      });
    }
    expect(existsSync(stage.file(".next/standalone/public/audio"))).toBe(true);
    expect(existsSync(stage.file(".next/standalone/.next/static/style.css"))).toBe(true);
    expect(stage.read(".next/stage.json")).toEqual({ appUrl, workerUrl });
    stage.child.kill("SIGINT");
    await stage.closed;
    expect(existsSync(stage.file(".next/stage.json"))).toBe(false);
    expect(stage.output()).not.toContain("sk-test");
  } finally {
    await stage.stop();
  }
});

it("R-TEL-24 ends the stage and closes the other tunnel if one tunnel exits", async () => {
  const stage = rehearsal();
  try {
    await stage.started();
    const appPid = stage.read(stage.read("app.json").PORT + ".pid");
    const workerPid = stage.read(stage.read("worker.json").PORT + ".pid");
    process.kill(workerPid, "SIGTERM");
    const [code] = await stage.closed;
    expect(code).not.toBe(0);
    expect(stage.output()).toContain("worker tunnel");
    expect(existsSync(stage.file(".next/stage.json"))).toBe(false);
    expect(() => process.kill(appPid, 0)).toThrow();
  } finally {
    await stage.stop();
  }
});

it("R-TEL-24 refuses to open tunnels after a failed production build", async () => {
  const stage = rehearsal({ failBuild: true });
  try {
    const [code] = await stage.closed;
    expect(code).not.toBe(0);
    expect(stage.output()).toContain("build exited");
    expect(stage.output()).not.toContain("Opening app and worker tunnels");
    expect(existsSync(stage.file(".next/stage.json"))).toBe(false);
  } finally {
    await stage.stop();
  }
});
