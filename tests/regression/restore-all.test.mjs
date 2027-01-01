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
      return {bind(...a){args=a;return this;},first:()=>sql.prepare(query).get(...args),run:()=>sql.prepare(query).run(...args),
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
  const restore=async (data,deletions={})=>{
    const plan=await planAll(await file(data),await file(await read()));
    return applyAll(db,plan,{...approved,deletions,reviewedIds:plan.changes.series.changed});
  };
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
  await restore(next,{drafts:1,masks:2});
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
  await assert.rejects(applyAll(db,stale,{...approved,reviewedIds:[1],deletions:{drafts:1,masks:2}}));
  assert.deepEqual(await read(),live);
  for (const effect of ["SELECT RAISE(ABORT,'mock failure')","UPDATE bakbo_series_2026 SET rating=1"]) {
    sql.exec('CREATE TRIGGER mock AFTER INSERT ON scanner_masks_v1 BEGIN '+effect+'; END');
    await assert.rejects(restore(target,{drafts:1,masks:2}));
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
  await assert.rejects(applyAll(db,plan,{...approved,reviewedIds:[1],deletions:{drafts:1,masks:2},acceptReplacement:false}));
  assert.deepEqual(await read(),original);
  await restore(next,{drafts:1,masks:2});
  assert.deepEqual(await read(),next);
  await applyAll(db,await planAll(saved,await file(await read())),{...approved,reviewedIds:[1]});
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
  assert.equal(get('fullRestore').querySelectorAll('.fullTable tbody tr').length,3);
  assert.match(get('fullChanges').textContent,/임시저장 삭제 · 008/);
  assert.equal(get('fullApply').disabled,true);
  assert.ok(get('fullSave').disabled);
  assert.match(get('overwriteDiff').textContent,/난이도.*중수.*초고수/);
  assert.equal(get('overwriteDiff').querySelectorAll('canvas').length,0);
  get('overwriteCheck').click();
  assert.ok(get('fullSave').disabled);
  assert.equal(get('delete-masks'),null);
  get('delete-drafts').click();
  assert.equal(get('fullSave').disabled,false);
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
  get('overwriteCheck').click();
  fixture.sql.exec('UPDATE bakbo_series_2026 SET rating=2 WHERE id=1');
  await get('fullSave').onclick();
  assert.match(get('fullWarning').textContent,/비교 후 서버 자료/);
  assert.ok(get('fullApply').disabled);
  assert.ok(!calls.includes('apply'));
});

test('정식 문제 보호 B안 · 서버는 변경된 번호의 개별 승인만 허용하며 전체 승인만으로 대체 불가',async t=>{
  const {post,restore,read}=setup(t), original=book();
  await restore(original);
  const target=structuredClone(original);
  target.series[0].code=code.replace('17C','16C');
  target.series[1].revision++;
  const selection=await file(target);
  const {before,ticket}=await (await post({action:'prepare',selection})).json();
  const request={...approved,action:'apply',selection,date:before.body.date,savedHash:before.sha256,ticket};
  for(const reviewedIds of [undefined,[],[1],[1,1],[1,3],['1',2],[1,2,3],null]) {
    assert.equal((await post({...request,reviewedIds})).status,409);
    assert.deepEqual(await read(),original);
  }
  assert.equal((await post({...request,reviewedIds:[1,2]})).status,200);
  assert.deepEqual(await read(),target);
});

