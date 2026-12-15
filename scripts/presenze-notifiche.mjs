// Notifiche push del calendario presenze del direttivo.
// Gira su GitHub Actions (.github/workflows/presenze-notifiche.yml) oppure a mano:
//
//   node scripts/presenze-notifiche.mjs promemoria             # chi è di turno domani (+ gara domani a tutti)
//   node scripts/presenze-notifiche.mjs modifiche --prima=vecchio.json [--dopo=presenze.json]
//   node scripts/presenze-notifiche.mjs prova --membro=09      # notifica di prova a un membro
//   aggiungi --dry-run per vedere cosa partirebbe senza inviare nulla
//
// Variabili: DATABASE_URL, VAPID_PRIVATE_KEY (in .env.local o nei secrets di GitHub).

import { readFileSync } from "node:fs";
import { config as loadEnv } from "dotenv";
import { neon } from "@neondatabase/serverless";
import webpush from "web-push";

loadEnv({ path: ".env.local" });

const SRC = "src/app/presenze-direttivo-d08nq9akyc/_source";
const BASE = "/presenze-direttivo-d08nq9akyc";
const SITE = "https://teamlagang.it";

// ---------------- argomenti ----------------
const [mode, ...rest] = process.argv.slice(2);
const args = new Map(
  rest.map((a) => {
    const [k, ...v] = a.replace(/^--/, "").split("=");
    return [k, v.length ? v.join("=") : true];
  }),
);
const DRY = !!args.get("dry-run");
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const data = readJson(args.get("dopo") || `${SRC}/presenze.json`);
const push = readJson(`${SRC}/push-config.json`);

// ---------------- date (ora italiana) ----------------
const WD = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];
const MO = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const todayRome = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date()); // YYYY-MM-DD
const addDays = (k, n) => {
  const [y, m, d] = k.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
};
const label = (k) => {
  const [y, m, d] = k.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return `${WD[t.getUTCDay()]} ${d} ${MO[m - 1]}`;
};
const surname = (id) => data.membri[id].split(" ").slice(1).join(" ").toLowerCase();
const pageFor = (id) => `${SITE}${BASE}${id ? "#" + encodeURIComponent(surname(id)) : ""}`;
const onDay = (turni, k) => (turni[k] || []).map((p) => p[0]);

// ---------------- invio ----------------
let sql = null;
async function subscriptions(member) {
  if (DRY && !process.env.DATABASE_URL) return [{ endpoint: "(prova)", member }];
  sql ??= neon(process.env.DATABASE_URL);
  try {
    return member
      ? await sql`SELECT endpoint, p256dh, auth, member FROM presenze_push WHERE member = ${member}`
      : await sql`SELECT endpoint, p256dh, auth, member FROM presenze_push`;
  } catch (e) {
    if (e?.code === "42P01") return []; // tabella non ancora creata: nessuno iscritto
    throw e;
  }
}

const stats = { inviate: 0, rimosse: 0, errori: 0 };
async function sendTo(member, payload) {
  const subs = await subscriptions(member);
  const who = member ? data.membri[member] : "tutti";
  if (!subs.length) {
    console.log(`- ${who}: nessun telefono iscritto (${payload.title})`);
    return;
  }
  for (const s of subs) {
    if (DRY) {
      console.log(`[dry-run] ${data.membri[s.member] ?? s.member}: ${payload.title} | ${payload.body}`);
      continue;
    }
    try {
      const res = await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
        { TTL: 60 * 60 * 12, urgency: "high" },
      );
      stats.inviate++;
      console.log(`✓ ${data.membri[s.member] ?? s.member}: ${payload.title} [${new URL(s.endpoint).host} → ${res.statusCode}]`);
    } catch (e) {
      if (e?.statusCode === 404 || e?.statusCode === 410) {
        await sql`DELETE FROM presenze_push WHERE endpoint = ${s.endpoint}`;
        stats.rimosse++;
        console.log(`- iscrizione scaduta rimossa (${data.membri[s.member] ?? s.member})`);
      } else {
        stats.errori++;
        console.error(`✗ ${data.membri[s.member] ?? s.member}: ${e?.statusCode ?? ""} ${e?.body ?? e?.message ?? e}`);
      }
    }
  }
}

