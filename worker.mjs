import { draftSchema, duplicateIndexKey } from './optional-schema.mjs';
import { restore } from "./restore-api.mjs";
import { backup } from "./backup.mjs";
import { pieceStore } from "./piece-store.mjs";
import { parseCode } from "./verify.mjs";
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
// Browser-session cookie grants access only to scanner masks.
const cookieName = "__Host-bakbo-learning";
const cookieFlags = "; Secure; HttpOnly; SameSite=Strict; Path=/";
const sessionMs = 8 * 60 * 60 * 1000;
async function learningSignature(key, expires, signature) {
  const encode = value => new TextEncoder().encode(value);
  const secret = await crypto.subtle.importKey("raw", encode(key),
    {name:"HMAC", hash:"SHA-256"}, false, ["sign","verify"]);
  const payload = encode("scanner-masks:" + expires);
  if (signature) return crypto.subtle.verify("HMAC", secret,
    Uint8Array.from(atob(signature), c => c.charCodeAt(0)), payload);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", secret, payload))));
}
async function learningSession(req, key, origin) {
  if (!key || [...key].length < 8 || req.headers.has("Authorization") ||
      (req.method !== "GET" && req.headers.get("Origin") !== origin)) return false;
  const cookie = (req.headers.get("Cookie") || "").split(/; */).find(v => v.startsWith(cookieName+"="));
  const match = cookie?.slice(cookieName.length+1).match(/^(\d{13})\.([A-Za-z0-9+/]{43}=)$/);
  return !!match && Number(match[1]) > Date.now() && learningSignature(key, match[1], match[2]);
}
// Restores preserve revision and timestamps. Compare the original editable fields
// in the mutation itself so a restore between loading and writing cannot be lost.
const baseFields = ['code','bikjang','rating','moves','unit','archived','updated'];
const unchanged = 'id=? AND revision=? AND '+baseFields.map(field=>field+' IS ?').join(' AND ');
function editBase(data) {
  const b=data.base;
  if (!b || b.id!==data.id || b.revision!==data.revision ||
      !baseFields.every(k=>Object.hasOwn(b,k) &&
        (b[k]===null || typeof b[k]==='string' || Number.isSafeInteger(b[k])))) return null;
  return [data.id,data.revision,...baseFields.map(k=>b[k])];
}
const reloadEditor=()=>json({error:"관리자 화면을 새로고침하고 문제를 다시 불러오세요."},409);

async function writeDraft(db, data, position) {
  const fresh = data.id === null && !data.action;
  if (!fresh && (!Number.isSafeInteger(data.id) || data.id < 1 ||
      !Number.isSafeInteger(data.revision) || data.revision < 1)) return json({},400);
  const base=fresh?null:editBase(data);
  if (!fresh && !base) return reloadEditor();
  await db.prepare(draftSchema).run();
  let record;
  if (data.action === "delete") {
    record = await db.prepare(`DELETE FROM bakbo_drafts_v1 WHERE ${unchanged} RETURNING id`)
      .bind(...base).first();
  } else {
    const values = [position.code, Number(data.bikjang ?? position.bikjang ?? true),
      data.rating ?? null, data.moves ?? null, data.unit ?? null];
    record = fresh
      ? await db.prepare("INSERT INTO bakbo_drafts_v1(code,bikjang,rating,moves,unit) VALUES(?,?,?,?,?) RETURNING *")
        .bind(...values).first()
      : await db.prepare(`UPDATE bakbo_drafts_v1 SET code=?,bikjang=?,rating=?,moves=?,unit=?,
          revision=revision+1,updated=CURRENT_TIMESTAMP WHERE ${unchanged} RETURNING *`)
        .bind(...values,...base).first();
  }
  return record ? json(record,fresh ? 201 : 200)
    : json({error:"임시 문제가 변경되었거나 삭제되었습니다. 목록에서 다시 여세요."},409);
}
// The original bakbo_positions and bakbo_links remain untouched for recovery.
const schema =
  "CREATE TABLE IF NOT EXISTS bakbo_series_2026 (id INTEGER PRIMARY KEY, code TEXT NOT NULL, rating INTEGER CHECK(rating BETWEEN 1 AND 5), bikjang INTEGER NOT NULL DEFAULT 1, revision INTEGER NOT NULL DEFAULT 1, archived INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)";
function orderedCode({a,h}) {
  return (h ? "H" : "C") + Object.entries(a).map(([i,c])=>i.padStart(2,"0")+c).join("");
}

