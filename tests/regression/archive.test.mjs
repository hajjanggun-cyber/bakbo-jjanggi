import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const python = process.env.PYTHON || (process.platform==='win32'?'python':'python3');
const result = JSON.parse(execFileSync(python, [
  fileURLToPath(new URL('./archive.py', import.meta.url))
], {encoding:'utf8'}));
test('대조 롱폼 합본 SHA-256 및 ZIP 내부 CRC',()=>{
  assert.equal(result.hash_ok,true);
  assert.equal(result.bad,null);
});
test('T01 롱폼 배포본과 기준 소스 및 기물 일치',()=>{
  assert.deepEqual(result.differences,[],
    [result.archive,result.source,...result.differences].join(' / '));
});
