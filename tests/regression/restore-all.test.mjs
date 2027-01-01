import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import worker from '../../worker.mjs';
import viewer from '../../public-worker.mjs';
import {planAll,applyAll} from '../../restore-all.mjs';
import {origin,code,local} from './local.mjs';
import {screen} from './screen.mjs';

const {pack,unpack,compareAll,prepareAll}=globalThis.BakboBackup;
const approved={confirm:'전체 복구',acceptReplacement:true,acceptDuplicates:true};
const blank=()=>({series:[],drafts:[],masks:[],sequence:0});
const row=id=>({id,code,revision:4,archived:1,bikjang:0,rating:3,moves:5,unit:'C',updated:'2026-12-25 12:13:14'});
const series=id=>({...row(id),archived:id%2===0?1:0,public_key:id.toString(16).padStart(32,'0')});
const mask=id=>({id,batch:randomUUID(),created:1700000000000,mask:String(id).padStart(257,'0'),c:'r'});
const book=()=>({series:[series(1),series(2)],drafts:[row(8)],masks:[mask(3),mask(5)],sequence:11});
const file=data=>pack(data,'all');

function setup(t) {
  const sql=new DatabaseSync(':memory:');
  t.after(()=>sql.close());
  const key=randomUUID();
  const db={
    prepare(query) {
      let args=[];
      return {bind(...a){args=a;return this;},first:()=>sql.prepare(query).get(...args),
        all:()=>({results:sql.prepare(query).all(...args)})};
    },
    batch(list) {
      sql.exec('BEGIN');
      try {
        const result=list.map(s=>s.all());
        sql.exec('COMMIT');
        return result;
      } catch(e){sql.exec('ROLLBACK');throw e;}
    }
  };
  const fetch=(path,opts={},service=worker)=>service.fetch(new Request(origin+path,{...opts,
    headers:{Origin:origin,Authorization:'BakboKey '+key,'Content-Type':'application/json',...opts.headers}}),
    {DB:db,ADMIN_KEY:key});
  const post=(data,headers={},service)=>fetch('/api/restore-all',{method:'POST',body:JSON.stringify(data),headers},service);
  const read=async()=>unpack(await (await fetch('/api/backup?mode=all')).json(),'all');
  const restore=async data=>applyAll(db,await planAll(await file(data),await file(await read())),approved);
  return {sql,db,key,fetch,post,read,restore};
}

test('전체 복구 · 빈 DB의 3개 테이블, 키·비공개·자동 번호, 수정·삭제와 기존 인덱스 보존',async t=>{
  const {sql,read,restore,fetch}=setup(t);
  const original=book();
  await restore(original);
  assert.deepEqual(await read(),original);
  for (const r of original.series) for (const path of [r.id,'key/'+r.public_key])
    assert.equal((await fetch('/api/position/'+path)).status,r.archived?404:200);
  sql.exec('CREATE INDEX keep_index ON bakbo_series_2026(archived); CREATE TABLE bakbo_links(id INTEGER); INSERT INTO bakbo_links VALUES (9)');
  const next=structuredClone(original);
  next.series[1].rating=5;
  next.drafts=[row(2)];
  next.sequence=2;
  next.masks=[mask(6)];
  await restore(next);
  assert.deepEqual(await read(),{...next,sequence:11});
  assert.equal(sql.prepare('SELECT id FROM bakbo_links').get().id,9);
  assert.ok(sql.prepare("SELECT name FROM sqlite_schema WHERE name='keep_index'").get());
  await assert.rejects(restore(next));
  const inserted=sql.prepare('INSERT INTO bakbo_drafts_v1(code,bikjang) VALUES(?,0) RETURNING id').get(code);
  assert.equal(inserted.id,12);
});

test('전체 복구 · 번호 삭제, 주소 교체, 공개 전환, 빈 파일, 개별 파일 거부',async t=>{
  const {restore,read}=setup(t), original=book();
  await restore(original);
  for (const field of ['archived','public_key','id']) {
    const bad=structuredClone(original);
    bad.series[0][field]=field==='archived'?1:field==='id'?4:null;
    await assert.rejects(restore(bad));
  }
  await assert.rejects(restore(blank()));
  await assert.rejects(planAll(await pack({...blank(),series:[series(1)]},'series'),await file(original)));
  assert.deepEqual(await read(),original);
});

