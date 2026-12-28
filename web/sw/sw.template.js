// The browser version's worker: it keeps every file of one build, so the app opens with no network.
// web/build/finish.mjs writes this as sw.js and fills in the three values below (the build's name with its quotes).
// A new build waits until the page asks for it (src/web/registerSw.ts) or every tab is closed; until then the open
// page finds all files of its own build here. Whatever goes wrong here, the page is served from the network.
const CACHE = "ws-" + __BUILD_ID__;
/** Every file of the build and what it holds: { "/assets/a.js": "sha256-..." }. */
const FILES = __PRECACHE__;
/** True in a build made to switch the worker off: it takes over at once, removes the copies and then itself. */
const KILL = __KILL__;

async function fill() {
  const cache = await caches.open(CACHE);
  // The build in use, put up again: its copy is whole, and a cut-off download must not cost it.
  if ((await cache.keys()).length === Object.keys(FILES).length) return;
  // Only the very files of this build: a page of another build, half a file, or a page in the place of a missing
  // file would break the app for good once it is kept.
  await cache.addAll(Object.entries(FILES).map(([url, integrity]) => new Request(url, { cache: "no-cache", integrity })));
  // Another version that took over meanwhile has removed this copy: it is made anew at the next load.
  if (!(await caches.has(CACHE))) throw new Error("The copy was removed");
}

self.addEventListener("install", (event) => {
  if (KILL) return void self.skipWaiting();
  // All or nothing, and what a failed try kept takes no room from the writing.
  event.waitUntil(fill().catch(async (error) => {
    await caches.delete(CACHE);
    throw error;
  }));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys())
      if (name.startsWith("ws-") && (KILL || name !== CACHE)) await caches.delete(name);
    // The first visit's page too: otherwise the next build would not wait for it, and would remove its files.
    await (KILL ? self.registration.unregister() : self.clients.claim());
  })());
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
  // A page that registers it again while it is on its way out would keep it.
  if (KILL) self.registration.unregister();
});

self.addEventListener("fetch", (event) => {
  const { origin, pathname } = new URL(event.request.url);
  // A host may send /index.html on to /, and a page cannot be opened from an answer that was sent on.
  const path = pathname === "/index.html" ? "/" : pathname;
  if (KILL || event.request.method !== "GET" || origin !== self.location.origin || !(path in FILES)) return;
  event.respondWith(
    // The host sends a page's ".html" address on to another, and the kept copy remembers it: a browser refuses to open
    // a page from such an answer, so it is given as a plain one.
    caches.match(path, { cacheName: CACHE }).catch(() => undefined)
      .then((kept) => (kept?.redirected ? new Response(kept.body, kept) : (kept ?? fetch(event.request)))),
  );
});
