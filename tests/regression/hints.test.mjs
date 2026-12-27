import test from 'node:test';
import assert from 'node:assert/strict';
import {local,code} from './local.mjs';

test('힌트 저장, 구형 수정 보존, 공개 API 제외, 배치 변경 초기화',async t=>{
 const db=local(t);
 const row=await db.create({moves:5,unit:'h'});
 assert.equal(row.moves,5);
 const updated=await db.update(row,{rating:4});
 assert.equal(updated.unit,'h');
 const view=await (await db.read()).json();
 assert.ok(!('unit' in view || 'moves' in view));
 const other=await db.update(updated,{code:'CC'+code.slice(2)});
 assert.deepEqual([other.moves,other.unit],[null,null]);
});
test('힌트 진영과 기물 존재, 횟수 범위, 초 마 검증',async t=>{
 const db=local(t);
 for(const fields of [{moves:0},{moves:1000},{moves:1.5},{unit:'s'},{unit:'E'},{unit:'hh'}])
  assert.equal((await db.post({id:null,expectedId:1,code,...fields})).status,400);
 const row=await db.create({code:'CC03k46m57p84g',unit:'m',moves:2});
 assert.equal(row.unit,'m');
 const clear=await db.update(row,{unit:null,moves:null});
 assert.deepEqual([clear.moves,clear.unit],[null,null]);
});