test('전체 복구 · 미리보기 이후 동시 변경, 중간 실패 및 잘못된 최종 결과는 작업 단위 전체 취소',async t=>{
  const {sql,db,restore,read}=setup(t), initial=book();
  await restore(initial);
  const target=structuredClone(initial);
  target.series[0].revision++;
  target.drafts=[];
  target.masks=[mask(9)];
  const stale=await planAll(await file(target),await file(initial));
  sql.exec('UPDATE bakbo_drafts_v1 SET revision=20');
  const live=await read();
  await assert.rejects(applyAll(db,stale,approved));
  assert.deepEqual(await read(),live);
  for (const effect of ["SELECT RAISE(ABORT,'mock failure')","UPDATE bakbo_series_2026 SET rating=1"]) {
    sql.exec('CREATE TRIGGER mock AFTER INSERT ON scanner_masks_v1 BEGIN '+effect+'; END');
    await assert.rejects(restore(target));
    assert.deepEqual(await read(),live);
    sql.exec('DROP TRIGGER mock');
  }
});

test('전체 복구 · 100/1000/10000건 예상량과 제한 초과, 자동 분할 쓰기 없음',async t=>{
  const {restore,read}=setup(t);
  for (const n of [100,1000,10000]) {
    const data={...blank(),series:Array.from({length:n},(_,i)=>series(i+1))};
    const report=compareAll(data,blank());
    assert.equal(report.writes,n*4);
    if (n===10000) {
      assert.ok(report.issues.length);
      await assert.rejects(restore(data));
      assert.deepEqual(await read(),blank());
    } else {
      const db=setup(t);
      await db.restore(data);
      assert.deepEqual(await db.read(),data);
    }
  }
});

test('전체 복구 API · 관리자 전용, 전용 서명과 파일 재검사, 사용자 확인, 변경 후 재사용 거부',async t=>{
  const {read,key,fetch,post}=setup(t), data=book();
  const selection=await file(data), request={action:'prepare',selection};
  assert.equal((await post(request,{Authorization:''})).status,401);
  assert.equal((await post(request,{Origin:'https://other.invalid'})).status,403);
  assert.equal((await post(request,{},viewer)).status,404);
  assert.equal((await post({...request,padding:'a'.repeat(524288)})).status,413);
  const {before,ticket}=await (await post(request)).json();
  const apply={...approved,action:'apply',selection,date:before.body.date,savedHash:before.sha256,ticket};
  for(const patch of [{ticket:''},{confirm:true},{acceptDuplicates:false},{savedHash:'0'.repeat(64)}])
    assert.equal((await post({...apply,...patch})).status,409);
  let contents,corrupt=true;
  const env={fetch,showDirectoryPicker:async()=>({getFileHandle:async(name,opts)=>{
    if(!opts) throw new DOMException('없음','NotFoundError');
    return {createWritable:async()=>({write:b=>{contents=b;},close(){}}),getFile:async()=>corrupt?new Blob(['{}']):contents};
  }})};
  await assert.rejects(prepareAll(selection,()=>key,env));
  corrupt=false;
  const ready=await prepareAll(selection,()=>key,env);
  await assert.rejects(ready.commit('복구',true,true));
  assert.deepEqual(await read(),blank());
  await ready.commit('전체 복구',true,true);
  assert.deepEqual(await read(),data);
  await assert.rejects(ready.commit('전체 복구',true,true));
  assert.equal((await post(apply)).status,409);
});

test('삭제·변경 추가 확인을 거부하면 내용 유지, 사전 백업으로 다시 복원 가능',async t=>{
  const {read,restore,sql,db}=setup(t), original=book();
  await restore(original);
  const names=sql.prepare("SELECT name FROM sqlite_schema WHERE type='index'").all().map(r=>r.name);
  for (const name of ['bakbo_duplicates_v1','bakbo_private_ids','bakbo_series_2026_public_key'])
    assert.ok(names.includes(name));
  const saved=await file(await read());
  const next=structuredClone(original);
  next.masks=[];
  next.drafts=[];
  next.series[0].rating=1;
  const plan=await planAll(await file(next),saved);
  await assert.rejects(applyAll(db,plan,{...approved,acceptReplacement:false}));
  assert.deepEqual(await read(),original);
  await restore(next);
  assert.deepEqual(await read(),next);
  await applyAll(db,await planAll(saved,await file(await read())),approved);
  assert.deepEqual(await read(),original);
});

