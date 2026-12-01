/* 10chat – service worker: push oznámení, otevření správné zprávy po klepnutí, jednoduchá offline kostra.
   Data (zprávy) se nikdy nekešují, jdou vždy ze serveru. */
importScripts("version.js")
const CACHE = "10chat-shell-" + (globalThis.TEN_VERSION?.version || "0")
const SHELL = ["./", "index.html", "style.css", "app.js", "util.js", "media.js", "feed.js", "glass.js", "firebase.js", "version.js", "manifest.webmanifest", "icons/icon-192.png"]

self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting() })
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("10chat-shell-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url)
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.endsWith("version.js")) return
  // nejdřív síť, při výpadku kostra z mezipaměti
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {}); return r }).catch(() => caches.match(e.request).then(r => r || caches.match("index.html"))))
})

self.addEventListener("push", e => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { body: e.data ? e.data.text() : "" } }
  e.waitUntil(self.registration.showNotification(d.title || "10chat", {
    body: d.body || "", tag: d.tag || undefined, icon: "icons/icon-192.png", badge: "icons/icon-192.png", data: { hash: d.hash || "" }
  }))
})
self.addEventListener("notificationclick", e => {
  e.notification.close()
  const hash = e.notification.data?.hash || ""
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    const open = list[0]
    if (open) { open.postMessage({ type: "open", hash }); return open.focus() }
    return self.clients.openWindow(self.registration.scope + hash)
  }))
})
