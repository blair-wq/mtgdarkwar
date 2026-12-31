// Mutant of the Week nominations. Public: send one, and read the approved totals and reasons (never who sent them).
// Votes count straight away. Reasons and brand new names go up once a quick AI check says they are fine; the rest wait for Blair.
// Everything else (names, reasons, approving, deleting) needs Blair's private key.
import { isBlair, sameSite } from "../_key.js";
import { translate, fine, LANGS } from "../_translate.js";
const none = (status = 204) => new Response(null, { status });
const ROUND = /^\d{4}-\d\d-\d\d$/;
const table = async db => {
  await db.prepare("CREATE TABLE IF NOT EXISTS noms (id INTEGER PRIMARY KEY AUTOINCREMENT, round TEXT, who TEXT, why TEXT, me TEXT, l TEXT, at TEXT, cand TEXT)").run();
  // a row here means the sender was told their reason goes on the site. show: 1 on the site, 0 hidden, 2 not checked yet.
  await db.prepare("CREATE TABLE IF NOT EXISTS noms_tr (id INTEGER PRIMARY KEY, show INTEGER NOT NULL DEFAULT 1, tr TEXT NOT NULL DEFAULT '{}')").run();
};
const clean = (v, max) => typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max) : "";

const again = db => db.prepare("CREATE TABLE IF NOT EXISTS reopened (round TEXT, me TEXT, PRIMARY KEY (round, me))").run();
const plain = x => x.trim().toLowerCase();
// Works out who a vote is for: someone already in the vote, or null for a new name.
async function whoFor(ctx, round, who) {
  const w = plain(who);
  let people = [];
  try { const v = (await (await ctx.env.ASSETS.fetch(new URL("/home.json", ctx.request.url))).json()).vote; if (v?.round !== round) return { closed: true }; people = v.people; } catch { return {}; }
  const hit = people.find(p => plain(p.name) === w) || people.find(p => w.includes(plain(p.name)) || (w.length > 2 && plain(p.name).includes(w)));
  if (hit) return { cand: hit.id };
  const { results } = await ctx.env.DB.prepare("SELECT DISTINCT cand FROM noms WHERE round = ?1 AND cand LIKE '+%'").bind(round).all();
  return { cand: results.map(x => x.cand).find(c => plain(c.slice(1)) === w) || null };
}

// After the reply has gone: check the words, put them on the site if they're fine, then translate.
async function publish(env, id, who, why, isNew) {
  const ok = await fine(env, isNew ? who : "", why);
  if (ok === true) {
    if (isNew) await env.DB.prepare("UPDATE noms SET cand = ?2 WHERE id = ?1 AND cand IS NULL").bind(id, "+" + who).run();
    await env.DB.prepare("UPDATE noms_tr SET show = 1 WHERE id = ?1 AND show = 2").bind(id).run();
  } else if (ok === false) await env.DB.prepare("UPDATE noms_tr SET show = 0 WHERE id = ?1").bind(id).run();
  if (why) await translate(env, id, ok === true ? LANGS : ["en"]);
}

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  if (!sameSite(request)) return none(403);
  if (!env.DB) return none(503);
  let b;
  try { b = await request.json(); } catch { return none(400); }
  if (!b || typeof b !== "object") return none(400);
  if (b.website) return none(201); // a hidden box only bots fill in
  const who = clean(b.who, 40), why = clean(b.why, 300), me = clean(b.me, 40);
  if (!who || !me || !ROUND.test(b.round) || !/^[a-z]{2}(-TW)?$/.test(b.l)) return none(400);
  await table(env.DB);
  const { results } = await env.DB.prepare("SELECT COUNT(*) AS n FROM noms WHERE cand IS NULL").all();
  if (results[0].n >= 300) return none(429);
  // one vote each: the same player name can't vote twice in a round
  const had = await env.DB.prepare("SELECT 1 FROM noms WHERE round = ?1 AND LOWER(me) = LOWER(?2) LIMIT 1").bind(b.round, me).all();
  // unless Blair let them vote again: then the new vote replaces the old one
  if (had.results.length) {
    await again(env.DB);
    if (!(await env.DB.prepare("SELECT 1 FROM reopened WHERE round = ?1 AND me = LOWER(?2)").bind(b.round, me).all()).results.length) return none(409);
  }
  const to = await whoFor(ctx, b.round, who);
  if (to.closed) return none(400);
  if (had.results.length) await env.DB.batch([
    env.DB.prepare("DELETE FROM noms_tr WHERE id IN (SELECT id FROM noms WHERE round = ?1 AND LOWER(me) = LOWER(?2))").bind(b.round, me),
    env.DB.prepare("DELETE FROM noms WHERE round = ?1 AND LOWER(me) = LOWER(?2)").bind(b.round, me),
    env.DB.prepare("DELETE FROM reopened WHERE round = ?1 AND me = LOWER(?2)").bind(b.round, me),
  ]);
  const cand = to.cand || null;
  const done = await env.DB.prepare("INSERT INTO noms (round, who, why, me, l, at, cand) VALUES (?1, ?2, ?3, ?4, ?5, datetime('now'), ?6)").bind(b.round, who, why, me, b.l, cand).run();
  const id = done.meta.last_row_id;
  if (why) await env.DB.prepare("INSERT INTO noms_tr (id, show) VALUES (?1, 2)").bind(id).run();
  if (why || !cand) ctx.waitUntil(publish(env, id, who, why, !cand));
  return none(201);
}

