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
const schema =
  "CREATE TABLE IF NOT EXISTS bakbo_series_2026 (id INTEGER PRIMARY KEY, code TEXT NOT NULL, rating INTEGER CHECK(rating BETWEEN 1 AND 5), bikjang INTEGER NOT NULL DEFAULT 1, revision INTEGER NOT NULL DEFAULT 1, archived INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)";
// Only migrate on authenticated writes. Older clients omit rating.
async function ensureColumns(db) {
  const columns = async () =>
    (
      await db.prepare("PRAGMA table_info(bakbo_series_2026)").all()
    ).results.map((c) => c.name);
  const existing = await columns();
  for (const [column, definition] of [
    ["bikjang", "INTEGER NOT NULL DEFAULT 1"],
    ["rating", "INTEGER CHECK(rating BETWEEN 1 AND 5)"],
  ]) {
    if (existing.includes(column)) continue;
    try {
      await db
        .prepare(
          `ALTER TABLE bakbo_series_2026 ADD COLUMN ${column} ${definition}`,
        )
        .run();
    } catch (err) {
      if (!(await columns()).includes(column)) throw err;
    }
  }
}

async function catalog(db, params) {
  const page = Number(params.get("page"));
  const id = Number(params.get("id") || 0);
  const filter = params.get("filter") || "all";
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 50000000 ||
    !Number.isSafeInteger(id) ||
    id < 0 ||
    id > 999999999 ||
    !["all", "public", "private"].includes(filter)
  )
    return json({}, 400);
  const where =
    filter === "all"
      ? ""
      : filter === "private"
        ? " AND archived=1"
        : " AND archived=0";
  const order = params.get("sort") === "asc" ? "ASC" : "DESC";
  const [counts, items] = await db.batch([
    db
      .prepare(
        "SELECT COUNT(*) AS total, COUNT(NULLIF(archived,0)) AS hidden FROM bakbo_series_2026 WHERE (?=0 OR id=?)",
      )
      .bind(id, id),
    db
      .prepare(
        `SELECT * FROM bakbo_series_2026 WHERE (?=0 OR id=?)${where} ORDER BY id ${order} LIMIT 20 OFFSET ?`,
      )
      .bind(id, id, (page - 1) * 20),
  ]);
  return json({ ...counts.results[0], rows: items.results });
}
export default {
  async fetch(req, env) {
    const u = new URL(req.url),
      path = u.pathname,
      db = env.DB;
    try {
      const match = path.match(/^\/api\/position\/([1-9]\d{0,8})$/);
      if (match && req.method === "GET") {
        if (
          !(await db
            .prepare(
              "SELECT 1 FROM sqlite_master WHERE type='table' AND name='bakbo_series_2026'",
            )
            .first())
        )
          return json({ error: "공개되지 않은 문제입니다." }, 404);
        const row = await db
          .prepare("SELECT * FROM bakbo_series_2026 WHERE id=? AND archived=0")
          .bind(Number(match[1]))
          .first();
        return row
          ? json({
              code: row.code,
              rating: row.rating ?? null,
              bikjang: row.bikjang ?? 1,
            })
          : json({ error: "공개되지 않은 문제입니다." }, 404);
      }
      if (path !== "/api/manage") return json({}, 404);
      if (!(await authorized(req, env.ADMIN_KEY)))
        return json(
          { error: "관리자 키와 Cloudflare 설정을 확인하세요." },
          401,
        );
      if (u.searchParams.get("series") !== "2026")
        return json({ error: "관리자 페이지를 새로고침하세요." }, 409);
      if (req.method === "GET") {
        await db.prepare(schema).run();
        if (u.searchParams.has("page"))
          return await catalog(db, u.searchParams);
        if (u.searchParams.has("latest"))
          return json(
            await db
              .prepare(
                "SELECT COALESCE(MAX(id),0) AS id FROM bakbo_series_2026",
              )
              .first(),
          );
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
        (req.headers.get("Content-Type") || "")
          .split(";", 1)[0]
          .trim()
          .toLowerCase() !== "application/json"
      )
        return json({}, 403);
      const data = await req.json().catch(() => null);
      if (!data || !validCode(data.code))
        return json({ error: "배치가 올바르지 않습니다." }, 400);
      if (data.bikjang !== undefined && typeof data.bikjang !== "boolean")
        return json({}, 400);
      await db.prepare(schema).run();
      if (
        data.rating != null &&
        (!Number.isInteger(data.rating) || data.rating < 1 || data.rating > 5)
      )
        return json({ error: "난이도는 1~5단계입니다." }, 400);
      await ensureColumns(db);
      const enabled = data.bikjang === undefined ? null : Number(data.bikjang);
      if (data.id === null) {
        if (
          !Number.isSafeInteger(data.expectedId) ||
          data.expectedId < 1 ||
          data.expectedId > 999999999
        )
          return json({}, 400);
        const record = await db
          .prepare(
            "INSERT INTO bakbo_series_2026(id,code,bikjang,rating) SELECT next_id,?,?,? FROM (SELECT COALESCE(MAX(id),0)+1 AS next_id FROM bakbo_series_2026) WHERE next_id=? AND next_id<=999999999 RETURNING *",
          )
          .bind(data.code, enabled ?? 1, data.rating ?? null, data.expectedId)
          .first();
        if (!record)
          return json(
            {
              error:
                "다음 번호가 변경되었습니다. 다시 저장해 번호를 확인하세요.",
            },
            409,
          );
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
          "UPDATE bakbo_series_2026 SET code=?,rating=CASE WHEN ? THEN ? ELSE rating END,bikjang=COALESCE(?,bikjang),archived=?,revision=revision+1,updated=CURRENT_TIMESTAMP WHERE id=? AND revision=? RETURNING *",
        )
        .bind(
          data.code,
          Number(data.rating !== undefined),
          data.rating ?? null,
          enabled,
          data.archived === true ? 1 : 0,
          data.id,
          data.revision,
        )
        .first();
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
