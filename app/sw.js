// CupboardCalc offline cache. Network first (updates show at once), the cached copy when offline.
// The browser origin is shared with other apps (docs/08 §2): this worker only ever touches caches whose
// names start "cupboardcalc-", and never intercepts other origins (Google's sign-in and Drive go straight through).
// Bump VERSION when the file list changes.
const VERSION = "cupboardcalc-v11";
const SHELL = [
  "./", "index.html", "manifest.webmanifest", "css/app.css",
  "js/main.js", "js/db.js", "js/events.js", "js/sync.js", "js/gdrive.js", "js/syncer.js", "js/renew.js", "js/config.js",
  "js/kitchen.js", "js/quickadd.js", "js/ui.js", "js/views.js", "js/prices.js", "js/ai.js", "js/receipt.js",
  "js/cook.js", "js/checks.js", "js/schedule.js", "js/run.js", "js/finish.js", "js/compare.js", "js/upkeep.js", "js/learn.js", "js/notebook.js", "js/foods.js", "js/chat.js",
  "map/principles.json", "map/bases.json", "map/techniques.json", "map/templates.json", "map/ratios.json",
  "icons/icon.svg", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png",
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("cupboardcalc-") && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  e.respondWith(caches.open(VERSION).then(async cache => {
    try {
      const res = await fetch(req, { cache: "no-cache" });
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch {
      return (await cache.match(req, { ignoreSearch: true })) || (req.mode === "navigate" && (await cache.match("index.html"))) || Response.error();
    }
  }));
});
