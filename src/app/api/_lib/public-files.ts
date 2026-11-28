import { existsSync } from "node:fs";
import path from "node:path";

const cache = new Map<string, boolean>();

/** Checked once per path; pre-rendered audio does not appear while the server runs. */
export function publicUrlIfExists(urlPath: string): string | null {
  let found = cache.get(urlPath);
  if (found === undefined) {
    found = existsSync(path.join(process.cwd(), "public", urlPath));
    cache.set(urlPath, found);
  }
  return found ? urlPath : null;
}