test('정식 문제 보호 B안 · 원본 판과 복구 판, 기물 강조, 설정 비교, 개별 승인과 취소',async t=>{
  const {w,get,initial,fixture,load,calls,toggle,enter}=await admin(t);
  const marks=[];
  Object.defineProperty(w.HTMLImageElement.prototype,'naturalWidth',{get:()=>1274,configurable:true});
  w.HTMLCanvasElement.prototype.getContext=function(){
    const canvas=this;
    return new Proxy({arc(x,y){marks.push([canvas,x,y]);}},{get:(obj,key)=>obj[key]??(()=>{})});
  };
  const next=structuredClone(initial);
  Object.assign(next.series[0],{code:code.replace('17C','16C'),moves:7,bikjang:1,unit:'h'});
  Object.assign(next.series[1],{code:code.replace('HH','CC'),unit:'R',revision:6});
  await load(await file(next));
  const count=calls.length;
  await toggle();
  const check=get('overwriteCheck'), diff=get('overwriteDiff');
  const canvases=diff.querySelectorAll('canvas');
  assert.equal(canvases.length,2);
  assert.deepEqual(marks.map(([c,x,y])=>[[...canvases].indexOf(c),x,y]),
      [[0,1042,232],[0,1177,232],[1,1042,232],[1,1177,232]]);
  assert.match(diff.textContent,/2행 8열빈칸한 포.*2행 9열한 포빈칸.*빅장없음있음.*외통 수5수7수.*첫 기물 힌트한 포한 마/);
  check.click();
  assert.ok(get('fullSave').disabled);
  await get('fullSave').onclick();
  get('overwriteNext').click();
  assert.match(get('overwriteTitle').textContent,/002.*비공개/);
  assert.match(diff.textContent,/선수한초.*승리 진영한초.*수정 버전46/);
  assert.ok(!check.checked);
  check.click();
  get('overwritePrev').click();
  assert.ok(check.checked);
  assert.equal(calls.length,count);
  assert.ok(!get('fullSave').disabled);
  await get('fullSave').onclick();
  enter('전체 복구');
  assert.ok(!get('fullApply').disabled);
  check.click();
  assert.ok(get('fullApply').disabled && get('fullSave').disabled && get('fullApproval').hidden);
  assert.equal(get('fullPhrase').value,'');
  await toggle();
  await toggle();
  assert.match(get('overwriteCount').textContent,/0 \/ 2/);
  assert.deepEqual(await fixture.read(),initial);
});

test('정식 문제 보호 B안 · 장기판 이미지가 없으면 승인 및 사전 백업 차단',async t=>{
  const {get,initial,load,toggle,calls}=await admin(t);
  initial.series[0].code=code.replace('17C','16C');
  await load(await file(initial));
  await toggle();
  assert.match(get('overwriteDiff').textContent,/표시할 수 없습니다/);
  assert.ok(get('overwriteCheck').disabled && get('fullSave').disabled);
  assert.ok(!calls.includes('prepare'));
});

test('복구 충돌 · 같은 revision과 시각에서도 이전 창의 정식 수정·공개 전환·주소 발급 및 임시 수정·삭제 차단',async t=>{
  const {restore,read,fetch}=setup(t),old=book();
  old.series[0].public_key=null;
  await restore(old);
  const target=structuredClone(old);
  target.series[0].rating=5;
  target.drafts[0].moves=7;
  await restore(target);
  const write=(path,base,patch={})=>fetch('/api/'+path+'?series=2026'+(patch.link?'&link=1':''),{
    method:'POST',body:JSON.stringify({id:base.id,revision:base.revision,code:base.code,base,...patch})
  });
  for(const [path,base,patch] of [
    ['manage',old.series[0],{rating:1}],['manage',old.series[0],{archived:true}],
    ['manage',old.series[0],{link:true}],['drafts',old.drafts[0],{rating:1}],
    ['drafts',old.drafts[0],{action:'delete'}],['manage',target.series[0],{base:undefined}],
    ['drafts',target.drafts[0],{action:'delete',base:null}]
  ]) {
    assert.equal((await write(path,base,patch)).status,409);
    assert.deepEqual(await read(),target);
  }
  const fresh=await read();
  assert.equal((await write('manage',fresh.series[0],{rating:2})).status,200);
  assert.equal((await write('drafts',fresh.drafts[0],{rating:2})).status,200);
  const final=await read();
  assert.equal(final.series[0].revision,5);
  assert.equal(final.drafts[0].revision,5);
});

