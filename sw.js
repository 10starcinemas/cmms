// Lets the portal open without internet. It keeps a copy of the page, icons, photos and fonts on the device.
// The page is always fetched fresh when there is internet, so this file does not need to change with each version.
// Requests to the Google Sheet (script.google.com) are never touched or stored here.
const CACHE = "10star-cmms-1";
const PAGE = new URL("./", self.registration.scope).href;
const FILES = ["manifest.webmanifest", "icons/icon-192.png", "icons/apple-touch-icon.png"];
const WAIT = 4000; // on a very slow connection, show the saved page after 4 seconds
const FONTS = ["https://fonts.googleapis.com", "https://fonts.gstatic.com"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    await c.put(PAGE, await freshPage());
    await Promise.all(FILES.map(f => c.add(f).catch(() => {})));
  }).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith("10star-cmms-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function freshPage() {
  const r = await fetch(PAGE, { cache: "no-cache", credentials: "same-origin" });
  if (!r.ok) throw new Error("Page not available: " + r.status);
  return r;
}

async function openPage(e) {
  const c = await caches.open(CACHE);
  const fresh = freshPage().then(async r => { await c.put(PAGE, r.clone()).catch(() => {}); return r; });
  e.waitUntil(fresh.catch(() => {}));
  const saved = await c.match(PAGE);
  if (!saved) return fresh;
  const late = new Promise(done => setTimeout(() => done(saved.clone()), WAIT));
  return Promise.race([fresh.catch(() => saved.clone()), late]);
}

async function savedFirst(req) {
  const c = await caches.open(CACHE);
  const hit = await c.match(req.url, { ignoreVary: true });
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok && r.type !== "opaque") c.put(req.url, r.clone()).catch(() => {});
  return r;
}

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (e.request.mode === "navigate") {
    if (url.origin + url.pathname === PAGE || url.origin + url.pathname === PAGE + "index.html") e.respondWith(openPage(e));
    return;
  }
  const mine = url.href.startsWith(PAGE + "images/") || url.href.startsWith(PAGE + "icons/") || url.href.startsWith(PAGE + "lib/") || url.href === PAGE + "manifest.webmanifest";
  if (mine || FONTS.includes(url.origin)) e.respondWith(savedFirst(e.request));
});

// The page sends the list of photos and fonts it uses. New ones are saved, photos no longer used are removed.
self.addEventListener("message", e => {
  const keep = e.data && e.data.keep;
  if (!Array.isArray(keep)) return;
  e.waitUntil(caches.open(CACHE).then(async c => {
    const ok = keep.filter(u => u.startsWith(PAGE + "images/") || FONTS.some(f => u.startsWith(f + "/")));
    await Promise.all(ok.map(async u => { if (!await c.match(u, { ignoreVary: true })) await c.add(new Request(u, { mode: "cors", credentials: "omit" })).catch(() => {}); }));
    for (const r of await c.keys()) if (r.url.startsWith(PAGE + "images/") && !ok.includes(r.url)) await c.delete(r);
  }));
});
