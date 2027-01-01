import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {planMissing,applyMissing} from '../../restore-missing.mjs';
import worker from '../../worker.mjs';
import {code,origin,local} from './local.mjs';
import {screen} from './screen.mjs';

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
  return {db,sql,read,view,key};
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

function api({db,key}) {
  return async (data,overrides={},method='POST')=>{
    const headers={Origin:origin,Authorization:'BakboKey '+key,'Content-Type':'application/json',...overrides};
    const req=new Request(origin+'/api/restore-missing',{method,headers,body:method==='POST'?JSON.stringify(data):undefined});
    return worker.fetch(req,{DB:db,ADMIN_KEY:key});
  };
}
test('관리자 복구 API · 인증, 출처, 파일 검사와 확인을 거친 선택만 허용',async t=>{
  const fixture=await isolated(t), request=api(fixture), orig=fixture.read();
  const a=row(3), b=row(5,{archived:1}), selection=await file([a,b]);
  const data={action:'prepare',selection};
  assert.equal((await request(data,{Authorization:''})).status,401);
  assert.equal((await request(data,{Origin:'https://other.invalid'})).status,403);
  assert.equal((await request(data,{'Content-Type':'text/plain'})).status,403);
  assert.equal((await request(data,{},'GET')).status,405);
  assert.equal((await request({...data,excess:'x'.repeat(32769)})).status,413);
  assert.equal((await request({...data,selection:{...selection,sha256:'0'.repeat(64)}})).status,400);
  const prepared=await request(data);
  assert.equal(prepared.status,200);
  const {before,ticket,plan}=await prepared.json();
  assert.deepEqual(plan.missing,[3,5]);
  assert.deepEqual((await globalThis.BakboBackup.inspect(before)).data.series,orig);
  const apply={action:'apply',selection,ticket,confirm:true,acceptDuplicates:true,date:before.body.date,savedHash:before.sha256};
  for(const changed of [{ticket:null},{savedHash:'0'.repeat(64)},{date:'2000-01-01'},{confirm:false},
    {selection:await file([row(6)])},{acceptDuplicates:false}])
    assert.equal((await request({...apply,...changed})).status,409);
  assert.deepEqual(fixture.read(),orig);
  const response=await request(apply);
  assert.equal(response.status,200);
  assert.deepEqual((await response.json()).restored,[3,5]);
  assert.equal((await request(apply)).status,409);
  assert.deepEqual(fixture.read(),[...orig,a,b]);
});
test('사전 백업 후 다른 자료가 바뀌면 전체 재확인 요구',async t=>{
  const fixture=await isolated(t), request=api(fixture), selection=await file([row(4)]);
  const {before,ticket}=await (await request({action:'prepare',selection})).json();
  fixture.sql.exec('UPDATE bakbo_series_2026 SET revision=revision+1');
  const r=await request({action:'apply',selection,ticket,confirm:true,acceptDuplicates:true,
    date:before.body.date,savedHash:before.sha256});
  assert.equal(r.status,409);
  assert.equal(fixture.read().length,1);
});

