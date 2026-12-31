import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {screen} from './screen.mjs';
import {local,code,origin} from './local.mjs';
import worker from '../../worker.mjs';

async function viewer(t) {
  const page=await screen(t,local(t),'#draft='+code);
  page.ready();
  return page;
}

test('U02 브라우저 단축키는 수순 유지, 일반 방향키는 복기',async t=>{
  const {w,get,run}=await viewer(t);
  get('pass').click();
  assert.equal(run('n'),1);
  const key=(key,opts={})=>w.document.body.dispatchEvent(
    new w.KeyboardEvent('keydown',{key,bubbles:true,...opts}));
  for(const modifier of ['altKey','ctrlKey','metaKey','shiftKey']){
    key('ArrowLeft',{[modifier]:true});
    assert.equal(run('n'),1,modifier);
  }
  key('ArrowLeft');
  assert.equal(run('n'),0);
  key('ArrowRight');
  assert.equal(run('n'),1);
  key('Home');
  assert.equal(run('n'),0);
});

for(const failure of ['network','decode','http']){
  test('A01 음성 로드 실패 후 다음 입력에서 복구 '+failure,async t=>{
    const {w,run}=await viewer(t);
    const failed=run('callCheckMale.src');
    const count=new Map();
    let first=true;
    w.fetch=async url=>{
      count.set(url,(count.get(url)||0)+1);
      if(first && url===failed){
        if(failure==='network')throw Error('offline');
        if(failure==='http')return new Response('text',{status:503});
      }
      return new Response(url);
    };
    w.AudioContext=class {
      state='running';
      async decodeAudioData(data){
        const url=new TextDecoder().decode(data);
        if(first && failure==='decode' && url===failed)throw Error('decode');
        return url;
      }
    };
    const start=()=>run('unlock(); Promise.all([...buffers.values()])');
    await start();
    assert.equal(count.get(failed),1);
    first=false;
    await start();
    assert.equal(count.get(failed),2);
    assert.equal(await run('buffers.get(callCheckMale)'),failed);
    assert.equal(count.get(run('stone.src')),1);
    assert.ok(run('sounds.every(track=>trackGain(track)===0.05)'));
  });
}

for(const [message,status] of [['D1_ERROR: private-data',503],['private-data',500]]){
  test('S01 서버 오류 분류와 민감정보 없는 로그 '+status,async t=>{
    const logs=[];
    t.mock.method(console,'error',(...args)=>logs.push(args));
    const res=await worker.fetch(new Request(origin+'/api/position/1?ref=private-data'),{
      DB:{prepare(){throw new Error(message)}}
    });
    assert.equal(res.status,status);
    assert.equal(logs.length,1);
    assert.match(JSON.stringify(logs),/position/);
    assert.doesNotMatch(JSON.stringify(logs)+await res.text(),/private-data/);
  });
}

