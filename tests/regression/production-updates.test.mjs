import test from 'node:test';
import assert from 'node:assert/strict';
import {local,code} from './local.mjs';
import {screen} from './screen.mjs';
test('새 랜덤 주소와 숫자 주소는 모두 조회, 기존 링크와 공개 상태는 수정 이후 유지',async t=>{
  const db=local(t);
  const existing=await db.create();
  const next=await db.save({id:null,expectedId:2,code,randomLink:true},201);
  assert.match(next.public_key,/^[a-f0-9]{32}$/);
  const path='/api/position/key/'+next.public_key;
  assert.equal((await db.request('/api/position/2')).status,200);
  const response=await db.request(path);
  assert.equal(response.status,200);
  assert.deepEqual(Object.keys(await response.json()).sort(),['bikjang','code','rating']);
  const page=await screen(t,db,'?key='+next.public_key);
  page.ready();
  (await screen(t,db,'?id=002')).ready();
  const updated=await db.update(next,{rating:4});
  assert.equal(updated.public_key,next.public_key);
  assert.equal((await db.request(path)).status,200);
  assert.equal((await db.read()).status,200);
  const archived=await db.update(updated,{archived:true});
  assert.equal((await db.request(path)).status,404);
  assert.equal((await db.request('/api/position/2')).status,404);
  assert.equal((await db.read()).status,200);
  assert.equal((await db.request('/api/position/key/invalid')).status,404);
  const republished=await db.update(archived,{archived:false});
  assert.equal(republished.public_key,next.public_key);
  assert.equal((await db.request(path)).status,200);
  assert.equal((await db.request('/api/position/2')).status,200);
  assert.equal(existing.public_key,null);
});
test('다른 번호로 저장은 취소 시 변경 없이 지정 대상만 덮어쓰고 공개 링크 보존',async t=>{
  const db=local(t);
  const a=await db.create({rating:1});
  const second=await db.save({id:null,expectedId:2,code,randomLink:true,archived:true},201);
  const {w,get}=await screen(t,db,'','admin');
  w.confirm=()=>true;w.prompt=()=>'002';w.alert=m=>assert.fail(m);
  w.fetch=(p,o)=>db.request(p,o.body?JSON.parse(o.body):undefined);
  get('keyField').value='test-only';
  await get('loginPane').onsubmit({preventDefault(){},currentTarget:get('loginPane')});
  get('inCode').value='CC03k46m57p84g';get('apply').click();
  w.confirm=()=>false;
  await get('saveAs').onclick();
  let target=(await (await db.request('/api/manage?series=2026&page=1&id=2')).json()).rows[0];
  assert.equal(target.revision,second.revision);
  w.confirm=()=>true;
  await get('saveAs').onclick();
  target=(await (await db.request('/api/manage?series=2026&page=1&id=2')).json()).rows[0];
  assert.equal(target.code,'CC03k46m57p84g');
  assert.equal(target.public_key,second.public_key);
  assert.equal(target.archived,1);
  assert.equal(target.revision,second.revision+1);
  assert.equal((await (await db.read()).json()).code,a.code);
  assert.match(get('outFen').value,/문제번호:002$/);
  assert.equal(w.decodeBoard(get('outFen').value).problemNumber,'002');
  assert.equal(get('outLink').value,'');
});
for(const bikjang of [true,false]){
  test('놓아보기 A-2 한 줄 헤더 및 B안 채널 로고 · 빅장 '+(bikjang?'있음':'없음'),async t=>{
    const db=local(t);
    await db.create({bikjang});
    // Both the old root and current /play links share the header.
    for(const route of ['play','index']){
      const page=await screen(t,db,'?id=001',route);page.ready();
      const status=page.get('viewerBikjang'),header=status.parentElement;
      assert.equal(status.textContent,'빅장 '+(bikjang?'있음':'없음'));
      assert.equal(header.tagName,'HEADER');
      assert.equal(status.previousElementSibling.tagName,'H1');
      assert.equal(status.previousElementSibling.lastElementChild.id,'condition');
      assert.equal(page.w.document.title,'놓아보기');
      assert.match(page.w.document.querySelector('link[rel=icon]').getAttribute('href'),/favicon-play\.svg/);
      const link=page.get('viewerChannelLink');
      assert.equal(status.nextElementSibling,link);
      assert.equal(header.lastElementChild,link);
      assert.equal(link.href,'https://www.youtube.com/channel/UCQzNurLhUt-dXmVrkGIkNug');
      assert.equal(link.target,'_blank');
      assert.match(link.rel,/noopener/);
      assert.match(link.getAttribute('aria-label'),/유튜브 채널 클릭/);
      assert.equal(link.querySelector('img').getAttribute('src'),'/assets/viewer-channel-logo.webp');
      assert.equal(link.querySelector('img').alt,'박보 클릭');
      assert.equal(page.get('viewerTopLinks'),null);
      assert.equal(page.w.document.querySelector('img[src*="viewer-channel-banner"]'),null);
    }
  });
}
test('한수쉼: 실제 쉰 쪽 궁만 애니메이션, 순서와 판 유지, 무음 차단',async t=>{
  const db=local(t);await db.create({bikjang:false});
  const {w,run,get}=await screen(t,db,'?id=001');
  const noop=()=>{};
  w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({},{get:()=>noop});
  w.Element.prototype.animate=function(){
    return {cancel(){},onfinish:null};
  };
  const spoken=[];
  w.HTMLMediaElement.prototype.play=function(){spoken.push(this.src);return Promise.resolve()};
  run('Object.defineProperty(source,"naturalWidth",{value:1274});');
  const saved=run('JSON.stringify(states[0].a)');
  get('pass').click();
  assert.equal(get('board').querySelector('[data-pass-king]').dataset.passKing,'g');
  assert.equal(run('n'),1);
  assert.equal(run('JSON.stringify(states[n].a)'),saved);
  assert.match(spoken.at(-1),/pass-male\.wav/);
  run('voice="female"');
  get('pass').click();
  assert.equal(get('board').querySelector('[data-pass-king]').dataset.passKing,'k');
  assert.equal(get('board').querySelectorAll('[data-pass-king]').length,1);
  assert.equal(run('n'),2);
  assert.equal(spoken.length,2);assert.match(spoken.at(-1),/pass\.wav/);
  get('muteSound').checked=true;get('muteSound').onchange();
  get('pass').click();
  assert.equal(spoken.length,2);assert.equal(run('n'),3);
  get('first').click();
  assert.equal(get('board').querySelector('[data-pass-king]'),null);
  assert.equal(run('JSON.stringify(states[n].a)'),saved);
});

