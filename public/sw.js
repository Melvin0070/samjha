// Samjha's service worker: lets a check that started with signal keep playing its recorded
// lines when the signal goes (R-OFF-1). The build id rides in the script URL, so every build
// gets its own cache and a rebuild never leaves the phone on stale code.
const VERSION = new URL(self.location.href).searchParams.get("v") || "dev";
const CACHE = `samjha-${VERSION}`;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(request);
    if (hit) return hit;
    throw err;
  }
}

/** Recorded lines never change within a build, so the cache answers first. */
async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

const RANGE_RE = /^bytes=(\d*)-(\d*)$/;

/** Start and end (inclusive) of a single byte range in a body of `size` bytes, or null. */
function rangeOf(header, size) {
  const m = RANGE_RE.exec(header.trim());
  if (!m || (m[1] === "" && m[2] === "") || size === 0) return null;
  let start;
  let end;
  if (m[1] === "") {
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  return start <= end && start < size ? { start, end } : null;
}

/** iOS Safari plays audio only when a Range request gets a 206, so one is cut from the cached copy. */
async function rangeFromCache(request, url) {
  const hit = await (await caches.open(CACHE)).match(url.pathname);
  if (!hit) return fetch(request);
  const body = await hit.arrayBuffer();
  const range = rangeOf(request.headers.get("range"), body.byteLength);
  const type = hit.headers.get("content-type") || "audio/mpeg";
  if (!range) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${body.byteLength}` } });
  }
  return new Response(body.slice(range.start, range.end + 1), {
    status: 206,
    headers: {
      "Content-Type": type,
      "Content-Range": `bytes ${range.start}-${range.end}/${body.byteLength}`,
      "Content-Length": String(range.end - range.start + 1),
      "Accept-Ranges": "bytes",
    },
  });
}

self.addEventListener("message", (event) => {
  // The page names the lines it will need, so they are on the phone before the signal goes.
  if (event.data?.type !== "warm" || !Array.isArray(event.data.urls)) return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const url of event.data.urls) {
        if (!(await cache.match(url))) {
          await cache.add(url).catch(() => undefined);
        }
      }
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Grading is the server's alone: an answer is never served from a cache.
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) {
    return;
  }
  if (url.pathname.startsWith("/audio/") && request.headers.has("range")) {
    event.respondWith(rangeFromCache(request, url));
    return;
  }
  if (url.pathname.startsWith("/audio/")) {
    event.respondWith(cacheFirst(new Request(url.pathname)));
    return;
  }
  event.respondWith(networkFirst(request));
});
