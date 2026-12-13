// Lists pre-rendered audio into src/lib/audio-index.json. The server reads the
// index instead of the filesystem because serverless functions do not ship public/.
import { readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.join(process.cwd(), "public");
const files = readdirSync(path.join(ROOT, "audio"), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && (entry.name.endsWith(".mp3") || entry.name.endsWith(".wav")))
  .map((entry) => `/${path.relative(ROOT, path.join(entry.parentPath, entry.name)).split(path.sep).join("/")}`)
  .sort();
writeFileSync(path.join(process.cwd(), "src/lib/audio-index.json"), `${JSON.stringify(files, null, 2)}\n`);
process.stdout.write(`indexed ${files.length} audio files\n`);
