import test from 'node:test';
import assert from 'node:assert/strict';
import {screen} from './screen.mjs';
import {local,code} from './local.mjs';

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
      assert.equal(destination,'/thumbnail');
      assert.deepEqual(received,{vertical,title:'새 문제',firstHan:true,rating:i+1,level,board:'data:image/png;base64,fixture'});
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
