import test from 'node:test';
import {JSDOM} from 'jsdom';
import assert from 'node:assert/strict';
import { chooseZipFolder, problemFolder, saveFileToFolder as saveWithPrompt, mediaFilename, thumbnailFilename, savedFolderPath, showSavedStatus, showPlainStatus } from '../../public/zip-folder.js';

const saveFileToFolder=(dir,name,data)=>saveWithPrompt(dir,name,data,()=>true);
test('모든 저장 형식: 최초 무확인, 취소 보존, 승인 시 같은 이름으로 교체',async()=>{
  const {dir,contents}=directory();
  for(const name of ['박보장기_제016문_롱폼.zip','인트로.png','10초.mp4','썸네일.jpg','016.json','Bakbo_OBS_016.html']){
    const prompts=[];
    assert.equal(await saveWithPrompt(dir,name,'first',()=>assert.fail('최초 확인')),name);
    for(const ok of [false,true]){
      assert.equal(await saveWithPrompt(dir,name,'next',msg=>{prompts.push(msg);return ok}),ok?name:null);
      assert.equal(contents.get(name),ok?'next':'first');
    }
    assert.deepEqual(prompts,Array(2).fill('기존 파일이 있습니다.\n'+name+'\n덮어쓰겠습니까?'));
  }
  assert.equal(contents.size,6);
});
function missing(){return Object.assign(new Error('missing'),{name:'NotFoundError'})}
function directory({permission='granted',exists=true,files=[]}={}){
  const contents=new Map(files.map(name=>[name,'old']));
  const dir={name:'11 박보장기 OBS',kind:'directory',
    async queryPermission(){return permission},
    async requestPermission(){return permission},
    async *values(){if(!exists)throw missing();for(const name of contents.keys())yield {name}},
    async getFileHandle(name,{create=false}={}){
      if(!exists)throw missing();
      if(!contents.has(name)&&!create)throw missing();
      return {async createWritable(){return {async write(bytes){contents.set(name,bytes)},async close(){}}}};
    }};
  return {dir,contents};
}
test('롱폼 ZIP 처음 선택 시 바탕화면에서 폴더를 선택하고 기억',async()=>{
  const {dir}=directory();let options,remembered;
  const result=await chooseZipFolder(null,{pick:async o=>(options=o,dir),remember:async d=>{remembered=d}});
  assert.equal(options.startIn,'desktop');assert.equal(options.mode,'readwrite');
  assert.equal(result,dir);assert.equal(remembered,dir);
});
test('기억한 폴더 재사용, 삭제 또는 권한 거부 시 재선택',async()=>{
  const {dir}=directory();let picks=0;
  const options={pick:async()=>{picks++;return dir},remember:async()=>{}};
  assert.equal(await chooseZipFolder(dir,options),dir);assert.equal(picks,0);
  assert.equal(await chooseZipFolder(directory({exists:false}).dir,options),dir);
  assert.equal(await chooseZipFolder(directory({permission:'denied'}).dir,options),dir);
  assert.equal(picks,2);
});
test('폴더 선택 취소는 전달하고 명시한 기존 파일만 덮어씀',async()=>{
  const cancelled=Object.assign(new Error('cancel'),{name:'AbortError'});
  await assert.rejects(chooseZipFolder(null,{pick:async()=>{throw cancelled},remember:async()=>{throw Error('unexpected')}}),{name:'AbortError'});
  const {dir,contents}=directory({files:['test.zip','test (1).zip']});
  const bytes=new Uint8Array([1,2,3]);
  assert.equal(await saveFileToFolder(dir,'test.zip',bytes),'test.zip');
  assert.deepEqual(contents.get('test.zip'),bytes);assert.equal(contents.get('test (1).zip'),'old');
  assert.equal(contents.has('test (2).zip'),false);
});

test('문제별 하위 폴더 생성·재사용, 미저장 문제 안전한 폴더명',async()=>{
  const dirs=new Map();
  const root={async getDirectoryHandle(name,options){
    assert.equal(options.create,true);
    if(!dirs.has(name))dirs.set(name,directory());
    return dirs.get(name).dir;
  }};
  const first=await problemFolder(root,'제001문');
  const second=await problemFolder(root,'제002문');
  assert.notEqual(first,second);
  assert.equal(await problemFolder(root,'제001문'),first);
  assert.deepEqual([...dirs.keys()],['001','002']);
  for(const n of ['999','1000','1001','1002','10001','10002','999999999']){
    await problemFolder(root,'제'+n+'문');
    assert.ok(dirs.has(n),'숫자 폴더 '+n);
  }
  assert.equal(await problemFolder(root,'../escape'),await problemFolder(root,'새 문제'));
  const data=new Uint8Array([1]);
  assert.equal(await saveFileToFolder(first,'test.png',data),'test.png');
  assert.equal(await saveFileToFolder(first,'test.png',data),'test.png');
  assert.equal(await saveFileToFolder(second,'test.mp4',data),'test.mp4');
  assert.equal(await saveFileToFolder(second,'test.mp4',data),'test.mp4');
});


