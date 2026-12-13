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
  // Audio is fetched with Range requests by media elements; a full cached copy still plays.
  if (url.pathname.startsWith("/audio/")) {
    event.respondWith(cacheFirst(new Request(url.pathname)));
    return;
  }
  event.respondWith(networkFirst(request));
});
