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
export async function saveFileToFolder(folder,filename,bytes){
  // Match ordinary browser downloads: keep existing files, suffix duplicates.
  let name=filename;
  for(let n=1;;n++){
    try{await folder.getFileHandle(name)}
    catch(e){
      if(e.name==='NotFoundError')break;
      if(e.name!=='TypeMismatchError')throw e;
    }
    name=filename.replace(/(\.[^.]+)$/,' ('+n+')$1');
  }
  const file=await folder.getFileHandle(name,{create:true});
  const writer=await file.createWritable();
  try{await writer.write(bytes);await writer.close()}
  catch(e){try{await writer.abort()}catch{}throw e}
  return name;
}

// Longform production uses fixed, short filenames inside each problem folder.
// Keep existing shortform filenames and the selected video duration unchanged.
export function mediaFilename(title,vertical,index,label){
  return vertical?['박보장기',title,'숏폼',label.replaceAll(' ','')].join('_')+(index?'.png':'.mp4')
    :['10초.mp4','힌트1.png','힌트2.png','마무리.png','인트로해설.png'][index];
}
export function thumbnailFilename({title,level,vertical},ext){
  return (vertical?['박보장기',title,level,'숏폼'].join('_'):'썸네일')+'.'+ext;
}