test('저장한 사전 백업의 재검증 실패와 사용자 취소 시 복구 요청 금지',async t=>{
  const fixture=await isolated(t),request=api(fixture),before=fixture.read();
  const input=await file([row(2),row(3,{archived:1})]);
  let blob,corrupt=true;
  const actions=[];
  const env={
    showDirectoryPicker:async()=>({getFileHandle:async(name,opts)=>{
      assert.match(name,/^박보장기_복구전_/);
      if(!opts) throw new DOMException('없음','NotFoundError');
      return {createWritable:async()=>({write:b=>{blob=b;},close(){}}),
        getFile:async()=>corrupt?new Blob(['{}']):blob};
    }}),
    async fetch(path,opts){
      assert.equal(path,'/api/restore-missing');
      const data=JSON.parse(opts.body);
      actions.push(data.action);
      return request(data,opts.headers);
    }
  };
  const prepare=()=>globalThis.BakboBackup.prepareRecovery(input,[3],()=>fixture.key,env);
  await assert.rejects(prepare());
  assert.deepEqual(actions,['prepare']);
  corrupt=false;
  const prepared=await prepare();
  assert.deepEqual((await globalThis.BakboBackup.inspect(JSON.parse(await blob.text()))).data.series,before);
  await assert.rejects(prepared.commit(false));
  await assert.rejects(prepared.commit(true,false));
  assert.deepEqual(actions,['prepare','prepare']);
  assert.deepEqual(fixture.read(),before);
  assert.deepEqual(await prepared.commit(true,true),[3]);
  await assert.rejects(prepared.commit(true,true));
  assert.deepEqual(actions,['prepare','prepare','apply']);
  assert.deepEqual(fixture.read(),[...before,input.body.data.series[1]]);
});


async function restoreUI(t) {
  const db=local(t), fixture=await isolated(t);
  const {w,get}=await screen(t,db,'','admin');
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;this.onclose();};
  Object.defineProperty(w.crypto,'subtle',{value:crypto.subtle});
  w.TextEncoder=TextEncoder;
  w.Blob=Blob;
  const actions=[];
  w.fetch=(path,opts)=>{
    if (!path.startsWith('/api/backup') && !path.startsWith('/api/restore-missing')) return db.request(path);
    if (opts.body) actions.push(JSON.parse(opts.body).action);
    return worker.fetch(new Request(origin+path,{...opts,headers:{...opts.headers,Origin:origin}}),
      {DB:fixture.db,ADMIN_KEY:fixture.key});
  };
  let blob;
  w.showDirectoryPicker=async()=>({getFileHandle:async(name,opts)=>{
    if(!opts) throw new w.DOMException('없음','NotFoundError');
    return {createWritable:async()=>({write:b=>{blob=b;},close(){}}),getFile:async()=>blob};
  }});
  get('keyField').value=fixture.key;
  await get('loginPane').onsubmit({preventDefault(){},currentTarget:get('loginPane')});
  await get('openBackup').onclick();
  const dialog=get('backupDialog'),input=dialog.querySelector('input[type=file]');
  const tabs=dialog.querySelectorAll('.backupTabs button');
  await tabs[2].onclick();
  async function load(rows) {
    const payload=JSON.stringify(Array.isArray(rows)?await file(rows):rows);
    Object.defineProperty(input,'files',{configurable:true,value:[{name:'mock.json',size:payload.length,text:()=>payload}]});
    await input.onchange();
  }
  return {w,get,fixture,actions,load,tabs,dialog,action:get('restoreAction'),
    boxes:()=>[...get('restoreList').querySelectorAll('input')]};
}
test('복구 A안 · 번호 및 키 충돌 제외, 선택 변경 시 재백업, 확인 취소와 비공개 복구',async t=>{
  const {w,get,fixture,actions,load,dialog,action,boxes}=await restoreUI(t);
  const old=fixture.read()[0],hidden=row(35,{archived:1}), other=row(12);
  await load([row(1),row(14,{public_key:old.public_key}),hidden,other]);
  assert.deepEqual(boxes().map(b=>b.value),['12','35']);
  assert.match(get('restoreList').textContent,/제035문중수비공개/);
  assert.equal(action.disabled,true);
  boxes()[0].click();
  assert.equal(action.disabled,false);
  await action.onclick();
  assert.deepEqual(actions,['prepare']);
  assert.match(get('restoreNote').textContent,/백업 저장 및 검사 완료/);
  boxes()[0].click();
  boxes()[1].click();
  assert.match(action.textContent,/전체 백업 저장/);
  await action.onclick();
  assert.match(get('restoreNote').textContent,/비공개 1개/);
  w.confirm=()=>false;
  await action.onclick();
  assert.deepEqual(actions,['prepare','prepare']);
  assert.deepEqual(fixture.read(),[old]);
  let confirms=0;
  w.confirm=()=>{confirms++;return true;};
  await action.onclick();
  assert.equal(confirms,2);
  assert.deepEqual(actions,['prepare','prepare','apply']);
  assert.deepEqual(fixture.read(),[old,hidden]);
  assert.equal((await fixture.view('key/'+hidden.public_key)).status,404);
  assert.equal(get('restorePanel').hidden,true);
  assert.match(dialog.querySelector('output').textContent,/복구 완료/);
});
test('복구 A안 · 50개 상한과 페이지 선택 유지, 탭 이동과 닫기 후 선택값 제거',async t=>{
  const {get,load,boxes,tabs,action,dialog,actions}=await restoreUI(t);
  const rows=Array.from({length:51},(_,i)=>row(i+2));
  await load(rows);
  assert.equal(boxes().length,50);
  for (const box of boxes()) box.click();
  get('restoreNext').click();
  assert.equal(boxes().length,1);
  assert.equal(boxes()[0].disabled,true);
  get('restorePrev').click();
  assert.ok(boxes().every(b=>b.checked));
  boxes()[0].click();
  get('restoreNext').click();
  boxes()[0].click();
  assert.match(action.textContent,/50개/);
  await tabs[1].onclick();
  assert.equal(boxes().length,0);
  await tabs[2].onclick();
  await load(rows);
  dialog.close();
  assert.equal(boxes().length,0);
  assert.equal(action.disabled,true);
  assert.deepEqual(actions,[]);
});
test('복구 A안 · 폴더 지원이 없거나 저장 취소 시 쓰기 금지, 손상 파일 재선택 시 이전 목록 폐기',async t=>{
  const {w,action,load,boxes,dialog,actions}=await restoreUI(t);
  w.showDirectoryPicker=undefined;
  await load([row(2)]);
  boxes()[0].click();
  assert.equal(action.disabled,true);
  w.showDirectoryPicker=async()=>{throw new w.DOMException('취소','AbortError');};
  await load([row(2)]);
  boxes()[0].click();
  await action.onclick();
  assert.match(dialog.querySelector('output').textContent,/취소/);
  const input=dialog.querySelector('input[type=file]');
  Object.defineProperty(input,'files',{value:[{name:'invalid.json',size:2,text:()=>'{}'}]});
  await input.onchange();
  assert.equal(boxes().length,0);
  assert.equal(action.disabled,true);
  assert.deepEqual(actions,[]);
});