import {screen} from './screen.mjs';
test('매니저 힌트 저장·새 이름·불러오기·미저장 전달과 초기화', async t=>{
 const db=local(t);
 const {w,get,run}=await screen(t,db,'','admin');
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false};
 w.confirm=()=>true;
 w.prompt=(_,suggested)=>suggested;
 w.alert=msg=>assert.fail(msg);
 w.fetch=(path,options)=>db.request(path,options.body?JSON.parse(options.body):undefined);
 get('keyField').value='test-only';
 await get('loginPane').onsubmit({preventDefault(){},currentTarget:get('loginPane')});
 get('inCode').value=code;
 get('apply').click();
 const sides=()=>[...w.document.querySelectorAll('.stats strong img')].map(img=>[img.getAttribute('src'),img.alt]);
 assert.deepEqual(sides(),Array(3).fill(['/assets/han-king.png','한']));
 get('inCode').value='HC0'+code.slice(2);
 get('apply').click();
 assert.deepEqual(sides(),[['/assets/han-king.png','한'],['/assets/han-king.png','한'],['/assets/cho-king.png','초']]);
 assert.equal(w.document.querySelector('.stats div:last-child strong').textContent,'미적용');
 get('inCode').value=code;
 get('apply').click();
 get('ratingStars').children[2].click();
 get('hintMoves').value='5';
 get('hintPickerButton').click();
 assert.equal(get('hintOptions').hidden,false);
 assert.deepEqual([...get('hintOptions').children].map(b=>b.dataset.piece),[...get('hintUnit').options].map(o=>o.value));
 get('hintOptions').querySelector('[data-piece="h"]').click();
 assert.equal(get('hintOptions').hidden,true);
 assert.equal(get('hintUnit').value,'h');
 for(const link of ['longLink','shortLink']){
   const fragment=new URLSearchParams(get(link).hash.slice(1));
   assert.equal(fragment.get('unit'),'h');
   assert.equal(fragment.get('moves'),'5');
 }
 assert.match(get('openComment').hash,/^#draft=/);
 assert.doesNotMatch(get('openComment').href,/moves|unit/);
 assert.equal(get('copyLink').disabled,true);
 await get('save').onclick();
 assert.match(get('outLink').value,/play\?id=001$/);
 await get('addressMode').onclick();
 assert.match(get('outLink').value,/play\?key=[a-f0-9]{32}$/);
 const link1=get('outLink').value;
 assert.equal(get('addressMode').textContent,'고정주소');
 assert.equal(get('openComment').href,link1);
 await get('addressMode').onclick();
 assert.match(get('outLink').value,/play\?id=001$/);
 assert.equal(get('addressMode').textContent,'랜덤주소');
 assert.match(get('outFen').value,/문제번호:001$/);
 assert.equal(get('openComment').href,get('outLink').value);
 assert.equal(get('copyLink').disabled,false);
 await get('archive').onclick();
 assert.equal(get('outLink').value,'');
 assert.match(get('outLink').placeholder,/비공개/);
 assert.equal(get('copyLink').disabled,true);
 assert.match(get('openComment').hash,/^#draft=/);
 await get('archive').onclick();
 await get('saveAs').onclick();
 assert.match(get('outLink').value,/play\?id=002$/);
 await get('addressMode').onclick();
 assert.match(get('outLink').value,/play\?key=[a-f0-9]{32}$/);
 assert.notEqual(get('outLink').value,link1);
 get('create').click();
 assert.equal(get('commentAddress').hidden,false);
 assert.equal(get('openComment').hasAttribute('href'),false);
 assert.equal(get('copyLink').disabled,true);
 assert.equal(get('previewLink'),null);
 assert.equal(get('hintMoves').value,'');
 const loaded=new Promise(resolve=>{
   const obs=new w.MutationObserver(()=>{if(get('rows').children.length===2){obs.disconnect();resolve()}});
   obs.observe(get('rows'),{childList:true});
 });
 get('openCatalog').click();await loaded;
 get('rows').children[0].click();
 assert.deepEqual([get('hintMoves').value,get('hintUnit').value],['5','h']);
 get('hintMoves').value='7';get('hintMoves').oninput();
 assert.equal(get('outLink').value,'');
 run('Object.defineProperty(source,"naturalWidth",{value:1274});paint=(a,c)=>{c.toDataURL=()=>"data:image/png;base64,fixture"}');
 w.HTMLCanvasElement.prototype.getContext=()=>({lineTo(){},clip(){},drawImage(){}});
 w.HTMLCanvasElement.prototype.toDataURL=()=>'data:image/png;base64,piece';
 let payload;
 w.open=()=>({sessionStorage:{setItem(k,v){assert.equal(k,'bakbo:media');payload=JSON.parse(v)}},
   location:{replace(url){assert.equal(url,'/media?v=intro1')}},close(){assert.fail()}});
 for(const vertical of [true,false]){
   get(vertical?'shortMedia':'longMedia').click();
   assert.deepEqual([payload.moves,payload.unit,payload.vertical,payload.name,payload.rating],[7,'h',vertical,'마',3]);
 }
 get('inCode').value='CC03k46m57p84g';get('apply').click();
 assert.deepEqual([get('hintMoves').value,get('hintUnit').value],['','']);
 assert.deepEqual([...get('hintUnit').options].map(o=>o.value),['','k','m']);
 assert.deepEqual(sides(),[['/assets/han-king.png','한'],['/assets/cho-king.png','초'],['/assets/cho-king.png','초']]);
 get('hintPickerButton').click();
 assert.deepEqual([...get('hintOptions').children].map(b=>b.dataset.piece),['','k','m']);
 assert.ok(get('hintOptions').querySelector('[data-piece="m"] img').src.startsWith('data:image/png'));
 get('hintOptions').querySelector('[data-piece="m"]').click();
 assert.equal(get('hintUnit').value,'m');
 assert.equal(get('hintUnitName').hidden,true);
 assert.equal(get('hintUnitName').textContent,'마'); // Accessible name remains.
 assert.equal(get('hintArt').hidden,false);
 // Every available piece is icon-only; an unselected value retains its text.
 get('hintPickerButton').click();
 for(const button of get('hintOptions').children){
   const item=[...get('hintUnit').options].find(o=>o.value===button.dataset.piece);
   assert.equal(button.getAttribute('aria-label'),item.textContent);
   assert.equal(button.textContent,item.value?'':'미설정');
   assert.equal(button.querySelectorAll('img').length,item.value?1:0);
 }
 get('hintOptions').querySelector('[data-piece=""]').click();
 assert.equal(get('hintUnitName').hidden,false);
 assert.equal(get('hintUnitName').textContent,'미설정');
 assert.equal(get('hintArt').hidden,true);
});
