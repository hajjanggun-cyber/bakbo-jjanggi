import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {planMissing,applyMissing} from '../../restore-missing.mjs';
import worker from '../../worker.mjs';
import {code,origin} from './local.mjs';

const file=series=>globalThis.BakboBackup.pack({series,drafts:[],masks:[],sequence:0},'all');
const row=(id,changes={})=>({id,code,rating:3,bikjang:0,moves:5,unit:'C',archived:0,
  public_key:randomUUID().replaceAll('-',''),revision:4,updated:'2026-12-25 12:13:14',...changes});
const approve={confirm:true,acceptDuplicates:true};
async function isolated(t) {
  const sql=new DatabaseSync(':memory:');
  t.after(()=>sql.close());
  const db={
    prepare(query) {
      const stmt=sql.prepare(query);
      let args=[];
      return {bind(...a){args=a;return this;},first:()=>stmt.get(...args),
        run:()=>stmt.run(...args),all:()=>({results:stmt.all(...args)})};
    },
    batch(stmts) {
      sql.exec('BEGIN');
      try {const result=stmts.map(s=>s.all());sql.exec('COMMIT');return result;}
      catch(err){sql.exec('ROLLBACK');throw err;}
    }
  };
  const key=randomUUID();
  const init=await worker.fetch(new Request(origin+'/api/manage?series=2026',{
    method:'POST',headers:{Authorization:'BakboKey '+key,Origin:origin,'Content-Type':'application/json'},
    body:JSON.stringify({code,id:null,expectedId:1,randomLink:true})
  }),{DB:db,ADMIN_KEY:key});
  assert.equal(init.status,201);
  const read=()=>sql.prepare('SELECT * FROM bakbo_series_2026 ORDER BY id').all().map(r=>({...r}));
  const view=path=>worker.fetch(new Request(origin+'/api/position/'+path),{DB:db});
  return {db,sql,read,view};
}
test('누락 정식 문제만 원래 필드와 공개 상태로 복원, 같은 파일 재적용은 무변경',async t=>{
  const {db,read,view}=await isolated(t);
  const orig=read()[0], a=row(3), b=row(7,{archived:1}), c=row(10,{public_key:null});
  const input=await file([orig,a,b,c]);
  const plan=await planMissing(input,await file(read()),[1,3,7]);
  assert.deepEqual(plan.same,[1]);
  assert.deepEqual(plan.missing,[3,7]);
  assert.equal(plan.hidden,1);
  await assert.rejects(applyMissing(db,plan,{confirm:true}));
  assert.deepEqual(read(),[orig]);
  assert.deepEqual(await applyMissing(db,plan,approve),[3,7]);
  assert.deepEqual(read(),[orig,a,b]);
  for(const r of [a,b]) for(const url of [r.id,'key/'+r.public_key]) {
    const response=await view(url);
    assert.equal(response.status,r.archived?404:200);
    if (!r.archived) assert.deepEqual(await response.json(),{code,rating:3,bikjang:0});
  }
  await assert.rejects(applyMissing(db,plan,approve));
  const again=await planMissing(input,await file(read()),[1,3,7]);
  assert.deepEqual(await applyMissing(db,again,approve),[]);
  assert.deepEqual(read(),[orig,a,b]);
});
test('기존 번호와 주소 충돌, 손상, 미승인, 과다 선택은 쓰기 차단',async t=>{
  const {db,read}=await isolated(t);
  const orig=read(), before=await file(orig);
  const input=await file([row(1),row(2,{public_key:orig[0].public_key}),row(3)]);
  const plan=await planMissing(input,before,[1,2,3]);
  assert.deepEqual(plan.conflicts,[1,2]);
  await assert.rejects(applyMissing(db,plan,approve));
  await assert.rejects(applyMissing(db,await planMissing(input,before,[3]),{}));
  await assert.rejects(planMissing(input,before,Array.from({length:51},(_,i)=>i+1)));
  input.body.data.series[2].archived=1;
  await assert.rejects(planMissing(input,before,[3]));
  assert.deepEqual(read(),orig);
});
test('미리보기 후 다른 창에서 동일 번호 또는 키를 저장하면 묶음 전체 취소',async t=>{
  for (const field of ['id','public_key']) {
    const {db,read}=await isolated(t);
    const before=await file(read()), a=row(2), b=row(3);
    const plan=await planMissing(await file([a,b]),before,[2,3]);
    const other=row(4,{[field]:b[field]});
    await applyMissing(db,await planMissing(await file([other]),before,[other.id]),approve);
    const previous=read();
    await assert.rejects(applyMissing(db,plan,approve),/UNIQUE/);
    assert.deepEqual(read(),previous);
  }
});
