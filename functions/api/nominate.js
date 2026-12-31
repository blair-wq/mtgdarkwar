// Mutant of the Week nominations. Public: send one, and read the approved totals.
// Everything else (names, reasons, approving, deleting) needs Blair's private key.
import { isBlair, sameSite } from "../_key.js";
const none = (status = 204) => new Response(null, { status });
const ROUND = /^\d{4}-\d\d-\d\d$/;
const table = db => db.prepare("CREATE TABLE IF NOT EXISTS noms (id INTEGER PRIMARY KEY AUTOINCREMENT, round TEXT, who TEXT, why TEXT, me TEXT, l TEXT, at TEXT, cand TEXT)").run();
const clean = (v, max) => typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max) : "";

export async function onRequestPost({ request, env }) {
  if (!sameSite(request)) return none(403);
  if (!env.DB) return none(503);
  let b;
  try { b = await request.json(); } catch { return none(400); }
  if (!b || typeof b !== "object") return none(400);
  if (b.website) return none(201); // a hidden box only bots fill in
  const who = clean(b.who, 40), why = clean(b.why, 300), me = clean(b.me, 40);
  if (!who || !why || !me || !ROUND.test(b.round) || !/^[a-z]{2}(-TW)?$/.test(b.l)) return none(400);
  await table(env.DB);
  const { results } = await env.DB.prepare("SELECT COUNT(*) AS n FROM noms WHERE cand IS NULL").all();
  if (results[0].n >= 300) return none(429);
  await env.DB.prepare("INSERT INTO noms (round, who, why, me, l, at) VALUES (?1, ?2, ?3, ?4, ?5, datetime('now'))").bind(b.round, who, why, me, b.l).run();
  return none(201);
}

export async function onRequestGet({ request, env }) {
  const u = new URL(request.url), round = u.searchParams.get("round");
  if (!ROUND.test(round || "")) return none(400);
  if (!env.DB) return Response.json({});
  if (u.searchParams.has("all")) {
    if (!(await isBlair(request))) return none(403);
    await table(env.DB);
    const { results } = await env.DB.prepare("SELECT * FROM noms WHERE round = ?1 ORDER BY cand IS NOT NULL, id DESC LIMIT 400").bind(round).all();
    return Response.json(results, { headers: { "cache-control": "no-store" } });
  }
  await table(env.DB);
  const { results } = await env.DB.prepare("SELECT cand, COUNT(*) AS n FROM noms WHERE round = ?1 AND cand IS NOT NULL GROUP BY cand").bind(round).all();
  return Response.json(Object.fromEntries(results.map(r => [r.cand, r.n])), { headers: { "cache-control": "no-store" } });
}

// Blair only: {id, cand} counts a vote ("+Name" adds someone new, null takes it back), {id, remove: true} deletes it.
export async function onRequestPut({ request, env }) {
  if (!(await isBlair(request))) return none(403);
  if (!env.DB) return none(503);
  let b;
  try { b = await request.json(); } catch { return none(400); }
  if (!Number.isInteger(b?.id)) return none(400);
  if (b.remove === true) await env.DB.prepare("DELETE FROM noms WHERE id = ?1").bind(b.id).run();
  else {
    const cand = b.cand === null ? null : clean(b.cand, 41);
    if (cand !== null && !/^([a-z0-9-]+|\+.+)$/.test(cand)) return none(400);
    await env.DB.prepare("UPDATE noms SET cand = ?2 WHERE id = ?1").bind(b.id, cand).run();
  }
  return none();
}
