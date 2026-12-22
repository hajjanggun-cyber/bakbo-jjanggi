import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInContext} from 'node:vm';
import {JSDOM,VirtualConsole} from 'jsdom';

test('대조 스캐너 8행 6열 한 궁을 병으로 교체한 뒤 선택 완료',t=>{
  const read=name=>readFileSync(new URL('../../public/'+name,import.meta.url),'utf8');
  const console=new VirtualConsole();
  const errors=[];
  console.on('jsdomError',e=>errors.push(e.message));
  const dom=new JSDOM(read('scanner.html'),{runScripts:'outside-only',virtualConsole:console});
  const w=dom.window;
  t.after(()=>w.close());
  // 사진 인식·그리기를 제외하고 실제 버튼과 이벤트로 편집 흐름을 확인한다.
  w.HTMLCanvasElement.prototype.getContext=()=>null;
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  const run=text=>runInContext(text,dom.getInternalVMContext());
  for(const name of ['position.js','scanner.js'])run(read(name));
  const get=id=>w.document.getElementById(id);
  function put(index,name){
    get('grid').querySelectorAll('button')[index].click();
    assert.equal(get('dlg').open,true);
    [...get('palette').children].find(b=>b.querySelector('small').textContent===name).click();
    assert.equal(get('dlg').open,false);
  }
  put(3,'한 궁');
  put(85,'초 궁');
  put(68,'한 궁');
  put(68,'한 병');
  assert.equal(run('encodeBoard(board,true,true)'),'HH03g68p85k');
  assert.equal(run('flipped'),false);
  assert.equal(get('result').hidden,true);
  get('complete').click();
  assert.deepEqual(errors,[]);
  assert.equal(get('code').value,'HH104k21p86g');
  assert.equal(get('fen').value,'3k5/9/9/9/9/9/9/5p3/9/4K4 b - - 0 1 | 선수:한 | 승리:한 | 남쪽:한 | 빅장:있음');
  put(21,'한 차');
  assert.equal(get('result').hidden,true);
  assert.equal(get('fen').value,'');
  assert.deepEqual(errors,[]);
});
