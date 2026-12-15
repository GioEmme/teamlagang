#!/usr/bin/env python3
"""Genera ../html.ts dalla pagina sorgente index.html.

Uso:  python3 src/app/presenze-direttivo-d08nq9akyc/_source/build.py

- riscrive in index.html il blocco <dati> con il contenuto di presenze.json
  (i turni si cambiano lì, poi si rilancia questo script);
- incorpora i due loghi come data URI (la pagina resta autonoma);
- sostituisce il meta di ricerca dell'artefatto con i tag per il sito:
  noindex, icone, manifest, service worker e chiave pubblica per le notifiche.
"""
import base64, hashlib, json, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = "/presenze-direttivo-d08nq9akyc"

src_path = os.path.join(HERE, "index.html")
html = open(src_path, encoding="utf-8").read()

# 1. dati: presenze.json -> blocco <dati> di index.html (anche per l'artefatto)
raw = open(os.path.join(HERE, "presenze.json"), "rb").read()
data = json.loads(raw)
for k, people in data["turni"].items():
    for p in people:
        assert p[0] in data["membri"], f"{k}: membro {p[0]} sconosciuto"
block = "const DATA=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";"
html, n = re.subn(r"(// <dati>[^\n]*\n).*?(\n// </dati>)", lambda m: m.group(1) + block + m.group(2), html, count=1, flags=re.S)
assert n == 1, "blocco <dati> non trovato"
open(src_path, "w", encoding="utf-8").write(html)
version = hashlib.sha1(raw).hexdigest()[:12]
push = json.load(open(os.path.join(HERE, "push-config.json")))

for name in ("logo.png", "rclandia.png"):
    data = base64.b64encode(open(os.path.join(HERE, name), "rb").read()).decode()
    assert html.count(f'src="{name}"') == 1, name
    html = html.replace(f'src="{name}"', f'src="data:image/png;base64,{data}"')

head = f"""<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#0a0a0a">
<link rel="icon" href="/presenze/icon-192.png">
<link rel="apple-touch-icon" href="/presenze/apple-touch-icon.png">
<link rel="manifest" href="{BASE}/manifest.webmanifest">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Presenze">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<meta name="presenze-sw" content="{BASE}/sw.js">
<meta name="presenze-push" content="{push["vapidPublicKey"]}">
<meta name="presenze-versione" content="{version}">
"""
html, n = re.subn(r'<meta name="claude:search"[^>]*>\n', head, html, count=1)
assert n == 1, "meta claude:search non trovato"

out = (
    "// GENERATO da _source/build.py partendo da _source/index.html: non modificare a mano.\n"
    "// Calendario presenze del direttivo, pagina nascosta: raggiungibile solo con il link,\n"
    "// non linkata nel sito, fuori dalla sitemap e marcata noindex.\n"
    f"export const html = {json.dumps(html, ensure_ascii=False)};\n"
)
open(os.path.join(HERE, "..", "html.ts"), "w", encoding="utf-8").write(out)
print(f"html.ts scritto ({len(out)} byte), versione dati {version}")
