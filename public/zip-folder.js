// Keep the user's permissioned directory handle, never a local absolute path.
const dbName='bakbo-downloads', storeName='folders', key='longform-root';
const mode={mode:'readwrite'};
async function storedFolder(update,folder){
  const db=await new Promise((resolve,reject)=>{
    const r=indexedDB.open(dbName,1);
    r.onupgradeneeded=()=>r.result.createObjectStore(storeName);
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>reject(r.error);
    r.onblocked=()=>reject(Error('저장 폴더 설정을 열 수 없습니다.'));
  });
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(storeName,update?'readwrite':'readonly');
      const store=tx.objectStore(storeName);
      const request=update?(folder?store.put(folder,key):store.delete(key)):store.get(key);
      tx.oncomplete=()=>resolve(request.result);
      tx.onerror=tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close()}
}
export async function recallZipFolder(){
  try{return await storedFolder(false)}catch{return null}
}
export async function rememberZipFolder(folder){
  try{await storedFolder(true,folder)}catch{/* This session can still use the chosen folder. */}
}

// Called directly from the download click, before any rendering or encoding.
export async function chooseZipFolder(folder,{
  pick=options=>window.showDirectoryPicker(options),remember=rememberZipFolder
}={}){
  if(folder?.kind==='directory'){
    try{
      let permission=await folder.queryPermission(mode);
      if(permission==='prompt')permission=await folder.requestPermission(mode);
      if(permission==='granted'){
        // A stale handle can still report granted after the folder was removed.
        await folder.values().next();
        return folder;
      }
    }catch{/* Ask the user to select an available folder again. */}
  }
  const chosen=await pick({id:'bakbo-longform-root',startIn:'desktop',mode:'readwrite'});
  await remember(chosen);
  return chosen;
}
export function problemFolderName(title){
  // Only use manager's validated display number (or its explicit unsaved label).
  return /^제([0-9]{3,9})문$/.exec(title)?.[1]??'새 문제';
}
export async function problemFolder(root,title,vertical=false){
  const problem=await root.getDirectoryHandle(problemFolderName(title),{create:true});
  return vertical?problem.getDirectoryHandle('short',{create:true}):problem;
}
export function savedFolderPath(root,title,vertical,filename){
  // Directory handles expose a name, not an absolute Windows path.
  // Desktop is the agreed display prefix for the standard OBS folder.
  const parts=/^11 박보장기 OBS(?: 녹화)?$/.test(root.name)?['Desktop',root.name]:[root.name];
  parts.push(problemFolderName(title));
  if(vertical)parts.push('short');
  parts.push(filename);
  return parts.join('\\');
}
export function showPlainStatus(status,message){
  status.classList.remove('saved');
  status.textContent=message;
}
export function showSavedStatus(status,path){
  const doc=status.ownerDocument;
  const heading=doc.createElement('span'),icon=doc.createElement('span'),detail=doc.createElement('span');
  heading.className='saved-heading';
  icon.className='saved-icon';icon.setAttribute('aria-hidden','true');icon.textContent='✓';
  heading.append(icon,' 다운로드 완료');
  detail.className='saved-path';detail.textContent=path;
  status.replaceChildren(heading,detail);
  status.classList.add('saved');
}
export async function saveFileToFolder(folder,filename,bytes,ask=message=>window.confirm(message)){
  // Replace only the named file inside the permissioned problem folder.
  const name=filename;
  let file;
  try{
    file=await folder.getFileHandle(name,{create:false});
  }catch(error){
    if(error.name!=='NotFoundError')throw error;
  }
  if(file){
    if(!ask('기존 파일이 있습니다.\n'+name+'\n덮어쓰겠습니까?'))return null;
  }else file=await folder.getFileHandle(name,{create:true});
  const writer=await file.createWritable();
  try{await writer.write(bytes);await writer.close()}
  catch(e){try{await writer.abort()}catch{}throw e}
  return name;
}

// Both formats use the same fixed names in their isolated problem folders.
// Shortform has no explanation card. Countdown duration stays selectable.
export function mediaFilename(_title,vertical,index){
  const names=['10초.mp4','힌트1.png','힌트2.png','마무리.png','해설.png','정답.png'];
  if(!names[index] || (vertical&&index===4))throw Error('지원하지 않는 편집 소재입니다.');
  return names[index];
}
export function thumbnailFilename({title,level,vertical},ext){
  return (vertical?['박보장기',title,level,'숏폼'].join('_'):'썸네일')+'.'+ext;
}
