import { validCode } from "./verify.mjs";
function json(value, status = 200) {
  return Response.json(value, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
async function authorized(req, key) {
  if (!key || [...key].length < 8) return false;
  const digest = (s) =>
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  const header = req.headers.get("Authorization") || "";
  // Keep older browser sessions working, and encode Unicode keys safely in headers.
  const expected = header.startsWith("BakboKey ")
    ? "BakboKey " + encodeURIComponent(key)
    : "Bearer " + key;
  const [a, b] = await Promise.all([digest(header), digest(expected)]);
  const x = new Uint8Array(a),
    y = new Uint8Array(b);
  let delta = 0;
  for (let i = 0; i < x.length; i++) delta |= x[i] ^ y[i];
  return delta === 0;
}
const tokenPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
async function ensureLinks(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS bakbo_links (seq INTEGER PRIMARY KEY, token TEXT UNIQUE NOT NULL, position_id INTEGER NOT NULL, initial_code TEXT NOT NULL)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS bakbo_links_position ON bakbo_links(position_id,seq)").run();
}
function withLink(row) {
  const { link_token, link_code, ...data } = row;
  if (link_token) data.link = { token: link_token, code: link_code };
  return data;
}
const listSQL = `SELECT p.*, l.token AS link_token, l.initial_code AS link_code
  FROM bakbo_positions p LEFT JOIN bakbo_links l
  ON l.seq=(SELECT MAX(seq) FROM bakbo_links WHERE position_id=p.id)
  WHERE p.id>2 AND `;
export default {
  async fetch(req, env) {
    const u = new URL(req.url),
      path = u.pathname,
      db = env.DB;
    try {
      const token = path.slice("/api/comment/".length);
      if (path.startsWith("/api/comment/") && tokenPattern.test(token) && req.method === "GET") {
        if (!await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='bakbo_links'").first())
          return json({preview:true});
        const item = await db.prepare(
          "SELECT p.id,p.code,p.archived FROM bakbo_links l JOIN bakbo_positions p ON p.id=l.position_id WHERE l.token=?"
        ).bind(token).first();
        if (!item) return json({ preview: true });
        return item.archived ? json({}, 404) : json({id:item.id,code:item.code});
      }
      const match = path.match(/^\/api\/position\/([1-9]\d{0,8})$/);
      if (match && req.method === "GET") {
        const row = await db
          .prepare(
            "SELECT code FROM bakbo_positions WHERE id>2 AND id=? AND archived=0",
          )
          .bind(Number(match[1]))
          .first();
        return row
          ? json(row)
          : json({ error: "공개되지 않은 문제입니다." }, 404);
      }
      if (path !== "/api/manage") return json({}, 404);
      if (!(await authorized(req, env.ADMIN_KEY)))
        return json(
          { error: "관리자 키와 Cloudflare 설정을 확인하세요." },
          401,
        );
      if (req.method === "GET") {
        await db
          .prepare(
            "CREATE TABLE IF NOT EXISTS bakbo_positions (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, archived INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);",
          )
          .run();
        await ensureLinks(db);
        const before = Number(u.searchParams.get("before") || 1000000000);
        const id = Number(u.searchParams.get("id") || 0);
        if (u.searchParams.has("id") && id < 3) return json([]);
        if (![id, before].every(Number.isSafeInteger)) return json({}, 400);
        const sql =
          listSQL +
          (id ? "p.id=?" : "p.id<?") +
          " ORDER BY p.id DESC LIMIT 40";
        return json(
          (
            await db
              .prepare(sql)
              .bind(id || before)
              .all()
          ).results.map(withLink),
        );
      }
      if (
        req.method !== "POST" ||
        req.headers.get("Origin") !== u.origin ||
        req.headers.get("Content-Type") !== "application/json"
      )
        return json({}, 403);
      const data = await req.json().catch(() => null);
      if (!data || !validCode(data.code))
        return json({ error: "배치가 올바르지 않습니다." }, 400);
      await ensureLinks(db);
      if (data.link && (typeof data.link.token !== "string" ||
          !tokenPattern.test(data.link.token) || data.link.code !== data.code))
        return json({error:"댓글 주소를 확인하세요."},400);
      // Reserve the link and write its problem in the same D1 transaction.
      async function persist(statement) {
        if (!data.link) return statement.first();
        const insert = data.id === null;
        const guard = insert
          ? "SELECT ?,?,? WHERE ?=(SELECT MAX(2,COALESCE(MAX(id),2))+1 FROM bakbo_positions)"
          : "SELECT ?,?,? FROM bakbo_positions WHERE id=? AND revision=?";
        const id = insert ? data.expectedId : data.id;
        const alias = db.prepare("INSERT INTO bakbo_links(token,position_id,initial_code) " + guard)
          .bind(data.link.token,id,data.code,id,...(insert ? [] : [data.revision]));
        const [, saved] = await db.batch([alias,statement]);
        const record = saved.results[0];
        return record && { ...record, link: data.link };
      }
      if (data.id === null) {
        if (data.link && (!Number.isSafeInteger(data.expectedId) || data.expectedId>999999999))
          return json({},400);
        const record = await persist(db
          .prepare(
            "INSERT INTO bakbo_positions(id,code) SELECT next_id,? FROM (SELECT MAX(2,COALESCE(MAX(id),2))+1 AS next_id FROM bakbo_positions) WHERE next_id=COALESCE(?,next_id) AND next_id<=999999999 RETURNING *",
          )
          .bind(data.code, data.expectedId ?? null));
        if (!record) return json({ error: "다음 번호가 변경되었습니다. 다시 저장해 번호를 확인하세요." }, 409);
        return json(record, 201);
      }
      if (
        data.id <= 2 ||
        !Number.isSafeInteger(data.id) ||
        !Number.isSafeInteger(data.revision)
      )
        return json({}, 400);
      const record = await persist(db
        .prepare(
          "UPDATE bakbo_positions SET code=?,archived=?,revision=revision+1,updated=CURRENT_TIMESTAMP WHERE id=? AND revision=? RETURNING *",
        )
        .bind(data.code, data.archived === true ? 1 : 0, data.id, data.revision));
      if (record && !data.link) {
        const alias = await db.prepare("SELECT token,initial_code AS code FROM bakbo_links WHERE position_id=? ORDER BY seq DESC LIMIT 1").bind(data.id).first();
        if (alias) record.link = alias;
      }
      return record
        ? json(record)
        : json(
            { error: "다른 창에서 수정되었습니다. 목록에서 다시 여세요." },
            409,
          );
    } catch {
      return json({ error: "D1 연결과 초기화 상태를 확인하세요." }, 503);
    }
  },
};
