// CarWatch service worker. The page and the data come from the network first, so the list is fresh when online, and
// from the last copy when offline. Scripts and styles carry the version in their address (?v=<commit>): once stored,
// they are served from the phone, and storing a new version drops the old one. Also lets Chrome install the app, which
// puts CarWatch in Android's Share menu (share_target in manifest.webmanifest).
const CACHE = "carwatch-v2";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const bare = u => u.origin + u.pathname;
async function versioned(req, url) {
  const c = await caches.open(CACHE), hit = await c.match(req.url);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    for (const k of await c.keys()) if (bare(new URL(k.url)) === bare(url)) await c.delete(k);
    await c.put(req.url, res.clone());
  }
  return res;
}
async function fresh(req, url) {
  const c = await caches.open(CACHE);
  try {                                          // a page of results shared to CarWatch comes in the address, far too long for the server
    const res = await fetch(req.mode === "navigate" && url.search ? bare(url) : req);
    if (res.ok) c.put(bare(url), res.clone()).catch(() => {});
    return res;
  } catch (e) {
    return await c.match(bare(url)) || (req.mode === "navigate" && await c.match(new URL("./", self.location).href)) || Response.error();
  }
}
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.includes("/photos/")) return;   // photos, Google, the group: untouched
  const v = url.searchParams.get("v");
  e.respondWith(v && v !== "dev" ? versioned(e.request, url) : fresh(e.request, url));
});