for (const conflict of [true, false]) {
  test('H01 새 이름으로 현재 번호 지정 · '+(conflict?'다른 창의 최신 변경 보호':'수정 버전 일치 시 확인 후 저장'), async t => {
    const db=local(t);
    const {w,get}=await screen(t,db,'','admin');
    const warnings=[], confirmations=[];
    w.alert=message=>warnings.push(message);
    w.confirm=message=>{ confirmations.push(message); return true; };
    w.prompt=()=> '001';
    w.fetch=(path,opts)=>db.request(path,opts.body?JSON.parse(opts.body):undefined);
    get('keyField').value='test-only';
    await get('loginPane').onsubmit({preventDefault(){},currentTarget:get('loginPane')});
    get('inCode').value=code;
    get('apply').click();
    get('ratingStars').children[0].click();
    await get('save').onclick();
    const read=async()=> (await (await db.request('/api/manage?series=2026&id=1')).json())[0];
    const initial=await read();
    assert.ok(initial.public_key);
    get('ratingStars').children[2].click();
    const other=conflict?await db.update(initial,{rating:5,archived:true}):null;
    await get('saveAs').onclick();
    const result=await read();
    if(conflict){
      assert.deepEqual(result,other);
      assert.match(get('result').textContent,/다른 창에서 수정/);
      assert.equal(get('ratingStars').children[2].getAttribute('aria-pressed'),'true');
      assert.equal((await db.request('/api/position/key/'+initial.public_key)).status,404);
    }else{
      assert.match(confirmations.at(-1),/001.*덮어/);
      assert.deepEqual(warnings,[]);
      assert.equal(result.rating,3);
      assert.equal(result.revision,initial.revision+1);
      assert.equal(result.public_key,initial.public_key);
    }
  });
}

test('키 없는 공개 문제에 필요할 때만 랜덤 키 발급, 경쟁 요청 재사용 및 공개·수정 보호',async t=>{
  const db=local(t);
  const a=await db.create({rating:2});
  const issue=(id,revision,base=a)=>db.request('/api/manage?series=2026&link=1',{id,revision,base});
  assert.equal((await issue(a.id,a.revision+1)).status,409);
  const first=await (await issue(a.id,a.revision)).json();
  assert.match(first.public_key,/^[a-f0-9]{32}$/);
  assert.equal(first.revision,a.revision);
  const second=await (await issue(a.id,a.revision)).json();
  assert.deepEqual(second,first);
  const recorded=(await (await db.request('/api/manage?series=2026&page=1&id=1')).json()).rows[0];
  assert.deepEqual({...recorded,public_key:null},a);
  assert.deepEqual(await (await db.read()).json(),await (await db.request('/api/position/key/'+first.public_key)).json());
  const hidden=await db.update(recorded,{archived:true});
  assert.equal((await issue(hidden.id,hidden.revision,hidden)).status,409);
  assert.equal((await db.read()).status,404);
  assert.equal((await db.request('/api/position/key/'+first.public_key)).status,404);
});

