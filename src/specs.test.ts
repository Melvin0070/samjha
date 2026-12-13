import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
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

// Docs gate: agents trust these files as a map, so a planned ID nobody scheduled or a path that
// no longer exists is a defect, not a typo.

const PLANNED_ID = /P-[A-Z]+-\d+/gu;
const PLANNED_DEFINED = /^\| (P-[A-Z]+-\d+) \|/gmu;
const PLANNED_GROUP = /P-[A-Z]+-\*/gu;
const MARKDOWN_LINK = /\]\(([^)\s]+)\)/gu;
const CODE_PATH = /`((?:src|specs|docs|evals|scripts|\.claude|\.github)\/[\w./-]+\.\w+)`/gu;
const EXTERNAL_LINK = /^(?:[a-z]+:|#)/u;
const ANCHOR = /#.*$/u;
const MARKDOWN_FILE = /\.md$/u;
const DOC_ROOT_FILES = ["README.md", "AGENTS.md", "CLAUDE.md", "CONTRIBUTING.md", "SECURITY.md"];
const DOC_DIRS = ["docs", "specs", "evals", "src", ".claude", ".github"];
// Each worktree here is another checkout with its own node_modules; its docs are that checkout's to test.
const WORKTREES_DIR = join(".claude", "worktrees");
const PLANNED_DOCS = ["specs/tasks.md", "specs/design.md", "docs/product.md"];

function markdownUnder(dir: string): string[] {
  const out: string[] = [];
  if (dir === WORKTREES_DIR || !existsSync(join(ROOT, dir))) {
    return out;
  }
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...markdownUnder(path));
    } else if (MARKDOWN_FILE.test(entry.name)) {
      out.push(path);
    }
  }
  return out;
}

const docFiles = [...DOC_ROOT_FILES.filter((file) => existsSync(join(ROOT, file)))];
for (const dir of DOC_DIRS) {
  docFiles.push(...markdownUnder(dir));
}

const plannedDefined = [...spec.matchAll(PLANNED_DEFINED)].map((m) => m[1]);
const planned = new Set(plannedDefined);

describe("planned requirements", () => {
  it("defines each planned ID once", () => {
    expect(plannedDefined.length).toBe(planned.size);
  });

  it("schedules every planned ID in specs/tasks.md", () => {
    const tasks = readFileSync(join(ROOT, "specs/tasks.md"), "utf8");
    const scheduled = new Set(tasks.match(PLANNED_ID) ?? []);
    expect([...planned].filter((id) => !scheduled.has(id))).toEqual([]);
  });

  it("cites no planned ID or group that specs/requirements.md does not define", () => {
    const groups = new Set([...planned].map((id) => `${id.slice(0, id.lastIndexOf("-"))}-*`));
    const unknown: string[] = [];
    for (const file of PLANNED_DOCS) {
      const text = readFileSync(join(ROOT, file), "utf8");
      for (const id of text.match(PLANNED_ID) ?? []) {
        if (!planned.has(id)) {
          unknown.push(`${id} (${file})`);
        }
      }
      for (const group of text.match(PLANNED_GROUP) ?? []) {
        if (!groups.has(group)) {
          unknown.push(`${group} (${file})`);
        }
      }
    }
    expect(unknown).toEqual([]);
  });

  it("is never cited by a test or eval, because planned means not built", () => {
    const citing: string[] = [];
    for (const file of [...filesUnder("src"), ...filesUnder("evals")]) {
      if (file.endsWith("specs.test.ts")) {
        continue;
      }
      if (PLANNED_ID.test(readFileSync(join(ROOT, file), "utf8"))) {
        citing.push(file);
      }
      PLANNED_ID.lastIndex = 0;
    }
    expect(citing).toEqual([]);
  });
});

describe("docs point at things that exist", () => {
  it("resolves every relative markdown link", () => {
    const broken: string[] = [];
    for (const file of docFiles) {
      const text = readFileSync(join(ROOT, file), "utf8");
      for (const [, target] of text.matchAll(MARKDOWN_LINK)) {
        if (EXTERNAL_LINK.test(target)) {
          continue;
        }
        const path = join(dirname(file), target.replace(ANCHOR, ""));
        if (!existsSync(join(ROOT, path))) {
          broken.push(`${file} -> ${target}`);
        }
      }
    }
    expect(broken).toEqual([]);
  });

  it("names no repository file in backticks that is missing", () => {
    const missing: string[] = [];
    for (const file of docFiles) {
      const text = readFileSync(join(ROOT, file), "utf8");
      for (const [, path] of text.matchAll(CODE_PATH)) {
        if (!existsSync(join(ROOT, path))) {
          missing.push(`${file} -> ${path}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
