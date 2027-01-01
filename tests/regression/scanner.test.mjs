import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInContext} from 'node:vm';
import {JSDOM,VirtualConsole} from 'jsdom';

test('대조 스캐너 8행 6열 한 궁을 병으로 교체한 뒤 선택 완료',t=>{
  const read=name=>readFileSync(new URL('../../public/'+name,import.meta.url),'utf8');
  const console=new VirtualConsole();
  const errors=[];
  console.on('jsdomError',e=>errors.push(e.message));
  const dom=new JSDOM(read('scanner.html'),{runScripts:'outside-only',virtualConsole:console});
  const w=dom.window;
  t.after(()=>w.close());
  // 사진 인식·그리기를 제외하고 실제 버튼과 이벤트로 편집 흐름을 확인한다.
  w.HTMLCanvasElement.prototype.getContext=()=>null;
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  const run=text=>runInContext(text,dom.getInternalVMContext());
  for(const name of ['position.js','board-render.js','scanner.js'])run(read(name));
  const get=id=>w.document.getElementById(id);
  function put(index,name){
    get('grid').querySelectorAll('button')[index].click();
    assert.equal(get('dlg').open,true);
    [...get('palette').children].find(b=>b.querySelector('small').textContent===name).click();
    assert.equal(get('dlg').open,false);
  }
  put(3,'한 궁');
  put(85,'초 궁');
  put(68,'한 궁');
  put(68,'한 병');
  assert.equal(run('encodeBoard(board,true,true)'),'HH03g68p85k');
  assert.equal(run('flipped'),false);
  assert.equal(get('result').hidden,true);
  assert.equal(get('first').value+get('win').value,'CC');
  w.document.querySelector('[data-group="first"][data-side="H"]').click();
  assert.equal(get('first').value+get('win').value,'HH');
  get('complete').click();
  assert.deepEqual(errors,[]);
  assert.equal(get('code').value,'HH104k21p86g');
  assert.equal(get('fen').value,'3k5/9/9/9/9/9/9/5p3/9/4K4 b - - 0 1 | 선수:한 | 승리:한 | 남쪽:한 | 빅장:있음');
  put(21,'한 차');
  assert.equal(get('result').hidden,true);
  assert.equal(get('fen').value,'');
  assert.deepEqual(errors,[]);
});

test('회전·반사·진영 교환과 선수, 단일 요청 및 불완전한 응답',async t=>{
  const {local}=await import('./local.mjs');
  const db=local(t);
  const {runInNewContext}=await import('node:vm');
  const {duplicateIds,decodeBoard}=runInNewContext(['position.js','duplicates.js'].map(name=>
    readFileSync(new URL('../../public/'+name,import.meta.url),'utf8')).join('\n')+'\n;({duplicateIds,decodeBoard})');
  const target=decodeBoard('HH03g21p85k');
  const codes=['HC03g21p85k','HH04k68p86g','HH05g23p85k','CC03k21s85g','CH04g66s84k'];
  const rows=Array.from({length:21},(_,i)=>({id:i+1,code:codes[i]||'CH03g21p85k'}));
  rows[20].code='CC85g21s03k';
  let first;
  for(const {id,code} of rows) {
    const saved=await db.save({id:null,expectedId:id,code,archived:id===21},201);
    if(id===1) first=saved;
  }
  assert.equal((await db.request('/api/drafts?series=2026',{id:null,code:'HH03g21p85k'})).status,201);
  assert.equal((await db.request('/api/manage?series=2026&duplicates=1',{board:'bad'})).status,400);
  let calls=0;
  const load=async data=>{
    calls++;
    const res=await db.request('/api/manage?series=2026&duplicates=1',data);
    assert.equal(res.status,200);
    return res.json();
  };
  assert.deepEqual([...await duplicateIds(target,load)],[1,2,3,4,5,21]);
  assert.equal(calls,1);
  await db.update(first,{code:'CH03g21p85k'});
  assert.deepEqual([...await duplicateIds(target,load)],[2,3,4,5,21]);
  assert.equal((await duplicateIds(decodeBoard('HH03g21r85k'),load)).length,0);
  for(const result of [{total:21,rows:[]},{ids:[1,1]},{ids:[0]}])
    await assert.rejects(duplicateIds(target,()=>result));
});

