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
// The original bakbo_positions and bakbo_links remain untouched for recovery.
const schema = "CREATE TABLE IF NOT EXISTS bakbo_series_2026 (id INTEGER PRIMARY KEY, code TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, archived INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)";
export default {
  async fetch(req, env) {
    const u = new URL(req.url),
      path = u.pathname,
      db = env.DB;
    try {
      const match = path.match(/^\/api\/position\/([1-9]\d{0,8})$/);
      if (match && req.method === "GET") {
        if (!await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='bakbo_series_2026'").first())
          return json({ error: "공개되지 않은 문제입니다." }, 404);
        const row = await db
          .prepare(
            "SELECT code FROM bakbo_series_2026 WHERE id=? AND archived=0",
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
      if (u.searchParams.get("series") !== "2026")
        return json({error:"관리자 페이지를 새로고침하세요."},409);
      if (req.method === "GET") {
        await db.prepare(schema).run();
        const before = Number(u.searchParams.get("before") || 1000000000);
        const id = Number(u.searchParams.get("id") || 0);
        if (u.searchParams.has("id") && id < 1) return json([]);
        if (![id, before].every(Number.isSafeInteger)) return json({}, 400);
        const sql =
          "SELECT * FROM bakbo_series_2026 WHERE " +
          (id ? "id=?" : "id<?") +
          " ORDER BY id DESC LIMIT 40";
        return json(
          (
            await db
              .prepare(sql)
              .bind(id || before)
              .all()
          ).results,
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
      if (data.id === null) {
        if (!Number.isSafeInteger(data.expectedId) || data.expectedId < 1 || data.expectedId > 999999999)
          return json({},400);
        const record = await db
          .prepare(
            "INSERT INTO bakbo_series_2026(id,code) SELECT next_id,? FROM (SELECT COALESCE(MAX(id),0)+1 AS next_id FROM bakbo_series_2026) WHERE next_id=? AND next_id<=999999999 RETURNING *",
          )
          .bind(data.code, data.expectedId).first();
        if (!record) return json({ error: "다음 번호가 변경되었습니다. 다시 저장해 번호를 확인하세요." }, 409);
        return json(record, 201);
      }
      if (
        data.id < 1 ||
        !Number.isSafeInteger(data.id) ||
        !Number.isSafeInteger(data.revision)
      )
        return json({}, 400);
      const record = await db
        .prepare(
          "UPDATE bakbo_series_2026 SET code=?,archived=?,revision=revision+1,updated=CURRENT_TIMESTAMP WHERE id=? AND revision=? RETURNING *",
        )
        .bind(data.code, data.archived === true ? 1 : 0, data.id, data.revision).first();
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
