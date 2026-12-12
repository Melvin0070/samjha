// Lane check: node scripts/lane-check.mjs
// Sorts the files this branch changes into yours, shared and another lane's, using specs/lanes.json.
// Exits 1 when a lane branch touches another lane's files. LANE=<name> overrides the branch name;
// LANE_ALLOW=1, or [cross-lane] in the pull request title in CI, lets a crossing through.
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * @typedef {{ branchPrefix: Record<string, string>, lanes: Record<string, string[]>, shared: string[] }} LaneConfig
 * @typedef {{ kind: "shared", pattern: string } | { kind: "lane", lane: string, pattern: string } | { kind: "free" }} Owner
 * @typedef {{ yours: string[], free: string[], shared: string[], other: { file: string, lane: string }[] }} Sorted
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LANES_FILE = "specs/lanes.json";
const CROSS_LANE_TAG = "[cross-lane]";
const MAX_OWN_LINES = 15;
const REGEX_SPECIAL = /[.+?^${}()|[\]\\]/gu;
const GLOB_TOKEN = /\*\*\/|\*\*|\*/gu;
const LINE_BREAK = /\r?\n/u;
const GLOB_TO_REGEX = { "**/": "(?:.*/)?", "**": ".*", "*": "[^/]*" };

/** @type {Map<string, RegExp>} */
const compiled = new Map();

/**
 * `**` crosses folders, `*` stays inside one path segment, everything else is literal.
 * @param {string} pattern
 * @returns {RegExp}
 */
export function globToRegExp(pattern) {
  const cached = compiled.get(pattern);
  if (cached) {
    return cached;
  }
  const source = pattern
    .replace(REGEX_SPECIAL, "\\$&")
    .replace(GLOB_TOKEN, (token) => GLOB_TO_REGEX[/** @type {keyof typeof GLOB_TO_REGEX} */ (token)]);
  const regex = new RegExp(`^${source}$`, "u");
  compiled.set(pattern, regex);
  return regex;
}

/**
 * @param {string} pattern
 * @param {string} path
 * @returns {boolean}
 */
export function matchesPattern(pattern, path) {
  return globToRegExp(pattern).test(path);
}

/**
 * Every lane pattern that matches, longest first. More than one entry of the same length means the
 * map is ambiguous for that path.
 * @param {string} path
 * @param {LaneConfig} config
 * @returns {{ lane: string, pattern: string }[]}
 */
export function laneMatches(path, config) {
  const found = [];
  for (const [lane, patterns] of Object.entries(config.lanes)) {
    for (const pattern of patterns) {
      if (matchesPattern(pattern, path)) {
        found.push({ lane, pattern });
      }
    }
  }
  return found.sort((a, b) => b.pattern.length - a.pattern.length);
}

/**
 * Shared beats owned; among lanes the longest matching pattern wins; no match means free.
 * @param {string} path
 * @param {LaneConfig} config
 * @returns {Owner}
 */
export function ownerOf(path, config) {
  const sharedPattern = config.shared.find((pattern) => matchesPattern(pattern, path));
  if (sharedPattern) {
    return { kind: "shared", pattern: sharedPattern };
  }
  const [best] = laneMatches(path, config);
  if (best) {
    return { kind: "lane", lane: best.lane, pattern: best.pattern };
  }
  return { kind: "free" };
}

/**
 * @param {string} branch
 * @param {LaneConfig} config
 * @returns {string | null}
 */
export function laneOfBranch(branch, config) {
  for (const [lane, prefix] of Object.entries(config.branchPrefix)) {
    if (branch.startsWith(prefix)) {
      return lane;
    }
  }
  return null;
}

/**
 * @param {string[]} files
 * @param {string} lane
 * @param {LaneConfig} config
 * @returns {Sorted}
 */
export function sortFiles(files, lane, config) {
  /** @type {Sorted} */
  const sorted = { yours: [], free: [], shared: [], other: [] };
  for (const file of files) {
    const owner = ownerOf(file, config);
    if (owner.kind === "shared") {
      sorted.shared.push(file);
    } else if (owner.kind === "free") {
      sorted.free.push(file);
    } else if (owner.lane === lane) {
      sorted.yours.push(file);
    } else {
      sorted.other.push({ file, lane: owner.lane });
    }
  }
  return sorted;
}

