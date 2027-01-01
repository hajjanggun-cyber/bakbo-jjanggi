import test from 'node:test';
import assert from 'node:assert/strict';
import {local,code} from './local.mjs';

const extended = bit => code.slice(0,2)+bit+code.slice(2);

test('D01 신규 저장도 명시적 비공개를 존중', async t => {
  const db = local(t);
  const row = await db.create({archived:true});
  assert.deepEqual([row.archived,(await db.read()).status],[1,404]);
});

test('D01 공개 상태 오류는 기존 revision과 비공개를 유지', async t => {
  const db = local(t);
  const original = await db.hidden();
  const {id,revision} = original;
  for (const archived of [null,0,'false']) {
    assert.equal((await db.post({id,revision,code,archived})).status,400);
    assert.equal((await db.read()).status,404);
  }
  const row = await db.update(original,{archived:false});
  assert.equal(row.revision,revision+1);
});

test('D03 상충하는 빅장 설정 거부, 기존 문제 변경 없음', async t => {
  const db = local(t);
  const original = await db.create({bikjang:false,rating:4});
  const {id,revision} = original;
  for (const bit of [0,1]) {
    const r = await db.post({id,revision,code:extended(bit),bikjang:!bit,rating:2});
    assert.equal(r.status,400);
  }
  const row = await db.update(original,{code:extended(1),bikjang:true});
  assert.deepEqual([row.code,row.bikjang,row.rating],[code,1,4]);
});

test('D02 초 선수 99자 수정 및 구형 코드 복원', async t => {
  const db = local(t);
  const row = await db.create();
  const full = 'CC00r01h02E03A05A06h07E08r13g19C25C27p29p31p33p35p54s56s58s60s62s64c70c76k81R82e83m84a86a87e88m89R';
  const updated = await db.update(row,{code:'CC0'+full.slice(2),bikjang:false});
  assert.deepEqual([updated.code,updated.bikjang],[full,0]);
});
