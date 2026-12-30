// Authenticated manager only. One row per confirmed mask per save, for batch undo.
export async function pieceStore(req, db, json) {
  const table = "scanner_masks_v1";
  const valid = s => typeof s === "string" && /^[01][a-f0-9]{256}$/.test(s);
  const piece = c => typeof c === "string" && /^[grhECApkRmecas]$/.test(c);
  if (!["GET","POST"].includes(req.method)) return json({},405);
  await db.prepare("CREATE TABLE IF NOT EXISTS scanner_masks_v1(id INTEGER PRIMARY KEY, batch TEXT NOT NULL, mask TEXT NOT NULL, c TEXT NOT NULL, created INTEGER NOT NULL, UNIQUE(batch,mask))").run();
  if (req.method === "POST") {
    if (!req.headers.get("Content-Type")?.startsWith("application/json")) return json({},415);
    const raw = await req.text();
    if (raw.length > 16000) return json({},413);
    let data;
    try { data = JSON.parse(raw) } catch { return json({},400) }
    const {action,rows,mask,c,batch} = data || {};
    if (action === "save" && Array.isArray(rows) && rows.length && rows.length <= 32) {
      const unique = new Map(), stamp = Date.now(), key = crypto.randomUUID();
      for (const row of rows) {
        if (!valid(row?.mask) || !piece(row.c) || (unique.has(row.mask) && unique.get(row.mask)!==row.c))
          return json({},400);
        unique.set(row.mask,row.c);
      }
      await db.batch([...unique].map(([m,label])=>db.prepare(
        "INSERT INTO scanner_masks_v1(batch,mask,c,created) VALUES(?,?,?,?)"
      ).bind(key,m,label,stamp)));
    } else if (action==="undo" && typeof batch==="string" && batch.length===36) {
      await db.prepare("DELETE FROM scanner_masks_v1 WHERE batch=?").bind(batch).run();
    } else if (action==="remove" && valid(mask)) {
      await db.prepare("DELETE FROM scanner_masks_v1 WHERE mask=?").bind(mask).run();
    } else if (action==="edit" && valid(mask) && piece(c)) {
      await db.prepare("UPDATE scanner_masks_v1 SET c=? WHERE mask=?").bind(c,mask).run();
    } else if (action==="reset" && data.confirm===true) {
      await db.prepare("DELETE FROM scanner_masks_v1").run();
    } else return json({},400);
  }
  // SQLite bare columns follow the unique MAX(id) row for each mask.
  return json((await db.prepare("SELECT mask,c,batch,created,COUNT(*) AS n,MAX(id) AS latest FROM "+table+" GROUP BY mask ORDER BY latest DESC LIMIT 2000").all()).results);
}
