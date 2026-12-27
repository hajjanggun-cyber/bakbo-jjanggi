import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
const read=name=>readFileSync(new URL('../../public/'+name,import.meta.url),'utf8');
test('숏폼 A안은 매니저에서 풀이 모드로 열고 J/H 및 음성 전환과 기존 설정을 유지한다',async t=>{
  const code='HH0'+'03k04c09p10p11p12c67g76C85C';
  const params=new URLSearchParams({draft:code,rating:'2',moves:'7',unit:'p',bikjang:'0'});
  const dom=new JSDOM(read('shortform.html'),{url:'https://test.invalid/shortform?id=002#'+params,runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  const w=dom.window,get=id=>w.document.getElementById(id),calls=[];
  w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({
    fillText(...a){calls.push(a[0])},measureText:s=>({width:s.length*20})
  },{get:(o,k)=>o[k]??(()=>{})});
  w.HTMLImageElement.prototype.decode=async()=>{};
  Object.defineProperty(w.HTMLImageElement.prototype,'naturalWidth',{get:()=>1274});
  w.eval(read('short-layout.js'));
  w.eval([...w.document.scripts].at(-1).textContent+'\nsource.onload()');
  assert.ok(w.document.body.classList.contains('solving'));
  assert.equal(get('solve').getAttribute('aria-pressed'),'true');
  assert.equal(get('bikjangText').textContent,'빅장 없음');
  assert.equal(get('moves').value,'7');
  assert.deepEqual(Array.from(w.BakboShort.board),[70,348,790,874]);
  assert.match(get('live').src,/bikjang=0/);
  get('phase').click();
  assert.equal(get('phase').getAttribute('aria-pressed'),'true');
  assert.ok(calls.includes('정답'));
  const key=code=>w.document.dispatchEvent(new w.KeyboardEvent('keydown',{code,bubbles:true}));
  key('KeyH');assert.ok(w.document.body.classList.contains('clean'));
  key('KeyJ');assert.equal(get('phase').getAttribute('aria-pressed'),'false');
  key('KeyH');assert.ok(!w.document.body.classList.contains('clean'));
  get('female').click();assert.equal(get('voice').value,'female');
  get('male').click();assert.equal(get('voice').value,'male');
  get('quiz').click();assert.ok(!w.document.body.classList.contains('solving'));
  assert.equal(get('storage').hidden,false);
  assert.equal(get('moves').value,'7');
  assert.equal(get('run').disabled,false);
  assert.equal(get('seek').children.length,4);
});
