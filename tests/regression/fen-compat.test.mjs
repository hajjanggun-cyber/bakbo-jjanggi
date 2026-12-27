import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=name=>readFileSync(new URL('../../public/'+name,import.meta.url),'utf8');
const shared=read('position.js');
const embedded=read('shortform.html').match(/<script>\s*(const glyphs =[\s\S]*?)\s*const step =/)[1];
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