test('복구 충돌 · 과거 버전으로 돌아갔다가 일반 수정으로 예전 번호가 다시 생겨도 덮어쓰기 거부',async t=>{
  const {restore,read,fetch}=setup(t), original=book();
  await restore(original);
  const older=structuredClone(original);
  older.series[0].revision=3;
  await restore(older);
  assert.deepEqual(await read(),older);
  const save=(base,rating)=>fetch('/api/manage?series=2026',{method:'POST',
    body:JSON.stringify({id:base.id,revision:base.revision,code:base.code,base,rating})});
  assert.equal((await save(older.series[0],5)).status,200);
  const live=await read();
  assert.equal(live.series[0].revision,original.series[0].revision);
  assert.equal((await save(original.series[0],1)).status,409);
  assert.deepEqual(await read(),live);
});

test('삭제 경고 B안 · 전체 승인만으로 임시·학습 삭제 불가, 종류별 수량 및 원본 확인',async t=>{
  const {post,restore,read}=setup(t),original=book();
  await restore(original);
  const target={...original,drafts:[],masks:[]},selection=await file(target);
  const {before,ticket}=await (await post({action:'prepare',selection})).json();
  const request={...approved,action:'apply',selection,date:before.body.date,savedHash:before.sha256,ticket};
  for(const deletions of [undefined,{}, {drafts:1},{masks:2},{drafts:1,masks:true},{drafts:2,masks:1},{drafts:1,masks:1}]) {
    assert.equal((await post({...request,deletions})).status,409);
    assert.deepEqual(await read(),original);
  }
  assert.equal((await post({...request,deletions:{drafts:1,masks:2}})).status,200);
  assert.deepEqual(await read(),target);
});

