import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import * as folderFiles from '../../public/zip-folder.js';
const read=name=>readFileSync(new URL('../../public/'+name,import.meta.url),'utf8');
test('숏폼 수동 처음으로 버튼만 B안 청록색 이중 굵기 테두리',t=>{
  const {window:w}=new JSDOM(read('shortform.html'));
  t.after(()=>w.close());
  const first=w.document.querySelector('[data-move=first]');
  const prev=w.document.querySelector('[data-move=prev]');
  const original=w.getComputedStyle(first).borderColor;
  w.document.body.classList.add('manual');
  const style=w.getComputedStyle(first);
  assert.equal(style.borderColor,'rgb(140, 241, 190)');
  assert.equal(style.borderWidth,'1px');
  assert.equal(style.boxShadow,'inset 0 0 0 1px #8cf1be');
  assert.equal(style.color,'rgb(140, 241, 190)');
  assert.equal(style.backgroundColor,w.getComputedStyle(prev).backgroundColor);
  assert.equal(w.getComputedStyle(prev).borderColor,original);
  first.disabled=true;
  assert.equal(w.getComputedStyle(first).opacity,'0.5');
  w.document.body.classList.remove('manual');
  assert.equal(w.getComputedStyle(first).borderColor,original);
});

test('숏폼 B안 기본 수동 조작부와 별도 출제·내보내기 경로를 유지한다',async t=>{
  const code='HH0'+'03k04c09p10p11p12c67g76C85C';
  const params=new URLSearchParams({draft:code,rating:'2',moves:'7',unit:'p',bikjang:'0'});
  function fixture(mode=''){
  const dom=new JSDOM(read('shortform.html'),{url:'https://test.invalid/shortform?id=002'+mode+'#'+params,runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  const w=dom.window,get=id=>w.document.getElementById(id),calls=[];
  const long=new JSDOM(read('longform.html'));
  t.after(()=>long.window.close());
  assert.equal(w.document.querySelector('link[rel=icon]')?.getAttribute('href'),long.window.document.querySelector('link[rel=icon]').getAttribute('href'));
  assert.equal(w.document.title,'숏폼촬영');
  w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({
    getImageData:()=>({data:new Uint8ClampedArray(790*874*4)}),
    fillText(...a){calls.push(a[0])},measureText:s=>({width:s.length*20})
  },{get:(o,k)=>o[k]??(()=>{})});
  w.HTMLImageElement.prototype.decode=async()=>{};
  Object.defineProperty(w.HTMLImageElement.prototype,'naturalWidth',{get:()=>1274});
  w.eval(read('short-layout.js'));
  w.eval(read('short-header.js'));
  w.eval(read('phase-badge.js'));
  const script=[...w.document.scripts].at(-1).textContent;
  w.eval(read('position.js')+'\n'+read('board-render.js')+'\n'+script.replace("await import('./zip-folder.js?v=10')","await Promise.resolve(window.exportModuleForTest)")+'\nsource.onload()');
  return {w,get,calls};
  }
  let {w,get,calls}=fixture();
  assert.ok(w.document.body.classList.contains('manual'));
  assert.ok(w.document.body.classList.contains('solving'));
  assert.equal(get('solvePanel').hidden,false);
  assert.ok(get('solvePanel').contains(get('num')));
  assert.equal(get('fetch').textContent,'열기');
  for(const el of w.document.querySelectorAll('.legacy-only,#phase,#audio,#bikjangText'))
    assert.equal(w.getComputedStyle(el).display,'none',el.id||el.className);
  assert.equal(get('solve').getAttribute('aria-pressed'),'true');
  assert.equal(get('bikjangText').textContent,'빅장 없음');
  assert.ok(calls.includes('빅장 없음'));
  assert.equal(get('moves').value,'7');
  assert.deepEqual(Array.from(w.BakboShort.board),[70,478,790,874]);
  assert.match(get('live').src,/bikjang=0/);
  assert.ok(!calls.includes('문제 풀이')&&!calls.includes('정답'));
  const key=code=>w.document.dispatchEvent(new w.KeyboardEvent('keydown',{code,bubbles:true}));
  key('KeyJ');
  assert.equal(get('phase').getAttribute('aria-pressed'),'true');
  assert.ok(calls.includes('정답'));
  key('KeyH');assert.ok(w.document.body.classList.contains('clean'));
  calls.length=0;key('KeyJ');assert.equal(get('phase').getAttribute('aria-pressed'),'false');
  assert.ok(!calls.includes('정답')&&!calls.includes('문제 풀이'));
  key('KeyH');assert.ok(!w.document.body.classList.contains('clean'));
  get('female').click();assert.equal(get('voice').value,'female');
  get('male').click();assert.equal(get('voice').value,'male');
  key('KeyM');assert.equal(get('audio').getAttribute('aria-pressed'),'false');
  key('KeyM');assert.equal(get('audio').getAttribute('aria-pressed'),'true');
  get('quiz').click();assert.ok(w.document.body.classList.contains('solving'));
  // A failed lookup must leave the compact dock available for another lookup.
  w.eval("set("+JSON.stringify({num:"999",code:"",moves:"",unit:"",rating:null,t1:25,t2:30,t3:35})+")");
  assert.equal(get('solvePanel').hidden,false);
  assert.ok([...w.document.querySelectorAll('[data-move]')].every(button=>button.disabled));
  w.eval("set("+JSON.stringify({num:"002",code,moves:"",unit:"",rating:2,t1:25,t2:30,t3:35})+")");
  assert.ok(w.document.body.classList.contains('solving'));
  assert.match(get('live').src,/draft=/);
  ({w,get,calls}=fixture('&mode=quiz'));
  assert.ok(!w.document.body.classList.contains('manual'));
  assert.ok(!w.document.body.classList.contains('solving'));
  assert.equal(w.getComputedStyle(get('storage')).display,'block');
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
  const html=await new Promise((resolve,reject)=>{
    const reader=new w.FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(reader.error);
    reader.readAsText(saved.get('Bakbo_OBS_002.html'));
  });
  const offline=new JSDOM(html,{runScripts:'outside-only'}).window;
  t.after(()=>offline.close());
  const embedded=offline.document.getElementById('layoutScript');
  assert.ok(!embedded.hasAttribute('src'));
  offline.eval(embedded.textContent);
  const source=offline.document.createElement('canvas'),draws=[];
  offline.HTMLCanvasElement.prototype.getContext=()=>({drawImage(...args){draws.push(args)}});
  const scaled=offline.BakboScaleShortBoard(source);
  assert.deepEqual([scaled.width,scaled.height],[790,874]);
  assert.deepEqual(draws,[[source,0,0,790,874]]);
  assert.deepEqual([...saved.keys()],['002.json','Bakbo_OBS_002.html']);
  assert.deepEqual(folders,Array(6).fill(['002','short']).flat());
});

test('숏폼 두 줄 제목·선수·빅장 영역이 장기판 위에서 겹치지 않는다',()=>{
  const dom=new JSDOM("",{runScripts:"outside-only"});
  try{
    dom.window.eval(read("short-layout.js"));
    dom.window.eval(read("short-header.js"));
    const draw=dom.window.BakboShortHeader;
    for(const bikjang of [true,false]){
      const rows=new Map(),plates=[];
      function box(x,y,width,height){
        assert.ok(x>=70 && x+width<=860 && y+130-height/2>0 && y+130+height/2<478);
        const end=rows.get(y)??70;
        assert.ok(x>=end);
        rows.set(y,x+width);
      }
      const ctx={translate(x,y){assert.deepEqual([x,y],[0,130])},save(){},restore(){},beginPath(){},fill(){},stroke(){},closePath(){},moveTo(){},lineTo(){},
        roundRect(...args){plates.push(args)},
        drawImage(_,x,y,width,height){box(x,y+height/2,width,height)},
        fillText(value,x,y,max){
          box(x-max/2,y,max,parseInt(this.font.split(' ')[1]));
          if(value.startsWith('빅장'))assert.equal(value,bikjang?'빅장 있음':'빅장 없음');
        }};
      draw(ctx,{title:'제1001문',rating:5,bikjang});
      assert.deepEqual([...rows.keys()],[130,252]);
      assert.deepEqual(plates,[[70,70,790,120,7],[656,217,204,70,35]]);
    }
  }finally{dom.window.close()}
});


test('숏폼 제목판 A안 금색 전통 격자 문양은 네 모서리에서만 대칭으로 그린다',()=>{
  const dom=new JSDOM("",{runScripts:"outside-only"});
  try{
    dom.window.eval(read("short-layout.js"));
    dom.window.eval(read("short-header.js"));
    let current=[],strokes=[];
    const ctx={translate(x,y){assert.deepEqual([x,y],[0,130])},save(){},restore(){},beginPath(){current=[]},fill(){},closePath(){},
      roundRect(){},drawImage(){},fillText(){},
      moveTo(x,y){current.push(['M',x,y])},lineTo(x,y){current.push(['L',x,y])},
      stroke(){strokes.push({color:this.strokeStyle,width:this.lineWidth,points:current})}};
    dom.window.BakboShortHeader(ctx,{title:'제1001문',rating:5,bikjang:false});
    // Four orthogonal, mirrored corner ornaments, all inside the existing 790×120 plate.
    const ornaments=strokes.filter(s=>s.color==='#f3d273' && s.points.length>0);
    assert.equal(ornaments.length,4);
    const anchors=[[80,80,1,1],[850,80,-1,1],[80,180,1,-1],[850,180,-1,-1]];
    let first;
    for(const [i,{points,width}] of ornaments.entries()){
      const [x,y,sx,sy]=anchors[i];
      const normalized=points.map(([cmd,px,py])=>[cmd,(px-x)*sx||0,(py-y)*sy||0]);
      assert.equal(width,3);
      assert.ok(normalized.every(([,u,v])=>u>=0&&u<=30&&v>=0&&v<=30));
      assert.equal(normalized.filter(([command])=>command==='M').length,3);
      assert.ok(normalized.some(([,u])=>u===30)&&normalized.some(([,u,v])=>v===30));
      if(i===0)first=normalized;else assert.deepEqual(normalized,first);
    }
    assert.match(read('shortform.html'),/short-header\.js\?v=shortSafe1/);
    assert.match(read('media.js'),/short-header\.js\?v=shortSafe1/);
    // The entry and its board scaling dependencies must share the current cache revision.
    const editor = new JSDOM(read('media.html'));
    try {
      const entries = editor.window.document.querySelectorAll('script[type="module"][src^="/media.js"]');
      assert.equal(entries.length,1);
      assert.equal(entries[0].getAttribute('src'),'/media.js?v=sharpC1');
    } finally { editor.window.close(); }
    assert.match(read('media.js'),/short-layout\.js\?v=sharpC1'/);
    assert.match(read('media.js'),/clock\.js\?v=sharpC1'/);
  }finally{dom.window.close()}
});

test('숏폼 C안은 장기알 안쪽만 보정하고 채널 변화량을 10 이하로 제한한다',t=>{
  const {window:w}=new JSDOM('',{runScripts:'outside-only'});
  t.after(()=>w.close());
  w.eval(read('short-layout.js'));
  const data=new Uint8ClampedArray(790*874*4).fill(180);
  const at=x=>(100*790+x)*4;
  for(const x of [100,119,150]) data[at(x)]=40;
  const original=data.slice();
  const ctx={drawImage(){},getImageData:()=>({data}),putImageData(){}};
  w.HTMLCanvasElement.prototype.getContext=()=>ctx;
  w.BakboScaleShortBoard({width:1580,height:1748},[[201,201,80]]);
  assert.equal(ctx.imageSmoothingQuality,'high');
  assert.ok(data[at(100)]<40);
  for(let p=0;p<data.length;p++) {
    if(data[p]===original[p])continue;
    const pixel=p>>2;
    assert.ok(Math.hypot(pixel%790-100,Math.floor(pixel/790)-100)<18.4);
    assert.ok(p%4!==3 && Math.abs(data[p]-original[p])<=10);
  }
});