function equivalentCodes({a,h}) {
  const han = "grhECAp", cho = "kRmecas";
  const codes = new Set();
  for (const swap of [false,true]) {
    const variants = [{},{},{},{}];
    for (const [square,piece] of Object.entries(a)) {
      const i = Number(square), mirror = i + 8 - 2*(i%9);
      const symbol = !swap ? piece : han.includes(piece) ? cho[han.indexOf(piece)] : han[cho.indexOf(piece)];
      variants[0][i] = variants[1][mirror] = variants[2][89-i] = variants[3][89-mirror] = symbol;
    }
    for (const variant of variants) {
      const key = orderedCode({a:variant,h:swap ? !h : h});
      for (const winner of ["H","C"]) codes.add(key[0]+winner+key.slice(1));
    }
  }
  return codes;
}

async function duplicates(db,board) {
  const parsed = parseCode(board);
  if (!parsed) return json({},400);
  const {decodeBoard} = globalThis.BakboPosition;
  const codes = equivalentCodes(decodeBoard(parsed.code));
  await db.prepare(schema).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS bakbo_duplicates_v1 ON bakbo_series_2026(${duplicateIndexKey})`).run();
  const keys = ["",...codes];
  const {results} = await db.prepare(
    `SELECT id,code FROM bakbo_series_2026 WHERE ${duplicateIndexKey} IN (${keys.map(()=>"?")}) ORDER BY id`
  ).bind(...keys).all();
  const ids = [];
  for (const {id,code} of results) {
    if (!codes.has(code)) {
      const position = decodeBoard(code);
      if (globalThis.BakboPosition.validation(position.a)) throw Error("Invalid stored board");
      const key = orderedCode(position);
      if (!codes.has(key[0]+"H"+key.slice(1))) continue;
    }
    ids.push(id);
  }
  return json({ids});
}

// Only migrate on authenticated writes. Older clients omit rating.
async function ensureColumns(db) {
  const columns = async () =>
    (
      await db.prepare("PRAGMA table_info(bakbo_series_2026)").all()
    ).results.map((c) => c.name);
  const existing = await columns();
  for (const [column, definition] of [
    ["bikjang", "INTEGER NOT NULL DEFAULT 1"],
    ["moves", "INTEGER CHECK(moves BETWEEN 1 AND 999)"],
    ["unit", "TEXT"],
    ["rating", "INTEGER CHECK(rating BETWEEN 1 AND 5)"],
    ["public_key", "TEXT"],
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
  await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS bakbo_series_2026_public_key ON bakbo_series_2026(public_key)").run();
}

async function catalog(db, params, drafts = false) {
  const table = drafts ? "bakbo_drafts_v1" : "bakbo_series_2026";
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
  // Counts describe the search before the visibility filter or pagination.
  if (id) {
    const row = await db.prepare(`SELECT * FROM ${table} WHERE id=?`).bind(id).first();
    const hidden = row?.archived ? 1 : 0;
    const matches = filter === "all" || (filter === "private" ? hidden : !hidden);
    return json({total:row ? 1 : 0, hidden, rows:row && matches && page === 1 ? [row] : []});
  }

  // Only private records occupy this index. Drafts have a separate table.
  if (!drafts) await db.prepare(
    "CREATE INDEX IF NOT EXISTS bakbo_private_ids ON bakbo_series_2026(archived) WHERE archived=1"
  ).run();
  const countsSql = drafts
    ? `SELECT COUNT(*) AS total, COUNT(NULLIF(archived,0)) AS hidden FROM ${table}`
    : `SELECT (SELECT COUNT(*) FROM ${table}) AS total,
              (SELECT COUNT(*) FROM ${table} WHERE archived=1) AS hidden`;
  const where = filter === "all" ? "" : filter === "private" ? "WHERE archived=1" : "WHERE archived=0";
  const order = params.get("sort") === "asc" ? "ASC" : "DESC";
  const [counts, items] = await db.batch([
    db.prepare(countsSql),
    db.prepare(`SELECT * FROM ${table} ${where} ORDER BY id ${order} LIMIT 20 OFFSET ?`)
      .bind((page - 1) * 20),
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
      const keyMatch = path.match(/^\/api\/position\/key\/([a-f0-9]{32})$/);
      if ((match || keyMatch) && req.method === "GET") {
        // Read the current visibility on every visit. SELECT * also supports
        // old tables without rating/bikjang; only the three fields below leave the Worker.
        let row;
        try {
          const column = keyMatch ? "public_key" : "id";
          row = await db.prepare(`SELECT * FROM bakbo_series_2026 WHERE ${column}=? AND archived=0`)
            .bind(keyMatch ? keyMatch[1] : Number(match[1]))
            .first();
        } catch (err) {
          // A new database or a legacy table before the first manager write.
          // Preserve all other errors for the normal 500/503 handler.
          const missing = [err?.message, err?.cause?.message].some(message =>
            /no such table: (?:main\.)?bakbo_series_2026\b/i.test(message) ||
            (keyMatch && /no such column: public_key\b/i.test(message)));
          if (!missing) throw err;
        }
        return row
          ? json({
              code: row.code,
              rating: row.rating ?? null,
              bikjang: row.bikjang ?? 1,
            })
          : json({ error: "공개되지 않은 문제입니다." }, 404);
      }
      if (path === "/api/restore-missing" || path === "/api/restore-all" || path === "/api/restore-bulk") {
        if (!(await authorized(req, env.ADMIN_KEY))) return json({},401);
        return await restore(req,env,json);
      }
      if (path === "/api/backup") {
        if (!(await authorized(req, env.ADMIN_KEY))) return json({},401);
        return await backup(req,db,json);
      }
      if (path !== "/api/drafts" && path !== "/api/manage" && path !== "/api/scanner-masks") return json({}, 404);
      if (!(await authorized(req, env.ADMIN_KEY)) &&
          !(path === "/api/scanner-masks" && await learningSession(req, env.ADMIN_KEY, u.origin)))
        return json(
          { error: "관리자 키와 Cloudflare 설정을 확인하세요." },
          401,
        );
      if (path === "/api/scanner-masks") return await pieceStore(req,db,json);
      if (u.searchParams.get("series") !== "2026")
        return json({ error: "관리자 페이지를 새로고침하세요." }, 409);
      const drafts = path === "/api/drafts";
      if (drafts && u.searchParams.has("link")) return json({},400);
      if (req.method === "GET" && drafts) {
        await db.prepare(draftSchema).run();
        return await catalog(db,u.searchParams,true);
      }
      if (req.method === "GET" && req.headers.get("X-Learning-Session") === "end") {
        const response = json({id:0});
        response.headers.set("Set-Cookie",cookieName + "=; Max-Age=0" + cookieFlags);
        return response;
      }
      if (req.method === "GET") {
        await db.prepare(schema).run();
        if (u.searchParams.has("page"))
          return await catalog(db, u.searchParams);
        if (u.searchParams.has("latest")) {
          const response = json(
            await db
              .prepare(
                "SELECT COALESCE(MAX(id),0) AS id FROM bakbo_series_2026",
              )
              .first(),
          );
          if (req.headers.get("X-Learning-Session") === "start") {
            const expires = Date.now() + sessionMs;
            const signature = await learningSignature(env.ADMIN_KEY, expires);
            response.headers.set("Set-Cookie",cookieName + "=" + expires + "." + signature + cookieFlags);
          }
          return response;
        }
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
      if (!drafts && u.searchParams.has("duplicates")) return await duplicates(db,data?.board);
      if (drafts && data?.action === "delete") return await writeDraft(db,data);
      // Existing numbered rows may not have a key. Issue it only on an
      // authenticated, explicit request for a current, public saved row.
      // A key is link metadata: no change to the puzzle, revision or timestamp.
      if (u.searchParams.get("link") === "1") {
        if (!Number.isSafeInteger(data?.id) || data.id < 1 || data.id > 999999999 ||
            !Number.isSafeInteger(data.revision) || data.revision < 1)
          return json({},400);
        const base=editBase(data);
        if (!base) return reloadEditor();
        await db.prepare(schema).run();
        await ensureColumns(db);
        const linked = await db.prepare(
          `UPDATE bakbo_series_2026 SET public_key=COALESCE(public_key,?) WHERE ${unchanged} AND archived=0 RETURNING id,revision,public_key`
        ).bind(crypto.randomUUID().replaceAll("-",""),...base).first();
        return linked ? json(linked) : json({error:"공개 상태 또는 저장 내용이 변경되었습니다. 문제를 다시 불러오세요."},409);
      }
      const position = parseCode(data?.code);
      if (!position)
        return json({ error: "배치가 올바르지 않습니다." }, 400);
      if (data.moves != null && (!Number.isInteger(data.moves) || data.moves < 1 || data.moves > 999))
        return json({error:"착수 횟수는 1~999 사이의 정수입니다."},400);
      if (data.unit != null) {
        const {a,h} = globalThis.BakboPosition.decodeBoard(position.code);
        if (!Object.values(a).includes(data.unit) || !(h ? "prhEACg" : "sRmeack").includes(data.unit))
          return json({error:"선수 진영의 배치된 기물을 선택하세요."},400);
      }
      if (data.bikjang !== undefined && typeof data.bikjang !== "boolean")
        return json({}, 400);
      if (data.archived !== undefined && typeof data.archived !== "boolean")
        return json({ error: "공개 설정을 확인하세요." }, 400);
      if (
        position.bikjang !== undefined &&
        data.bikjang !== undefined &&
        position.bikjang !== data.bikjang
      )
        return json({ error: "배치 코드와 빅장 설정이 다릅니다." }, 400);
      if (
        data.rating != null &&
        (!Number.isInteger(data.rating) || data.rating < 1 || data.rating > 5)
      )
        return json({ error: "난이도는 1~5단계입니다." }, 400);
      if (drafts) return await writeDraft(db,data,position);
      await db.prepare(schema).run();
      await ensureColumns(db);
      const bikjang = data.bikjang ?? position.bikjang;
      const enabled = bikjang === undefined ? null : Number(bikjang);
      const archived = data.archived === undefined ? null : Number(data.archived);
      if (data.id === null) {
        if (data.randomLink !== undefined && typeof data.randomLink !== "boolean") return json({},400);
        if (
          !Number.isSafeInteger(data.expectedId) ||
          data.expectedId < 1 ||
          data.expectedId > 999999999
        )
          return json({}, 400);
        const record = await db
          .prepare(
            "INSERT INTO bakbo_series_2026(id,code,bikjang,rating,archived,moves,unit,public_key) SELECT next_id,?,?,?,?,?,?,? FROM (SELECT COALESCE(MAX(id),0)+1 AS next_id FROM bakbo_series_2026) WHERE next_id=? AND next_id<=999999999 RETURNING *",
          )
          .bind(
            position.code,
            enabled ?? 1,
            data.rating ?? null,
            archived ?? 0,
            data.moves ?? null, data.unit ?? null,
            data.randomLink ? crypto.randomUUID().replaceAll("-","") : null,
            data.expectedId,
          )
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
      const base=editBase(data);
      if (!base) return reloadEditor();
      const record = await db
        .prepare(
          `UPDATE bakbo_series_2026 SET moves=CASE WHEN ? OR code<>? OR bikjang<>COALESCE(?,bikjang) THEN ? ELSE moves END,unit=CASE WHEN ? OR code<>? OR bikjang<>COALESCE(?,bikjang) THEN ? ELSE unit END,code=?,rating=CASE WHEN ? THEN ? ELSE rating END,bikjang=COALESCE(?,bikjang),archived=COALESCE(?,archived),revision=revision+1,updated=CURRENT_TIMESTAMP WHERE ${unchanged} RETURNING *`,
        )
        .bind(
          Number(data.moves !== undefined), position.code, enabled, data.moves ?? null,
          Number(data.unit !== undefined), position.code, enabled, data.unit ?? null,
          position.code,
          Number(data.rating !== undefined),
          data.rating ?? null,
          enabled,
          archived,
          ...base,
        )
        .first();
      return record
        ? json(record)
        : json(
            { error: "다른 창에서 수정되었습니다. 목록에서 다시 여세요." },
            409,
          );
    } catch (err) {
      // Do not log raw requests, exception messages, SQL or puzzle contents.
      const database = !db || /^D1(?:_|:)/.test(err?.message ?? "") ||
        /^D1(?:_|:)/.test(err?.cause?.message ?? "");
      const operation = path.startsWith("/api/position/") ? "position"
        : req.method === "POST" ? "save"
        : u.searchParams.has("page") ? "catalog" : "manage";
      const status = database ? 503 : 500;
      console.error("bakbo-api", {
        operation, status,
        category: !db ? "missing-binding" : database ? "database"
          : err instanceof TypeError ? "type" : "internal",
        ray: req.headers.get("cf-ray")?.match(/^[a-f0-9]{16,32}(?:-[A-Z]{3})?$/i)?.[0],
      });
      return json({ error: database
        ? "저장소를 일시적으로 사용할 수 없습니다."
        : "요청 처리 중 오류가 발생했습니다." }, status);
    }
  },
};
