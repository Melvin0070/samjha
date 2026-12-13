// Session check: node scripts/doctor.mjs
// Says whether this checkout is ready to work in. No network. Prints variable names, never a value.
import { execFileSync } from "node:child_process";
import { accessSync, constants, existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { laneOfBranch, loadLanes } from "./lane-check.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOOKS_PATH = ".githooks";
const HOOKS = ["pre-commit", "pre-push"];
// The scripts in this folder need 24; CI and the Dockerfile run a newer major.
const MIN_NODE_MAJOR = 24;
const MS_PER_HOUR = 3_600_000;
const STALE_AFTER_HOURS = 1;
const LABEL_WIDTH = 14;
const NAME_WIDTH = 28;

const LINE_BREAK = /\r?\n/u;
const WHITESPACE = /\s+/u;
const CI_NODE = /node-version:\s*["']?(\d+)/u;
const ENGINE_MAJOR = /(\d+)/u;
const EXAMPLE_NAME = /^\s*#?\s*([A-Z][A-Z0-9_]*)=/u;
const ASSIGNED_NAME = /^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/u;
const EMPTY_VALUE = /^(?:""|'')?\s*(?:#.*)?$/u;

// What the app does without each key. A name missing from this list still shows in the report.
const TURNS_OFF = [
  { names: ["OPENAI_API_KEY"], off: "the live voice and the OpenAI recogniser and meaning check" },
  { names: ["SARVAM_API_KEY"], off: "Sarvam speech recognition and the spoken voice (recorded clips play instead)" },
  { names: ["SESSION_SECRET"], off: "session tokens that outlive a restart" },
  { names: ["PLIVO_AUTH_TOKEN"], off: "signed carrier webhooks" },
  { names: ["PLIVO_AUTH_ID", "PLIVO_FROM_NUMBER", "CALL_TEST_TO"], off: "outbound test calls" },
  { names: ["TEL_WORKER_KEY"], off: "calls from the app" },
  { names: ["TEL_OFFICER_CODE"], off: "the officer callback queue" },
  {
    names: ["KV_REST_API_URL", "KV_REST_API_TOKEN"],
    alternatives: ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"],
    off: "the shared store",
  },
];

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

/**
 * @param {string} file
 * @returns {string | null}
 */
function read(file) {
  try {
    return readFileSync(join(ROOT, file), "utf8");
  } catch {
    return null;
  }
}

/**
 * @param {string} label
 * @param {string} text
 */
function row(label, text) {
  console.log(`${label.padEnd(LABEL_WIDTH)}${text}`);
}

function reportNode() {
  const major = Number(process.versions.node.split(".")[0]);
  const engine = JSON.parse(read("package.json") ?? "{}").engines?.node;
  const ciMajor = Number((read(".github/workflows/ci.yml") ?? "").match(CI_NODE)?.[1] ?? 0);
  const wanted = Number(String(engine ?? "").match(ENGINE_MAJOR)?.[1] ?? 0) || MIN_NODE_MAJOR;
  const source = engine ? `package.json asks for ${engine}` : `the scripts need ${MIN_NODE_MAJOR} or newer`;
  const ciNote = ciMajor && ciMajor !== major ? `; CI runs ${ciMajor}, so CI may differ` : "";
  const verdict = major >= wanted ? "ok" : "TOO OLD";
  row("Node", `${process.versions.node}: ${verdict} (${source}${ciNote})`);
}

function reportHooks() {
  const path = git(["config", "--get", "core.hooksPath"]);
  if (path !== HOOKS_PATH) {
    row("Git hooks", `NOT installed (core.hooksPath is ${path ?? "unset"}). Run: npm run prepare`);
    return;
  }
  const broken = HOOKS.filter((hook) => {
    try {
      accessSync(join(ROOT, HOOKS_PATH, hook), constants.X_OK);
      return false;
    } catch {
      return true;
    }
  });
  const problem = broken.length > 0 ? `, but missing or not executable: ${broken.join(", ")}` : "";
  row("Git hooks", `installed (core.hooksPath is ${HOOKS_PATH})${problem}`);
}

function reportBranch() {
  const branch = git(["branch", "--show-current"]);
  if (branch === null) {
    row("Branch", "not a git checkout");
    return;
  }
  const config = loadLanes(ROOT);
  const lane = laneOfBranch(branch, config);
  const prefixes = Object.values(config.branchPrefix).join(", ");
  row("Branch", branch || "(detached)");
  row("Lane", lane ?? `none (lane branches start with ${prefixes})`);
}

/** @returns {number | null} */
function hoursSinceFetch() {
  const dirs = [git(["rev-parse", "--absolute-git-dir"]), git(["rev-parse", "--path-format=absolute", "--git-common-dir"])];
  let newest = 0;
  for (const dir of dirs) {
    try {
      newest = Math.max(newest, statSync(join(dir ?? "", "FETCH_HEAD")).mtimeMs);
    } catch {
      // No fetch has run from this folder.
    }
  }
  return newest ? (Date.now() - newest) / MS_PER_HOUR : null;
}

function reportMain() {
  const counts = git(["rev-list", "--left-right", "--count", "HEAD...origin/main"]);
  if (!counts) {
    row("origin/main", "not known locally. Run: git fetch origin");
    return;
  }
  const [ahead, behind] = counts.split(WHITESPACE).map(Number);
  const hours = hoursSinceFetch();
  const fetched = hours === null ? "no fetch recorded here" : `last fetch ${Math.round(hours)} h ago`;
  const stale = hours === null || hours > STALE_AFTER_HOURS ? "; this may be stale, run git fetch origin" : "";
  const advice = behind > 0 ? " Rebase before you open a pull request." : "";
  row("origin/main", `${behind} behind, ${ahead} ahead (local refs only, ${fetched}${stale}).${advice}`);
}

function reportModules() {
  row("node_modules", existsSync(join(ROOT, "node_modules")) ? "present" : "MISSING. Run: npm install");
}

/**
 * Names only. The value is reduced to "empty or not" on the line it is read and never kept.
 * @returns {Set<string>}
 */
function namesSetInEnvLocal() {
  const names = new Set();
  for (const line of (read(".env.local") ?? "").split(LINE_BREAK)) {
    const found = line.match(ASSIGNED_NAME);
    if (found && !EMPTY_VALUE.test(found[2])) {
      names.add(found[1]);
    }
  }
  return names;
}

/** @returns {Set<string>} */
function namesInExample() {
  const names = new Set();
  for (const line of (read(".env.example") ?? "").split(LINE_BREAK)) {
    const name = line.match(EXAMPLE_NAME)?.[1];
    if (name) {
      names.add(name);
    }
  }
  return names;
}

function reportKeys() {
  const listed = namesInExample();
  const inFile = namesSetInEnvLocal();
  /** @param {string} name */
  const isSet = (name) => inFile.has(name) || Boolean(process.env[name]);

  console.log("\nKeys named in .env.example (names only, never values):");
  if (listed.size === 0) {
    console.log("  none found");
  }
  for (const name of listed) {
    let state = "not set";
    if (inFile.has(name)) {
      state = "set in .env.local";
    } else if (process.env[name]) {
      state = "set in the environment";
    }
    console.log(`  ${name.padEnd(NAME_WIDTH)}${state}`);
  }

  const off = [];
  for (const group of TURNS_OFF) {
    const pairs = [group.names, ...(group.alternatives ? [group.alternatives] : [])];
    const configured = pairs.filter((names) => names.some(isSet));
    const names = configured.length === 0 ? group.names : configured.flat();
    const lacking = names.filter((name) => listed.has(name) && !isSet(name));
    if (lacking.length > 0) {
      off.push(`${lacking.join(", ")}: ${group.off}`);
    }
  }
  const detail =
    off.length > 0
      ? ` Not set here, and what that turns off: ${off.join("; ")}.`
      : " No key the app knows about is missing here.";
  console.log(`\nThe app starts with no keys. An incomplete Redis configuration refuses store operations.${detail}`);
}

reportNode();
reportHooks();
reportBranch();
reportMain();
reportModules();
reportKeys();
