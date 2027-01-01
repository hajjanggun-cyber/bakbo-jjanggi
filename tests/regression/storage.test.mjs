import test from 'node:test';
import assert from 'node:assert/strict';
import {local, code} from './local.mjs';

test('D01 비공개 문제 수정 시 공개 상태 생략', async t => {
  const db = local(t);
  const row = await db.update(await db.hidden(), {rating:5});
  assert.deepEqual([row.archived,(await db.read()).status,row.rating,row.bikjang], [1,404,5,0]);
});
test('D01 숫자로 전달한 공개 상태 거부 및 기존 비공개 유지', async t => {
  const db = local(t);
  const {id,revision} = await db.hidden();
  const r = await db.post({id,revision,code,archived:1});
  assert.deepEqual([r.status,(await db.read()).status],[400,404]);
});
test('대조 명시적 재공개와 이전 revision 및 중복 expectedId 차단', async t => {
  const db = local(t);
  const row = await db.hidden();
  await db.update(row,{archived:false});
  assert.equal((await db.read()).status,200);
  assert.equal((await db.post({id:1,revision:row.revision,base:row,code,archived:true})).status,409);
  assert.equal((await db.post({id:null,expectedId:1,code})).status,409);
  assert.equal((await db.read()).status,200);
});

// 앱 인코더가 바뀌어도 동일한 32기물 경계값을 검사한다.
const pieces = '00r01h02E03A05A06h07E08r13g19C25C27p29p31p33p35p54s56s58s60s62s64c70c76k81R82e83m84a86a87e88m89R';
for (const bit of ['', '0', '1']) {
  test((bit ? 'D02' : '대조') + ' 32기물 ' + (bit ? '99자 HH'+bit : '98자 HH'), async t => {
    const db = local(t);
    assert.equal(pieces.length,96);
    await db.create({code:'HH'+bit+pieces});
    const r = await db.read();
    assert.equal(r.status,200);
    const data = await r.json();
    assert.deepEqual([data.code,data.bikjang],['HH'+pieces,bit==='0'?0:1]);
  });
}
test('대조 중복 칸, 알 수 없는 기물, 33기물 거부', async t => {
  const db = local(t);
  for (const bad of [code+'03p',code+'41x','HH1'+pieces+'41p']) {
    assert.equal((await db.post({id:null,expectedId:1,code:bad})).status,400);
  }
  assert.equal((await db.read()).status,404);
});
const extended = 'HH0'+code.slice(2);
test('D03 신규 저장 시 코드의 미적용 비트 보존', async t => {
  const db = local(t);
  const row = await db.create({code:extended});
  const view = await (await db.read()).json();
  assert.deepEqual([row.bikjang,view.bikjang,row.code,view.code],[0,0,code,code]);
});
test('D03 수정 시 확장 비트로 기존 적용 값을 변경', async t => {
  const db = local(t);
  const row = await db.update(await db.create({bikjang:true}),{code:extended});
  assert.deepEqual([row.bikjang,row.code],[0,code]);
});
test('대조 구형 코드 수정 시 미전달 난이도와 빅장 유지', async t => {
  const db = local(t);
  const row = await db.update(await db.create({rating:2,bikjang:false}),{archived:false});
  assert.deepEqual([row.rating,row.bikjang],[2,0]);
});

test('대조 1,000문제의 20개 경계·정렬·검색·공개 필터',async t=>{
  const db=local(t);
  const row=await db.create();
  await db.update(row,{archived:true});
  for(let id=2;id<=1000;id++) await db.create({expectedId:id});
  async function ids(query) {
    const r=await db.request('/api/manage?series=2026&page='+query);
    assert.equal(r.status,200);
    const {rows}=await r.json();
    return rows.map(row=>row.id);
  }
  assert.deepEqual(await ids('1'),Array.from({length:20},(_,i)=>1000-i));
  assert.deepEqual(await ids('50'),Array.from({length:20},(_,i)=>20-i));
  assert.deepEqual(await ids('51'),[]);
  assert.deepEqual(await ids('1&filter=private'),[1]);
  assert.deepEqual(await ids('1&filter=public&sort=asc'),Array.from({length:20},(_,i)=>i+2));
  assert.deepEqual(await ids('1&id=005'),[5]);
});
test('대조 확장 FEN 남쪽 방향과 빅장 비트 복원',()=>{
  const {decodeBoard}=globalThis.BakboPosition;
  const body='3k5/9/9/9/9/9/9/5p3/9/4K4';
  for(const [turn,side,rule,expected] of [
    ['b','한','있음','HH104k21p86g'],['w','초','없음','CC003g68p85k']
  ]){
    const fen=body+' '+turn+' - - 0 1 | 선수:'+side+' | 승리:'+side+' | 남쪽:'+side+' | 빅장:'+rule;
    assert.deepEqual(decodeBoard(fen),decodeBoard(expected));
  }
});

test('임시보관은 정식 번호·공개 조회와 분리되고 이전 수정본으로 덮어쓰기·삭제 불가',async t=>{
  const db=local(t), path='/api/drafts?series=2026&page=1';
  const draft=data=>db.request(path,data);
  const fields={code,bikjang:false,rating:3,moves:5,unit:'C'};
  const created=await draft({id:null,...fields});
  assert.equal(created.status,201);
  const row=await created.json();
  assert.equal(row.archived,1);
  assert.equal((await db.read()).status,404);
  assert.equal((await (await db.request('/api/manage?series=2026&latest=1')).json()).id,0);
  await db.create();
  const update={...fields,id:row.id,revision:row.revision,base:row,rating:4};
  assert.equal((await draft(update)).status,200);
  assert.equal((await draft(update)).status,409);
  assert.equal((await draft({...update,action:'delete'})).status,409);
  const [current]=(await (await draft()).json()).rows;
  assert.deepEqual([current.rating,current.bikjang,current.moves,current.unit],[4,0,5,'C']);
  assert.equal((await draft({action:'delete',id:row.id,revision:current.revision,base:current})).status,200);
  assert.equal((await (await draft()).json()).total,0);
  assert.equal((await db.read()).status,200);
  assert.ok((await (await draft({id:null,...fields})).json()).id>row.id);
});

test('번호 검색은 기본 키로 한 번만 조회하고 필터와 페이지별 집계는 유지',async t=>{
  const plans=[];
  const db=local(t,(query,sql)=>{
    const args=Array((query.match(/\?/g)||[]).length).fill(1);
    plans.push(sql.prepare('EXPLAIN QUERY PLAN '+query).all(...args).map(r=>r.detail).join(' '));
  });
  await db.hidden();
  const path='/api/manage?series=2026&page=';
  async function check(query,total,hidden,ids){
    plans.length=0;
    const res=await db.request(path+query);
    const body=await res.json();
    assert.deepEqual([body.total,body.hidden,body.rows.map(r=>r.id)],[total,hidden,ids]);
    assert.equal(plans.length,1);
    assert.match(plans[0],/SEARCH .*INTEGER PRIMARY KEY/);
  }
  await check('1&id=001&filter=public',1,1,[]);
  await check('1&id=1&filter=private',1,1,[1]);
  await check('2&id=1',1,1,[]);
  await check('1&id=2',0,0,[]);
  plans.length=0;
  const result=await (await db.request(path+'1&filter=private')).json();
  assert.deepEqual([result.total,result.hidden,result.rows.length],[1,1,1]);
  assert.match(plans[0],/bakbo_private_ids/);
});
