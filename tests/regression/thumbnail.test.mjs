import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {screen} from './screen.mjs';
import {local,code} from './local.mjs';

test('콘텐츠 제작 버튼 3행 2열: 썸네일·MP4/PNG·촬영과 버튼별 기존 색상',t=>{
  const read=path=>readFileSync(new URL('../../public/'+path,import.meta.url),'utf8');
  const {window:w}=new JSDOM(read('admin.html'));
  t.after(()=>w.close());
  const grid=w.document.querySelector('.production-grid');
  const buttons=[...grid.children];
  assert.deepEqual(buttons.map(el=>[el.id,el.textContent.trim()]),[
    ['longCover','롱폼 썸네일 생성'],['shortCover','숏폼 썸네일 생성'],
    ['longMedia','롱폼 MP4/PNG'],['shortMedia','숏폼 MP4/PNG'],
    ['longLink','롱폼 촬영'],['shortLink','숏폼 촬영']
  ]);
  const style=w.document.createElement('style');
  style.textContent=read('studio.css');w.document.head.append(style);
  assert.deepEqual(buttons.slice(0,4).map(el=>w.getComputedStyle(el).backgroundColor),
    ['rgb(81, 68, 57)','rgb(81, 68, 57)','rgb(37, 69, 160)','rgb(84, 37, 133)']);
  assert.ok(buttons.slice(0,4).every(el=>el.disabled));
  assert.ok(buttons.slice(4).every(el=>el.tagName==='A' && el.target==='_blank'));
});

test('대조 썸네일 새 창에 현재 문제 배치와 수동 난이도를 격리 전달', async t=>{
  const {w,get,run}=await screen(t,local(t),'','admin');
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  w.confirm=()=>true;
  w.alert=()=>{};
  const requests=[];
  w.fetch=async(path,options)=>{
    requests.push({path,method:options.method});
    return Response.json({id:0});
  };
  get('keyField').value='test-only';
  await get('loginPane').onsubmit({preventDefault(){},currentTarget:get('loginPane')});
  assert.equal(get('longCover').disabled,true);
  assert.equal(get('shortCover').disabled,true);
  get('inCode').value=code;
  get('apply').click();
  assert.equal(get('longCover').disabled,false);
  let opened=0, received, destination, key;
  w.open=()=>{
    opened++;
    return {sessionStorage:{setItem(k,v){key=k;received=JSON.parse(v)}},
      location:{replace(url){destination=url}},close(){assert.fail('창 닫힘')}};
  };
  get('longCover').click();
  assert.equal(opened,0);
  assert.match(get('result').textContent,/난이도/);
  // 캔버스 픽셀 자체는 브라우저 시각 검사에서 확인한다. 여기서는 전달 계약만 검사한다.
  run('Object.defineProperty(source,"naturalWidth",{value:1274}); paint=(a,c)=>{window.painted={...a};c.toDataURL=()=>"data:image/png;base64,fixture"}');
  const fen=get('outFen').value;
  for (const [i,level] of ['입문','초보','중수','고수','초고수'].entries()){
    get('ratingStars').children[i].click();
    for (const vertical of [false,true]){
      get(vertical?'shortCover':'longCover').click();
      assert.equal(key,'bakbo:cover');
      assert.equal(destination,'/thumbnail?v=coverC1');
      assert.deepEqual(received,{...(vertical?{regions:JSON.parse(run('JSON.stringify(pieceRegions(window.painted))'))}:{}),vertical,title:'새 문제',firstHan:true,rating:i+1,level,board:'data:image/png;base64,fixture'});
      assert.equal(run('encodeBoard(window.painted,firstHan,winHan)'),code);
    }
  }
  assert.equal(get('outFen').value,fen);
  assert.equal(requests.some(r=>r.method==='POST'),false);
  get('inCode').value='invalid';
  get('inCode').dispatchEvent(new w.Event('input'));
  assert.equal(get('longCover').disabled,true);
  assert.equal(get('shortCover').disabled,true);
});


