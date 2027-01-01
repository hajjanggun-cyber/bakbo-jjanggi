// Full recovery uses one atomic batch, including the before/after assertions.
// SQL names below are fixed by the application. No SQL is read from a backup file.
import {tables,fields} from './backup.mjs';
import {draftSchema,maskSchema,duplicateIndexKey} from './optional-schema.mjs';
import {forPlan} from './restore-input.mjs';

const {compareAll,fullLimits}=globalThis.BakboBackup;
const parts=Object.keys(tables);
const plans=new WeakMap();
const seriesSchema=`CREATE TABLE IF NOT EXISTS bakbo_series_2026 (
  id INTEGER PRIMARY KEY, code TEXT NOT NULL, rating INTEGER CHECK(rating BETWEEN 1 AND 5),
  bikjang INTEGER NOT NULL DEFAULT 1, revision INTEGER NOT NULL DEFAULT 1,
  archived INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  moves INTEGER CHECK(moves BETWEEN 1 AND 999), unit TEXT, public_key TEXT)`;

export async function planAll(source,before) {
  const [target,current]=await Promise.all([source,before].map(forPlan));
  if (target.mode!=='all' || current.mode!=='all') throw Error('전체 백업 파일이 필요합니다.');
  const report=compareAll(target.data,current.data);
  const plan=structuredClone(report);
  plans.set(plan,{report,target:target.data,current:current.data});
  return plan;
}

function values(columns) {
  return columns.map(k=>"json_extract(value,'$."+k+"')").join(',');
}

// A false condition must fail the SQL statement, even if an UPDATE would affect zero rows.
// json() rejects the non-JSON conflict marker, forcing the whole D1 batch to abort.
function guard(db,condition,...args) {
  return db.prepare("SELECT json(CASE WHEN ("+condition+") THEN 'true' ELSE 'restore_conflict' END) AS verified").bind(...args);
}
const sequenceSql="COALESCE((SELECT seq FROM sqlite_sequence WHERE name='bakbo_drafts_v1'),0)";
function verify(db,data,seq) {
  const checks=[guard(db,sequenceSql+'=?',seq)];
  for (const p of parts) {
    const columns=fields[p].split(' '), table=tables[p];
    // Equal counts + every expected unique row present implies exact equality.
    checks.push(guard(db,`(SELECT count(*) FROM ${table})=? AND NOT EXISTS (
      SELECT ${values(columns)} FROM json_each(?) EXCEPT SELECT ${columns.join(',')} FROM ${table})`,
      data[p].length,JSON.stringify(data[p])));
  }
  return checks;
}

function initialSchema(db,empty,seriesOnly=false) {
  const queries=[seriesSchema,...(seriesOnly?[]:[draftSchema,maskSchema]),
    'CREATE UNIQUE INDEX IF NOT EXISTS bakbo_series_2026_public_key ON bakbo_series_2026(public_key)'
  ].map(sql=>db.prepare(sql));
  // For an empty installation restore the scanner and private-list indexes before inserts.
  // On a populated DB preserve current indexes and leave lazy creation to the normal routes.
  if (empty) queries.push(
    db.prepare('CREATE INDEX IF NOT EXISTS bakbo_private_ids ON bakbo_series_2026(archived) WHERE archived=1'),
    db.prepare(`CREATE INDEX IF NOT EXISTS bakbo_duplicates_v1 ON bakbo_series_2026(${duplicateIndexKey})`)
  );
  return queries;
}