async function admin(t) {
  const fixture=setup(t), initial=book();
  await fixture.restore(initial);
  const db=local(t), {w,get}=await screen(t,db,'','admin');
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  Object.defineProperty(w.crypto,'subtle',{value:crypto.subtle});
  Object.assign(w,{TextEncoder,Blob,structuredClone});
  const calls=[];
  w.fetch=(path,opts)=>{
    if (path.startsWith('/api/manage')) return db.request(path);
    calls.push(opts.body?JSON.parse(opts.body).action:path);
    return fixture.fetch(path,opts);
  };
  let saved;
  w.showDirectoryPicker=async()=>({getFileHandle:async(name,options)=>{
    if (!options) throw new w.DOMException('없음','NotFoundError');
    return {createWritable:async()=>({write:b=>{saved=b;},close(){}}),getFile:async()=>saved};
  }});
  get('keyField').value=fixture.key;
  await get('loginPane').onsubmit({preventDefault(){},currentTarget:get('loginPane')});
  await get('openBackup').onclick();
  const dialog=get('backupDialog'), input=dialog.querySelector('input[type=file]');
  const tabs=dialog.querySelectorAll('.backupTabs button');
  await tabs[2].onclick();
  async function load(backup) {
    const payload=JSON.stringify(backup);
    Object.defineProperty(input,'files',{configurable:true,value:[{name:'save.json',size:payload.length,text:()=>payload}]});
    await input.onchange();
  }
  const toggle=async()=>{
    get('fullRestore').querySelector('summary').click();
    await new Promise(resolve=>w.setTimeout(resolve,10));
  };
  function enter(text) {
    get('fullPhrase').value=text;
    get('fullPhrase').dispatchEvent(new w.Event('input'));
  }
  return {w,get,initial,fixture,load,calls,toggle,enter,tabs,saved:()=>saved};
}

test('전체 복구 A안 · 기본 접힘, 비교표 조회 재사용, 사전 저장, 확인 문구와 취소, 최종 복원',async t=>{
  const {w,get,initial,fixture,load,calls,toggle,enter,saved}=await admin(t);
  const target=structuredClone(initial);
  target.series[0].rating=5;
  target.drafts=[];
  target.masks.push(mask(7));
  await load(await file(target));
  assert.equal(get('fullRestore').open,false);
  assert.equal(get('fullRestore').hidden,false);
  const count=calls.length;
  await toggle();
  assert.equal(calls.length,count);
  assert.equal(get('fullRestore').querySelectorAll('tbody tr').length,3);
  assert.match(get('fullChanges').textContent,/임시저장 삭제 · 008/);
  assert.equal(get('fullApply').disabled,true);
  await get('fullSave').onclick();
  assert.equal(calls.at(-1),'prepare');
  assert.deepEqual(JSON.parse(await saved().text()).body.data,initial);
  enter('전체복구');
  assert.equal(get('fullApply').disabled,true);
  enter('전체 복구');
  assert.equal(get('fullApply').disabled,false);
  let prompts=0;
  w.confirm=()=>++prompts===1;
  await get('fullApply').onclick();
  assert.equal(prompts,2);
  assert.equal(get('fullApply').disabled,true);
  assert.deepEqual(await fixture.read(),initial);
  enter('전체 복구');
  w.confirm=()=>true;
  await get('fullApply').onclick();
  assert.equal(calls.at(-1),'apply');
  assert.deepEqual(await fixture.read(),target);
  assert.equal(get('fullRestore').hidden,true);
  assert.match(get('backupDialog').querySelector('output').textContent,/전체 복구 및 검증 완료/);
});

test('전체 복구 A안 · 개별 파일 제외, 보호 항목과 선택 중인 자료 차단, 접기·탭 이동 시 승인 해제',async t=>{
  const {get,initial,fixture,load,calls,toggle,enter,tabs}=await admin(t);
  await load(await pack({...blank(),series:[series(4)]},'series'));
  assert.equal(get('fullRestore').hidden,true);
  const bad=structuredClone(initial);
  bad.series.pop();
  await load(await file(bad));
  await toggle();
  assert.equal(get('fullSave').disabled,true);
  assert.match(get('fullWarning').textContent,/공개 상태/);
  const next=structuredClone(initial);
  next.drafts.push(row(10));
  await load(await file(next));
  const box=get('restoreList').querySelector('input');
  box.click();
  await toggle();
  assert.equal(get('fullSave').disabled,true);
  box.click();
  assert.equal(get('fullSave').disabled,false);
  await get('fullSave').onclick();
  enter('전체 복구');
  await toggle();
  await toggle();
  assert.ok(get('fullApproval').hidden);
  assert.ok(get('fullApply').disabled);
  await tabs[1].onclick();
  assert.ok(get('fullRestore').hidden);
  assert.ok(!calls.includes('apply'));
  assert.deepEqual(await fixture.read(),initial);
});

test('전체 복구 A안 · 비교 후 같은 번호의 값만 바뀌어도 진행 금지',async t=>{
  const {get,initial,fixture,load,calls,toggle}=await admin(t);
  const target=structuredClone(initial);
  target.series[0].rating=5;
  await load(await file(target));
  await toggle();
  fixture.sql.exec('UPDATE bakbo_series_2026 SET rating=2 WHERE id=1');
  await get('fullSave').onclick();
  assert.match(get('fullWarning').textContent,/비교 후 서버 자료/);
  assert.ok(get('fullApply').disabled);
  assert.ok(!calls.includes('apply'));
});