/**
 * @param {string} [root]
 * @returns {LaneConfig}
 */
export function loadLanes(root = ROOT) {
  return JSON.parse(readFileSync(join(root, LANES_FILE), "utf8"));
}

/**
 * @param {string[]} args
 * @returns {string | null}
 */
function git(args) {
  try {
    return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

/** @returns {{ base: string, ref: string } | null} */
function mergeBase() {
  const baseRef = process.env.GITHUB_BASE_REF;
  const candidates = [...(baseRef ? [`origin/${baseRef}`] : []), "origin/main", "main"];
  for (const ref of candidates) {
    const base = git(["merge-base", "HEAD", ref]);
    if (base) {
      return { base, ref };
    }
  }
  const parent = git(["rev-parse", "--verify", "--quiet", "HEAD~1"]);
  return parent ? { base: parent, ref: "HEAD~1" } : null;
}

/**
 * Committed since the base, staged, unstaged and new untracked files. Renames are listed under both
 * names, because moving a file out of a lane touches that lane.
 * @param {string | null} base
 * @returns {string[]}
 */
function changedFiles(base) {
  const lists = [
    base ? git(["diff", "--name-only", "--no-renames", base, "HEAD"]) : null,
    git(["diff", "--name-only", "--no-renames", "--cached"]),
    git(["diff", "--name-only", "--no-renames"]),
    git(["ls-files", "--others", "--exclude-standard"]),
  ];
  const files = new Set();
  for (const list of lists) {
    for (const file of (list ?? "").split(LINE_BREAK)) {
      if (file) {
        files.add(file);
      }
    }
  }
  return [...files].sort();
}

/**
 * @param {string} title
 * @param {string[]} lines
 * @param {number} [limit]
 */
function printGroup(title, lines, limit = lines.length) {
  if (lines.length === 0) {
    return;
  }
  console.log(`\n${title} (${lines.length})`);
  for (const line of lines.slice(0, limit)) {
    console.log(`  ${line}`);
  }
  if (lines.length > limit) {
    console.log(`  ... and ${lines.length - limit} more`);
  }
}

function main() {
  const config = loadLanes();
  const branch = process.env.GITHUB_HEAD_REF || git(["branch", "--show-current"]) || "";
  const lane = process.env.LANE || laneOfBranch(branch, config);
  const prefixes = Object.values(config.branchPrefix).join(", ");

  if (!lane) {
    console.log(`lane-check: no lane is set for branch "${branch || "(detached)"}". Lane branches start with ${prefixes}.`);
    return 0;
  }
  if (!config.lanes[lane]) {
    console.error(`lane-check: "${lane}" is not a lane in ${LANES_FILE}. Lanes: ${Object.keys(config.lanes).join(", ")}.`);
    return 1;
  }

  const found = mergeBase();
  const sorted = sortFiles(changedFiles(found?.base ?? null), lane, config);
  console.log(`lane-check: lane ${lane}, branch "${branch}", compared with ${found?.ref ?? "nothing (no base found)"}.`);

  // Your own files are the uninteresting part, so a long list is cut; the other two groups never are.
  const own = [...sorted.free.map((file) => `${file} (free: no lane claims it)`), ...sorted.yours];
  printGroup("Yours", own, MAX_OWN_LINES);
  printGroup(
    "Shared (keep the change to the lines that register your work, and say so in the pull request)",
    sorted.shared,
  );
  printGroup(
    "Another lane's",
    sorted.other.map(({ file, lane: owner }) => `${file} (${owner})`),
  );

  if (sorted.other.length === 0) {
    console.log("\nlane-check: ok.");
    return 0;
  }
  const allowedByTitle = (process.env.PR_TITLE ?? "").includes(CROSS_LANE_TAG);
  if (process.env.LANE_ALLOW === "1" || allowedByTitle) {
    console.log("\nlane-check: crossing allowed. Say why in the pull request.");
    return 0;
  }
  console.error(
    `\nlane-check: this branch changes another lane's files. Ask that lane for the change, or, when they agree, ` +
      `put ${CROSS_LANE_TAG} in the pull request title (LANE_ALLOW=1 locally). See CONTRIBUTING.md, "Working in parallel".`,
  );
  return 1;
}

const invokedDirectly = Boolean(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  process.exitCode = main();
}
