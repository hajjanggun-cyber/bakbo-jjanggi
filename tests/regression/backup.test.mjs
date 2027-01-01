import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import worker from '../../worker.mjs';
import viewer from '../../public-worker.mjs';
import '../../public/backup.js';
import {origin,code,local} from './local.mjs';
import {screen} from './screen.mjs';

const {pack,inspect,preview,unpack}=globalThis.BakboBackup;
function setup(t) {
  const sql=new DatabaseSync(':memory:');
  t.after(()=>sql.close());
  const key=randomUUID();
  const env={ADMIN_KEY:key,DB:{
    prepare(q){
      const stmt=sql.prepare(q);
      let args=[];
      return {bind(...a){args=a;return this;},first:()=>stmt.get(...args),
        all:()=>({results:stmt.all(...args)}),run:()=>stmt.run(...args)};
    },batch:qs=>qs.map(q=>q.all())
  }};
  const fetch=(path,data,auth=true,service=worker)=>service.fetch(new Request(origin+'/api/'+path,{
    headers:{Origin:origin,'Content-Type':'application/json',...(auth?{Authorization:'BakboKey '+key}:{})},
    method:data?'POST':'GET',body:JSON.stringify(data)
  }),env);
  return {fetch,sql,key};
}
test('백업은 관리자 읽기 전용, 빈 DB에서 테이블 생성 금지',async t=>{
  const {fetch,sql}=setup(t);
  assert.equal((await fetch('backup?mode=all',undefined,false)).status,401);
  assert.equal((await fetch('backup?mode=all',undefined,true,viewer)).status,404);
  assert.equal((await fetch('backup?mode=all',{})).status,405);
  assert.equal((await fetch('backup?mode=series&id=0')).status,400);
  assert.equal((await fetch('backup?mode=series&id=1')).status,404);
  const r=await fetch('backup?mode=all');
  assert.equal(r.headers.get('cache-control'),'no-store');
  assert.deepEqual(unpack(await r.json(),'all'),{series:[],drafts:[],masks:[],sequence:0});
  assert.equal(sql.prepare('SELECT count(*) n FROM sqlite_schema').get().n,0);
});
test('백업 원본과 키·비공개·임시 번호·학습 묶음 일치, 손상 및 충돌 검사',async t=>{
  const {fetch,sql,key}=setup(t);
  const post=async(path,data)=>{
    const r=await fetch(path,data);
    assert.ok(r.ok,path+' '+r.status);
    return r.json();
  };
  const row=await post('manage?series=2026',{code,id:null,expectedId:1,rating:3,moves:5,unit:'C',randomLink:true});
  await post('manage?series=2026',{code,id:null,expectedId:2,archived:true,randomLink:true});
  let draft;
  for(let i=0;i<2;i++) {
    draft=await post('drafts?series=2026',{code,id:null});
    await post('scanner-masks',{action:'save',rows:[{mask:'0'.repeat(257),c:'r'}]});
  }
  await post('drafts?series=2026',{id:2,revision:1,base:draft,action:'delete'});
  const changes=()=>sql.prepare('SELECT total_changes() n').get().n;
  const before=changes();
  const read=async mode=>unpack(await (await fetch('backup?mode='+mode)).json(),mode.split('&')[0]);
  const data=await read('all');
  const file=await pack(data,'all');
  assert.ok(!JSON.stringify(file).includes(key));
  assert.deepEqual((await inspect(JSON.parse(JSON.stringify(file)))).counts,[2,1,2]);
  assert.equal(data.sequence,2);
  for(const [part,name] of Object.entries({series:'bakbo_series_2026',drafts:'bakbo_drafts_v1',masks:'scanner_masks_v1'})){
    assert.deepEqual(data[part],sql.prepare('SELECT * FROM '+name+' ORDER BY id').all().map(r=>({...r})));
  }
  assert.equal(data.series[0].public_key,row.public_key);
  assert.equal(data.series[1].archived,1);
  assert.notEqual(data.masks[0].batch,data.masks[1].batch);
  assert.deepEqual((await read('series&id=2')).series,[data.series[1]]);
  assert.deepEqual((await read('drafts&id=1')).drafts,data.drafts);
  assert.equal((await fetch('position/key/'+row.public_key)).status,200);
  assert.equal((await fetch('position/2')).status,404);
  const broken=structuredClone(file);
  broken.body.data.series.pop();
  await assert.rejects(inspect(broken));
  const other=structuredClone(data);
  other.series[1].public_key=row.public_key;
  await assert.rejects(pack(other,'all'));
  other.series[1].public_key=null; // valid live row without a key
  assert.match(preview(data,other,'all'),/주소 충돌 1/);
  assert.match(preview(data,data,'all'),/동일 2 \/ 충돌 0/);
  assert.equal(changes(),before);
});
test('B안 전체 백업 파일 재검사, 로컬 검사 중 네트워크 요청 없음, 비교만 허용',async t=>{
  const db=local(t),{w,get}=await screen(t,db,'','admin');
  const {fetch}=setup(t);
  await fetch('manage?series=2026',{id:null,expectedId:1,code});
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  Object.defineProperty(w.crypto,'subtle',{value:crypto.subtle});
  w.TextEncoder=TextEncoder;
  w.Blob=Blob;
  const calls=[];
  w.fetch=(path,opts)=>{
    if(!path.startsWith('/api/backup'))return db.request(path);
    calls.push(path);
    assert.ok(!opts.body);
    return fetch(path.slice(5));
  };
  let blob;
  w.showDirectoryPicker=async()=>({getFileHandle:async(name,opts)=>{
    if(!opts) throw new w.DOMException('없음','NotFoundError');
    return {createWritable:async()=>({write:b=>{blob=b;},close(){}}),getFile:async()=>blob};
  }});
  get('keyField').value='test-only';
  await get('loginPane').onsubmit({preventDefault(){},currentTarget:get('loginPane')});
  assert.equal(calls.length,0);
  await get('openBackup').onclick();
  await get('backupAll').onclick();
  const dialog=get('backupDialog'), out=dialog.querySelector('output');
  assert.match(out.textContent,/저장 및 검사 완료/);
  const tabs=dialog.querySelectorAll('.backupTabs button'), input=dialog.querySelector('input');
  Object.defineProperty(input,'files',{value:[{name:'test.json',size:blob.size,text:()=>blob.text()}]});
  await tabs[1].onclick();
  await input.onchange();
  assert.match(out.textContent,/검사 완료/);
  assert.equal(calls.length,2);
  await tabs[2].onclick();
  await input.onchange();
  assert.match(out.textContent,/동일 1/);
  assert.equal(calls.length,3);
});
test('100·1,000·10,000문 분할 JSON의 경계와 번호 보존',async t=>{
  const {fetch,sql}=setup(t);
  await fetch('manage?series=2026',{id:null,expectedId:1,code});
  for(const n of [100,1000,10000]){
    sql.prepare('WITH RECURSIVE nums(i) AS (SELECT max(id)+1 FROM bakbo_series_2026 UNION ALL SELECT i+1 FROM nums WHERE i<?) INSERT INTO bakbo_series_2026(id,code) SELECT i,? FROM nums').run(n,code);
    const data=unpack(await (await fetch('backup?mode=all')).json(),'all');
    assert.equal(data.series.length,n);
    assert.equal(data.series.at(-1).id,n);
    await inspect(await pack(data,'all'));
  }
});
test('낡은 정식 테이블에서 빠진 선택 열은 기본값으로 읽고 미지원 열은 내보내기 차단',async t=>{
  const {fetch,sql}=setup(t);
  sql.exec('CREATE TABLE bakbo_series_2026(id INTEGER PRIMARY KEY,code TEXT,revision INTEGER,archived INTEGER,updated TEXT)');
  sql.prepare('INSERT INTO bakbo_series_2026 VALUES(5,?,3,1,CURRENT_TIMESTAMP)').run(code);
  const row=unpack(await (await fetch('backup?mode=all')).json(),'all').series[0];
  assert.deepEqual([row.id,row.archived,row.bikjang,row.moves,row.unit,row.rating,row.public_key],[5,1,1,null,null,null,null]);
  sql.exec('ALTER TABLE bakbo_series_2026 ADD COLUMN extra TEXT');
  assert.equal((await fetch('backup?mode=all')).status,409);
});
