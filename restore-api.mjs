// The two authenticated restore modes use distinct approval tickets.
import {planAll,applyAll,insertBulkSeries} from './restore-all.mjs';
import {backup} from './backup.mjs';
import {planMissing,applyMissing} from './restore-missing.mjs';
import {readUpload} from './restore-input.mjs';

const {fullLimits}=globalThis.BakboBackup;
const encode=s=>new TextEncoder().encode(s);
const ttl=5*60*1000;

async function proof(secret,source,before,purpose,signature) {
  const key=await crypto.subtle.importKey('raw',encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
  const bytes=encode(purpose+':'+source.sha256+':'+before.sha256);
  if (signature===undefined)
    return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC',key,bytes))));
  return typeof signature==='string' && /^[A-Za-z0-9+/]{43}=$/.test(signature) &&
    crypto.subtle.verify('HMAC',key,Uint8Array.from(atob(signature),c=>c.charCodeAt(0)),bytes);
}

export async function restore(req,env,json) {
  const url=new URL(req.url);
  if (req.method!=='POST') return json({},405);
  if (req.headers.get('Origin')!==url.origin ||
      req.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json') return json({},403);
  const full=url.pathname==='/api/restore-all';
  const purpose=full?'restore-all-v1':'restore-missing-v1';
  const cap=full?fullLimits.bytes:32768;
  const length=Number(req.headers.get('Content-Length'));
  if (length>cap) return json({},413);
  const reader=req.body?.getReader();
  if (!reader) return json({},400);
  let text='',size=0;
  const decoder=new TextDecoder();
  while (true) {
    const {done,value}=await reader.read();
    if (done) break;
    size+=value.byteLength;
    if (size>cap) {await reader.cancel();return json({},413);}
    text+=decoder.decode(value,{stream:true});
  }
  if (url.pathname==='/api/restore-bulk')
    return bulk(text+decoder.decode(),url,env,json);
  let data,source,ids,part,readSnapshot;
  try {
    ({data,readSnapshot}=await readUpload(text+decoder.decode()));
    source=data.selection.body;
    if (full) {
      if (source.mode!=='all' || !source.counts.some(Boolean) ||
          source.counts.reduce((a,b)=>a+b,0)>fullLimits.rows) return json({},400);
    } else {
      const populated=['series','drafts','masks'].filter(p=>source.data[p].length);
      if (populated.length!==1) return json({},400);
      part=populated[0];
      ids=source.data[part].map(r=>r.id);
      if (source.mode!=='all' || !ids.length || ids.length>50 ||
          source.data.sequence!==(part==='drafts'?Math.max(...ids):0)) return json({},400);
    }
  } catch {return json({error:'선택한 문제의 형식과 내용을 확인하세요.'},400);}
  const applying=data.action==='apply';
  if (applying) {
    const age=Date.now()-Date.parse(data.date);
    if (!Number.isFinite(age) || age<0 || age>ttl || data.confirm!==(full?'전체 복구':true) ||
        !/^[0-9a-f]{64}$/.test(data.savedHash) || typeof data.ticket!=='string' ||
        !await proof(env.ADMIN_KEY,data.selection,{sha256:data.savedHash},purpose,data.ticket))
      return json({error:'복구 전 백업과 선택 내역을 다시 확인하세요.'},409);
  }
  if (full) {
    const counts=await backup(new Request(url.origin+'/api/backup?mode=counts'),env.DB,(v,status)=>status?null:v);
    if (!counts || ['series','drafts','masks'].reduce((n,k)=>n+(counts[k].total??0),0)>fullLimits.rows)
      return json({error:'전체 복구 크기 제한을 넘습니다. 선택 복구를 이용하세요.'},413);
  }
  const raw=await backup(new Request(url.origin+'/api/backup?mode=all'),env.DB,(v,status)=>status?null:v);
  if (!raw) return json({error:'현재 저장 구조를 확인하세요.'},409);
  const before=await readSnapshot(raw,applying?data.date:undefined);
  if (applying && before.sha256!==data.savedHash)
    return json({error:'저장된 자료가 변경됐습니다. 새로 비교하고 백업하세요.'},409);
  if (full) {
    const plan=await planAll(data.selection,before);
    if (plan.issues.length) return json({error:plan.issues.join(' ')},409);
    if (!applying) return json({before,plan,ticket:await proof(env.ADMIN_KEY,data.selection,before,purpose)});
    try {
      return json(await applyAll(env.DB,plan,data));
    } catch {
      return json({error:'전체 복구 완료를 확인할 수 없습니다. 자동 재시도하지 말고 현재 자료를 다시 비교하세요.'},409);
    }
  }
  const plan=await planMissing(data.selection,before,ids,part);
  if (plan.conflicts.length || plan.same.length)
    return json({error:'기존 번호, 주소 또는 학습 기록과 충돌합니다. 다시 비교하세요.'},409);
  if (!applying) return json({before,plan,ticket:await proof(env.ADMIN_KEY,data.selection,before,purpose)});
  if (plan.duplicates.length && data.acceptDuplicates!==true)
    return json({error:'중복 배치 확인이 필요합니다.'},409);
  try {
    const restored=await applyMissing(env.DB,plan,{confirm:true,acceptDuplicates:data.acceptDuplicates});
    return json({restored});
  } catch {
    return json({error:'복구 완료를 확인하지 못했습니다. 번호와 주소를 다시 비교하세요.'},409);
  }
}

// No server-side job table. A short-lived ticket covers the initial read and
// a separate signed manifest binds each approval to at most ten 50-row files.
async function bulk(text,url,env,json) {
  const hash=v=>typeof v==='string' && /^[0-9a-f]{64}$/.test(v);
  let d;
  try {d=JSON.parse(text);} catch {return json({},400);}
  if (!hash(d?.fileHash)) return json({},400);
  const fail=()=>json({error:'승인 정보가 만료되었거나 자료가 다릅니다. 다시 비교하세요.'},409);
  const sign=(purpose,value,signature)=>proof(env.ADMIN_KEY,{sha256:d.fileHash},{sha256:value},purpose,signature);
  if (d.action==='start') {
    const raw=await backup(new Request(url.origin+'/api/backup?mode=all'),env.DB,(v,status)=>status?null:v);
    if (!raw) return fail();
    const date=Date.now(), empty=raw.series.length===0;
    const snapshot=await globalThis.BakboBackup.digest(raw);
    const ticket=await sign('bulk-start-v1',JSON.stringify([date,empty,snapshot]));
    return json({raw,date,empty,snapshot,ticket});
  }
  const {date,empty,snapshot,ticket,savedHash,manifest}=d;
  if (!Number.isSafeInteger(date) || date>Date.now() || Date.now()-date>ttl ||
      typeof empty!=='boolean' || !hash(snapshot) || !hash(savedHash) || typeof ticket!=='string' ||
      d.confirm!=='누락 추가' || d.acceptDuplicates!==true) return fail();
  if (!Array.isArray(manifest) || !manifest.length || manifest.length>10 ||
      !manifest.every(hash) || new Set(manifest).size!==manifest.length) return json({},400);
  const scope=JSON.stringify([date,empty,snapshot,savedHash,manifest]);
  if (d.action==='approve') {
    if (!await sign('bulk-start-v1',JSON.stringify([date,empty,snapshot]),ticket)) return fail();
    return json({ticket:await sign('bulk-range-v1',scope)});
  }
  if (d.action!=='apply' || !Number.isInteger(d.index) || d.index<0 || d.index>=manifest.length ||
      !await sign('bulk-range-v1',scope,ticket)) return fail();
  let rows;
  try {
    const body=await globalThis.BakboBackup.inspect(d.selection);
    rows=body.data.series;
    if (body.mode!=='all' || d.selection.sha256!==manifest[d.index] ||
        body.data.sequence!==0 || body.data.drafts.length || body.data.masks.length ||
        !rows.length || rows.length>50) return json({},400);
  } catch {return json({},400);}
  try {
    const ids=await insertBulkSeries(env.DB,rows,empty && d.index===0);
    return json({ids});
  } catch {
    return json({error:'번호·랜덤주소 충돌 또는 저장 검증 오류입니다. 현재 자료를 다시 비교하세요.'},409);
  }
}