// ---------------- modalità ----------------
async function promemoria() {
  const tomorrow = addDays(todayRome(), 1);
  console.log(`Promemoria per domani ${tomorrow}`);
  if (data.gare[tomorrow]) {
    await sendTo(null, {
      title: `Domani: ${data.gare[tomorrow]}`,
      body: `${label(tomorrow)} · ci vediamo in pista a RcLandia.`,
      tag: `gara-${tomorrow}`,
      url: pageFor(null),
    });
  }
  const people = onDay(data.turni, tomorrow);
  if (!people.length) console.log("Nessuno di turno domani.");
  for (const id of people) {
    const note = (data.turni[tomorrow].find((p) => p[0] === id) || [])[1];
    await sendTo(id, {
      title: "Domani tocca a te",
      body: `${label(tomorrow)}: sei di turno a RcLandia${note ? ` (${note})` : ""}.`,
      tag: `turno-${tomorrow}`,
      url: pageFor(id),
    });
  }
}

async function modifiche() {
  const primaPath = args.get("prima");
  if (!primaPath) throw new Error("serve --prima=<file json precedente>");
  const prima = readJson(primaPath);
  const today = todayRome();
  const dates = [...new Set([...Object.keys(prima.turni || {}), ...Object.keys(data.turni)])]
    .filter((k) => k >= today)
    .sort();
  const changes = new Map(); // membro -> { add: [], del: [] }
  const get = (id) => changes.get(id) ?? changes.set(id, { add: [], del: [] }).get(id);
  for (const k of dates) {
    const before = new Set(onDay(prima.turni || {}, k));
    const after = new Set(onDay(data.turni, k));
    for (const id of after) if (!before.has(id)) get(id).add.push(k);
    for (const id of before) if (!after.has(id)) get(id).del.push(k);
  }
  if (!changes.size) {
    console.log("Nessun turno futuro cambiato: nessuna notifica.");
    return;
  }
  for (const [id, { add, del }] of changes) {
    if (!data.membri[id]) continue;
    const parts = [];
    if (add.length) parts.push(`${add.length === 1 ? "Nuovo turno" : "Nuovi turni"}: ${add.map(label).join(", ")}`);
    if (del.length) parts.push(`non sei più di turno ${del.map(label).join(", ")}`);
    const body = parts.join("; ") + ".";
    await sendTo(id, {
      title: "Calendario presenze aggiornato",
      body: body.charAt(0).toUpperCase() + body.slice(1),
      tag: "modifiche",
      url: pageFor(id),
    });
  }
}

async function prova() {
  const id = String(args.get("membro") || "");
  if (!data.membri[id]) throw new Error(`--membro deve essere uno di: ${Object.keys(data.membri).join(", ")}`);
  await sendTo(id, {
    title: "Notifiche attive",
    body: `Ciao ${data.membri[id].split(" ")[0]}, le notifiche del calendario presenze funzionano.`,
    tag: "prova",
    url: pageFor(id),
  });
}

// ---------------- avvio ----------------
const modes = { promemoria, modifiche, prova };
if (!modes[mode]) {
  console.error("Uso: node scripts/presenze-notifiche.mjs promemoria|modifiche|prova [--dry-run]");
  process.exit(1);
}
if (!DRY) {
  for (const v of ["DATABASE_URL", "VAPID_PRIVATE_KEY"]) {
    if (!process.env[v]) {
      console.error(`Manca ${v}`);
      process.exit(1);
    }
  }
  webpush.setVapidDetails(push.subject, push.vapidPublicKey, process.env.VAPID_PRIVATE_KEY);
}
await modes[mode]();
console.log(DRY ? "Fine (dry-run)." : `Fine: ${stats.inviate} inviate, ${stats.rimosse} scadute rimosse, ${stats.errori} errori.`);
process.exit(stats.errori ? 1 : 0);