const draft=id=>{
  const {public_key,...data}=row(id,{archived:1});
  return data;
};
const mask=(id,batch,shape=id,c='r')=>({id,batch,c,mask:shape.toString(16).padStart(257,'0'),created:1700000000000});
const archive=(drafts=[],masks=[],series=[],mode='all')=>
  globalThis.BakboBackup.pack({series,drafts,masks,sequence:Math.max(0,...drafts.map(r=>r.id))},mode);
function manage(fixture,path,body) {
  return worker.fetch(new Request(origin+'/api/'+path,{
    method:body?'POST':'GET',headers:{Origin:origin,Authorization:'BakboKey '+fixture.key,'Content-Type':'application/json'},
    body:JSON.stringify(body)
  }),{DB:fixture.db,ADMIN_KEY:fixture.key});
}
const records=(fixture,table)=>fixture.sql.prepare('SELECT * FROM '+table+' ORDER BY id').all().map(r=>({...r}));
test('임시 선택 복구 · 정식 동일 번호 유지, 임시 전용 파일과 다음 자동 번호 및 비공개 확인',async t=>{
  const {fixture,w,load,boxes,action,dialog}=await restoreUI(t);
  w.confirm=()=>true;
  const original=fixture.read(), book=await archive([draft(1),draft(9)],[],[row(9)]);
  await load(book);
  assert.deepEqual(boxes().map(b=>b.value),['9','drafts-1','drafts-9']);
  boxes()[1].click();
  assert.equal(boxes()[0].disabled,true);
  await action.onclick();
  assert.equal(fixture.sql.prepare("SELECT name FROM sqlite_schema WHERE name='bakbo_drafts_v1'").get(),undefined);
  await action.onclick();
  assert.match(dialog.querySelector('output').textContent,/복구 완료 · 임시저장/);
  await load(await archive([draft(9)],[],[],'drafts'));
  boxes()[0].click();
  await action.onclick();
  await action.onclick();
  assert.deepEqual(records(fixture,'bakbo_drafts_v1'),[draft(1),draft(9)]);
  assert.deepEqual(fixture.read(),original);
  assert.equal((await fixture.view(9)).status,404);
  const next=await manage(fixture,'drafts?series=2026',{id:null,code});
  assert.equal((await next.json()).id,10);
  await load(book);
  assert.deepEqual(boxes().map(b=>b.value),['9']);
});
test('학습 묶음 선택 복구 · 동일 마스크 횟수, 저장 시각, 원래 순서, 마지막 묶음 취소',async t=>{
  const {fixture,w,load,boxes,action,dialog}=await restoreUI(t);
  w.confirm=()=>true;
  const a=randomUUID(),b=randomUUID(),rows=[mask(3,a),mask(4,a),mask(6,b,3)];
  const book=await archive([],rows);
  await load(book);
  assert.equal(boxes().length,2);
  for (const box of boxes()) box.click();
  await action.onclick();
  assert.match(dialog.querySelector('#restoreNote').textContent,/누락 3건/);
  await action.onclick();
  assert.deepEqual(records(fixture,'scanner_masks_v1'),rows);
  const latest=await (await manage(fixture,'scanner-masks')).json();
  assert.deepEqual([latest[0].batch,latest[0].n],[b,2]);
  await load(book);
  assert.equal(boxes().length,0);
  await manage(fixture,'scanner-masks',{action:'undo',batch:b});
  assert.deepEqual(records(fixture,'scanner_masks_v1'),rows.slice(0,2));
  await load(book);
  assert.equal(boxes().length,1);
});
test('학습 일부만 누락되면 누락분만 복원, 정답·묶음·번호 충돌은 덮어쓰기 금지',async t=>{
  const {fixture,w,load,boxes,action}=await restoreUI(t);
  w.confirm=()=>true;
  const batch=randomUUID(), a=mask(5,batch), b=mask(6,batch);
  await load(await archive([],[a]));
  boxes()[0].click();
  await action.onclick();
  await action.onclick();
  const blocked=[mask(9,randomUUID(),5,'p'),mask(7,batch,5),mask(5,randomUUID(),10)];
  for(const r of blocked) {
    const selection=await archive([],[r]);
    await load(selection);
    assert.equal(boxes().length,0);
    assert.equal((await api(fixture)({action:'prepare',selection})).status,409);
  }
  await load(await archive([],[a,b]));
  boxes()[0].click();
  await action.onclick();
  await action.onclick();
  assert.deepEqual(records(fixture,'scanner_masks_v1'),[a,b]);
});
test('학습 기록 50건 상한은 묶음을 자르지 않으며 자료 혼합 요청은 차단',async t=>{
  const {fixture,load,boxes,action}=await restoreUI(t);
  const a=randomUUID(),b=randomUUID(),rows=Array.from({length:51},(_,i)=>mask(i+1,i<32?a:b));
  await load(await archive([],rows));
  boxes()[1].click();
  assert.ok(boxes()[0].disabled);
  assert.match(action.textContent,/32건/);
  for(const selection of [await archive([],rows),await archive([draft(1)],[rows[0]])])
    assert.equal((await api(fixture)({action:'prepare',selection})).status,400);
});
