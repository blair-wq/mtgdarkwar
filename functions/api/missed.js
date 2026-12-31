import { isBlair } from "../_key.js";
// Searches that found nothing, and questions people send in. Stores the words, the language and a count.
// A name is kept only when someone adds theirs to a question so an R4 can message them.
// Needs a D1 database bound to the Pages project as DB. Without it, this quietly does nothing.
const none = (status = 204) => new Response(null, { status });
const table = db => db.prepare("CREATE TABLE IF NOT EXISTS missed (q TEXT, l TEXT, n INTEGER NOT NULL, last TEXT, PRIMARY KEY (q, l))").run();
const names = db => db.prepare("CREATE TABLE IF NOT EXISTS askers (q TEXT, l TEXT, me TEXT, at TEXT, PRIMARY KEY (q, l, me))").run();

export async function onRequestPost({ request, env }) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return none(403);
  if (!env.DB) return none();
  let b;
  try { b = await request.json(); } catch { return none(400); }
  if (typeof b?.q !== "string" || typeof b?.l !== "string") return none(400);
  const q = b.q.trim().toLowerCase().replace(/\s+/g, " ");
  // a question someone chose to send can be longer and hold numbers; a search that was only counted cannot
  const max = b.ask === true ? 140 : 60, bad = b.ask === true ? /@|\d{9}/ : /@|\d{5}/;
  if (q.length < 3 || q.length > max || bad.test(q) || !/^[a-z]{2}(-TW)?$/.test(b.l)) return none(400);
  await table(env.DB);
  await env.DB.prepare(
    "INSERT INTO missed (q, l, n, last) SELECT ?1, ?2, 1, date('now') WHERE (SELECT COUNT(*) FROM missed) < 3000 OR EXISTS (SELECT 1 FROM missed WHERE q = ?1 AND l = ?2) ON CONFLICT (q, l) DO UPDATE SET n = n + 1, last = date('now')"
  ).bind(q, b.l).run();
  const me = b.ask === true && typeof b.me === "string" ? b.me.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 40) : "";
  if (me) {
    await names(env.DB);
    await env.DB.prepare("INSERT OR IGNORE INTO askers (q, l, me, at) SELECT ?1, ?2, ?3, date('now') WHERE (SELECT COUNT(*) FROM askers) < 3000").bind(q, b.l, me).run();
  }
  return none();
}

// Open to read, so R4s can use the plain address. It holds words, counts and any names people chose to add.
export async function onRequestGet({ env }) {
  if (!env.DB) return Response.json({ ready: false, rows: [] });
  await table(env.DB);
  const { results } = await env.DB.prepare("SELECT q, l, n, last FROM missed ORDER BY n DESC, last DESC LIMIT 200").all();
  await names(env.DB);
  const who = (await env.DB.prepare("SELECT q, l, me FROM askers ORDER BY at, me").all()).results;
  for (const x of results) x.from = who.filter(w => w.q === x.q && w.l === x.l).map(w => w.me);
  return Response.json({ ready: true, rows: results }, { headers: { "cache-control": "no-store" } });
}

// Blair only: clear a search once it has an answer.
export async function onRequestPut({ request, env }) {
  if (!(await isBlair(request))) return none(403);
  if (!env.DB) return none(503);
  let b;
  try { b = await request.json(); } catch { return none(400); }
  if (typeof b?.q !== "string" || typeof b?.l !== "string") return none(400);
  await env.DB.prepare("DELETE FROM missed WHERE q = ?1 AND l = ?2").bind(b.q, b.l).run();
  await names(env.DB);
  await env.DB.prepare("DELETE FROM askers WHERE q = ?1 AND l = ?2").bind(b.q, b.l).run();
  return none();
}
