import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read = name => readFileSync(new URL('../../public/'+name,import.meta.url),'utf8');
const factory = runInNewContext(read('board-render.js')+'\nBakboBoard');
const source = {naturalWidth:1274};
const initial = runInNewContext(read('setup.js')+'\nstart', {
  location:{search:'',hash:''}, URLSearchParams, document:{body:{hasAttribute:()=>false}}
});

function render(create, board, selected=null, han=false) {
  const calls=[], highlights=[];
  const ctx=new Proxy({
    drawImage(image,...args) {
      assert.equal(image,source);
      if(args[2]===args[3]) calls.push(args);
    },
    stroke(){if(this.lineWidth===7) highlights.push(this.strokeStyle)}
  },{get:(obj,key)=>obj[key]??(()=>{})});
  const canvas={getContext:()=>ctx};
  create(source).paint(board,canvas,selected,han);
  assert.deepEqual([canvas.width,canvas.height],[1274,1409]);
  return {calls,highlights};
}

test('공통 장기판 · 32기물과 반전 배치의 원본 자르기·좌표 및 독립 OBS 동등성',()=>{
  const offline=runInNewContext('('+factory.toString()+')');
  const sprite={
    g:[634,217,110],r:[99,102,79],h:[233,103,80],E:[372,103,80],C:[234,328,80],
    A:[508,106,65],p:[908,437,68],k:[630,968,109],R:[100,1083,80],m:[369,1080,79],
    e:[236,1082,80],c:[236,859,80],a:[506,1083,65],s:[637,747,68]
  };
  assert.equal(Object.keys(initial).length,32);
  assert.equal(new Set(Object.values(initial)).size,14);
  const reversed=Object.fromEntries(Object.entries(initial).map(([i,c])=>[89-i,c]));
  for(const board of [{},initial,reversed]){
    const result=render(factory,board);
    assert.deepEqual(result,render(offline,board));
    assert.deepEqual(result.calls,Object.entries(board).map(([i,c])=>{
      const [u,v,w]=sprite[c];
      return [u-w/2,v-w/2,w,w,97+135*(i%9)-w/2,97+135*Math.floor(i/9)-w/2,w,w];
    }));
  }
});

test('공통 장기판 · 선택한 진영의 테두리는 해당 기물에만 나타난다',()=>{
  assert.deepEqual(render(factory,initial).highlights,[]);
  assert.deepEqual(render(factory,initial,0,true).highlights,['#ff4630','#ff4630']);
  assert.deepEqual(render(factory,initial,89,false).highlights,['#adff42','#adff42']);
  assert.deepEqual(render(factory,{},0,true).highlights,[]);
});
