import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  laneMatches,
  laneOfBranch,
  loadLanes,
  matchesPattern,
  ownerOf,
  sortFiles,
} from "../scripts/lane-check.mjs";

// Lane gate: three people merge into one tree, so the ownership map has to give one answer per path.

const ROOT = process.cwd();
const config = loadLanes(ROOT);

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      out.push(...filesUnder(path));
    } else {
      out.push(path);
    }
  }
  return out;
}

describe("lane patterns", () => {
  it("lets ** cross folders", () => {
    expect(matchesPattern("src/core/**", "src/core/grader.ts")).toBe(true);
    expect(matchesPattern("src/core/**", "src/core/deep/er/file.ts")).toBe(true);
    expect(matchesPattern("src/core/**", "src/corelike/file.ts")).toBe(false);
    expect(matchesPattern("docs/**/notes.md", "docs/notes.md")).toBe(true);
    expect(matchesPattern("docs/**/notes.md", "docs/adr/old/notes.md")).toBe(true);
  });

  it("keeps * inside one path segment", () => {
    expect(matchesPattern("scripts/tel-*", "scripts/tel-dial.mjs")).toBe(true);
    expect(matchesPattern("scripts/tel-*", "scripts/tel-tools/dial.mjs")).toBe(false);
    expect(matchesPattern("src/app/api/_lib/store*", "src/app/api/_lib/store.test.ts")).toBe(true);
    expect(matchesPattern("src/app/api/_lib/store*", "src/app/api/_lib/session-store.ts")).toBe(false);
  });

  it("treats everything else as literal text", () => {
    expect(matchesPattern("package.json", "package.json")).toBe(true);
    expect(matchesPattern("package.json", "packageXjson")).toBe(false);
    expect(matchesPattern("package.json", "sub/package.json")).toBe(false);
    expect(matchesPattern("evals/run.ts", "evals/run.tsx")).toBe(false);
  });
});

describe("lane ownership", () => {
  it("gives a path to the lane with the longest matching pattern", () => {
    expect(ownerOf("src/components/call/Dial.tsx", config)).toMatchObject({ kind: "lane", lane: "phone" });
    expect(ownerOf("src/components/SetupScreen.tsx", config)).toMatchObject({ kind: "lane", lane: "check" });
    expect(ownerOf("src/app/api/_lib/store.ts", config)).toMatchObject({ kind: "lane", lane: "record" });
    expect(ownerOf("src/app/api/_lib/hear.ts", config)).toMatchObject({ kind: "lane", lane: "check" });
  });

  it("lets shared beat any lane", () => {
    expect(ownerOf("src/components/SamjhaApp.tsx", config).kind).toBe("shared");
    expect(ownerOf("src/app/api/_lib/turn-engine.ts", config).kind).toBe("shared");
    expect(ownerOf("src/core/types.ts", config).kind).toBe("shared");
    expect(ownerOf("specs/tasks.md", config).kind).toBe("shared");
  });

  it("leaves a path nothing matches free", () => {
    expect(ownerOf("some/new/place/file.ts", config)).toEqual({ kind: "free" });
  });

  it("reads the lane from the branch prefix", () => {
    expect(laneOfBranch("phone/stream-socket", config)).toBe("phone");
    expect(laneOfBranch("check/add-on-consent", config)).toBe("check");
    expect(laneOfBranch("record/redis-adapter", config)).toBe("record");
    expect(laneOfBranch("main", config)).toBeNull();
    expect(laneOfBranch("dependabot/npm/next", config)).toBeNull();
    expect(laneOfBranch("phonebook/import", config)).toBeNull();
  });

  it("sorts a change into yours, free, shared and another lane's", () => {
    const sorted = sortFiles(
      ["src/telephony/vad.ts", "src/core/grader.ts", "package.json", "some/new/place/file.ts"],
      "phone",
      config,
    );
    expect(sorted).toEqual({
      yours: ["src/telephony/vad.ts"],
      free: ["some/new/place/file.ts"],
      shared: ["package.json"],
      other: [{ file: "src/core/grader.ts", lane: "check" }],
    });
  });
});

describe("specs/lanes.json", () => {
  it("gives every lane a branch prefix and patterns", () => {
    expect(Object.keys(config.lanes).sort()).toEqual(Object.keys(config.branchPrefix).sort());
    for (const lane of Object.keys(config.branchPrefix)) {
      expect(config.lanes[lane]?.length ?? 0, lane).toBeGreaterThan(0);
    }
  });

  it("gives no two lanes the same branch prefix, and nests none inside another", () => {
    const prefixes = Object.values(config.branchPrefix);
    const clashes = prefixes.filter((prefix) => prefixes.some((other) => other !== prefix && other.startsWith(prefix)));
    expect(new Set(prefixes).size).toBe(prefixes.length);
    expect(clashes).toEqual([]);
  });

  it("lists no pattern twice, in two lanes or in a lane and in shared", () => {
    const seen = new Map<string, string>();
    const repeated: string[] = [];
    const groups = [...Object.entries(config.lanes), ["shared", config.shared] as const];
    for (const [owner, patterns] of groups) {
      for (const pattern of patterns) {
        const first = seen.get(pattern);
        if (first) {
          repeated.push(`${pattern} (${first}, ${owner})`);
        }
        seen.set(pattern, owner);
      }
    }
    expect(repeated).toEqual([]);
  });

  it("resolves every file under src/ to one answer: a lane, shared or free", () => {
    const ambiguous: string[] = [];
    for (const file of filesUnder("src")) {
      if (ownerOf(file, config).kind !== "lane") {
        continue;
      }
      const [best, next] = laneMatches(file, config);
      if (next && next.lane !== best.lane && next.pattern.length === best.pattern.length) {
        ambiguous.push(`${file}: ${best.lane} (${best.pattern}) or ${next.lane} (${next.pattern})`);
      }
    }
    expect(ambiguous).toEqual([]);
  });
});
