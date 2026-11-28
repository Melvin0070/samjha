import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Spec-driven gate: the requirements file and the tests and evals must name the same things.

const ROOT = process.cwd();
const ID = /R-[A-Z]+-\d+/gu;
const DEFINED = /^\| (R-[A-Z]+-\d+) \|/gmu;
const MANUAL_SECTION = /## Checked by hand\n([\s\S]*?)\n## /u;
const EVIDENCE_FILE = /\.(test\.ts|jsonl)$/u;

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...filesUnder(path));
    } else if (EVIDENCE_FILE.test(entry.name)) {
      out.push(path);
    }
  }
  return out;
}

const spec = readFileSync(join(ROOT, "specs/requirements.md"), "utf8");
const defined = new Set([...spec.matchAll(DEFINED)].map((m) => m[1]));
const manual = new Set(spec.match(MANUAL_SECTION)?.[1]?.match(ID) ?? []);

const cited = new Map<string, string>();
for (const file of [...filesUnder("src"), ...filesUnder("evals")]) {
  if (file.endsWith("specs.test.ts")) {
    continue;
  }
  for (const id of readFileSync(join(ROOT, file), "utf8").match(ID) ?? []) {
    if (!cited.has(id)) {
      cited.set(id, file);
    }
  }
}

describe("requirements traceability", () => {
  it("every ID cited by a test or eval is defined in specs/requirements.md", () => {
    const unknown = [...cited].filter(([id]) => !defined.has(id)).map(([id, file]) => `${id} (${file})`);
    expect(unknown).toEqual([]);
  });

  it("every requirement has a test, an eval case, or is listed as checked by hand", () => {
    const uncovered = [...defined].filter((id) => !(cited.has(id) || manual.has(id)));
    expect(uncovered).toEqual([]);
  });

  it("nothing is listed as checked by hand that is not a requirement", () => {
    expect([...manual].filter((id) => !defined.has(id))).toEqual([]);
  });
});