test('숏폼은 같은 문제 폴더 아래 short에만 저장하고 롱폼과 격리',async()=>{
  function nested(name){
    const {dir,contents}=directory();
    dir.name=name;
    const children=new Map();
    dir.getDirectoryHandle=async(name,{create})=>{
      assert.equal(create,true);
      if(!children.has(name))children.set(name,nested(name));
      return children.get(name).dir;
    };
    return {dir,contents,children};
  }
  const root=nested('11 박보장기 OBS');
  const long=await problemFolder(root.dir,'제001문',false);
  const short=await problemFolder(root.dir,'제001문',true);
  assert.equal(long.name,'001');assert.equal(short.name,'short');
  assert.notEqual(long,short);
  assert.equal(await problemFolder(root.dir,'제001문',true),short);
  assert.deepEqual([...root.children.keys()],['001']);
  assert.deepEqual([...root.children.get('001').children.keys()],['short']);
  const a=new Uint8Array([1]),b=new Uint8Array([2]);
  await saveFileToFolder(long,'썸네일.jpg',a);
  await saveFileToFolder(short,'썸네일.jpg',b);
  assert.deepEqual(root.children.get('001').contents.get('썸네일.jpg'),a);
  assert.deepEqual(root.children.get('001').children.get('short').contents.get('썸네일.jpg'),b);
  assert.equal(await saveFileToFolder(short,'썸네일.jpg',b),'썸네일.jpg');
  assert.equal((await problemFolder(root.dir,'제10001문',true)).name,'short');
  assert.ok(root.children.has('10001'));
});

test('롱폼·숏폼 개별 소재와 ZIP 내부 파일명 통일, 숏폼 해설 없음',()=>{
  const expected=['10초.mp4','힌트1.png','힌트2.png','해설.png','정답.png','마무리.png'];
  for(const title of ['제001문','제10001문','새 문제']){
    assert.deepEqual([0,1,2,4,5,3].map(i=>mediaFilename(title,false,i)),expected);
    assert.deepEqual([0,1,2,5,3].map(i=>mediaFilename(title,true,i)),expected.filter(n=>n!=='해설.png'));
    assert.throws(()=>mediaFilename(title,true,4),/지원하지 않는/);
    for(const ext of ['png','jpg']){
      assert.equal(thumbnailFilename({title,level:'중수',vertical:false},ext),'썸네일.'+ext);
      assert.equal(thumbnailFilename({title,level:'중수',vertical:true},ext),'박보장기_'+title+'_중수_숏폼.'+ext);
    }
  }
});

test('다운로드 완료 B안은 실제 저장 파일명과 문제별 경로를 표시하고 일반 상태로 복원',()=>{
  const root={name:'11 박보장기 OBS 녹화'};
  assert.equal(savedFolderPath(root,'제001문',false,'힌트1.png'),['Desktop',root.name,'001','힌트1.png'].join(String.fromCharCode(92)));
  assert.equal(savedFolderPath(root,'제10001문',true,'힌트1 (1).png'),['Desktop',root.name,'10001','short','힌트1 (1).png'].join(String.fromCharCode(92)));
  assert.equal(savedFolderPath({name:'다른 폴더'},'제001문',false,'10초.mp4'),['다른 폴더','001','10초.mp4'].join(String.fromCharCode(92)));
  const dom=new JSDOM('<p id="status" role="status"></p>');
  const status=dom.window.document.getElementById('status');
  const path=savedFolderPath(root,'제001문',false,'힌트1 (1).png');
  showSavedStatus(status,path);
  assert.equal(status.classList.contains('saved'),true);
  assert.equal(status.querySelector('.saved-heading').textContent,'✓ 다운로드 완료');
  assert.equal(status.querySelector('.saved-path').textContent,path);
  showPlainStatus(status,'파일 준비 중…');
  assert.equal(status.classList.contains('saved'),false);
  assert.equal(status.textContent,'파일 준비 중…');
  dom.window.close();
});
