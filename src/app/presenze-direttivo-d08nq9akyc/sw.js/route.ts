// Service worker del calendario presenze:
// - rete prima, copia in cache come riserva (l'icona sulla Home apre l'ultima versione vista anche offline);
// - mostra le notifiche push e, al tocco, apre il calendario sui turni della persona.
export const dynamic = "force-static";

const BASE = "/presenze-direttivo-d08nq9akyc";

const sw = `
const BASE = "${BASE}";
const CACHE = "presenze-v2";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("presenze-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname !== BASE) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(BASE, copy));
        return res;
      })
      .catch(() => caches.match(BASE)),
  );
});

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(
    self.registration.showNotification(d.title || "Presenze direttivo", {
      body: d.body || "",
      icon: "/presenze/icon-192.png",
      badge: "/presenze/icon-192.png",
      tag: d.tag || undefined,
      data: { url: d.url || BASE },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || BASE, location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).pathname === BASE && "focus" in c) {
          return c.navigate ? c.navigate(target).then((w) => (w || c).focus()) : c.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
`;

export function GET() {
  return new Response(sw, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Service-Worker-Allowed": BASE,
      "Cache-Control": "no-cache",
    },
  });
}
