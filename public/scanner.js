"use strict";
const el=id=>document.getElementById(id), canvas=el("photo"), ctx=canvas.getContext("2d",{willReadFrequently:true});
let board={}, flags=[], historyList=[], chosen, im, corners=null, seq=0;
let fourCorners=false;
let samples={},library=[],conflicts=new Set();
let turnedImage=null, scanRotation=false, alignRotation=false;
const cells=[], names={g:"궁",k:"궁",r:"차",h:"마",E:"상",C:"포",A:"사",p:"병",R:"차",m:"마",e:"상",c:"포",a:"사",s:"졸"};
const sideOf=c=>"grhECAp".includes(c)?"han":"cho";
const label=c=>c?(sideOf(c)==="han"?"한 ":"초 ")+names[c]:"빈자리";
const where=i=>(1+Math.floor(i/9))+"행 "+(1+i%9)+"열";
function remember(){
  historyList.push([{...board},[...flags],flipped,original,scanRotation,samples]);
  if(historyList.length>100)historyList.shift();
}
// Gulbi FEN always reads from Han's back rank, even on a rotated board.
const fenPieces={g:"k",r:"r",h:"h",E:"e",C:"c",A:"a",p:"p",
                 k:"K",R:"R",m:"H",e:"E",c:"C",a:"A",s:"P"};
function gulbiFen(position,hanFirst){
  const upright=topHan(position), rows=[];
  for(let row=0;row<10;row++){
    let line="", empty=0;
    for(let col=0;col<9;col++){
      const i=row*9+col, piece=position[upright?i:89-i];
      if(!piece){empty++;continue}
      if(empty){line+=empty;empty=0}
      line+=fenPieces[piece];
    }
    rows.push(line+(empty||""));
  }
  return rows.join("/")+(hanFirst?" b":" w")+" 0 1";
}
let copyTimer, copyVersion=0;
function resetCopy(){
  copyVersion++;
  clearTimeout(copyTimer);
  for(const id of ["copy","copyFen"]){
    const button=el(id);
    if(button.classList.contains("copied")){
      button.classList.remove("copied");
      button.textContent=button.dataset.label;
    }
  }
}

