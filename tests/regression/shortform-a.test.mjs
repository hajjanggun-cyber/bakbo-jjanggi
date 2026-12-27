import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import * as folderFiles from '../../public/zip-folder.js';
const read=name=>readFileSync(new URL('../../public/'+name,import.meta.url),'utf8');
test('숏폼 A안은 매니저에서 풀이 모드로 열고 J/H 및 음성 전환과 기존 설정을 유지한다',async t=>{
  const code='HH0'+'03k04c09p10p11p12c67g76C85C';
  const params=new URLSearchParams({draft:code,rating:'2',moves:'7',unit:'p',bikjang:'0'});
  const dom=new JSDOM(read('shortform.html'),{url:'https://test.invalid/shortform?id=002#'+params,runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  const w=dom.window,get=id=>w.document.getElementById(id),calls=[];
  const long=new JSDOM(read('longform.html'));
  t.after(()=>long.window.close());
  assert.equal(w.document.querySelector('link[rel=icon]')?.getAttribute('href'),long.window.document.querySelector('link[rel=icon]').getAttribute('href'));
  assert.equal(w.document.title,'숏폼촬영');
  w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({
    fillText(...a){calls.push(a[0])},measureText:s=>({width:s.length*20})
  },{get:(o,k)=>o[k]??(()=>{})});
  w.HTMLImageElement.prototype.decode=async()=>{};
  Object.defineProperty(w.HTMLImageElement.prototype,'naturalWidth',{get:()=>1274});
  w.eval(read('short-layout.js'));
  w.eval(read('phase-badge.js'));
  const script=[...w.document.scripts].at(-1).textContent;
  w.eval(script.replace("await import('./zip-folder.js?v=10')","await Promise.resolve(window.exportModuleForTest)")+'\nsource.onload()');
  assert.ok(w.document.body.classList.contains('solving'));
  assert.equal(get('solve').getAttribute('aria-pressed'),'true');
  assert.equal(get('bikjangText').textContent,'빅장 없음');
  assert.equal(get('moves').value,'7');
  assert.deepEqual(Array.from(w.BakboShort.board),[70,348,790,874]);
  assert.match(get('live').src,/bikjang=0/);
  assert.ok(!calls.includes('문제 풀이')&&!calls.includes('정답'));
  get('phase').click();
  assert.equal(get('phase').getAttribute('aria-pressed'),'true');
  assert.ok(calls.includes('정답'));
  const key=code=>w.document.dispatchEvent(new w.KeyboardEvent('keydown',{code,bubbles:true}));
  key('KeyH');assert.ok(w.document.body.classList.contains('clean'));
  calls.length=0;key('KeyJ');assert.equal(get('phase').getAttribute('aria-pressed'),'false');
  assert.ok(!calls.includes('정답')&&!calls.includes('문제 풀이'));
  key('KeyH');assert.ok(!w.document.body.classList.contains('clean'));
  get('female').click();assert.equal(get('voice').value,'female');
  get('male').click();assert.equal(get('voice').value,'male');
  get('quiz').click();assert.ok(!w.document.body.classList.contains('solving'));
  assert.equal(get('storage').hidden,false);
  assert.equal(get('moves').value,'7');
  assert.equal(get('run').disabled,false);
  assert.equal(get('seek').children.length,4);
  // Browser-independent exercise of hosted export with the real folder write helper.
  const saved=new Map(), folders=[], prompts=[];
  const destination={async getFileHandle(name,{create=false}={}){
    if(!saved.has(name)&&!create)throw Object.assign(Error('missing'),{name:'NotFoundError'});
    return {async createWritable(){return {async write(blob){saved.set(name,blob)},async close(){}}}};
  }};
  const root={name:'11 박보장기 OBS',async getDirectoryHandle(name){
    folders.push(name);
    return {async getDirectoryHandle(sub){folders.push(sub);return destination}};
  }};
  let approve=true;
  w.confirm=msg=>{prompts.push(msg);return approve};
  w.showDirectoryPicker=async()=>root;
  w.exportModuleForTest={...folderFiles,chooseZipFolder:async()=>root,recallZipFolder:async()=>null,
    saveFileToFolder:(dir,name,blob)=>folderFiles.saveFileToFolder(dir,name,blob,w.confirm)};
  w.HTMLCanvasElement.prototype.toDataURL=()=> 'data:image/png;base64,fixture';
  for(const [button,name] of [['json','002.json'],['export','Bakbo_OBS_002.html']]){
    const count=prompts.length;
    await get(button).onclick();
    assert.match(get('info').textContent,/다운로드 완료/);
    assert.equal(prompts.length,count);
    const first=saved.get(name);
    assert.ok(first?.size>0);
    approve=false;
    await get(button).onclick();
    assert.equal(prompts.at(-1),'기존 파일이 있습니다.\n'+name+'\n덮어쓰겠습니까?');
    assert.match(get('info').textContent,/취소/);
    assert.equal(saved.get(name),first);
    approve=true;
    await get(button).onclick();
    assert.match(get('info').textContent,/다운로드 완료/);
    assert.notEqual(saved.get(name),first);
  }
  assert.deepEqual([...saved.keys()],['002.json','Bakbo_OBS_002.html']);
  assert.deepEqual(folders,Array(6).fill(['002','short']).flat());
});
