import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {runInContext} from 'node:vm';
import {JSDOM} from 'jsdom';
import worker from '../../worker.mjs';
import viewer from '../../public-worker.mjs';

function service(t){
  const sql=new DatabaseSync(':memory:');
  t.after(()=>sql.close());
  const env={ADMIN_KEY:'test-only-key',DB:{
    prepare(q){
      const st=sql.prepare(q);let args=[];
      return {bind(...a){args=a;return this},first:()=>st.get(...args),run:()=>st.run(...args),all:()=>({results:st.all(...args)})};
    },batch:qs=>qs.map(q=>q.run())
  }};
  return (opts={},server=worker,path='/api/scanner-masks')=>server.fetch(new Request('https://test.invalid'+path,opts),env);
}
test('학습 D1 관리자 권한·중복·묶음 취소·수정·삭제·초기화',async t=>{
  const call=service(t),headers={Authorization:'BakboKey test-only-key','Content-Type':'application/json'};
  const req=data=>call({headers,method:'POST',body:JSON.stringify(data)});
  assert.equal((await call()).status,401);
  assert.equal((await call({headers},viewer)).status,404);
  const mask='0'+'ac'.repeat(128),save={action:'save',rows:[{mask,c:'r'}]};
  assert.equal((await req({...save,rows:[{mask,c:'x'}]})).status,400);
  await req(save);
  const [row]=await (await req(save)).json();
  assert.equal(row.n,2);
  assert.equal((await (await req({action:'undo',batch:row.batch})).json())[0].n,1);
  assert.equal((await (await req({action:'edit',mask,c:'h'})).json())[0].c,'h');
  assert.deepEqual(await (await req({action:'remove',mask})).json(),[]);
  await req(save);
  assert.deepEqual(await (await req({action:'reset',confirm:true})).json(),[]);
});
test('정밀 학습 · 선택 완료 회전, 일괄 변경 및 취소, 수동 추가 제외, 재인식',async t=>{
  const read=n=>readFileSync(new URL('../../public/'+n,import.meta.url),'utf8');
  const dom=new JSDOM(read('scanner.html'),{runScripts:'outside-only',url:'https://test.invalid'});
  const w=dom.window,run=s=>runInContext(s,dom.getInternalVMContext());
  t.after(()=>w.close());
  w.HTMLCanvasElement.prototype.getContext=()=>({putImageData(){},createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)})});
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.confirm=()=>true;
  w.AbortSignal=AbortSignal;
  const call=service(t);
  w.fetch=(_,opts)=>call(opts);
  for(const script of w.document.scripts)run(read(script.getAttribute('src').split('?')[0]));
  run(`
    im={width:360,height:400,data:new Uint8ClampedArray(360*400*4).fill(255)};
    for(const x of [60,100])for(let j=-10;j<=10;j++)for(let i=-10;i<=10;i++)
      if(Math.abs(i)<3||j===-8||j===8)im.data.set([146,23,18,255],4*((140+j)*360+x+i));
    el('rotatePhoto').disabled=false;scan([20,20,340,380]);
    board={4:'g',28:'C',29:'C',85:'k'};original={...board};flags=[];chosen=28;setPiece('r');
  `);
  assert.equal(run('board[29]'),'r');
  run("el('undo').click()");
  assert.equal(run('board[29]'),'C');
  const rows=()=>run('JSON.stringify(PieceLearning.collect(samples,original,board,flipped))');
  const before=rows();
  run("el('rotatePhoto').click()");
  assert.equal(rows(),before);
  run("chosen=61;setPiece('r')");
  assert.equal(run('board[60]'),'r');
  const after=rows();
  run("el('rotatePhoto').click()");
  assert.equal(rows(),after);
  run("el('undo').click()");
  assert.equal(rows(),before);
  assert.equal(run('flipped'),false);
  run("chosen=28;setPiece('r');chosen=31;setPiece('p');el('rotatePhoto').click();el('complete').click()");
  assert.equal(rows(),after);
  assert.equal(run("flipped"),true);
  assert.equal(run("el('learnChanged').textContent"),'수정만 학습 (2개)');
  assert.equal(run("el('learnAll').textContent"),'전체 학습 (2개)');
  assert.ok(run("el('fen').value.includes('선수:한')"));
  await run("scannerKey='test-only-key';learningUI.sync()");
  await run("el('learnAll').onclick()");
  assert.equal(run("library.length"),1);
  run('scan([20,20,340,380])');
  assert.equal(run('board[28]+board[29]'),'rr');
  run("chosen=28;setPiece(null);setPiece('p')");
  assert.equal(run('Object.keys(samples).length'),1);
  run("el('undo').click();el('undo').click()");
  assert.equal(run('Object.keys(samples).length'),2);
  assert.equal(run("PieceLearning.conflicts({4:'k',13:'k',30:'A'}).size"),3);
});

test('매니저 로그인 쿠키는 학습 전용이며 로그아웃 시 만료',async t=>{
  const call=service(t), path='/api/manage?series=2026&latest=1';
  const session=value=>call({headers:{Authorization:'BakboKey test-only-key','X-Learning-Session':value}},worker,path);
  const set=(await session('start')).headers.get('Set-Cookie');
  assert.match(set,/Secure; HttpOnly; SameSite=Strict/);
  const Cookie=set.split(';')[0], headers={Cookie,'Content-Type':'application/json'};
  assert.equal((await call({headers})).status,200);
  for(const url of [path,'/api/drafts?series=2026&page=1'])
    assert.equal((await call({headers},worker,url)).status,401);
  const post=Origin=>call({method:'POST',headers:{...headers,Origin},body:JSON.stringify({action:'reset',confirm:true})});
  assert.equal((await post('https://other.invalid')).status,401);
  assert.equal((await post('https://test.invalid')).status,200);
  assert.equal((await call({headers:{Cookie:Cookie.replace(/=\d+/,'=9999999999999')}})).status,401);
  assert.match((await session('end')).headers.get('Set-Cookie'),/Max-Age=0/);
});

test('학습 관리 재열기 60초 이내 재사용, 수동 갱신·실패·만료·저장',async t=>{
  const read=n=>readFileSync(new URL('../../public/'+n,import.meta.url),'utf8');
  const dom=new JSDOM(read('scanner.html'),{runScripts:'outside-only',url:'https://test.invalid/scanner'});
  t.after(()=>dom.window.close());
  const w=dom.window,run=s=>runInContext(s,dom.getInternalVMContext());
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  w.AbortSignal=AbortSignal;
  let now=100000,fail=false;
  w.Date.now=()=>now;
  const calls=[];
  w.fetch=async(url,opts)=>{
    calls.push(opts.method);
    return Response.json([], {status:fail?500:200});
  };
  run("const el=id=>document.getElementById(id);let scannerKey='',library=[],im=null");
  run(read('scanner-learning.js'));
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  async function reopen(){
    run("el('learnDialog').close();el('manageMasks').click()");
    await settle();
  }
  await settle();
  for(let i=0;i<5;i++)await reopen();
  assert.deepEqual(calls,['GET']);
  now+=60000;
  await reopen();
  assert.equal(calls.length,2);
  fail=true;
  await run("el('reloadMasks').onclick()");
  fail=false;
  await reopen();
  assert.equal(calls.length,4);
  now+=61000;
  await run("learningUI.sync({action:'reset',confirm:true})");
  await reopen();
  assert.deepEqual(calls,['GET','GET','GET','GET','POST']);
  run("learningUI.disconnect();scannerKey='test-only-key'");
  await reopen();
  assert.equal(calls.length,6);
});