export async function onRequestGet({ request, env }) {
  const u = new URL(request.url), round = u.searchParams.get("round");
  if (!ROUND.test(round || "")) return none(400);
  if (!env.DB) return Response.json({ n: {}, why: {} });
  if (u.searchParams.has("all")) {
    if (!(await isBlair(request))) return none(403);
    await table(env.DB);
    await again(env.DB);
    const { results } = await env.DB.prepare("SELECT n.*, t.show, t.tr, r.me IS NOT NULL AS open FROM noms n LEFT JOIN noms_tr t ON t.id = n.id LEFT JOIN reopened r ON r.round = n.round AND r.me = LOWER(n.me) WHERE n.round = ?1 ORDER BY n.cand IS NOT NULL, n.id DESC LIMIT 400").bind(round).all();
    return Response.json(results, { headers: { "cache-control": "no-store" } });
  }
  await table(env.DB);
  const { results } = await env.DB.prepare("SELECT cand, COUNT(*) AS n FROM noms WHERE round = ?1 AND cand IS NOT NULL GROUP BY cand").bind(round).all();
  const l = LANGS.includes(u.searchParams.get("l")) ? u.searchParams.get("l") : "en", why = {};
  const said = await env.DB.prepare("SELECT n.cand, n.why, t.tr FROM noms n JOIN noms_tr t ON t.id = n.id WHERE n.round = ?1 AND n.cand IS NOT NULL AND t.show = 1 ORDER BY n.id DESC LIMIT 200").bind(round).all();
  for (const x of said.results) if ((why[x.cand] ||= []).length < 6) why[x.cand].push(JSON.parse(x.tr)[l] || x.why);
  return Response.json({ n: Object.fromEntries(results.map(r => [r.cand, r.n])), why }, { headers: { "cache-control": "no-store" } });
}

// Blair only: {id, cand} counts a vote ("+Name" adds someone new, null takes it back), {id, remove: true} deletes it,
// {id, show: true/false} shows or hides the reason, {id, again: true} retries missing languages.
export async function onRequestPut(ctx) {
  const { request, env } = ctx;
  if (!(await isBlair(request))) return none(403);
  if (!env.DB) return none(503);
  let b;
  try { b = await request.json(); } catch { return none(400); }
  if (!Number.isInteger(b?.id)) return none(400);
  await table(env.DB);
  if (b.reopen === true) {
    await again(env.DB);
    await env.DB.prepare("INSERT OR IGNORE INTO reopened SELECT round, LOWER(me) FROM noms WHERE id = ?1").bind(b.id).run();
  } else if (b.remove === true) {
    await env.DB.prepare("DELETE FROM noms WHERE id = ?1").bind(b.id).run();
    await env.DB.prepare("DELETE FROM noms_tr WHERE id = ?1").bind(b.id).run();
  } else if (typeof b.show === "boolean") await env.DB.prepare("UPDATE noms_tr SET show = ?2 WHERE id = ?1").bind(b.id, b.show ? 1 : 0).run().then(() => b.show && ctx.waitUntil(translate(env, b.id)));
  else if (b.again === true) await translate(env, b.id);
  else {
    const cand = b.cand === null ? null : clean(b.cand, 41);
    if (cand !== null && !/^([a-z0-9-]+|\+.+)$/.test(cand)) return none(400);
    await env.DB.prepare("UPDATE noms SET cand = ?2 WHERE id = ?1").bind(b.id, cand).run();
    if (cand !== null) {
      await env.DB.prepare("UPDATE noms_tr SET show = 1 WHERE id = ?1 AND show = 2").bind(b.id).run();
      ctx.waitUntil(translate(env, b.id));
    }
  }
  return none();
}
