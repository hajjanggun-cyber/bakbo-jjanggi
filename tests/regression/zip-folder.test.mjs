import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseZipFolder, problemFolder, saveFileToFolder } from '../../public/zip-folder.js';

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
test('폴더 선택 취소는 전달하고 기존 파일은 덮어쓰지 않음',async()=>{
  const cancelled=Object.assign(new Error('cancel'),{name:'AbortError'});
  await assert.rejects(chooseZipFolder(null,{pick:async()=>{throw cancelled},remember:async()=>{throw Error('unexpected')}}),{name:'AbortError'});
  const {dir,contents}=directory({files:['test.zip','test (1).zip']});
  const bytes=new Uint8Array([1,2,3]);
  assert.equal(await saveFileToFolder(dir,'test.zip',bytes),'test (2).zip');
  assert.equal(contents.get('test.zip'),'old');assert.equal(contents.get('test (1).zip'),'old');
  assert.deepEqual(contents.get('test (2).zip'),bytes);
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
  assert.equal(await saveFileToFolder(first,'test.png',data),'test (1).png');
  assert.equal(await saveFileToFolder(second,'test.mp4',data),'test.mp4');
  assert.equal(await saveFileToFolder(second,'test.mp4',data),'test (1).mp4');
});
