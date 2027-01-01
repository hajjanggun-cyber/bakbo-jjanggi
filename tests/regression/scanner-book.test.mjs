import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInContext} from 'node:vm';
import {JSDOM} from 'jsdom';
const read=n=>readFileSync(new URL('../../public/'+n,import.meta.url),'utf8');
function page(t){
  const dom=new JSDOM(read('scanner.html'),{runScripts:'outside-only',url:'https://test.invalid'});
  t.after(()=>dom.window.close());
  const w=dom.window;
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  w.confirm=()=>true;
  const make=(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)});
  const ctx={createImageData:make,getImageData:(x,y,w,h)=>make(w,h),drawImage(){},putImageData(){},
    fill(){},stroke(){},rect(){},strokeRect(){},beginPath(){},arc(){}};
  w.HTMLCanvasElement.prototype.getContext=()=>ctx;
  const run=s=>runInContext(s,dom.getInternalVMContext());
  for(const tag of w.document.scripts)run(read(tag.getAttribute('src').split('?')[0]));
  run("canvas.width=360;canvas.height=400;im=ctx.createImageData(360,400);im.data.fill(255);el('rotatePhoto').disabled=false");
  return run;
}
test('책 사진 4점 투영과 희미한 기물 0개 수동 배치 학습, 180도 대응',t=>{
  const run=page(t);
  run(`
    const q=[[20,20],[340,20],[340,380],[20,380]];
    const skew=[[24,12],[336,20],[349,385],[9,391]];
    const map=BookScan.mapping(skew);
    for(let y=134;y<147;y++)for(let x=54;x<60;x++)
      im.data.set([42,42,42,255],4*(y*360+x));
    const scanBook=()=>BookScan.analyze(im,q,library);
    const one=scanBook();
  `);
  assert.ok(run("skew.every(([x,y],i)=>{const [u,v]=map(+(i===1||i===2),+(i>=2));return Math.hypot(x-u,y-v)<.01})"));
  assert.equal(run("BookScan.valid(q.slice().reverse())"),false);
  assert.equal(run("Object.keys(one.result.board).length"),0);
  assert.equal(run("Object.keys(one.possible).length"),1);
  run(`el('scanMode').value='book';scan([0,0,359,399],q);chosen=28;setPiece('R');el('rotatePhoto').click();
       const rows=PieceLearning.collect(samples,original,board,flipped);
       library=rows.map(r=>({...r,...PieceLearning.unpack(r.mask)}));`);
  assert.equal(run("rows.length"),1);
  assert.equal(run("rows[0].changed"),true);
  assert.equal(run("scanBook().result.board[28]"),'R');
});
test('크롭 취소·적용·원본 복원 및 빅장 설정 유지',t=>{
  const run=page(t);
  run(`PhotoCrop.setSource({width:360,height:400});bikjang=false;el('scanMode').value='web';
       board={4:'g',85:'k'};el('cropStart').click();el('cropCancel').click()`);
  assert.equal(run('board[4]'),'g');
  run("el('cropStart').click();el('cropApply').click()");
  assert.equal(run("im.width+'x'+im.height"),'288x320');
  assert.equal(run('historyList.length'),0);
  run("el('cropRestore').click()");
  assert.equal(run("im.width+'x'+im.height"),'360x400');
  assert.equal(run('bikjang'),false);
});

test('책 사진 굵은 격자 모서리와 빈 궁성 대각선, 실제 획 구분',t=>{
  const run=page(t);
  run(`
    const printed={width:420,height:460,data:new Uint8ClampedArray(420*460*4)};
    function drawGrid(thickness){
      printed.data.fill(255);
      const line=a=>a>=-Math.floor(thickness/2)&&a<Math.ceil(thickness/2);
      for(let y=-4;y<=364;y++)for(let x=-4;x<=324;x++){
        const palace=y>180?360-y:y;
        if((y>=0&&y<=360&&line(x-40*Math.round(x/40)))||
           (x>=0&&x<=320&&line(y-40*Math.round(y/40)))||
           (x>=120&&x<=200&&palace>=0&&palace<=80&&(line(x-120-palace)||line(200-x-palace))))
          printed.data.set([30,30,30,255],4*((y+50)*420+x+50));
      }
      return BookScan.autoCorners(printed);
    }
    const expected=[[50,50],[370,50],[370,410],[50,410]];
  `);
  for(const width of [1,2,3,4,5,6]){
    const q=run('globalThis.cornersFound=drawGrid('+width+')');
    assert.ok(q.every(([x,y],i)=>Math.hypot(x-run('expected['+i+'][0]'),y-run('expected['+i+'][1]'))<2),'격자 '+width);
    assert.equal(run('Object.keys(BookScan.analyze(printed,cornersFound,[]).result.board).length'),0,'빈 판 '+width);
  }
  run(`
    drawGrid(2);
    for(let y=-11;y<=11;y++)for(let x=-11;x<=11;x++)
      if(Math.abs(x)===8||Math.abs(y)===7)printed.data.set([160,20,20,255],4*((90+y)*420+210+x));
  `);
  assert.ok(run('BookScan.analyze(printed,expected,[]).result.board[13]'));
});

test('같은 학습 획도 궁성 밖에서는 궁·사로 확정하지 않는다',t=>{
  const run=page(t);
  run(`
    const q=[[20,20],[340,20],[340,380],[20,380]];
    for(const [cx,cy] of [[60,140],[180,60]])
      for(let y=-6;y<=6;y++)for(let x=-6;x<0;x++)
        im.data.set([42,42,42,255],4*((cy+y)*360+cx+x));
    const sample=BookScan.analyze(im,q,[]).possible[28];
  `);
  for(const c of 'gkAa'){
    const board=run("BookScan.analyze(im,q,[{...sample,c:'"+c+"'}]).result.board");
    assert.equal(board[13],c);
    assert.equal(board[28],undefined);
  }
});