let bikjang=true;
let original=null, flipped=false;
function reverse(a){return Object.fromEntries(Object.entries(a).map(([k,c])=>[89-Number(k),c]))}
// Keep original and samples indexed in the frame of the last recognition.
function turnBoard(){
  board=reverse(board);
  flags=flags.map(i=>89-i);
  flipped=!flipped;
}
function orient(){
  if(!validation(board) && topHan(board)===(el("first").value==="H"))turnBoard();
}
const drawPreview=(()=>{
 const source = new Image();
 const {W,H,xs,ys,pieces,paint} = BakboBoard(source);
 const red = c => "rphgEAC".includes(c), X = i => i%9, Y = i => Math.floor(i/9);
 const chips={},printed={};
function makeChip(c,print){
 const [u,v,w]=pieces[c],ink=red(c)?'#a4261b':'#105635';
 const tile=document.createElement('canvas');tile.width=tile.height=w;
 const ctx=tile.getContext('2d');ctx.drawImage(source,u-w/2,v-w/2,w,w,0,0,w,w);
 const rgba=ctx.getImageData(0,0,w,w),d=rgba.data;
 ctx.clearRect(0,0,w,w);
 ctx.beginPath();
 if(print)ctx.arc(w/2,w/2,w*.48,0,2*Math.PI);
 else for(let i=0;i<8;i++){let a=(i+.5)*Math.PI/4;ctx.lineTo(w*(.5+.528*Math.cos(a)),w*(.5+.528*Math.sin(a)))}
 ctx.closePath();ctx.fillStyle=print?'#fff9e9':'#ffebbe';ctx.fill();ctx.strokeStyle=print?ink:'#ad783d';ctx.lineWidth=w*.024;ctx.stroke();
 const rgb=ink.slice(1).match(/../g).map(x=>parseInt(x,16));
 const out=ctx.getImageData(0,0,w,w);
 for(let y=0;y<w;y++)for(let x=0;x<w;x++){
 const i=4*(y*w+x),dx=Math.abs((x+.5)/w-.5),dy=Math.abs((y+.5)/w-.5);
 if(Math.max(dx,dy)>.405||dx+dy>.565)continue;
 const a=Math.min(1,Math.max(0,(171-d[i+1])/80));
 for(let j=0;j<3;j++)out.data[i+j]=Math.round((1-a)*out.data[i+j]+a*rgb[j]);
 }ctx.putImageData(out,0,0);return tile
}
function boardView(a,can,book){
 if(!book)paint({},can);
 else{can.width=W;can.height=H}
 const ctx=can.getContext('2d');
 if(book){
 ctx.fillStyle='#f5ecd7';ctx.fillRect(0,0,W,H);ctx.strokeStyle='#80674b';ctx.lineWidth=5;ctx.strokeRect(4,4,W-8,H-8);ctx.strokeRect(20,20,W-40,H-40);
 ctx.strokeStyle='#534535';ctx.lineWidth=3;ctx.beginPath();
 for(let x of xs){ctx.moveTo(x,ys[0]);ctx.lineTo(x,ys[9])}
 for(let y of ys){ctx.moveTo(xs[0],y);ctx.lineTo(xs[8],y)}
 for(let i of [0,7])for(let j of [3,5]){ctx.moveTo(xs[j],ys[i]);ctx.lineTo(xs[8-j],ys[i+2])}
 for(let i of [2,3,6,7])for(let j of ([2,7].includes(i)?[1,7]:[0,2,4,6,8]))for(let dx of [-1,1])for(let dy of [-1,1]){if(j+dx<0||j+dx>8)continue;ctx.moveTo(xs[j]+dx*21,ys[i]+dy*10);ctx.lineTo(xs[j]+dx*10,ys[i]+dy*10);ctx.lineTo(xs[j]+dx*10,ys[i]+dy*21)}
 ctx.stroke()}
 for(const [idx,c] of Object.entries(a)){const s=pieces[c][2];ctx.drawImage(chips[c],xs[X(idx)]-s/2,ys[Y(idx)]-s/2,s,s)}
}

 const redraw=()=>{
 if(!chips.k)return;
 boardView(board,el("preview"),false);el("grid").classList.add("wood");
 if(original)boardView(flipped?reverse(original):original,el("paper"),true);

 const ctx=el("preview").getContext("2d");ctx.strokeStyle="#e77900";ctx.lineWidth=7;
 for(let i of new Set([...flags,...conflicts])){
   ctx.strokeStyle=conflicts.has(i)?"#c92120":"#e77900";ctx.beginPath();ctx.arc(xs[X(i)],ys[Y(i)],pieces[board[i]][2]/2+6,0,7);ctx.stroke()}
 for(let b of document.querySelectorAll(".option")){
 const han=b.dataset.side==="H";
 b.querySelector("img").src=chips[han?'g':'k'].toDataURL();
 b.setAttribute("aria-pressed",String(el(b.dataset.group).value===b.dataset.side))}
 const king=southKing()||(el("first").value==="H"?"g":"k");
 el("badge").src=chips[king].toDataURL();
 el("badge").alt=king==="g"?"한":"초";
 };
 source.onload=()=>{
 for(const c of Object.keys(pieces))chips[c]=makeChip(c,false);
 [...el("palette").children].forEach((b,i)=>{const img=new Image();img.src=chips["grhECApkRmecas"[i]].toDataURL();b.firstChild.replaceWith(img)});
 redraw()
 };
 source.src="/assets/p.png?v=20261221a";return redraw
})();
for(const btn of document.querySelectorAll("[data-rule]"))btn.onclick=()=>{
 const next=btn.dataset.rule==="1";
 if(bikjang!==next){bikjang=next;render()}
};
const checkName = new URLSearchParams(location.hash.slice(1)).get("check");
const checkChannel = checkName && window.BroadcastChannel ? new BroadcastChannel(checkName) : null;
let checkTimer, activeCheck, scannerKey="";
function checkStatus(message,state=""){
  el("duplicate").textContent=message;
  el("duplicate").dataset.state=state;
}
function showDuplicates(ids){
  clearTimeout(checkTimer);
  activeCheck=null;
  if(!Array.isArray(ids)){
    checkStatus("검사 실패 · 관리자 로그인 확인","error");
    el("checkLogin").hidden=false;
    return;
  }
  el("checkLogin").hidden=true;
  if(ids.length)checkStatus("동일한 문제 있음 · "+ids.map(id=>"제"+String(id).padStart(3,"0")+"문").join(", "),"match");
  else checkStatus("동일한 문제 없음","clear");
}
if(checkChannel)checkChannel.onmessage=({data})=>{
  if(activeCheck && data.request===activeCheck && !data.position)showDuplicates(data.ids);
};
function checkBoard(invalid){
  clearTimeout(checkTimer);
  activeCheck=null;
  el("checkLogin").hidden=true;
  if(invalid)return checkStatus("");
  if(!scannerKey && !checkChannel){
    el("checkLogin").hidden=false;
    return checkStatus("중복 검사 로그인 필요");
  }
  const position={a:{...board},h:el("first").value==="H"};
  checkStatus("중복 검사 중…");
  checkTimer=setTimeout(async()=>{
    const request=activeCheck=crypto.randomUUID();
    checkTimer=setTimeout(()=>showDuplicates(null),30000);
    if(!scannerKey)return checkChannel.postMessage({request,position});
    try{
      const ids=await duplicateIds(position,async data=>{
        if(activeCheck!==request)throw Error();
        const response=await fetch("/api/manage?series=2026&duplicates=1",{
          method:"POST",body:JSON.stringify(data),
          headers:{"Content-Type":"application/json",Authorization:"BakboKey "+encodeURIComponent(scannerKey)},cache:"no-store"
        });
        if(!response.ok)throw Error();
        return response.json();
      });
      if(activeCheck===request)showDuplicates(ids);
    }catch{
      if(activeCheck===request){scannerKey="";showDuplicates(null);if(typeof learningUI!=="undefined")learningUI.disconnect()}
    }
  },300);
}
el("checkLogin").onsubmit=e=>{
  e.preventDefault();
  scannerKey=el("checkKey").value;
  el("checkKey").value="";
  checkBoard(validation(board));
  if(typeof learningUI!=="undefined")learningUI.sync();
};
function southKing(){
  const kings=Object.entries(board).filter(([i,c])=>
    (c==="g"||c==="k") && i>=63 && i%9>=3 && i%9<=5);
  return kings.length===1?kings[0][1]:null;
}
let lastSouth=null;
function render(){
  // Preserve explicit winner changes until a new scan or a change of south side.
  const south=southKing();
  if(south && south!==lastSouth)el("first").value=el("win").value=south==="g"?"H":"C";
  lastSouth=south;
 for(const btn of document.querySelectorAll("[data-rule]"))btn.setAttribute("aria-pressed",String((btn.dataset.rule==="1")===bikjang));
  conflicts=typeof PieceLearning==="undefined"?new Set():PieceLearning.conflicts(board);
  if(im&&!corners)paintPhoto(visibleRotation());
  drawPreview();
  resetCopy();
  cells.forEach((b,i)=>{
    const c=board[i];b.replaceChildren();b.className=conflicts.has(i)?"conflict":flags.includes(i)?"review":"";
    b.setAttribute("aria-label",where(i)+" "+label(c));
    if(c){let piece=document.createElement("i");piece.className=sideOf(c);piece.dataset.kind=names[c];piece.textContent=glyphs[c];b.append(piece)}
  });
  el("count").textContent="기물 "+Object.keys(board).length+"개";
  const err=validation(board);
  checkBoard(err);
  el("codeStatus").hidden=true;
  el("codeStatus").textContent="";
  el("result").hidden=true;
  el("code").value=el("fen").value=el("status").textContent="";
  el("copy").disabled=el("copyFen").disabled=true;
  el("notice").textContent=Object.keys(board).length?err:"";
  el("complete").disabled=!!err;
  el("undo").disabled=!historyList.length;
}
for(let i=0;i<90;i++){
  let b=document.createElement("button");
  b.onclick=()=>{chosen=i;el("pos").textContent=where(i)+" · "+label(board[i]);el("dlg").showModal()};
  b.style.setProperty("--col",i%9);b.style.setProperty("--row",Math.floor(i/9));
  el("grid").append(b);cells.push(b);
}
function setPiece(c){
  remember();
  const source=i=>flipped?89-i:i, sample=samples[source(chosen)];
  if(c&&sample&&board[chosen]&&board[chosen]!==c){
    const matches=Object.keys(board).map(Number).filter(i=>i!==chosen&&board[i]===board[chosen]&&
      board[i]===original[source(i)]&&samples[source(i)]&&PieceLearning.score(sample,samples[source(i)])>=.88);
    if(matches.length&&confirm("같은 모양의 기물 "+matches.length+"개도 "+label(c)+"로 변경할까요?")){
      for(const i of matches)board[i]=c;
      flags=flags.filter(i=>!matches.includes(i));
    }
  }
  if(c)board[chosen]=c;
  else {delete board[chosen];if(!sample?.manual){samples={...samples};delete samples[source(chosen)]}}
  flags=flags.filter(i=>i!==chosen);el("dlg").close();render();
}
for(const c of "grhECApkRmecas"){
  let b=document.createElement("button");b.textContent=glyphs[c];b.className=sideOf(c);
  let s=document.createElement("small");s.textContent=label(c);b.append(s);
  b.onclick=()=>setPiece(c);el("palette").append(b);
}
el("erase").onclick=()=>setPiece(null);el("cancel").onclick=()=>el("dlg").close();
el("undo").onclick=()=>{
 if(!historyList.length)return;
 const currentSource=original, currentFlip=flipped;
 [board,flags,flipped,original,scanRotation,samples]=historyList.pop();
 // Undo an edit in the current orientation. Undoing a scan restores its own frame.
 if(original===currentSource){
   if(flipped!==currentFlip)turnBoard();
 }else lastSouth=null;
 render();
};
el("clear").onclick=()=>{remember();board={};flags=[];samples=Object.fromEntries(Object.entries(samples).filter(([,s])=>s.manual));render()};
for(let b of document.querySelectorAll('.option')) b.onclick=()=>{
 const field=el(b.dataset.group);if(field.value===b.dataset.side)return;
 field.value=b.dataset.side;
 if(b.dataset.group==="first")orient();
 render()
};
el("complete").onclick=()=>{
 if(validation(board))return;
 orient();
 render();
 el("code").value=encodeBoard(board,el("first").value==="H",el("win").value==="H",bikjang);
 const fen=gulbiFen(board,el("first").value==="H");
 const starter=el("first").value==="H"?"한":"초";
 el("fen").value=fen.replace(/ 0 1$/, " - - 0 1")+" | 선수:"+starter+" | 승리:"+(el("win").value==="H"?"한":"초")+" | 남쪽:"+(topHan(board)?"초":"한")+" | 빅장:"+(bikjang?"있음":"없음");
 el("copy").disabled=el("copyFen").disabled=el("result").hidden=false;
 el("result").scrollIntoView({block:"nearest",behavior:"smooth"});
 if(typeof learningUI!=="undefined"&&im){
   const rows=PieceLearning.collect(samples,original,board,flipped);
   if(rows.length)learningUI.offer(rows);
   else el("learnStatus").textContent="학습할 글자 모양이 없습니다. 책·인쇄물에서 판 모서리 네 곳을 지정해 보세요.";
 }
};
function paper(on){
 el("paper").hidden=!on;canvas.hidden=on;el("compare").textContent=on?"원본 사진 보기":"같은 말로 보기";
 info("");
}
// Rotate pixels, not the DOM: recognition and corner coordinates use the same image.
function photoPixels(rotated){
  if(!rotated)return im;
  if(!turnedImage){
    turnedImage=ctx.createImageData(im.width,im.height);
    const src=new Uint32Array(im.data.buffer,im.data.byteOffset,im.width*im.height);
    const dst=new Uint32Array(turnedImage.data.buffer);
    for(let i=0,n=src.length;i<n;i++)dst[i]=src[n-1-i];
  }
  return turnedImage;
}
function visibleRotation(){return scanRotation!==flipped}
function paintPhoto(rotated){
  if(!im)return;
  canvas.style.transform="";
  ctx.putImageData(photoPixels(rotated),0,0);
}
el("compare").onclick=()=>{corners=null;canvas.style.cursor="";paintPhoto(visibleRotation());paper(el("paper").hidden);drawPreview()};
el("rotatePhoto").onclick=()=>{
  if(!im)return;
  corners=null;canvas.style.cursor="";
  paper(false);
  turnBoard();
  render();
  info("원본과 배치를 함께 180° 회전했습니다. 수정한 기물은 그대로 유지됩니다.");
};
function showCopyMessage(field,message){
  const code=field.id==="code";
  el("codeStatus").hidden=!code;
  el("status").hidden=code;
  el("codeStatus").textContent=code?message:"";
  el("status").textContent=code?"":message;
}
async function copyField(button,field,message){
  if(!field.value)return;
  resetCopy();
  const version=copyVersion;
  try{
    await navigator.clipboard.writeText(field.value);
  }catch{
    if(version!==copyVersion)return;
    field.focus();field.select();
    showCopyMessage(field,"선택된 코드를 직접 복사하세요.");
    return;
  }
  if(version!==copyVersion)return;
  button.dataset.label=button.textContent;
  button.classList.add("copied");
  button.textContent="복사 완료";
  showCopyMessage(field,message);
  copyTimer=setTimeout(resetCopy,1600);
}
el("copy").onclick=e=>copyField(e.currentTarget,el("code"),"관리자(Admin) 페이지에 배치 코드를 붙여넣고 ‘적용’을 누르세요.");
el("copyFen").onclick=e=>copyField(e.currentTarget,el("fen"),"FEN을 지원하는 분석기 또는 관리자에 붙여넣으세요.");
function info(msg){el("info").textContent=msg}
function scan(rect,quad){
  if(!im)return;
  const manualRect=!!rect;
  const rotation=rect?alignRotation:visibleRotation(), pixels=photoPixels(rotation);
  if(!rect){
    let [l,r]=locate(pixels,false),[t,b]=locate(pixels,true);rect=[l,t,r,b];
  }
  remember();
  const mode=el("scanMode").value;
  let result=recognize(pixels,rect,patterns);
  let book=null;
  const found=Object.values(result.board);
  const missingSide=!manualRect&&new Set(found.map(sideOf)).size<2;
  if(typeof BookScan!=="undefined" && (quad||mode==="book"||
      (mode==="auto" && (found.length<2||missingSide)))){
    const [x,y,r,b]=rect;
    const points=quad||(manualRect?[[x,y],[r,y],[r,b],[x,b]]:BookScan.autoCorners(pixels));
    book=BookScan.analyze(pixels,points,library);
    if(book&&mode==="auto"&&found.length>0&&Object.keys(book.result.board).length<=found.length)book=null;
    if(book)result=book.result;
  }
  samples={};
  if(book)samples=book.possible;
  else if(typeof PieceLearning!=="undefined"){
    try{samples=PieceLearning.refine(pixels,rect,result,library)}
    catch{el("learnStatus").textContent="정밀 비교 실패 · 기본 인식을 사용합니다."}
  }
  scanRotation=rotation;lastSouth=null;
  board=result.board;flags=result.uncertain;original={...board};flipped=false;el("compare").hidden=false;paper(false);
  corners=null;canvas.style.cursor="";
  info(book?"책 인식 · 주황색 기물은 확인하세요. 위치가 다르면 판 모서리를 지정하고, 빠진 기물은 직접 놓으세요.":mode==="book"?"판 모서리 네 곳을 지정하세요.":rect[3]>=im.height?"사진 아래쪽이 잘렸습니다. 마지막 줄을 확인하거나 전체 사진을 선택하세요.":Object.keys(board).length?"":"기물을 찾지 못했습니다. 판 모서리를 지정하거나 오른쪽 장기판에서 직접 입력하세요.");
  render();
}
el("scan").onclick=()=>scan();
el("scanMode").onchange=()=>{
  corners=null;canvas.style.cursor="";paintPhoto(visibleRotation());
  el("align").textContent=el("scanMode").value==="book"?"판 모서리 지정 (4점)":"판 모서리 지정";
  info(im?"다시 인식 또는 판 모서리 지정을 누르면 현재 배치가 교체됩니다.":"");
};
el("align").onclick=()=>{
  fourCorners=el("scanMode").value==="book";
  alignRotation=visibleRotation();
  paper(false);corners=[];paintPhoto(alignRotation);canvas.style.cursor="crosshair";
  info("사진에서 맨 왼쪽 위 장기판 선의 교차점을 누르세요.");
};
canvas.onclick=e=>{
  if(!corners)return;
  const box=canvas.getBoundingClientRect(),x=(e.clientX-box.left)*canvas.width/box.width,y=(e.clientY-box.top)*canvas.height/box.height;
  if(fourCorners){
    corners.push([x,y]);
    ctx.fillStyle="#e7741c";ctx.beginPath();ctx.arc(x,y,canvas.width*.012,0,7);ctx.fill();
    if(corners.length<4)return info(["","오른쪽 위","오른쪽 아래","왼쪽 아래"][corners.length]+" 끝 교차점을 누르세요.");
    if(!BookScan.valid(corners)){
      corners=[];paintPhoto(alignRotation);return info("왼쪽 위부터 시계 방향으로 네 교차점을 다시 지정하세요.");
    }
    return scan([0,0,canvas.width-1,canvas.height-1],corners);
  }
  if(!corners.length){
    corners=[x,y];ctx.fillStyle="#e7741c";ctx.beginPath();ctx.arc(x,y,canvas.width*.012,0,Math.PI*2);ctx.fill();
    info("이제 맨 오른쪽 아래 장기판 선의 교차점을 누르세요.");
  }else if(x-corners[0]<80||y-corners[1]<90)info("오른쪽 아래 교차점을 다시 눌러 주세요.");
  else scan([...corners,x,y]);
};
async function read(file){
  if(!file||!file.type.startsWith("image/"))return info("이미지 파일을 선택하세요.");
  if(el("cropDialog")?.open)return;
  if(el("learnDialog")?.open)el("learnDialog").close();
  const current=++seq;el("result").hidden=true;el("complete").disabled=true;el("rotatePhoto").disabled=true;
  checkBoard(true);
  info("사진을 읽고 있습니다…");
  try{
    const pic=await createImageBitmap(file);
    if(current!==seq){pic.close();return}
    const scale=Math.min(1,1400/Math.max(pic.width,pic.height));
    canvas.width=Math.max(1,Math.round(pic.width*scale));canvas.height=Math.max(1,Math.round(pic.height*scale));
    ctx.drawImage(pic,0,0,canvas.width,canvas.height);
    if(typeof PhotoCrop!=="undefined")PhotoCrop.setSource(pic);else pic.close();
    im=ctx.getImageData(0,0,canvas.width,canvas.height);turnedImage=null;scanRotation=false;corners=null;
    el("start").hidden=true;canvas.hidden=false;el("align").disabled=el("scan").disabled=el("rotatePhoto").disabled=false;
    el("first").value=el("win").value="H";bikjang=true;scan();historyList=[];render();
  }catch{if(current!==seq)return;el("rotatePhoto").disabled=!im;render();info("사진을 읽지 못했습니다. JPG 또는 PNG 파일로 다시 시도하세요.")}
}
el("start").onclick=el("pick").onclick=()=>el("file").click();
el("file").onchange=e=>{const f=e.target.files[0];e.target.value="";if(f)read(f)};
document.addEventListener("dragover",e=>e.preventDefault());
document.addEventListener("drop",e=>{e.preventDefault();read(e.dataTransfer.files[0])});
document.addEventListener("paste",e=>{if(e.clipboardData.files.length)read(e.clipboardData.files[0])});
render();