async function admin(t) {
  const {w,get}=await screen(t,local(t),'','admin');
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  w.confirm=()=>true;
  w.alert=()=>{};
  w.fetch=async()=>Response.json({id:0});
  get('keyField').value='test-only';
  await get('loginPane').onsubmit({preventDefault(){},currentTarget:get('loginPane')});
  assert.equal(get('errorMsg').textContent,'');
  get('inCode').value=code;
  get('apply').click();
  assert.ok(get('outFen').value);
  return {w,get};
}
test('M01 저장 시 HTML 오류 응답은 한국어 안내와 편집 상태 유지',async t=>{
  const {w,get}=await admin(t);
  const before=get('outFen').value;
  w.fetch=async (_,options)=>options.method==='POST'
    ? new Response('<html>upstream</html>',{status:502}) : Response.json({id:0});
  await get('save').onclick();
  assert.match(get('result').textContent,/저장.*확인/);
  assert.doesNotMatch(get('result').textContent,/html|JSON|Unexpected/i);
  assert.equal(get('outFen').value,before);
  assert.equal(get('outLink').value,'');
  assert.equal(w.document.querySelector('main').inert,false);
});
test('M02 손상된 문제를 열어도 기존 배치와 팝업 유지',async t=>{
  const {w,get}=await admin(t);
  const before=get('outFen').value;
  const rows=['bad','HH00g01k',code].map((code,i)=>({id:i+1,code,updated:'2026-12-22'}));
  w.fetch=async()=>Response.json({total:rows.length,hidden:0,rows});
  const loaded=new Promise(resolve=>{
    const observer=new w.MutationObserver(()=>{
      if(get('rows').children.length){observer.disconnect();resolve()}
    });
    observer.observe(get('rows'),{childList:true});
  });
  get('openCatalog').click();
  await loaded;
  for(const i of [0,1]){
    get('rows').children[i].onclick();
    assert.match(get('listStatus').textContent,/배치/);
    assert.equal(get('catalog').open,true);
    assert.equal(get('outFen').value,before);
  }
  get('rows').children[2].onclick();
  assert.equal(get('catalog').open,false);
});
test('C01 공유 스크립트별 캐시 버전 일치', async t=>{
  const read=name=>readFileSync(new URL('../../public/'+name,import.meta.url),'utf8');
  const version=(html,file)=>{
    const tag=html.split(file+'.js?v=')[1]?.split('"')[0];
    assert.ok(tag,file);
    return tag;
  };
  const pages=['admin','index','play','longform','shortboard','scanner','shortform'].map(name=>read(name+'.html'));
  for (const [file,n] of [['position',7],['board-render',7],['boot',4],['controls',5],['setup',5]]) {
    assert.equal(new Set(pages.slice(0,n).map(html=>version(html,file))).size,1,file);
  }
  const view=await viewer(t);
  const page=await screen(t,local(t),'','admin');
  const scripts=[...view.scripts,...page.scripts];
  assert.ok(scripts.some(url=>url.includes('editor.js?v=')));
  const games=scripts.filter(url=>url.includes('game.js?v='));
  assert.equal(games.length,2);
  for(const url of games)assert.equal(version(url,'game'),version(pages[4],'game'));
});

test('M03 불완전한 목록 응답에 기술 오류 노출 방지', async t=>{
  const {w,get}=await admin(t);
  w.fetch=async()=>Response.json({total:2,hidden:0,rows:[{id:1,code,rating:9,updated:'2026-12-22'},{id:2,code,rating:3,updated:'2026-12-22'}]});
  const status=get('listStatus');
  get('openCatalog').click();
  await new Promise(resolve=>{
    const observer=new w.MutationObserver(()=>{
      if(!status.textContent.includes('불러오는 중')){
        observer.disconnect();
        resolve();
      }
    });
    observer.observe(status,{childList:true});
  });
  assert.match(status.textContent,/응답/);
  assert.equal(get('rows').children.length,1);
  assert.match(get('rows').textContent,/제002문/);
});

test('공개 조회는 빈 DB와 랜덤 키 도입 전 DB를 수정 없이 지원',async t=>{
  const {DatabaseSync}=await import('node:sqlite');
  const sql=new DatabaseSync(':memory:');
  t.after(()=>sql.close());
  const DB={prepare(q){
    const stmt=sql.prepare(q);
    return {bind:value=>({first:()=>stmt.get(value)})};
  }};
  const read=path=>worker.fetch(new Request(origin+'/api/position/'+path),{DB});
  const key='key/'+'a'.repeat(32);
  assert.equal((await read('1')).status,404);
  sql.exec('CREATE TABLE bakbo_series_2026(id INTEGER PRIMARY KEY, code TEXT, archived INTEGER)');
  sql.prepare('INSERT INTO bakbo_series_2026 VALUES(1,?,0)').run(code);
  sql.exec('PRAGMA query_only=ON');
  assert.deepEqual(await (await read('1')).json(),{code,rating:null,bikjang:1});
  assert.equal((await read(key)).status,404);
});