test('썸네일 JPG·PNG 다운로드 완료 B안과 중복 저장 경로',async t=>{
  function directory(name){
    const files=new Map(),children=new Map();
    return {name,kind:'directory',files,children,
      async queryPermission(){return 'granted'},
      async *values(){},
      async getDirectoryHandle(name,{create}={}){
        if(!children.has(name)){assert.equal(create,true);children.set(name,directory(name))}
        return children.get(name);
      },
      async getFileHandle(name,{create}={}){
        if(!files.has(name)&&!create)throw Object.assign(Error('missing'),{name:'NotFoundError'});
        return {async createWritable(){return {async write(blob){files.set(name,blob)},async close(){}}}};
      }
    };
  }
  const root=directory('11 박보장기 OBS 녹화');
  const data={title:'제001문',level:'중수',firstHan:true,rating:3,board:'data:image/png;base64,fixture'};
  for(const vertical of [false,true]){
    const dom=new JSDOM(readFileSync(new URL('../../public/thumbnail.html',import.meta.url),'utf8'),{url:'https://test.invalid/thumbnail',runScripts:'outside-only'});
    const w=dom.window,get=id=>w.document.getElementById(id);
    t.after(()=>w.close());
    const nop=()=>{};
    const drawn=[],drawRects=[];
    const ctx=new Proxy({
      fillText(...args){drawn.push(args[0])},
      drawImage(...args){drawRects.push(args)},
      measureText:s=>({width:s.length*20,actualBoundingBoxAscent:15,actualBoundingBoxDescent:4}),
      createLinearGradient:()=>({addColorStop:nop})
    },{get:(o,k)=>o[k]??nop});
    w.HTMLCanvasElement.prototype.getContext=()=>ctx;
    w.HTMLCanvasElement.prototype.toBlob=fn=>fn(new Blob([new Uint8Array([1,2,3])]));
    w.HTMLImageElement.prototype.decode=async()=>{};
    Object.defineProperty(w.document,'fonts',{value:{load:async()=>[{}]}});
    w.sessionStorage.setItem('bakbo:cover',JSON.stringify({...data,vertical}));
    w.showDirectoryPicker=async()=>root;
    for(const [key,value] of Object.entries({window:w,document:w.document,sessionStorage:w.sessionStorage,Image:w.Image})){
      const previous=Object.getOwnPropertyDescriptor(globalThis,key);
      Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
      t.after(()=>previous?Object.defineProperty(globalThis,key,previous):delete globalThis[key]);
    }
    await import('../../public/thumbnail.js?status-test='+vertical);
    for(let i=0;i<100&&get('png').disabled;i++)await new Promise(r=>setTimeout(r,5));
    assert.equal(get('png').disabled,false,get('status').textContent);
    assert.equal(w.document.title,'썸네일');
    assert.equal(w.document.querySelector('link[rel=icon]').getAttribute('href'),'/favicon-thumbnail.svg');
    assert.equal(drawn.includes('[박보장기 놀이터]'),false);
    assert.equal(drawn.includes('박보장기 놀이터'),vertical);
    assert.ok(drawn.includes('당신의') && drawn.includes('첫 수는?'));
    if(vertical){
      assert.ok(drawRects.some(([src,...rect])=>src.src===data.board && rect.join()==='0,0,790,874'));
      assert.ok(drawRects.some(([src,...at])=>src instanceof w.HTMLCanvasElement &&
        src.width===790 && src.height===874 && at.join()==='70,548'));
    }
    if(vertical){
      const preset=get('preset'),custom=get('custom');
      assert.equal(preset.value,'직접 입력');
      assert.equal(custom.value,'당신의 첫 수는?');
      assert.equal(new Set([...preset.options].map(o=>o.text)).size,58);
      assert.equal(preset.options[1].text,'고수라면 풀어봐!');
      assert.equal(preset.options[54].text,'소름 돋는 외통수');
      for(let i=1;i<preset.length;i++){
        preset.selectedIndex=i;
        preset.onchange();
        assert.equal(drawn.slice(-2).join(' '),preset.value);
      }
      custom.value='직접\n입력';
      custom.oninput();
      assert.equal(preset.selectedIndex,0);
      assert.deepEqual(drawn.slice(-2),['직접','입력']);
      get('reset').onclick();
      assert.equal(custom.value,'당신의 첫 수는?');
    }
    const base='썸네일';
    const prompts=[];
    w.confirm=msg=>{prompts.push(msg);return true};
    for(const [ext,suffix] of [['jpg',''],['png',''],['png','']]){
      await get(ext).onclick();
      const filename=base+suffix+'.'+ext;
      const parts=['Desktop',root.name,'001',...(vertical?['short']:[]),filename];
      assert.ok(get('status').classList.contains('saved'),get('status').textContent);
      assert.equal(get('status').querySelector('.saved-heading').textContent,'✓ 다운로드 완료');
      assert.equal(get('status').querySelector('.saved-path').textContent,parts.join(String.fromCharCode(92)));
      const problem=root.children.get('001'),target=vertical?problem.children.get('short'):problem;
      assert.ok(target.files.has(filename));
    }
    assert.deepEqual(prompts,['기존 파일이 있습니다.\n'+base+'.png\n덮어쓰겠습니까?']);
    const problem=root.children.get('001'),target=vertical?problem.children.get('short'):problem;
    const before=target.files.get(base+'.jpg');
    w.confirm=msg=>{prompts.push(msg);return false};
    await get('jpg').onclick();
    assert.equal(prompts.at(-1),'기존 파일이 있습니다.\n'+base+'.jpg\n덮어쓰겠습니까?');
    assert.equal(target.files.get(base+'.jpg'),before);
    assert.match(get('status').textContent,/취소/);
    assert.equal(target.files.size,2);
  }
});