test('매니저 A-2: 구형 공개 문제 랜덤주소 발급·복사·전환·수정 차단',async t=>{
  const db=local(t);
  const old=await db.create({rating:2});
  const {w,get}=await screen(t,db,'','admin');
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  w.confirm=()=>true;
  w.alert=m=>assert.fail(m);
  const copied=[];
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>copied.push(text)}});
  const calls=[];
  w.fetch=(p,o)=>{calls.push(p);return db.request(p,o.body?JSON.parse(o.body):undefined)};
  get('keyField').value='test-only';
  await get('loginPane').onsubmit({preventDefault(){},currentTarget:get('loginPane')});
  assert.equal(get('addressMode').disabled,true);
  assert.equal(w.document.querySelector('#commentAddress label').textContent,'놓아보기(고정댓글주소)');
  const loaded=new Promise(resolve=>{
    const obs=new w.MutationObserver(()=>{if(get('rows').children.length===1){obs.disconnect();resolve()}});
    obs.observe(get('rows'),{childList:true});
  });
  get('openCatalog').click();await loaded;
  get('rows').children[0].click();
  assert.match(get('outLink').value,/play\?id=001$/);
  assert.equal(get('addressMode').disabled,false);
  assert.equal(get('openComment').nextElementSibling,get('addressMode'));
  await get('copyLink').onclick();
  assert.match(copied.at(-1),/play\?id=001$/);
  await get('addressMode').onclick();
  const keyUrl=get('outLink').value;
  assert.match(keyUrl,/play\?key=[a-f0-9]{32}$/);
  assert.equal(get('openComment').href,keyUrl);
  assert.equal(get('addressMode').textContent,'고정주소');
  await get('copyLink').onclick();
  assert.equal(copied.at(-1),keyUrl);
  await get('addressMode').onclick();
  assert.match(get('outLink').value,/play\?id=001$/);
  await get('addressMode').onclick();
  assert.equal(get('outLink').value,keyUrl);
  assert.equal(calls.filter(p=>p.includes('link=1')).length,1);
  get('ratingStars').children[2].click();
  assert.equal(get('outLink').value,'');
  assert.equal(get('addressMode').disabled,true);
  assert.equal(get('copyLink').disabled,true);
  assert.match(get('openComment').hash,/^#draft=/);
  const current=(await (await db.request('/api/manage?series=2026&page=1&id=1')).json()).rows[0];
  assert.equal(current.revision,old.revision);
  assert.equal(current.rating,old.rating);
});

test('매니저 임시저장 → 목록 → 수정 → 정식 공개 → 임시본 삭제',async t=>{
  const db=local(t),{w,get}=await screen(t,db,'','admin');
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  w.confirm=()=>true;
  w.alert=msg=>assert.fail(msg);
  w.fetch=(path,opts)=>db.request(path,opts.body?JSON.parse(opts.body):undefined);
  get('keyField').value='test-only';
  await get('loginPane').onsubmit({preventDefault(){},currentTarget:get('loginPane')});
  get('inCode').value=code;
  get('apply').click();
  get('ratingStars').children[2].click();
  get('hintMoves').value='5';
  await get('saveDraft').onclick();
  assert.equal(get('status').textContent,'임시 001');
  assert.equal(get('outLink').value,'');
  async function openDraft(){
    get('openCatalog').click();
    get('draftFolder').click();
    await new Promise(resolve=>new w.MutationObserver((_,observer)=>{
      if(get('rows').children.length){observer.disconnect();resolve()}
    }).observe(get('rows'),{childList:true}));
    get('rows').children[0].click();
  }
  get('create').click();
  await openDraft();
  assert.equal(get('hintMoves').value,'5');
  get('hintMoves').value='7';
  await get('saveDraft').onclick();
  await get('save').onclick();
  assert.equal(get('status').textContent,'제001문');
  assert.equal(get('deleteDraft').hidden,true);
  await openDraft();
  assert.equal(get('hintMoves').value,'7');
  await get('deleteDraft').onclick();
  assert.equal(get('status').textContent,'새 문제');
  assert.equal((await db.read()).status,200);
});