test('삭제 경고 B안 · 두 종류 각각 승인, 사전 저장 뒤 취소, 재승인 및 최종 적용',async t=>{
  const {w,get,initial,fixture,load,toggle,calls,enter}=await admin(t);
  const next={...initial,drafts:[],masks:[]};
  await load(await file(next));
  const count=calls.length;
  await toggle();
  assert.match(get('deleteNotice').textContent,/3건.*\n.*임시저장 1문제 모두 삭제\n.*학습 기록 2건 모두 삭제/);
  assert.match(get('deleteGroups').textContent,/임시 008번 · 중수 · 한 선수.*학습 묶음 #3.*한 차 1건.*기록 003/);
  get('delete-masks').click();
  assert.ok(get('fullSave').disabled);
  await get('fullSave').onclick();
  assert.equal(calls.length,count);
  get('delete-drafts').click();
  assert.equal(get('fullSave').disabled,false);
  await get('fullSave').onclick();
  enter('전체 복구');
  assert.ok(!get('fullApply').disabled);
  get('delete-masks').click();
  assert.ok(get('fullApply').disabled && get('fullApproval').hidden);
  assert.equal(get('fullPhrase').value,'');
  get('delete-masks').click();
  assert.ok(get('fullApply').disabled);
  await get('fullSave').onclick();
  enter('전체 복구');
  w.confirm=()=>true;
  await get('fullApply').onclick();
  assert.deepEqual(await fixture.read(),next);
});

test('삭제 경고 B안 · 일부 학습 삭제, 비교표 접기·파일 교체 초기화, 삭제 없는 선택 복구 이동',async t=>{
  const {get,initial,fixture,load,toggle,calls}=await admin(t);
  const next={...initial,masks:initial.masks.slice(1),drafts:[...initial.drafts,row(9)]};
  await load(await file(next));
  await toggle();
  assert.equal(get('delete-drafts'),null);
  assert.doesNotMatch(get('deleteNotice').textContent,/모두 삭제/);
  assert.match(get('deleteGroups').textContent,/기록 003/);
  assert.doesNotMatch(get('deleteGroups').textContent,/기록 005/);
  get('delete-masks').click();
  await toggle();await toggle();
  assert.ok(!get('delete-masks').checked && get('fullSave').disabled);
  get('delete-masks').click();
  get('keepExisting').click();
  assert.ok(!get('fullRestore').open && !get('restorePanel').hidden);
  assert.match(get('restoreNote').textContent,/기존 자료는 유지/);
  await toggle();
  assert.ok(!get('delete-masks').checked);
  get('delete-masks').click();
  await load(await file({...initial,drafts:[]}));
  await toggle();
  assert.ok(!get('delete-drafts').checked && get('fullSave').disabled);
  assert.match(get('keepExisting').textContent,/취소/);
  get('keepExisting').click();
  assert.ok(!calls.includes('prepare') && !calls.includes('apply'));
  assert.deepEqual(await fixture.read(),initial);
  await load(await file({...initial,drafts:[...initial.drafts,row(9)]}));
  await toggle();
  assert.ok(get('deleteReview').hidden && !get('fullSave').disabled);
});

test('삭제 경고 B안 · 학습 묶음에서 실제로 사라지는 기록만 집계하고 비교 후 변경을 차단',async t=>{
  const {get,initial,fixture,load,toggle,calls}=await admin(t);
  const [first,last]=initial.masks;
  last.batch=first.batch;
  fixture.sql.prepare('UPDATE scanner_masks_v1 SET batch=? WHERE id=?').run(first.batch,last.id);
  const target={...initial,masks:[last]};
  await load(await file(target));
  await toggle();
  assert.match(get('deleteGroups').textContent,/학습 묶음 #3 · 2건 중 1건 삭제.*한 차 1건.*기록 003/);
  assert.doesNotMatch(get('deleteGroups').textContent,/005/);
  get('delete-masks').click();
  fixture.sql.exec('UPDATE scanner_masks_v1 SET created=created+1');
  const live=await fixture.read();
  await get('fullSave').onclick();
  assert.match(get('fullWarning').textContent,/비교 후 서버 자료/);
  assert.ok(!calls.includes('apply') && get('fullApply').disabled);
  assert.deepEqual(await fixture.read(),live);
});

test('복구 CPU · 요청 안에서만 배치 검사를 재사용하고 다음 요청에서는 다시 검증',async t=>{
  const {restore,post,read}=setup(t), original=book();
  await restore(original);
  const target=structuredClone(original);
  target.series[0].rating=4;
  const selection=await file(target);
  const validation=t.mock.method(globalThis.BakboPosition,'validation');
  const digest=t.mock.method(crypto.subtle,'digest');
  const prepared=await post({action:'prepare',selection});
  assert.equal(prepared.status,200);
  const {before,ticket}=await prepared.json();
  const files=()=>digest.mock.calls.filter(c=>c.arguments[1].byteLength>256).length;
  // A single common board code appears in both files, across drafts and series.
  assert.equal(validation.mock.callCount(),1);
  assert.equal(files(),2);
  const applied=await post({...approved,action:'apply',selection,reviewedIds:[1],
    date:before.body.date,savedHash:before.sha256,ticket});
  assert.equal(applied.status,200);
  assert.equal(validation.mock.callCount(),2);
  assert.equal(files(),4);
  assert.deepEqual(await read(),target);
});

test('복구 CPU · 고정된 검증 결과만 재사용, 복사본 변조와 같은 배치의 잘못된 설정 거부',async()=>{
  const {readUpload,forPlan}=await import('../../restore-input.mjs');
  const original=book();
  const selection=await file(original);
  const {data,readSnapshot}=await readUpload(JSON.stringify({action:'prepare',selection}));
  const raw={sequence:original.sequence};
  for(const part of ['series','drafts','masks']) raw[part]=[JSON.stringify(original[part])];
  const snapshot=await readSnapshot(raw,selection.body.date);
  assert.deepEqual(snapshot,await pack(unpack(raw,'all'),'all',selection.body.date));
  for(const f of [snapshot,data.selection]) {
    assert.throws(()=>{f.body.data.series[0].rating=5;},TypeError);
    assert.throws(()=>{f.body.counts[0]=99;},TypeError);
    assert.throws(()=>{f.body.data.masks.pop();},TypeError);
    const forged=structuredClone(f);
    forged.body.data.series[0].rating=5;
    await assert.rejects(forPlan(forged));
  }
  for(const patch of [{unit:'R'},{rating:8},{extra:1},{public_key:original.series[1].public_key}]) {
    const bad=structuredClone(original.series);
    Object.assign(bad[0],patch);
    await assert.rejects(readSnapshot({...raw,series:[JSON.stringify(bad)]}));
  }
  const extended={...series(1),code:'HH0'+code.slice(2)};
  const other=await readUpload(JSON.stringify({action:'prepare',selection:await file({...blank(),series:[extended]})}));
  await assert.rejects(other.readSnapshot({...raw,series:[JSON.stringify([{...extended,bikjang:1}])]}));
});

const large=n=>({...blank(),series:Array.from({length:n},(_,i)=>series(i+1))});
async function bulkScreen(t,n=505) {
  const a=await admin(t), {w,load,get,initial}=a;
  const target={...initial,series:large(n+2).series};
  await load(await file(target));
  w.confirm=()=>true;
  const start=async()=>get('bulkGo').onclick();
  const approve=async()=>{
    assert.ok(get('bulkGo').disabled);
    get('bulkCheck').click();
    assert.ok(!get('bulkGo').disabled);
    await start();
  };
  return {...a,target,start,approve};
}

test('대량 복구 B안 · 500개마다 재승인, 최대 50개씩 저장, 원본·주소·비공개 보존',async t=>{
  const {calls,get,start,approve,initial,target,fixture,saved}=await bulkScreen(t);
  assert.ok(!get('bulkRestore').hidden);
  await start();
  assert.deepEqual(JSON.parse(await saved().text()).body.data,initial);
  assert.equal(calls.filter(x=>x==='apply').length,0);
  assert.match(get('bulkLabel').textContent,/500문제/);
  await approve();
  assert.equal(calls.filter(x=>x==='apply').length,10);
  assert.equal(calls.filter(x=>x==='start').length,1);
  assert.equal(get('bulkDone').textContent,'500');
  assert.equal(get('bulkLeft').textContent,'5');
  assert.ok(get('bulkGo').disabled && !get('bulkCheck').checked);
  assert.equal((await fixture.read()).series.length,502);
  await approve();
  assert.deepEqual(await fixture.read(),target);
  assert.equal(calls.filter(x=>x==='apply').length,11);
  assert.match(get('bulkNote').textContent,/확인 완료/);
  for(const id of [505,506]) for(const path of [id,'key/'+target.series[id-1].public_key])
    assert.equal((await fixture.fetch('/api/position/'+path)).status,id%2?200:404);
});

for(const event of ['stop','lost','collision']) test('대량 복구 B안 · 중단 및 서버 재비교 '+event,async t=>{
  const {w,get,start,approve,target,fixture,calls}=await bulkScreen(t,103);
  await start();
  const fetch=w.fetch;
  let hits=0;
  w.fetch=async(path,opts)=>{
    if(opts?.body && JSON.parse(opts.body).action==='apply' && ++hits===1) {
      if(event==='stop') get('bulkStop').click();
      if(event==='collision') {
        const other=series(777);
        other.public_key=series(52).public_key;
        await fixture.restore({...book(),series:[series(1),series(2),other]});
      }
      const result=await fetch(path,opts);
      if(event==='lost') throw new TypeError('lost');
      return result;
    }
    return fetch(path,opts);
  };
  await approve();
  assert.equal(calls.filter(x=>x==='apply').length,1);
  assert.equal((await fixture.read()).series.length,event==='collision'?3:52);
  await start();
  if(event==='collision') {
    assert.match(get('bulkNote').textContent,/랜덤주소/);
    assert.ok(get('bulkGo').disabled);
    return;
  }
  assert.equal(get('bulkDone').textContent,'50');
  assert.equal(get('bulkLeft').textContent,'53');
  assert.match(get('bulkSummary').textContent,/053/);
  await approve();
  assert.equal(calls.filter(x=>x==='apply').length,3);
  assert.deepEqual(await fixture.read(),target);
});

test('대량 복구 API · 인증, 만료, 묶음 바꿔치기, 재전송, 초과 요청 거부',async t=>{
  const {fetch,read,sql}=setup(t);
  const send=(body,headers={},service)=>fetch('/api/restore-bulk',{method:'POST',body:JSON.stringify(body),headers},service);
  const fileHash=(await file(large(1000))).sha256;
  const start={action:'start',fileHash};
  assert.equal((await send(start,{Authorization:''})).status,401);
  assert.equal((await send(start,{Origin:'https://other.invalid'})).status,403);
  assert.equal((await send(start,{},viewer)).status,404);
  assert.equal((await send({...start,pad:'x'.repeat(33000)})).status,413);
  const {raw,...session}=await (await send(start)).json();
  const savedHash=(await file(unpack(raw,'all'))).sha256;
  const selection=await file(large(50));
  const approve={...session,action:'approve',fileHash,savedHash,confirm:'누락 추가',acceptDuplicates:true,manifest:[selection.sha256]};
  for(const patch of [{date:0},{ticket:'bad'},{confirm:false},{acceptDuplicates:false},{fileHash:'a'.repeat(64)}])
    assert.equal((await send({...approve,...patch})).status,409);
  assert.equal((await send({...approve,manifest:Array(11).fill(selection.sha256)})).status,400);
  const authorized=await (await send(approve)).json();
  const apply={...approve,action:'apply',index:0,selection,ticket:authorized.ticket};
  for(const patch of [{index:1},{savedHash:'b'.repeat(64)},{ticket:session.ticket},{manifest:['a'.repeat(64)]},{selection:await file(large(49))}])
    assert.ok(!(await send({...apply,...patch})).ok);
  for(const bad of [large(51),book(),blank()]) {
    const wrong=await file(bad), manifest=[wrong.sha256];
    const {ticket}=await (await send({...approve,manifest})).json();
    assert.equal((await send({...apply,ticket,selection:wrong,manifest})).status,400);
  }
  assert.deepEqual(await read(),blank());
  assert.equal((await send(apply)).status,200);
  assert.equal((await send(apply)).status,409);
  assert.deepEqual(await read(),large(50));
  assert.equal(sql.prepare('SELECT count(*) n FROM bakbo_series_2026').get().n,50);
});

test('대량 복구 B안 · 사전 파일 손상 시 승인 차단, 기존 번호 내용 충돌 거부',async t=>{
  const {w,get,fixture,initial,start,calls}=await bulkScreen(t,70);
  const picker=w.showDirectoryPicker;
  w.showDirectoryPicker=async()=>({getFileHandle:async(name,options)=>{
    if(!options) throw new w.DOMException('없음','NotFoundError');
    return {createWritable:async()=>({write(){},close(){}}),getFile:async()=>new Blob(['{}'])};
  }});
  await start();
  assert.ok(get('bulkAgree').hidden);
  assert.deepEqual(await fixture.read(),initial);
  w.showDirectoryPicker=picker;
  fixture.sql.exec('UPDATE bakbo_series_2026 SET rating=1 WHERE id=1');
  const before=await fixture.read();
  await start();
  assert.match(get('bulkNote').textContent,/001문.*다릅니다/);
  assert.ok(get('bulkGo').disabled && !calls.includes('approve') && !calls.includes('apply'));
  assert.deepEqual(await fixture.read(),before);
});

test('대량 복구 B안 · 저장 직후 필드 불일치로 실패하면 해당 묶음만 원상복구',async t=>{
  const {get,fixture,start,approve,calls,initial}=await bulkScreen(t,120);
  await start();
  fixture.sql.exec('CREATE TRIGGER skew AFTER INSERT ON bakbo_series_2026 WHEN NEW.id=102 BEGIN UPDATE bakbo_series_2026 SET archived=0 WHERE id=102; END');
  await approve();
  assert.equal(calls.filter(x=>x==='apply').length,2);
  assert.equal(get('bulkDone').textContent,'50');
  assert.deepEqual(await fixture.read(),{...initial,series:large(52).series});
  assert.match(get('bulkNote').textContent,/자동 재시도하지 않/);
});
