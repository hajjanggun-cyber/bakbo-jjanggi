// Read-only. Optional tables may not have been created on a new installation.
export const tables = {
  series: 'bakbo_series_2026',
  drafts: 'bakbo_drafts_v1',
  masks: 'scanner_masks_v1',
};
export const fields = {
  series: 'id code rating bikjang moves unit archived public_key revision updated',
  drafts: 'id code rating bikjang moves unit archived revision updated',
  masks: 'id batch mask c created',
};
const schema = "SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('bakbo_series_2026','bakbo_drafts_v1','scanner_masks_v1','sqlite_sequence') ORDER BY name";

export async function backup(req, db, json) {
  if (req.method !== 'GET') return json({},405);
  const params = new URL(req.url).searchParams;
  const mode = params.get('mode'), raw = params.get('id');
  if (!['counts','all','series','drafts'].includes(mode) ||
      (['series','drafts'].includes(mode) ? !/^[1-9][0-9]*$/.test(raw) || !Number.isSafeInteger(+raw) : raw !== null))
    return json({},400);

  const names = (await db.prepare(schema).all()).results.map(r=>r.name);
  const sql = [db.prepare(schema)];
  const parts = [];
  for (const [part,table] of Object.entries(tables)) {
    if (!names.includes(table) || ![part,'all','counts'].includes(mode)) continue;
    parts.push(part);
    if (mode === 'counts') {
      sql.push(db.prepare('SELECT count(*) AS total'+(part==='series'?', count(*) FILTER (WHERE archived=1) AS hidden':'')+' FROM '+table));
      continue;
    }
    const columns = (await db.prepare('PRAGMA table_info('+table+')').all()).results.map(r=>r.name);
    const allowed = fields[part].split(' ');
    if (columns.some(c=>!allowed.includes(c))) return json({error:'새 저장 항목을 확인해야 합니다.'},409);
    const pairs = allowed.map(c=>{
      if (columns.includes(c)) return "'"+c+"',"+c;
      if (part==='series' && ['rating','unit','moves','public_key','bikjang'].includes(c))
        return "'"+c+"',"+(c==='bikjang'?'1':'NULL');
      throw Error('schema');
    });
    // Bound the size of each JSON cell. One batch keeps all groups at one point in time.
    const query = 'SELECT json_group_array(json_object('+pairs.join(',')+')) AS chunk FROM '+
      '(SELECT * FROM '+table+(raw?' WHERE id=?':'')+' ORDER BY id) GROUP BY CAST(id/500 AS INTEGER) ORDER BY MIN(id)';
    sql.push(raw ? db.prepare(query).bind(+raw) : db.prepare(query));
  }
  const sequence = mode==='all' && names.includes('sqlite_sequence');
  if (sequence) sql.push(db.prepare("SELECT seq FROM sqlite_sequence WHERE name='bakbo_drafts_v1'"));
  const results = await db.batch(sql);
  if (names.join() !== results[0].results.map(r=>r.name).join()) return json({error:'저장 구조가 바뀌었습니다. 다시 시도하세요.'},409);
  const out = {series:[],drafts:[],masks:[],sequence:sequence ? results.at(-1).results[0]?.seq ?? 0 : 0};
  parts.forEach((part,i)=>{
    const rows = results[i+1].results;
    out[part] = mode==='counts' ? rows[0] : rows.map(r=>r.chunk);
  });
  if (raw && !out[mode].length) return json({},404);
  return json(out);
}
