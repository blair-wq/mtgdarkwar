// Searches that found nothing. Stores the words, the language and a count. Nothing about the person.
// Needs a D1 database bound to the Pages project as DB. Without it, this quietly does nothing.
const KEY_HASH = "3ce29d554f83338b124edcc528b8673a97a7f70d5b658ab4d526c9367e26f744"; // fingerprint of Blair's private key, not the key itself
const none = (status = 204) => new Response(null, { status });
const table = db => db.prepare("CREATE TABLE IF NOT EXISTS missed (q TEXT, l TEXT, n INTEGER NOT NULL, last TEXT, PRIMARY KEY (q, l))").run();

export async function onRequestPost({ request, env }) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return none(403);
  if (!env.DB) return none();
  let b;
  try { b = await request.json(); } catch { return none(400); }
  if (typeof b?.q !== "string" || typeof b?.l !== "string") return none(400);
  const q = b.q.trim().toLowerCase().replace(/\s+/g, " ");
  if (q.length < 3 || q.length > 60 || /@|\d{5}/.test(q) || !/^[a-z]{2}(-TW)?$/.test(b.l)) return none(400);
  await table(env.DB);
  await env.DB.prepare(
    "INSERT INTO missed (q, l, n, last) SELECT ?1, ?2, 1, date('now') WHERE (SELECT COUNT(*) FROM missed) < 3000 OR EXISTS (SELECT 1 FROM missed WHERE q = ?1 AND l = ?2) ON CONFLICT (q, l) DO UPDATE SET n = n + 1, last = date('now')"
  ).bind(q, b.l).run();
  return none();
}

export async function onRequestGet({ request, env }) {
  const given = new TextEncoder().encode(request.headers.get("x-key") || "");
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", given))].map(x => x.toString(16).padStart(2, "0")).join("");
  if (hash !== KEY_HASH) return none(403);
  if (!env.DB) return Response.json({ ready: false, rows: [] });
  await table(env.DB);
  const { results } = await env.DB.prepare("SELECT q, l, n, last FROM missed ORDER BY n DESC, last DESC LIMIT 200").all();
  return Response.json({ ready: true, rows: results }, { headers: { "cache-control": "no-store" } });
}
