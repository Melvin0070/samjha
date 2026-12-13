// Renders the paintings into public/art and public/scenes. Run: npm run art:render [-- --force] [name ...]
// Needs OPENAI_API_KEY; the app itself never does, because the output is committed.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const TERM_DIR = fileURLToPath(new URL("../public/art/", import.meta.url));
const SCENE_DIR = fileURLToPath(new URL("../public/scenes/", import.meta.url));
const MODEL = process.env.OPENAI_IMAGE_MODEL ?? "gpt-image-1.5";
const ENDPOINT = "https://api.openai.com/v1/images/generations";

const STYLE = [
  "A hand-painted anime-film background illustration with gouache texture, crisp detail and saturated natural daylight, set in a village in Bihar, India.",
  "Marigold orange, leaf green, terracotta, deep clean blue sky.",
  "No text, no letters, no numbers, no logos, no watermark. Never show a face clearly.",
].join(" ");

const TERM = "One clear subject, large and centred in the upper two thirds so it reads at a glance on a small phone; the lower third is a simple, calm surface.";
const SQUARE = "1024x1024";
const WIDE = "1536x1024";

/** Terms go to public/art, scenes to public/scenes. */
const SUBJECTS = {
  cash_in_hand: "A woman's open palm with red bangles holding a small fan of plain purple and green banknotes without markings, mustard fields behind.",
  instalment: "A row of seven small blank wooden day tiles on a sunny windowsill, the second tile painted bright marigold with one large gold coin resting on it.",
  weeks: "A thick tear-off wall calendar with blank pages, several pages flying off in the breeze, on a whitewashed wall in sunlight.",
  total: "Several tall stacks of gold coins beside a thick banded bundle of plain green banknotes on a wooden table by a window.",
  insurance: "A very large open marigold umbrella sheltering a tiny whitewashed village house from rain.",
  penalty: "A round brass alarm clock ringing, blank dial and two hands, beside a gold coin with a second coin dropping on top; warm evening light.",
  can_lose: "Gold bangles and a gold necklace inside an open iron strongbox whose heavy lid is half closed.",
  others_owe: "Two women in saris seen from behind, side by side, carrying one heavy sack between them along a field path.",
  can_change: "A brass hand-held balance scale tilting in the wind, the pan with gold coins dipping lower, a weather vane on a hut roof behind.",
};

const SCENES = {
  hero: "A rooftop courtyard on a clear morning. On the right a woman in a marigold sari, seen from behind, sits on a charpai and speaks to a phone on a low wooden table. The left half and top are calm blue sky, left clean for a headline.",
  hear: "A shaded verandah: in the centre a phone propped on a wooden stool beside a clay cup of chai, a green parrot on the rail listening to it.",
  say: "Golden afternoon under a huge peepal tree: in the centre a woman in a teal sari, seen from behind, explains something aloud to a phone in her hand.",
  release: "Dusk: in the centre the open front of a tiny tailoring shop glowing with lamplight, a treadle sewing machine, a lit clay diya on the step.",
  field: "A wide calm view of blooming mustard fields under a big soft blue sky that fills the upper two thirds. Very simple: a backdrop behind panels.",
  river: "A wide panorama of the Ganga on a bright day with a wooden boat, marigolds along the bottom edge, and a clean blue sky filling the upper half.",
  desk: "A bank branch desk by a window: a blank loan paper, an open purple ink pad, a pen, a phone propped in the centre, a woman's hand with red bangles resting beside it, not signing.",
};

const args = process.argv.slice(2);
const force = args.includes("--force");
const wanted = args.filter((a) => !a.startsWith("--"));
const names = wanted.length > 0 ? wanted : [...Object.keys(SUBJECTS), ...Object.keys(SCENES)];

const key = process.env.OPENAI_API_KEY;
if (!key) throw new Error("OPENAI_API_KEY is not set");

if (args.includes("--models")) {
  const res = await fetch("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${key}` } });
  const body = await res.json();
  const ids = body.data.map((m) => m.id).filter((id) => id.includes("image"));
  process.stdout.write(`${ids.sort().join("\n")}\n`);
  process.exit(0);
}

await mkdir(TERM_DIR, { recursive: true });
await mkdir(SCENE_DIR, { recursive: true });

async function render(name) {
  const isScene = name in SCENES;
  const subject = isScene ? SCENES[name] : SUBJECTS[name];
  if (!subject) throw new Error(`Unknown picture "${name}"`);
  const file = `${isScene ? SCENE_DIR : TERM_DIR}${name}.webp`;
  if (existsSync(file) && !force) return `${name}: kept`;
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      prompt: `${STYLE} ${isScene ? "" : TERM} Subject: ${subject}`,
      size: isScene ? WIDE : SQUARE,
      quality: "medium",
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