test('로그인한 매니저와 스캐너 연결, 여러 번호와 수정·초기화·오류 표시',async t=>{
  const read=name=>readFileSync(new URL('../../public/'+name,import.meta.url),'utf8');
  function open(name,url){
    const dom=new JSDOM(read(name+'.html'),{runScripts:'outside-only',url});
    const w=dom.window;
    t.after(()=>w.close());
    w.BroadcastChannel=BroadcastChannel;
    w.HTMLCanvasElement.prototype.getContext=()=>null;
    const run=text=>runInContext(text,dom.getInternalVMContext());
    run(read('position.js'));run(read('duplicates.js'));
    return {w,run};
  }
  const admin=open('admin','https://example.org/admin');
  admin.w.api=async(query,{board})=>({ids:board.includes('68p')?[3,5]:[]});
  const manager=admin.run('connectScanner(api)');
  t.after(()=>manager.close());
  const {w,run}=open('scanner',admin.w.document.querySelector('a[href*="/scanner#check="]').href);
  run(read('board-render.js'));run(read('scanner.js'));
  const scanner=run('checkChannel');
  t.after(()=>scanner.close());
  const status=w.document.querySelector('#duplicate');
  assert.equal(status.previousElementSibling.id,'rotatePhoto');
  assert.equal(status.previousElementSibling.previousElementSibling.id,'scan');
  async function check(piece,state){
    run("board={4:'k',68:'"+piece+"',86:'g'};render()");
    for(let n=0;n<100 && status.dataset.state!==state;n++)await new Promise(r=>setTimeout(r,20));
    assert.equal(status.dataset.state,state);
  }
  await check('p','match');
  assert.match(status.textContent,/제003문, 제005문/);
  await check('r','clear');
  manager.onmessage=e=>manager.postMessage({request:e.data.request,ids:null});
  await check('p','error');
  w.document.querySelector('#clear').click();
  assert.equal(status.textContent,'');
});

test('원본과 배치 동시 회전·복원, 수동 편집 보존 및 명시적 재인식',t=>{
  const read=name=>readFileSync(new URL('../../public/'+name,import.meta.url),'utf8');
  const dom=new JSDOM(read('scanner.html'),{runScripts:'outside-only'});
  const w=dom.window; t.after(()=>w.close());
  const get=id=>w.document.getElementById(id);
  const make=(width,height)=>({width,height,data:new w.Uint8ClampedArray(width*height*4)});
  let displayed,recognized;
  const ctx={createImageData:make,putImageData(p){displayed=p},beginPath(){},arc(){},fill(){}};
  w.HTMLCanvasElement.prototype.getContext=function(){return this.id==='photo'?ctx:null};
  const run=text=>runInContext(text,dom.getInternalVMContext());
  w.patterns={};
  w.locate=(p,vertical)=>vertical?[10,220]:[10,190];
  w.recognize=(p,rect)=>{recognized={p,rect:[...rect]};return {board:{4:'k',85:'g'},uncertain:[]}};
  for(const n of ['position.js','board-render.js','scanner.js'])run(read(n));
  assert.equal(get('rotatePhoto').disabled,true);
  const pixels=make(200,240);
  pixels.data.set([17,33,51,255],0);
  pixels.data.set([21,43,65,255],pixels.data.length-4);
  w.fixturePixels=pixels;
  run("im=fixturePixels;canvas.width=200;canvas.height=240;board={4:'k',85:'g'};original={...board};render();paintPhoto(false)");
  get('rotatePhoto').disabled=get('align').disabled=get('scan').disabled=false;
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  run("board={4:'k',21:'p',85:'g'};render()");
  get('complete').click();
  const code=get('code').value, fen=get('fen').value;
  assert.equal(code,'HH104k21p85g');
  assert.ok(fen.includes('5p3'));
  run('flags=[21]');
  const original=run('JSON.stringify(board)');
  get('rotatePhoto').click();
  assert.deepEqual([...displayed.data.slice(0,4)],[21,43,65,255]);
  assert.equal(run('JSON.stringify(board)'),JSON.stringify({4:'g',68:'p',85:'k'}));
  assert.equal(run('flags[0]'),68);
  assert.equal(get('first').value+get('win').value,'CC');
  assert.equal(get('result').hidden,true);
  assert.equal(recognized,undefined);
  get('rotatePhoto').click();
  assert.equal(displayed,pixels);
  assert.equal(run('JSON.stringify(board)'),original);
  assert.equal(run('flags[0]'),21);
  assert.equal(get('first').value+get('win').value,'HH');
  get('complete').click();
  assert.equal(displayed,pixels);
  assert.equal(run('JSON.stringify(board)'),original);
  assert.equal(get('code').value,code);
  assert.equal(get('fen').value,fen);
  assert.equal(get('result').hidden,false);
  assert.equal(run('historyList.length'),0);
  w.document.querySelector('[data-rule="0"]').click();
  get('rotatePhoto').click();
  get('complete').click();
  assert.equal(get('code').value,'CC004g68p85k');
  assert.match(get('fen').value,/선수:초 .*승리:초 .*남쪽:초 .*빅장:없음/);
  get('align').click();
  assert.deepEqual([...displayed.data.slice(0,4)],[21,43,65,255]);
  get('photo').getBoundingClientRect=()=>({left:0,top:0,width:200,height:240});
  get('photo').dispatchEvent(new w.MouseEvent('click',{clientX:10,clientY:10}));
  get('photo').dispatchEvent(new w.MouseEvent('click',{clientX:190,clientY:220}));
  assert.deepEqual(recognized.rect,[10,10,190,220]);
  assert.deepEqual([...recognized.p.data.slice(0,4)],[21,43,65,255]);
  assert.equal(run('scanRotation'),true);
  assert.equal(get('first').value+get('win').value,'HH');
  assert.equal(run('bikjang'),false);
  get('rotatePhoto').click();
  get('scan').click();
  assert.equal(recognized.p,pixels);
  assert.equal(run('scanRotation'),false);
  get('undo').click();
  assert.equal(run('scanRotation'),true);
});
