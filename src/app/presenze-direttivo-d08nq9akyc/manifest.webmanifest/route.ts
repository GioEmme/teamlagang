// Manifest per "Aggiungi alla schermata Home" del calendario presenze.
export const dynamic = "force-static";

const BASE = "/presenze-direttivo-d08nq9akyc";

export function GET() {
  return Response.json(
    {
      id: BASE,
      name: "Presenze direttivo RcLandia",
      short_name: "Presenze",
      description: "Calendario presenze del direttivo Team La Gang",
      lang: "it",
      start_url: BASE,
      scope: BASE,
      display: "standalone",
      background_color: "#0a0a0a",
      theme_color: "#0a0a0a",
      icons: [
        { src: "/presenze/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/presenze/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/presenze/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    {
      headers: {
        "Content-Type": "application/manifest+json",
        "X-Robots-Tag": "noindex, nofollow",
      },
    },
  );
}
