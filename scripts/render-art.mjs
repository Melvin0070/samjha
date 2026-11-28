// Renders the picture set into public/art. Run: npm run art:render [-- --force] [name ...]
// Needs OPENAI_API_KEY; the app itself never does, because the output is committed.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const OUT_DIR = fileURLToPath(new URL("../public/art/", import.meta.url));
const MODEL = process.env.OPENAI_IMAGE_MODEL ?? "gpt-image-1.5";
const ENDPOINT = "https://api.openai.com/v1/images/generations";

const STYLE = [
  "A single isometric object as a flat vector illustration, in the manner of a screen-printed neo-pop poster:",
  "blocky extruded geometry with crisp straight edges, solid flat colour fills only, each face one flat tone, thin uniform black outlines.",
  "Absolutely no gradients, no gloss, no glow, no soft shading, no texture, no photo realism, no sparkles or decorations.",
  "Palette strictly limited to bright yellow, emerald green, white, pink and black.",
  "Centred with generous empty margin, isometric three-quarter view from above.",
  "Transparent background, no ground shadow, no frame, no letters, words or numbers anywhere; a rupee symbol is allowed on coins and banknotes.",
].join(" ");

const SUBJECTS = {
  lock: "A heavy yellow padlock, closed, with a gold rupee coin set into its face.",
  cash_in_hand: "An open hand, palm up, holding a fanned stack of green rupee banknotes.",
  instalment: "A row of seven square calendar tiles standing like dominoes, the second tile pink, with one gold rupee coin dropping onto the pink tile.",
  weeks: "A thick tear-off wall calendar block with many pages, the top pages curling and fluttering away.",
  total: "A big pile of gold rupee coins in several tall stacks beside a banded bundle of green banknotes.",
  insurance: "A large pink umbrella sheltering a small white village house with a yellow door.",
  penalty: "A round alarm clock ringing, next to one gold rupee coin with a small red plus sign floating above it.",
};

const args = process.argv.slice(2);
const force = args.includes("--force");
const wanted = args.filter((a) => !a.startsWith("--"));
const names = wanted.length > 0 ? wanted : Object.keys(SUBJECTS);

const key = process.env.OPENAI_API_KEY;
if (!key) throw new Error("OPENAI_API_KEY is not set");

if (args.includes("--models")) {
  const res = await fetch("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${key}` } });
  const body = await res.json();
  const ids = body.data.map((m) => m.id).filter((id) => id.includes("image"));
  process.stdout.write(`${ids.sort().join("\n")}\n`);
  process.exit(0);
}

await mkdir(OUT_DIR, { recursive: true });

async function render(name) {
  const subject = SUBJECTS[name];
  if (!subject) throw new Error(`Unknown picture "${name}"`);
  const file = `${OUT_DIR}${name}.webp`;
  if (existsSync(file) && !force) return `${name}: kept`;
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      prompt: `${STYLE} Subject: ${subject}`,
      size: "1024x1024",
      quality: "medium",
      background: "transparent",
      output_format: "webp",
      output_compression: 80,
    }),
  });
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`);
  const body = await res.json();
  await writeFile(file, Buffer.from(body.data[0].b64_json, "base64"));
  return `${name}: rendered`;
}

const results = await Promise.allSettled(names.map(render));
for (const r of results) {
  process.stdout.write(`${r.status === "fulfilled" ? r.value : `failed: ${r.reason.message}`}\n`);
}
if (results.some((r) => r.status === "rejected")) process.exitCode = 1;
