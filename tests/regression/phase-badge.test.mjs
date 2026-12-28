import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInContext} from 'node:vm';
import {JSDOM} from 'jsdom';
const read=name=>readFileSync(new URL('../../public/'+name,import.meta.url),'utf8');

for(const bikjang of [true,false]){
  test('롱폼 초기 배지 숨김 및 J/버튼 순환, A안 빅장 '+(bikjang?'있음':'없음'),async t=>{
    const dom=new JSDOM(read('longform.html'),{
      url:'https://test.invalid/longform?id=011',runScripts:'outside-only'});
    const w=dom.window,get=id=>w.document.getElementById(id),calls=[];
    t.after(()=>w.close());
    w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({
      fillText(...a){calls.push(['text',...a])},
      roundRect(...a){calls.push(['roundRect',...a])},
      translate(...a){calls.push(['translate',...a])},
      moveTo(...a){calls.push(['move',...a])},
      lineTo(...a){calls.push(['line',...a])},
      clearRect(...a){calls.push(['clearRect',...a])}
    },{get:(o,k)=>o[k]??(()=>{})});
    w.HTMLImageElement.prototype.decode=async()=>{};
    Object.defineProperty(w.document,'fonts',{value:{load:async()=>[{}]}});
    const run=s=>runInContext(s,dom.getInternalVMContext());
    for(const file of ['long-header.js','phase-badge.js','controls.js','position.js','setup.js'])run(read(file));
    run('given={rating:2,bikjang:'+bikjang+'};firstHan=true;winHan=true;activeId="011";');
    run([...w.document.scripts].at(-1).textContent);
    assert.ok(get('phaseBadge').hidden);
    const frame=get('frame'),board=get('board');
    get('stage').hidden=false;
    for(let i=0;i<30&&!frame.classList.contains('header-raster');i++)await new Promise(r=>setTimeout(r,5));
    assert.ok(frame.classList.contains('header-raster'));
    for(const x of [20]){
      assert.ok(calls.some(c=>c[0]==='roundRect'&&c.slice(1).join() === [x,35,464,108,7].join()));
      for(const [cx,cy,sx,sy] of [[x+8,43,1,1],[x+456,43,-1,1],[x+8,135,1,-1],[x+456,135,-1,-1]]){
        assert.ok(calls.some(c=>c[0]==='move'&&c[1]===cx&&c[2]===cy+sy*18));
        assert.ok(calls.some(c=>c[0]==='line'&&c[1]===cx+sx*18&&c[2]===cy));
      }
    }
    assert.ok(!calls.some(c=>c[0]==='roundRect'&&c[1]===1436));
    assert.ok(calls.some(c=>c.join()==='move,1453,35'));
    assert.ok(calls.some(c=>c.join()==='line,1900,52'));
    assert.ok(calls.some(c=>c[0]==='roundRect'&&c.slice(1).join() === '1484,150,372,78,17'));
    assert.ok(calls.some(c=>c[0]==='text'&&c[1]==='빅장 '+(bikjang?'있음':'없음')&&c[2]===1670&&c[3]===189));
    assert.ok(!calls.some(c=>c[0]==='text'&&['해설','정답'].includes(c[1])));
    const key=code=>w.document.dispatchEvent(new w.KeyboardEvent('keydown',{code,bubbles:true}));
    for(const word of ['해설','정답','']){
      calls.length=0;
      if(word==='정답')get('phaseToggle').click();else key('KeyJ');
      assert.equal(get('phaseBadge').hidden,!word);
      assert.equal(get('phaseBadge').textContent,word);
      assert.deepEqual(calls[0],['clearRect',69,369,342,342]);
      if(word){
        assert.ok(calls.some(c=>c[0]==='translate'&&c[1]===240&&c[2]===540));
        assert.ok(calls.some(c=>c[0]==='text'&&c[1]===word));
      }else assert.equal(calls.length,1);
      assert.equal(get('board'),board);
      assert.equal(board.parentElement,frame);
    }
    key('KeyH');assert.ok(w.document.body.classList.contains('clean'));
    key('KeyH');assert.ok(!w.document.body.classList.contains('clean'));
  });
}
