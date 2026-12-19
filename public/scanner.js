"use strict";
const el=id=>document.getElementById(id), canvas=el("photo"), ctx=canvas.getContext("2d",{willReadFrequently:true});
let board={}, flags=[], historyList=[], chosen, im, corners=null, seq=0;
const cells=[], names={g:"궁",k:"궁",r:"차",h:"마",E:"상",C:"포",A:"사",p:"병",R:"차",m:"마",e:"상",c:"포",a:"사",s:"졸"};
const sideOf=c=>"grhECAp".includes(c)?"han":"cho";
const label=c=>c?(sideOf(c)==="han"?"한 ":"초 ")+names[c]:"빈자리";
const where=i=>(1+Math.floor(i/9))+"행 "+(1+i%9)+"열";
function remember(){
  historyList.push([{...board},[...flags]]);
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
function render(){
  resetCopy();
  cells.forEach((b,i)=>{
    const c=board[i];b.replaceChildren();b.className=flags.includes(i)?"review":"";
    b.setAttribute("aria-label",where(i)+" "+label(c));
    if(c){let piece=document.createElement("i");piece.className=sideOf(c);piece.dataset.kind=names[c];piece.textContent=glyphs[c];b.append(piece)}
  });
  el("count").textContent="기물 "+Object.keys(board).length+"개";
  const err=validation(board);
  el("status").textContent=err||"원본과 기물, 선수, 승리를 확인한 후 코드를 복사하세요.";
  el("code").value=err?"":encodeBoard(board,el("first").value==="H",el("win").value==="H");
  el("fen").value=err?"":gulbiFen(board,el("first").value==="H");
  el("copyFen").disabled=!!err;
  el("copy").disabled=!!err;el("undo").disabled=!historyList.length;
}
for(let i=0;i<90;i++){
  let b=document.createElement("button");
  b.onclick=()=>{chosen=i;el("pos").textContent=where(i)+" · "+label(board[i]);el("dlg").showModal()};
  el("grid").append(b);cells.push(b);
}
function setPiece(c){
  remember();if(c)board[chosen]=c;else delete board[chosen];
  flags=flags.filter(i=>i!==chosen);el("dlg").close();render();
}
for(const c of "grhECApkRmecas"){
  let b=document.createElement("button");b.textContent=glyphs[c];b.className=sideOf(c);
  let s=document.createElement("small");s.textContent=label(c);b.append(s);
  b.onclick=()=>setPiece(c);el("palette").append(b);
}
el("erase").onclick=()=>setPiece(null);el("cancel").onclick=()=>el("dlg").close();
el("undo").onclick=()=>{if(historyList.length){[board,flags]=historyList.pop();render()}};
el("clear").onclick=()=>{remember();board={};flags=[];render()};
el("first").onchange=el("win").onchange=render;
async function copyField(button,field,message){
  if(!field.value)return;
  resetCopy();
  const version=copyVersion;
  try{
    await navigator.clipboard.writeText(field.value);
  }catch{
    if(version!==copyVersion)return;
    field.focus();field.select();
    el("status").textContent="선택된 코드를 직접 복사하세요.";
    return;
  }
  if(version!==copyVersion)return;
  button.dataset.label=button.textContent;
  button.classList.add("copied");
  button.textContent="복사 완료";
  el("status").textContent=message;
  copyTimer=setTimeout(resetCopy,1600);
}
el("copy").onclick=e=>copyField(e.currentTarget,el("code"),"복사했습니다. 관리자 화면에 붙여넣고 적용을 누르세요.");
el("copyFen").onclick=e=>copyField(e.currentTarget,el("fen"),"FEN을 복사했습니다. 분석기의 FEN 입력란에 붙여넣으세요.");
function info(msg){el("info").textContent=msg}
function scan(rect){
  if(!im)return;
  if(!rect){
    let [l,r]=locate(im,false),[t,b]=locate(im,true);rect=[l,t,r,b];
  }
  remember();
  const result=recognize(im,rect,patterns);
  board=result.board;flags=result.uncertain;
  corners=null;canvas.style.cursor="";ctx.putImageData(im,0,0);
  info(Object.keys(board).length?"인식 결과를 확인하세요. 위치가 어긋나면 판 모서리를 지정하세요.":"기물을 찾지 못했습니다. 판 모서리를 지정하거나 오른쪽 장기판에서 직접 입력하세요.");
  render();
}
el("scan").onclick=()=>scan();
el("align").onclick=()=>{
  corners=[];ctx.putImageData(im,0,0);canvas.style.cursor="crosshair";
  info("사진에서 맨 왼쪽 위 장기판 선의 교차점을 누르세요.");
};
canvas.onclick=e=>{
  if(!corners)return;
  const box=canvas.getBoundingClientRect(),x=(e.clientX-box.left)*canvas.width/box.width,y=(e.clientY-box.top)*canvas.height/box.height;
  if(!corners.length){
    corners=[x,y];ctx.fillStyle="#e7741c";ctx.beginPath();ctx.arc(x,y,canvas.width*.012,0,Math.PI*2);ctx.fill();
    info("이제 맨 오른쪽 아래 장기판 선의 교차점을 누르세요.");
  }else if(x-corners[0]<80||y-corners[1]<90)info("오른쪽 아래 교차점을 다시 눌러 주세요.");
  else scan([...corners,x,y]);
};
async function read(file){
  if(!file||!file.type.startsWith("image/"))return info("이미지 파일을 선택하세요.");
  const current=++seq;
  info("사진을 읽고 있습니다…");
  try{
    const pic=await createImageBitmap(file);
    if(current!==seq){pic.close();return}
    const scale=Math.min(1,1400/Math.max(pic.width,pic.height));
    canvas.width=Math.max(1,Math.round(pic.width*scale));canvas.height=Math.max(1,Math.round(pic.height*scale));
    ctx.drawImage(pic,0,0,canvas.width,canvas.height);pic.close();
    im=ctx.getImageData(0,0,canvas.width,canvas.height);
    el("start").hidden=true;canvas.hidden=false;el("align").disabled=el("scan").disabled=false;
    scan();historyList=[];render();
  }catch{info("사진을 읽지 못했습니다. JPG 또는 PNG 파일로 다시 시도하세요.")}
}
el("start").onclick=el("pick").onclick=()=>el("file").click();
el("file").onchange=e=>{const f=e.target.files[0];e.target.value="";if(f)read(f)};
document.addEventListener("dragover",e=>e.preventDefault());
document.addEventListener("drop",e=>{e.preventDefault();read(e.dataTransfer.files[0])});
document.addEventListener("paste",e=>{if(e.clipboardData.files.length)read(e.clipboardData.files[0])});
render();
