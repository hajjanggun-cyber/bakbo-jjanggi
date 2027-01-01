// Manager-only two-step restore. Never replace an existing record.
import {backup} from './backup.mjs';
import {planMissing,applyMissing} from './restore-missing.mjs';

const {inspect,unpack,pack}=globalThis.BakboBackup;
const encode=s=>new TextEncoder().encode(s);
const ttl=5*60*1000;

async function proof(secret,source,before,signature) {
  const key=await crypto.subtle.importKey('raw',encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
  const bytes=encode('restore-missing-v1:'+source.sha256+':'+before.sha256);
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
  const length=Number(req.headers.get('Content-Length'));
  if (length>32768) return json({},413);
  const reader=req.body?.getReader();
  if (!reader) return json({},400);
  let text='',size=0;
  const decoder=new TextDecoder();
  while (true) {
    const {done,value}=await reader.read();
    if (done) break;
    size+=value.byteLength;
    if (size>32768) {await reader.cancel();return json({},413);}
    text+=decoder.decode(value,{stream:true});
  }
  let data,source,ids;
  try {
    data=JSON.parse(text+decoder.decode());
    if (!['prepare','apply'].includes(data.action)) return json({},400);
    source=await inspect(data.selection);
    ids=source.data.series.map(r=>r.id);
    if (source.mode!=='all' || !ids.length || ids.length>50 || source.data.drafts.length ||
        source.data.masks.length || source.data.sequence!==0) return json({},400);
  } catch {return json({error:'선택한 문제의 형식과 내용을 확인하세요.'},400);}
  const applying=data.action==='apply';
  if (applying) {
    const age=Date.now()-Date.parse(data.date);
    if (!Number.isFinite(age) || age<0 || age>ttl || data.confirm!==true ||
        !/^[0-9a-f]{64}$/.test(data.savedHash) || typeof data.ticket!=='string' ||
        !await proof(env.ADMIN_KEY,data.selection,{sha256:data.savedHash},data.ticket))
      return json({error:'복구 전 백업과 선택 내역을 다시 확인하세요.'},409);
  }
  const raw=await backup(new Request(url.origin+'/api/backup?mode=all'),env.DB,(v,status)=>status?null:v);
  if (!raw) return json({error:'현재 저장 구조를 확인하세요.'},409);
  const current=unpack(raw,'all');
  const before=await pack(current,'all',applying?data.date:undefined);
  if (applying && before.sha256!==data.savedHash)
    return json({error:'저장된 자료가 변경됐습니다. 새로 비교하고 백업하세요.'},409);
  const plan=await planMissing(data.selection,before,ids);
  if (plan.conflicts.length || plan.same.length)
    return json({error:'이미 사용 중인 문제번호 또는 주소가 있습니다. 다시 비교하세요.'},409);
  if (!applying) return json({before,plan,ticket:await proof(env.ADMIN_KEY,data.selection,before)});
  if (plan.duplicates.length && data.acceptDuplicates!==true)
    return json({error:'중복 배치 확인이 필요합니다.'},409);
  try {
    const restored=await applyMissing(env.DB,plan,{confirm:true,acceptDuplicates:data.acceptDuplicates});
    return json({restored});
  } catch {
    return json({error:'복구 완료를 확인하지 못했습니다. 번호와 주소를 다시 비교하세요.'},409);
  }
}
