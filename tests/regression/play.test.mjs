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
  const page=await screen(t,local(t),'#draft=CC03k40R46m57p72R84g&bikjang='+Number(enabled));
  page.ready();
  page.get('pass').click();
  page.run('play(57);play(56)');
  assert.equal(page.run('n'),2);
  assert.equal(page.run('facing(states[n].a)'),enabled);
  return page;
}
test('G01 빅장을 유지하는 응수 거부',async t=>{
  const {run}=await facingBoard(t);
  const valid=run('legal(states[n].a,46,65)');
  run('play(46);play(65)');
  assert.deepEqual([valid,run('n'),run('ended')],[false,2,false]);
});
test('G01 빅장 중 쉬기 금지',async t=>{
  const {get,run}=await facingBoard(t);
  const pass=get('pass');
  const disabled=pass.disabled;
  pass.click();
  assert.deepEqual([disabled,run('n'),run('ended')],[true,2,false]);
});
test('대조 궁을 옮겨 해소한 뒤 이전 수 복원',async t=>{
  const {get,run}=await facingBoard(t);
  run('play(3);play(4)');
  assert.equal(run('n===3 && !facing(states[n].a) && !ended'),true);
  get('prev').click();
  assert.equal(run('n===2 && facing(states[n].a)'),true);
});
test('대조 빅장 미적용 시 같은 응수 허용',async t=>{
  const {run}=await facingBoard(t,false);
  assert.equal(run('legal(states[n].a,46,65)'),true);
  run('play(46);play(65)');
  assert.equal(run('n'),3);
});
test('G01 선수가 빅장을 열 수 없고 두 차례 쉰 뒤에도 동일',async t=>{
  const {run,get}=await game(t);
  for(const turn of [0,2]){
    assert.equal(run('legal(states[n].a,57,56)'),false);
    run('play(57);play(56)');
    assert.equal(run('n'),turn);
    assert.match(get('help').textContent,/빅장/);
    get('pass').click();
    get('pass').click();
  }
});
test('G01 이전·다음 복원 및 차로 막는 새 갈래',async t=>{
  const {run,get}=await facingBoard(t);
  run('play(3);play(4)');
  for(const [button,disabled] of [['prev',true],['next',false],['prev',true]]){
    get(button).click();
    assert.equal(get('pass').disabled,disabled);
  }
  run('play(40);play(39)');
  assert.equal(run('n===3 && states[3].a[39]==="R" && !facing(states[n].a) && !ended'),true);
  assert.equal(get('next').disabled,true);
});
for(const [side,pieces] of [['HH','03k05p09r39h84g'],['CC','03g05s09R39m84k']]){
  test('G01 '+side+' 선수의 빅장과 동시 외통은 승리',async t=>{
    const {run,get}=await screen(t,local(t),'#draft='+side+pieces);
    run('sound=tracks=>{window.last=tracks.at(-1)}; play(39);play(22)');
    assert.equal(run('n===1 && ended && facing(states[n].a) && last===voiceTracks().mate'),true);
    assert.match(get('turn').textContent,side==='HH'?/漢 승리/:/楚 승리/);
    get('prev').click();
    assert.equal(run('ended'),false);
  });
}
test('G01 장군만 되는 빅장은 선수에게 금지, 상대가 열면 두 조건을 함께 해소',async t=>{
  const db=local(t);
  const first=await screen(t,db,'#draft=HH03k09r39h84g');
  assert.equal(first.run('legal(draft,39,22)'),false);
  const {run,get}=await screen(t,db,'#draft=CC03k09r39h84g');
  get('pass').click();
  run('play(39);play(22)');
  assert.equal(run('n===2 && check(states[n].a,false) && facing(states[n].a) && !ended'),true);
  assert.equal(get('pass').disabled,true);
  run('play(3);play(4)');
  assert.equal(run('n===3 && !check(states[n].a,false) && !facing(states[n].a)'),true);
});
test('G01 시작부터 빅장이면 쉬기와 유지 금지, 미적용이면 허용',async t=>{
  for(const enabled of [0,1]){
    const {run,get}=await screen(t,local(t),'#draft=HH'+enabled+'03k56p84g');
    assert.equal(get('pass').disabled,!!enabled);
    assert.equal(run('legal(draft,56,55)'),!enabled);
    run('$("pass").onclick()');
    assert.equal(run('n'),1-enabled);
  }
});
test('G01 장군 없이 해소할 수 없을 때 임의 승패와 무승부 금지',async t=>{
  const {run,get}=await screen(t,local(t),'#draft=CC03k05p09r57p84g');
  get('pass').click();
  run('play(57);play(56)');
  assert.equal(run('n===2 && !ended && !hasMove(states[n].a,false)'),true);
  assert.match(get('help').textContent,/이전/);
  assert.equal(get('pass').disabled,true);
});
test('G01 기존 빅장을 유지하면 외통 모양이어도 거부',async t=>{
  const {run}=await screen(t,local(t),'#draft=HH03k05p09r41h84g');
  assert.equal(run('can(draft,41,22) && check(moved(draft,41,22),false) && !hasMove(moved(draft,41,22),false)'),true);
  assert.equal(run('legal(draft,41,22)'),false);
});
test('G01 빅장과 장군 중 하나만 막는 응수는 불가',async t=>{
  const {run,get}=await screen(t,local(t),'#draft=CC03k14R39h40R84g');
  get('pass').click();
  run('sound=tracks=>{window.calls=tracks};play(39);play(22)');
  assert.equal(run('n===2 && calls[1]===voiceTracks().check && calls[2]===voiceTracks().bikjang'),true);
  assert.equal(run('!check(moved(states[n].a,14,13),false) && !legal(states[n].a,14,13)'),true);
  assert.equal(run('!facing(moved(states[n].a,40,39)) && !legal(states[n].a,40,39)'),true);
  assert.equal(run('legal(states[n].a,3,4)'),true);
});
test('G01 상대가 빅장을 열면 빅장 음성, 유지 시도에는 추가 음성 없음',async t=>{
  const {run,get}=await screen(t,local(t),'#draft=CC03k46m57p84g');
  get('pass').click();
  run('window.calls=[];sound=tracks=>calls.push(tracks);play(57);play(56);play(46);play(65)');
  assert.equal(run('calls.length===1 && calls[0].at(-1)===voiceTracks().bikjang'),true);
});
test('기물 이동 대조 · 궁성 대각선, 마와 상의 길목, 포다리와 포획',async t=>{
  const {run}=await game(t);
  const cases=[
    [{3:'k'},3,13,true], [{3:'a'},3,13,true], [{4:'a'},4,12,false],
    [{3:'r'},3,23,true], [{3:'C',13:'s'},3,23,true],
    [{21:'p'},21,13,true], [{3:'p'},3,13,false], [{66:'s'},66,76,true],
    [{39:'h'},39,22,true], [{39:'h',30:'p'},39,22,false],
    [{39:'E'},39,14,true], [{39:'E',30:'s'},39,14,false], [{39:'E',22:'p'},39,14,false],
    [{0:'C'},0,4,false], [{0:'C',1:'c'},0,4,false], [{0:'C',1:'p',4:'c'},0,4,false],
    [{0:'C',1:'p',4:'R'},0,4,true], [{0:'C',1:'p',2:'s'},0,4,false],
  ];
  for(const [board,i,j,expected] of cases){
    const probe='can('+JSON.stringify(board)+','+i+','+j+')';
    assert.equal(run(probe),expected,probe);
  }
});