export async function applyAll(db,plan,approval) {
  const state=plans.get(plan);
  if (!state || approval?.confirm!=='전체 복구') throw Error('전체 복구 확인이 필요합니다.');
  plans.delete(plan);
  const {report,target,current}=state;
  const changed=report.changes.series.changed;
  const ids=approval.reviewedIds===undefined?[]:approval.reviewedIds;
  if (!Array.isArray(ids) || ids.length!==changed.length || changed.some((id,i)=>ids[i]!==id))
    throw Error('변경된 정식 문제를 각각 승인하세요.');
  // The signed source and pre-restore snapshot bind the exact rows. Recompute
  // each removal count from that pair instead of trusting the browser's plan.
  for(const kind of ['drafts','masks']) {
    const count=report.changes[kind].removed.length;
    if ((approval.deletions?.[kind]??0)!==count)
      throw Error('임시저장과 학습 기록의 삭제를 각각 확인하세요.');
  }
  if (report.issues.length || report.writes>fullLimits.writes ||
      (report.duplicates.length && approval.acceptDuplicates!==true) ||
      (parts.some(p=>report.changes[p].removed.length || report.changes[p].changed.length) &&
       approval.acceptReplacement!==true)) throw Error('복구 범위와 변경·삭제 승인을 확인하세요.');

  const queries=initialSchema(db,!current.series.length);
  queries.push(...verify(db,current,current.sequence));
  for (const p of parts) {
    const {added,changed,removed}=report.changes[p], table=tables[p];
    const columns=fields[p].split(' ');
    // Official rows are never deleted, even temporarily. Retain their link and visibility.
    const remove=p==='series'?[]:removed.concat(changed);
    if (remove.length) queries.push(db.prepare(
      'DELETE FROM '+table+' WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(remove)));
    const write=new Set([...added,...changed]);
    const rows=target[p].filter(row=>write.has(row.id));
    const update=p==='series'?' ON CONFLICT(id) DO UPDATE SET '+columns
      .filter(k=>!['id','public_key','archived'].includes(k)).map(k=>k+'=excluded.'+k).join(','):'';
    for (let i=0;i<rows.length;i+=100) {
      queries.push(db.prepare(`INSERT OR ABORT INTO ${table} (${columns.join(',')})
        SELECT ${values(columns)} FROM json_each(?) WHERE 1${update}`).bind(JSON.stringify(rows.slice(i,i+100))));
    }
  }
  // Do not rewind a counter past a previously issued draft number.
  if (report.sequence>target.drafts.reduce((n,row)=>Math.max(n,row.id),current.sequence)) {
    queries.push(db.prepare("INSERT INTO sqlite_sequence(name,seq) SELECT 'bakbo_drafts_v1',? WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name='bakbo_drafts_v1')").bind(report.sequence));
    queries.push(db.prepare("UPDATE sqlite_sequence SET seq=? WHERE name='bakbo_drafts_v1' AND seq<?").bind(report.sequence,report.sequence));
  }
  queries.push(...verify(db,target,report.sequence));
  await db.batch(queries);
  return {counts:parts.map(p=>target[p].length),sequence:report.sequence};
}

// Each approved chunk is independent. Abort on a reused number/key or on any
// discrepancy after insertion. Only look up the submitted primary keys.
export async function insertBulkSeries(db,rows,empty) {
  if (!Array.isArray(rows) || !rows.length || rows.length>50) throw Error('복구 묶음 크기 오류');
  const queries=empty?initialSchema(db,true,true):[];
  const columns=fields.series.split(' '), names=columns.join(',');
  const input=JSON.stringify(rows);
  queries.push(guard(db,`(SELECT count(*) FROM pragma_table_info('bakbo_series_2026') WHERE pk>0)=1
    AND EXISTS (SELECT 1 FROM pragma_table_info('bakbo_series_2026') WHERE name='id' AND pk=1)
    AND EXISTS (
    SELECT 1 FROM pragma_index_list('bakbo_series_2026') AS i
    WHERE i."unique"=1 AND i.partial=0
    AND (SELECT count(*) FROM pragma_index_info(i.name))=1
    AND EXISTS (SELECT 1 FROM pragma_index_info(i.name) WHERE name='public_key')
  )`));
  queries.push(db.prepare(`INSERT OR ABORT INTO bakbo_series_2026 (${names})
    SELECT ${values(columns)} FROM json_each(?)`).bind(input));
  queries.push(guard(db,`NOT EXISTS (
    SELECT ${values(columns)} FROM json_each(?)
    EXCEPT SELECT ${names} FROM bakbo_series_2026
    WHERE id IN (SELECT value FROM json_each(?))
  )`,input,JSON.stringify(rows.map(r=>r.id))));
  await db.batch(queries);
  return rows.map(r=>r.id);
}
