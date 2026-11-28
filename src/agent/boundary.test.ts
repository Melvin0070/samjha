import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const BROWSER_DIRS = ["src/agent", "src/components", "src/client"];
const SOURCE_FILE = /\.tsx?$/u;
const TEST_FILE = /\.test\.tsx?$/u;
// `import type` is erased at build time, so only value imports can carry a key into the bundle.
const SERVER_ONLY_IMPORT = /^import (?!type )[^;]*from "@\/(providers\/(?!types")|lib\/(config|token)")/mu;
const ENV_READ = /process\.env/u;

function browserFiles(): string[] {
  const out: string[] = [];
  for (const dir of BROWSER_DIRS) {
    for (const name of readdirSync(join(ROOT, dir))) {
      if (SOURCE_FILE.test(name) && !TEST_FILE.test(name)) {
        out.push(join(dir, name));
      }
    }
  }
  return out;
}

describe("browser code", () => {
  it("R-RUN-4: never imports a provider adapter, the config or the token signer, and never reads the environment", () => {
    const offenders: string[] = [];
    for (const file of browserFiles()) {
      const source = readFileSync(join(ROOT, file), "utf8");
      if (SERVER_ONLY_IMPORT.test(source) || ENV_READ.test(source)) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });
});
