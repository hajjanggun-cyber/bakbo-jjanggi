import test from 'node:test';
import assert from 'node:assert/strict';
import {local,code} from './local.mjs';
import {screen} from './screen.mjs';

test('대조 일반 링크와 기존 p 링크의 배치',async t=>{
  const db=local(t);
  await db.create();
  for(const url of ['?id=001','?p='+code]){
    const page=await screen(t,db,url);
    page.ready();
    assert.equal(page.run('encodeBoard(draft,firstHan,winHan)'),code);
  }
});
test('D04 공개 문제에 ref가 붙어도 동일 배치 열기',async t=>{
  const db=local(t);
  await db.create();
  const page=await screen(t,db,'?id=001&ref=share');
  page.ready();
  assert.equal(page.run('activeId'),'001');
  assert.equal(page.run('encodeBoard(draft,firstHan,winHan)'),code);
});
test('대조 비공개는 ref 유무와 관계없이 차단',async t=>{
  const db=local(t);
  await db.hidden();
  for(const suffix of ['', '&ref=share']){
    const page=await screen(t,db,'?id=001'+suffix);
    assert.equal(page.get('stage').hidden,true);
    assert.match(page.get('loading').textContent,/공개/);
  }
});
async function game(t,enabled=true) {
  const page=await screen(t,local(t),'#draft=HH03k40R46m57p72R84g&bikjang='+Number(enabled));
  page.ready();
  assert.equal(page.run('bikjangEnabled'),enabled);
  return page;
}
test('대조 판 네 모서리와 범위 밖',async t=>{
  const {run,get}=await game(t);
  get('board').getBoundingClientRect=()=>({left:0,top:0,width:1274,height:1409});
  for (const [x,y,i] of [[97,97,0],[1177,97,8],[97,1312,81],[1177,1312,89],[0,0,null]])
    assert.equal(run('cell({clientX:'+x+',clientY:'+y+'})'),i);
});
test('U01 크기가 없는 판은 포인터 입력 무시',async t=>{
  const {run,get}=await game(t);
  for(const [width,height] of [[0,0],[0,1409],[1274,0]]) {
    get('board').getBoundingClientRect=()=>({left:0,top:0,width,height});
    const event='{clientX:'+(width?97:0)+',clientY:'+(height?97:0)+',button:0,pointerId:1}';
    const cell=run('cell('+event+')');
    run('board.onpointerdown('+event+')');
    assert.deepEqual([cell,run('gesture===null'),run('n')],[null,true,0]);
  }
});
async function facingBoard(t,enabled=true){
  const page=await game(t,enabled);
  page.run('play(57);play(56)');
  assert.equal(page.run('n'),1);
  assert.equal(page.run('facing(states[n].a)'),enabled);
  return page;
}
test('G01 빅장을 유지하는 응수 거부',async t=>{
  const {run}=await facingBoard(t);
  const valid=run('legal(states[n].a,46,65)');
  run('play(46);play(65)');
  assert.deepEqual([valid,run('n'),run('ended')],[false,1,false]);
});
test('G01 빅장 중 쉬기 금지',async t=>{
  const {get,run}=await facingBoard(t);
  const pass=get('pass');
  const disabled=pass.disabled;
  pass.click();
  assert.deepEqual([disabled,run('n'),run('ended')],[true,1,false]);
});
test('대조 궁을 옮겨 해소한 뒤 이전 수 복원',async t=>{
  const {get,run}=await facingBoard(t);
  run('play(3);play(4)');
  assert.equal(run('n===2 && !facing(states[n].a) && !ended'),true);
  get('prev').click();
  assert.equal(run('n===1 && facing(states[n].a)'),true);
});
test('대조 빅장 미적용 시 같은 응수 허용',async t=>{
  const {run}=await facingBoard(t,false);
  assert.equal(run('legal(states[n].a,46,65)'),true);
  run('play(46);play(65)');
  assert.equal(run('n'),2);
});
