// Service worker del calendario presenze: rete prima, copia in cache come riserva
// (così l'icona sulla Home apre l'ultima versione vista anche senza connessione).
export const dynamic = "force-static";

const BASE = "/presenze-direttivo-d08nq9akyc";

const sw = `
const CACHE = "presenze-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname !== "${BASE}") return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put("${BASE}", copy));
        return res;
      })
      .catch(() => caches.match("${BASE}")),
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
