import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const read=path=>readFileSync(new URL('../../public/'+path,import.meta.url),'utf8');
function dir(name){
  const contents=new Map(),children=new Map();
  const missing=()=>Object.assign(Error('missing'),{name:'NotFoundError'});
  return {name,kind:'directory',contents,children,
    async queryPermission(){return 'granted'},
    async *values(){},
    async getDirectoryHandle(name,{create}={}){
      if(!children.has(name)){assert.equal(create,true);children.set(name,dir(name))}
      return children.get(name);
    },
    async getFileHandle(name,{create}={}){
      if(!contents.has(name)&&!create)throw missing();
      return {async createWritable(){return {async write(bytes){contents.set(name,bytes)},async close(){}}}};
    }
  };
}

test('롱폼 해설·정답, 숏폼 정답 안내판 PNG·장기알 힌트·마무리 C안·개별 다운로드·ZIP 순서',async()=>{
  const root=dir('11 박보장기 OBS 녹화');
  const savedGlobals=new Map();
  const expose=(key,value)=>{
    if(!savedGlobals.has(key))savedGlobals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
    Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
  };
  try{
    for(const vertical of [false,true]){
      const dom=new JSDOM(read('media.html'),{url:'https://test.invalid/media',runScripts:'outside-only'});
      const w=dom.window,get=id=>w.document.getElementById(id),calls=[];
      assert.equal(w.document.title,'10초다운');
      assert.equal(w.document.querySelector('link[rel=icon]').getAttribute('href'),'/favicon-download.svg');
      try{
        const nop=()=>{};
        const context=new Proxy({
          measureText:s=>({width:s.length*20,actualBoundingBoxAscent:20,actualBoundingBoxDescent:10}),
          fillText(...args){calls.push(Object.assign(['text',...args,this.fillStyle,this.font],{align:this.textAlign}))},
          arc(...args){calls.push(['arc',...args])},
          translate(...args){calls.push(['translate',...args])},
          scale(...args){calls.push(['scale',...args])},
          roundRect(...args){calls.push(['roundRect',...args])},
          drawImage(...args){calls.push(['image',...args])},
          fill(){calls.push(['fill',this.fillStyle])},
          stroke(){calls.push(['stroke',this.strokeStyle,this.lineWidth])},
          moveTo(...args){calls.push(['move',...args])},
          lineTo(...args){calls.push(['line',...args])}
        },{get:(o,k)=>o[k]??nop});
        w.HTMLCanvasElement.prototype.getContext=()=>context;
        w.HTMLCanvasElement.prototype.toBlob=fn=>fn(new Blob([new Uint8Array([1,2,3])]));
        w.HTMLImageElement.prototype.decode=async()=>{};
        Object.defineProperty(w.document,'fonts',{value:{load:async()=>[{}]}});
        w.sessionStorage.setItem('bakbo:media',JSON.stringify({
          vertical,title:'제002문',firstHan:true,winHan:true,moves:13,name:'병',rating:3,level:'중수',
          board:'data:image/png;base64,fixture',art:'data:image/png;base64,fixture'
        }));
        w.showDirectoryPicker=async()=>root;
        for(const [key,value] of Object.entries({window:w,document:w.document,sessionStorage:w.sessionStorage,
          localStorage:w.localStorage,Image:w.Image,Option:w.Option,cancelAnimationFrame:nop,
          createImageBitmap:async()=>({}),Worker:class {
            postMessage({total}){calls.push(['frames',total]);this.onmessage({data:{bytes:new Uint8Array([4,5,6])}})}
            terminate(){}
          }}))expose(key,value);
        w.eval(read('vendor/fflate.js'));expose('fflate',w.fflate);
        await import('../../public/media.js?intro-test='+vertical);
        for(let i=0;i<100&&w.document.querySelector('main').hidden;i++)await new Promise(r=>setTimeout(r,5));
        assert.equal(w.document.querySelector('main').hidden,false,get('error').textContent);
        assert.equal(w.document.title,'10초다운');
        assert.equal(get('duration').value,vertical?'5':'10');
        assert.equal(get('time').textContent,vertical?'0.0 / 5초':'0.0 / 10초');
        assert.equal(get('seek').max,vertical?'150':'300');
        const rows=[...w.document.querySelectorAll('.item')];
        assert.deepEqual(rows.map(r=>r.firstElementChild.textContent),[
          '카운트다운','힌트 1','힌트 2',...(vertical?[]:['해설']),'정답','마무리 화면']);
        assert.equal(get('preview').width,vertical?1080:1920);
        assert.equal(get('preview').height,vertical?1920:1080);
        if(vertical){
          assert.ok(calls.some(([op,src,...rect])=>op==='image' && src.src==='data:image/png;base64,fixture' &&
            rect.join()==='0,0,790,874'));
          assert.ok(calls.some(([op,src,...at])=>op==='image' && src instanceof w.HTMLCanvasElement &&
            src.width===790 && src.height===874 && at.join()==='70,478'));
        }
        if(vertical)assert.ok(calls.some(c=>c[0]==="text"&&c[1]==="빅장 있음"));
        if(vertical){
          assert.ok(calls.some(c=>c[0]==='translate'&&c[1]===197&&c[2]===1335));
          for(const line of ['실제 놓아보기는','[박보장기 놀이터]를','검색하세요'])
            assert.ok(calls.some(c=>c[0]==='text'&&c[1]===line));
          assert.ok(!calls.some(c=>c[0]==='text'&&c[1]==='고정댓글창 링크'));
        }else{
          assert.ok(calls.some(c=>c.join()==='roundRect,20,35,464,108,7'));
          assert.ok(calls.some(c=>c.join()==='move,1453,35'));
          assert.ok(calls.some(c=>c.join()==='line,1900,52'));
          assert.ok(!calls.some(c=>c[0]==='text'&&c[1]==='실제 놓아보기는'));
          assert.ok(calls.some(c=>c[0]==='text'&&c[1]==='고정댓글창 링크'));
          assert.ok(calls.some(c=>c[0]==='image'&&c.slice(2).join(',')==='496,27,928,1026'));
        }
        for(const [index,label] of (vertical?[[3,'정답']]:[[3,'해설'],[4,'정답']])){
          calls.length=0;rows[index].firstElementChild.click();
          assert.ok(calls.some(c=>c[0]==='text'&&c[1]===label));
          if(vertical){
            assert.ok(calls.some(c=>c.join()==='translate,0,130'));
            assert.ok(calls.some(c=>c.join()==='translate,197,1335'));
            assert.ok(calls.some(c=>c.join()==='scale,0.46,0.46'));
            // Divider x=318, right edge x=858. The mock measures 20px per character.
            const center=(318+858)/2, start=center-'확인하세요'.length*20/2;
            const notice=calls.filter(c=>c[0]==='text'&&[1281,1335,1389].includes(c[3]));
            assert.deepEqual(notice.map(c=>[c.align,...c.slice(1)]),[
              ['center','함정수와 해설은',center,1281,490,'#fffdf2','700 39px Bakbo'],
              ['center','[박보장기 놀이터]에서',center,1335,490,'#ffe58e','700 44px Bakbo'],
              ['left','확인',start,1389,'#ffe58e','700 39px Bakbo'],
              ['left','하세요',start+'확인'.length*20,1389,'#fffdf2','700 39px Bakbo']
            ]);
            assert.ok(!calls.some(c=>c[0]==='text'&&c[1]==='초'));
          }else{
            assert.ok(calls.some(c=>c.join()==='translate,240,540'));
            assert.ok(calls.some(c=>c.join()==='scale,1,1'));
            assert.ok(calls.some(c=>c[0]==='arc'&&c[3]===166.5));
          }
          assert.ok(!calls.some(c=>c[0]==='text'&&['정답을 확인해 보겠습니다','실제 놓아보기는'].includes(c[1])));
        }
        calls.length=0;rows[1].firstElementChild.click();
        assert.ok(calls.some(c=>c[0]==='text'&&c[1].includes('총 25수')));
        assert.ok(calls.some(c=>c[0]==='image'&&c[1]?.src?.endsWith('han-king.png')));
        calls.length=0;rows[2].firstElementChild.click();
        assert.ok(calls.some(c=>c[0]==='text'&&c[1]==='첫 기물은'));
        assert.ok(!calls.some(c=>c[0]==='text'&&c[1]==='병'));
        // Ending settings must still select the final row after inserting explanation.
        // The approved C panel is longform-only; its outer bottom edge aligns with the bottom-row Cho king octagon.
        calls.length=0;
        get('endingReset').click();
        if(vertical){
          assert.ok(!calls.some(c=>c[0]==='roundRect'));
          assert.ok(calls.some(c=>c[0]==='text'&&c[1]==='더 많은 박보 문제는?'&&c[3]===1431));
          assert.ok(calls.some(c=>c[0]==='text'&&c[1]==='박보장기 놀이터'&&c[3]===1496));
        }else{
          assert.ok(calls.some(c=>c[0]==='roundRect'&&c[1]===19&&c[2]===798&&c[3]===456&&c[4]===222&&c[5]===20));
          assert.ok(calls.some(c=>c[0]==='fill'&&c[1]==='#496e64'));
          assert.ok(calls.some(c=>c[0]==='stroke'&&c[1]==='#f1dfa3'&&c[2]===4));
          assert.ok(calls.some(c=>c[0]==='text'&&c[1]==='더 많은 박보 문제는?'&&c[3]===855&&c[4]===425));
          assert.ok(calls.some(c=>c[0]==='text'&&c[1]==='박보장기 놀이터'&&c[3]===968&&c[4]===432));
          assert.ok(calls.some(c=>c[0]==='move'&&c[2]===909));
          // game.js paint(): margin=97, step=135, Cho king=109, octagon radius=.54*w.
          const kingBottom=Math.round(27+(97+9*135+109*.54*Math.cos(Math.PI/8))*1026/(2*97+9*135));
          assert.equal(798+222+4/2,kingBottom);
        }
        assert.equal(rows.at(-1).firstElementChild.getAttribute('aria-pressed'),'true');
        const expected=vertical?['10초.mp4','힌트1.png','힌트2.png','정답.png','마무리.png']:
          ['10초.mp4','힌트1.png','힌트2.png','해설.png','정답.png','마무리.png'];
        for(let i=0;i<rows.length;i++){
          await rows[i].lastElementChild.onclick();
          if(i===0)assert.ok(calls.some(c=>c[0]==='frames'&&c[1]===(vertical?150:300)));
          assert.ok(get('status').classList.contains('saved'),get('status').textContent);
          assert.equal(get('status').querySelector('.saved-path').textContent,
            ['Desktop',root.name,'002',...(vertical?['short']:[]),expected[i]].join(String.fromCharCode(92)));
        }
        const prompts=[];
        w.confirm=msg=>{prompts.push(msg);return true};
        await rows.at(-2).lastElementChild.onclick(); // overwrite the same answer PNG
        await get('zip').onclick();
        assert.ok(get('status').classList.contains('saved'),get('status').textContent);
        const problem=root.children.get('002'),dest=vertical?problem.children.get('short'):problem;
        const zip='박보장기_제002문_'+(vertical?'숏폼':'롱폼')+'.zip';
        assert.deepEqual([...dest.contents.keys()],[...expected,zip]);
        assert.deepEqual(prompts,['기존 파일이 있습니다.\n정답.png\n덮어쓰겠습니까?']);
        const original=dest.contents.get(zip);
        w.confirm=msg=>{prompts.push(msg);return false};
        await get('zip').onclick();
        assert.equal(prompts.at(-1),'기존 파일이 있습니다.\n'+zip+'\n덮어쓰겠습니까?');
        assert.match(get('status').textContent,/취소/);
        assert.equal(dest.contents.get(zip),original);
        assert.ok(!get('status').classList.contains('saved'));
        const archive=w.fflate.unzipSync(dest.contents.get(zip));
        assert.deepEqual(Object.keys(archive),expected);
        for(const name of expected)assert.deepEqual(Array.from(archive[name]),Array.from(dest.contents.get(name)));
      }finally{w.close()}
    }
  }finally{
    for(const [key,descriptor] of savedGlobals)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
  }
});
