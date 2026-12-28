import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=name=>readFileSync(new URL('../../public/'+name,import.meta.url),'utf8');
const shared=read('position.js');
// Exercise the parser generated for the actual standalone OBS export.
const exportParser=read('shortform.html').match(/function obsPositionSource\(\)\{[\s\S]*?\n\}/)[0];
const embedded=runInNewContext(shared+'\n'+exportParser+'\nobsPositionSource()');
const decode=(source,input)=>runInNewContext(source+'\nJSON.stringify(decodeBoard(input))',{input});
const sample='3k3C1/9/9/9/3C3R1/7R1/3PE4/6rh1/3EAK3/7r1 b - - 0 1 | 선수:한 | 승리:한 | 남쪽:한 | 빅장:없음';

test('H04 공통·숏폼 FEN · 문제번호 보존과 기존 배치 호환',()=>{
  const fen=sample;
  const original=JSON.parse(decode(shared,fen));
  assert.equal(decode(embedded,fen),JSON.stringify(original));
  for(const number of ['6','006','1001','999999999']){
    const fen=sample+' | 문제번호:'+number;
    for(const source of [shared,embedded]){
      assert.deepEqual(JSON.parse(decode(source,fen)),{...original,problemNumber:number.padStart(3,'0')});
    }
  }
});
test('H04 공통·숏폼 FEN · 잘못된 번호 및 차례 충돌 거부',()=>{
  for(const fen of [sample+' | 문제번호:X',sample+' | 문제번호:1234567890',sample.replace(' b ',' w ')+' | 문제번호:003']){
    for(const source of [shared,embedded])assert.throws(()=>decode(source,fen),/설정 포함 FEN|차례/);
  }
});

test('공통·OBS 배치코드 · 양 진영 및 빅장 설정 왕복과 잘못된 입력 거부',()=>{
  for(const source of [shared,embedded]){
    for(const side of ['HH','HC','CH','CC']){
      for(const flag of ['', '0','1']){
        for(const board of ['03k30r85g','04g59r86k']){
          const input=side+flag+board;
          const result=runInNewContext(source+`
            const p=decodeBoard(input);
            if(validation(p.a)) throw Error(validation(p.a));
            encodeBoard(p.a,p.h,p.w,p.bikjang);
          `,{input});
          assert.equal(result,input);
        }
      }
    }
    assert.throws(()=>decode(source,'HH03k03g'),/겹치/);
    assert.throws(()=>decode(source,'HH03k90g'),/배치 코드/);
  }
});
