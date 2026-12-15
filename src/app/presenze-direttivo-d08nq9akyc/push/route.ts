// Iscrizione alle notifiche del calendario presenze.
// POST   { member, subscription }  salva o aggiorna il telefono per quel membro
// DELETE { endpoint }              lo toglie
// Il percorso contiene lo stesso codice nascosto della pagina: chi non ha il link non lo trova.
import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { presenzePush } from "@/lib/db/schema";
import data from "../_source/presenze.json";

export const dynamic = "force-dynamic";

const MEMBERS = new Set(Object.keys(data.membri));
const HEADERS = { "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store" };

// La tabella nasce con la migrazione 0007; la creiamo anche qui se manca,
// così le notifiche funzionano anche prima che la migrazione venga applicata.
let ensured: Promise<unknown> | null = null;
function ensureTable() {
  ensured ??= db
    .execute(
      sql.raw(`CREATE TABLE IF NOT EXISTS "presenze_push" (
        "endpoint" text PRIMARY KEY NOT NULL,
        "p256dh" text NOT NULL,
        "auth" text NOT NULL,
        "member" char(2) NOT NULL,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        "updated_at" timestamp with time zone DEFAULT now() NOT NULL
      )`),
    )
    .then(() =>
      db.execute(
        sql.raw(
          `CREATE INDEX IF NOT EXISTS "presenze_push_member_idx" ON "presenze_push" USING btree ("member")`,
        ),
      ),
    )
    .catch((e) => {
      ensured = null;
      throw e;
    });
  return ensured;
}

const bad = (msg: string, status = 400) =>
  Response.json({ error: msg }, { status, headers: HEADERS });

function validEndpoint(v: unknown): v is string {
  if (typeof v !== "string" || v.length > 1000) return false;
  try {
    return new URL(v).protocol === "https:";
  } catch {
    return false;
  }
}

const validKey = (v: unknown): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= 200 && /^[A-Za-z0-9_\-=+/]+$/.test(v);

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return bad("JSON non valido");
  }
  const { member, subscription } = (body ?? {}) as {
    member?: unknown;
    subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  };
  if (typeof member !== "string" || !MEMBERS.has(member)) return bad("Membro sconosciuto");
  const endpoint = subscription?.endpoint;
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;
  if (!validEndpoint(endpoint) || !validKey(p256dh) || !validKey(auth)) {
    return bad("Iscrizione non valida");
  }

  try {
    await ensureTable();
    await db
      .insert(presenzePush)
      .values({ endpoint, p256dh, auth, member })
      .onConflictDoUpdate({
        target: presenzePush.endpoint,
        set: { p256dh, auth, member, updatedAt: new Date() },
      });
  } catch (e) {
    console.error("presenze push: salvataggio fallito", e);
    return bad("Errore del server", 500);
  }
  return Response.json({ ok: true }, { headers: HEADERS });
}

export async function DELETE(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return bad("JSON non valido");
  }
  const endpoint = (body as { endpoint?: unknown } | null)?.endpoint;
  if (!validEndpoint(endpoint)) return bad("Endpoint non valido");
  try {
    await ensureTable();
    await db.execute(sql`DELETE FROM presenze_push WHERE endpoint = ${endpoint}`);
  } catch (e) {
    console.error("presenze push: cancellazione fallita", e);
    return bad("Errore del server", 500);
  }
  return Response.json({ ok: true }, { headers: HEADERS });
}