test('시청자 전용 두 줄 조작부와 실제 선수·승리 궁 이미지',async t=>{
  for(const [page,suffix] of [['play','#draft=HC03k57p84g'],['index','?p=CH03k57p84g']]){
    const {w,get,run}=await screen(t,local(t),suffix,page);
    const images=[...get('condition').querySelectorAll('img')];
    assert.deepEqual(images.map(img=>img.getAttribute('src')),suffix.includes('HC')?['/assets/han-king.png','/assets/cho-king.png']:['/assets/cho-king.png','/assets/han-king.png']);
    assert.deepEqual(images.map(img=>img.alt),suffix.includes('HC')?['한','초']:['초','한']);
    assert.ok(get('viewerToolbar').contains(get('pass')));
    assert.ok(get('viewerControls').contains(w.document.querySelector('nav')));
    assert.equal(get('muteSound').type,'checkbox');
    assert.equal(get('muteSound').checked,false);
    assert.ok(get('viewerVoice').contains(get('voicePicker')));
    assert.ok(get('viewerVoice').contains(get('muteSound')));
    assert.equal(run('W/H'),1274/1409);
  }
  const admin=await screen(t,local(t),'','admin');
  assert.equal(admin.get('muteSound'),null);
  assert.equal(admin.get('viewerToolbar'),null);
});

test('무음은 모든 음성·착수·포획을 차단하고 진행 중 소리도 중단',async t=>{
  const {w,get,run}=await game(t);
  const plays=[],pauses=[];
  w.HTMLMediaElement.prototype.play=function(){plays.push(this.src);return Promise.resolve()};
  w.HTMLMediaElement.prototype.pause=function(){pauses.push(this.src)};
  await run('sound([stone,capture,voiceTracks().check])');
  assert.equal(plays.length,1);
  get('muteSound').click();
  assert.equal(run('sounds.every(track=>track.muted)'),true);
  assert.ok(pauses.length>=10);
  const before=plays.length;
  for(const voice of ['male','female']){
    w.document.querySelector('[data-voice="'+voice+'"]').click();
    await run('sound([stone,capture,...Object.values(voiceTracks())])');
  }
  assert.equal(plays.length,before);
  get('muteSound').click();
  assert.equal(run('sounds.every(track=>!track.muted&&trackGain(track)===0.05)'),true);
  await run('sound([capture])');
  assert.equal(plays.at(-1),run('capture.src'));
  // In-flight WebAudio decoding must not start after mute, and active nodes stop immediately.
  run('window.stopped=0;playing=[{stop(){window.stopped++}}]');
  get('muteSound').click();
  assert.equal(run('window.stopped'),1);
  assert.equal(run('playing.length'),0);
  get('muteSound').click();
  run('window.started=0; ctx={state:"running",currentTime:0,createBufferSource(){window.started++;return{} }}; buffers.set(stone,new Promise(resolve=>window.resolveAudio=resolve)); window.waiting=sound([stone])');
  get('muteSound').click();
  run('window.resolveAudio({duration:1})');
  await run('window.waiting');
  assert.equal(run('window.started'),0);
});

test('고정·랜덤 주소마다 공개 문제 조회 1회, 착수·복기는 추가 조회 없음',async t=>{
  const queries=[],requests=[];
  const db=local(t,q=>queries.push(q));
  const row=await db.create({code:'CC03k40R46m57p72R84g',randomLink:true});
  for(const suffix of ['?id=001','?key='+row.public_key]){
    requests.length=queries.length=0;
    const page=await screen(t,{request(path){
      if(path.startsWith('/api/')) requests.push(path);
      return db.request(path);
    }},suffix);
    page.ready();
    page.get('pass').click();
    page.run('play(57);play(56)');
    assert.equal(page.run('n'),2);
    page.get('prev').click();
    assert.equal(page.run('n'),1);
    assert.equal(requests.length,1);
    assert.equal(queries.length,1);
  }
});
