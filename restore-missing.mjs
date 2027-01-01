// Only the manager restore handler may submit an approved plan to a transactional adapter.
import './public/position.js';
import './public/backup.js';

const {inspect, boardKey}=globalThis.BakboBackup;
const columns=['id','code','rating','bikjang','moves','unit','archived','public_key','revision','updated'];
const table='bakbo_series_2026';
const plans=new WeakMap();

export async function planMissing(source, before, ids) {
  // Never retain a caller-owned object across asynchronous verification.
  const [file,snapshot]=await Promise.all([source,before].map(f=>inspect(structuredClone(f))));
  if (file.mode==='drafts' || snapshot.mode!=='all') throw Error('정식 문제와 복구 전 전체 백업이 필요합니다.');
  if (!Array.isArray(ids) || !ids.length || ids.length>50 || new Set(ids).size!==ids.length)
    throw Error('정식 문제를 한 번에 1~50개 선택하세요.');
  const byId=new Map(file.data.series.map(r=>[r.id,r]));
  const existing=new Map(snapshot.data.series.map(r=>[r.id,r]));
  const keys=new Set(), boards=new Set();
  for (const row of existing.values()) {
    if (row.public_key) keys.add(row.public_key);
    boards.add(boardKey(row.code));
  }
  const missing=[], same=[], conflicts=[], duplicates=[];
  for (const id of ids) {
    const row=byId.get(id);
    if (!row) throw Error('파일에 없는 문제번호입니다.');
    const original=existing.get(id);
    if (original) {
      (columns.every(k=>original[k]===row[k]) ? same : conflicts).push(id);
      continue;
    }
    if (row.public_key && keys.has(row.public_key)) {
      conflicts.push(id);
      continue;
    }
    const key=boardKey(row.code);
    if (boards.has(key)) duplicates.push(id);
    boards.add(key);
    missing.push(row);
  }
  const plan=Object.freeze({
    missing:Object.freeze(missing.map(r=>r.id)),same:Object.freeze(same),
    conflicts:Object.freeze(conflicts),duplicates:Object.freeze(duplicates),
    hidden:missing.filter(r=>r.archived).length
  });
  plans.set(plan,missing);
  return plan;
}

// The adapter must support transactional D1 batch semantics. A concurrent insert
// fails the primary key or unique key and aborts the entire selection.
export async function applyMissing(db,plan,approval) {
  const rows=plans.get(plan);
  if (!rows || approval?.confirm!==true || plan.conflicts.length ||
      (plan.duplicates.length && approval.acceptDuplicates!==true))
    throw Error('선택 내용과 중복·충돌을 다시 확인하세요.');
  plans.delete(plan);
  if (!rows.length) return [];
  const index=await db.prepare(`SELECT 1 AS ok FROM pragma_index_list('${table}') AS i
    WHERE i."unique"=1 AND i.partial=0
    AND (SELECT count(*) FROM pragma_index_info(i.name))=1
    AND EXISTS (SELECT 1 FROM pragma_index_info(i.name) WHERE name='public_key')`).first();
  if (!index) throw Error('랜덤주소 고유 인덱스가 필요합니다.');
  const sql='INSERT OR ABORT INTO '+table+' ('+columns.join(',')+') VALUES ('+columns.map(()=>'?').join(',')+') RETURNING id';
  const result=await db.batch(rows.map(row=>db.prepare(sql).bind(...columns.map(k=>row[k]))));
  if (result.length!==rows.length || rows.some((r,i)=>result[i].results?.[0]?.id!==r.id))
    throw Error('복구 결과를 확인할 수 없습니다. 다시 비교하세요.');
  return rows.map(r=>r.id);
}
