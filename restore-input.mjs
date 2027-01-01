// Only privately parsed JSON can enter this set. Never trust a client flag or
// reuse a snapshot across requests. Weak membership retains no backup data.
import './public/position.js';
import './public/backup.js';

const {inspect,restoreReader}=globalThis.BakboBackup;
const verified=new WeakSet();

function seal(file) {
  const {body}=file;
  // Validated rows contain only primitives. Freeze each level of the envelope.
  for (const rows of [body.data.series,body.data.drafts,body.data.masks]) {
    for (const row of rows) Object.freeze(row);
    Object.freeze(rows);
  }
  Object.freeze(body.data);
  Object.freeze(body.counts);
  Object.freeze(body);
  Object.freeze(file);
  verified.add(file);
  return file;
}

export async function readUpload(text) {
  const request=JSON.parse(text);
  if (!['prepare','apply'].includes(request.action)) throw Error('복구 요청을 확인하세요.');
  const reader=restoreReader();
  await reader.inspectUpload(request.selection);
  seal(request.selection);
  return {
    data:request,
    readSnapshot:async(raw,date)=>seal(await reader.snapshot(raw,date))
  };
}

export async function forPlan(file) {
  // Standalone callers still get full inspection of an isolated copy.
  return verified.has(file) ? file.body : inspect(structuredClone(file));
}
