"use strict";
const el=id=>document.getElementById(id), canvas=el("photo"), ctx=canvas.getContext("2d",{willReadFrequently:true});
let board={}, flags=[], historyList=[], chosen, im, corners=null, seq=0;
const cells=[], names={g:"궁",k:"궁",r:"차",h:"마",E:"상",C:"포",A:"사",p:"병",R:"차",m:"마",e:"상",c:"포",a:"사",s:"졸"};
const sideOf=c=>"grhECAp".includes(c)?"han":"cho";
const label=c=>c?(sideOf(c)==="han"?"한 ":"초 ")+names[c]:"빈자리";
const where=i=>(1+Math.floor(i/9))+"행 "+(1+i%9)+"열";
function remember(){
  historyList.push([{...board},[...flags],flipped,original,el("first").value]);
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
// Editing keeps the photo's orientation. Only a first-side change or
// final confirmation aligns a valid board with the selected player.
function orient(){
 if(!validation(board) && topHan(board)===(el("first").value==="H")){
   board=reverse(board);flags=flags.map(i=>89-i);flipped=!flipped
 }
}
const drawPreview=(()=>{
 const source = new Image();
const step = 135,
  margin = 97,
  W = 2 * margin + 8 * step,
  H = 2 * margin + 9 * step;
const gridPoint = (_, i) => margin + i * step;
const xs = Array.from({ length: 9 }, gridPoint),
  ys = Array.from({ length: 10 }, gridPoint);
const pieces = {
  m: [369, 1080, 79],
  k: [630, 968, 109],
  r: [99, 102, 79],
  p: [908, 437, 68],
  h: [233, 103, 80],
  s: [637, 747, 68],
  g: [634, 217, 110],
  E: [372, 103, 80],
  e: [236, 1082, 80],
  R: [100, 1083, 80],
  A: [508, 106, 65],
  a: [506, 1083, 65],
  C: [234, 328, 80],
  c: [236, 859, 80],
};
const editing=true,sel=null;
function paint(a, canvas) {
  if (!source.naturalWidth) return;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(source, 0, 0, W, 46, 0, 0, W, 46);
  ctx.drawImage(source, 0, 46, W, 1101, 0, 46, W, H - 92);
  ctx.drawImage(source, 0, 1147, W, 46, 0, H - 46, W, 46);
  function oct(x, y, w) {
    ctx.beginPath();
    for (let j = 0; j < 8; j++) {
      let t = ((j + 0.5) * Math.PI) / 4;
      ctx.lineTo(x + w * 0.54 * Math.cos(t), y + w * 0.54 * Math.sin(t));
    }
    ctx.closePath();
  }
  {
    ctx.save();
    ctx.beginPath();
    ctx.rect(44, 46, 1185, H - 92);
    ctx.clip();
    for (let y = 46; y < H - 46; y += 84)
      for (let x = 44; x < 1230; x += 119)
        ctx.drawImage(
          source,
          110 + 135 * ((x + y) % 8),
          557,
          110,
          79,
          x,
          y,
          119,
          84,
        );
    ctx.beginPath();
    for (let x of xs) {
      ctx.moveTo(x, ys[0]);
      ctx.lineTo(x, ys[9]);
    }
    for (let y of ys) {
      ctx.moveTo(xs[0], y);
      ctx.lineTo(xs[8], y);
    }
    for (let t of [0, 7])
      for (let f of [3, 5]) {
        ctx.moveTo(xs[f], ys[t]);
        ctx.lineTo(xs[8 - f], ys[t + 2]);
      }
    ctx.strokeStyle = "#261300";
    ctx.lineWidth = 2.6;
    ctx.stroke();
    // Initial cannon and soldier intersections, clipped at the outer files.
    ctx.beginPath();
    for (const row of [2, 3, 6, 7]) {
      const files = row === 2 || row === 7 ? [1, 7] : [0, 2, 4, 6, 8];
      for (const file of files) {
        for (const dx of [-10, 10]) {
          if ((file === 0 && dx < 0) || (file === 8 && dx > 0)) continue;
          for (const dy of [-11, 11]) {
            ctx.moveTo(xs[file], ys[row]);
            ctx.lineTo(xs[file] + dx, ys[row] + dy);
          }
        }
      }
    }
    ctx.lineCap = "round";
    ctx.lineWidth = 2.8;
    ctx.stroke();
    ctx.restore();
  }
  for (let key in a) {
    let c = a[key],
      x = xs[X(key)],
      y = ys[Y(key)],
      [u, v, w] = pieces[c];
    let size = w;
    {
      ctx.save();
      oct(x, y, size);
      ctx.clip();
      ctx.drawImage(
        source,
        u - w / 2,
        v - w / 2,
        w,
        w,
        x - size / 2,
        y - size / 2,
        size,
        size,
      );
      ctx.restore();
    }
    if (+key === sel) {
      ctx.save();
      oct(x, y, size + 9);
      ctx.lineWidth = 7;
      ctx.strokeStyle = red(c) ? "#ff4630" : "#adff42";
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#fff9ca";
      ctx.stroke();
      ctx.restore();
    }
  }
  if (!editing && sel !== null)
    for (let j = 0; j < 90; j++)
      if (legal(a, sel, j)) {
        ctx.beginPath();
        ctx.arc(xs[X(j)], ys[Y(j)], 18, 0, Math.PI * 2);
        ctx.fillStyle = red(a[sel]) ? "#bc1a10bf" : "#407912bf";
        ctx.fill();
        ctx.strokeStyle = "#ffdf95";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
}
const red = (c) => "rphgEAC".includes(c),
  X = (i) => i % 9,
  Y = (i) => Math.floor(i / 9),
  pal = (x, y) => x >= 3 && x <= 5 && (y <= 2 || y >= 7),
  center = (x, y) => x === 4 && (y === 1 || y === 8);const chips={},printed={};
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
 el("photo").style.transform=flipped&&!corners?"rotate(180deg)":"";
 const ctx=el("preview").getContext("2d");ctx.strokeStyle="#e77900";ctx.lineWidth=7;
 for(let i of flags){ctx.beginPath();ctx.arc(xs[X(i)],ys[Y(i)],pieces[board[i]][2]/2+6,0,7);ctx.stroke()}
 for(let b of document.querySelectorAll(".option")){
 const han=b.dataset.side==="H";
 b.querySelector("img").src=chips[han?'g':'k'].toDataURL();
 b.setAttribute("aria-pressed",String(el(b.dataset.group).value===b.dataset.side))}
 const south=Object.entries(board).filter(([i,c])=>
   (c==="g"||c==="k") && i>=63 && i%9>=3 && i%9<=5);
 const king=south.length===1?south[0][1]:(el("first").value==="H"?"g":"k");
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
      const ids=await duplicateIds(position,async page=>{
        if(activeCheck!==request)throw Error();
        const response=await fetch("/api/manage?series=2026&sort=asc&page="+page,{
          headers:{Authorization:"BakboKey "+encodeURIComponent(scannerKey)},cache:"no-store"
        });
        if(!response.ok)throw Error();
        return response.json();
      });
      if(activeCheck===request)showDuplicates(ids);
    }catch{
      if(activeCheck===request){scannerKey="";showDuplicates(null)}
    }
  },300);
}
el("checkLogin").onsubmit=e=>{
  e.preventDefault();
  scannerKey=el("checkKey").value;
  el("checkKey").value="";
  checkBoard(validation(board));
};
function render(){
 for(const btn of document.querySelectorAll("[data-rule]"))btn.setAttribute("aria-pressed",String((btn.dataset.rule==="1")===bikjang));
  drawPreview();
  resetCopy();
  cells.forEach((b,i)=>{
    const c=board[i];b.replaceChildren();b.className=flags.includes(i)?"review":"";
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
  remember();if(c)board[chosen]=c;else delete board[chosen];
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
 let previousFirst;
 [board,flags,flipped,original,previousFirst]=historyList.pop();
 // A piece edit alone must never rotate a photo with misidentified kings.
 if(previousFirst!==el("first").value)orient();
 render();
};
el("clear").onclick=()=>{remember();board={};flags=[];render()};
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
 el("result").scrollIntoView({block:"nearest",behavior:"smooth"})
};
function paper(on){
 el("paper").hidden=!on;canvas.hidden=on;el("compare").textContent=on?"원본 사진 보기":"같은 말로 보기";
 info("");
}
el("compare").onclick=()=>{corners=null;canvas.style.cursor="";ctx.putImageData(im,0,0);paper(el("paper").hidden);drawPreview()};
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
function scan(rect){
  if(!im)return;
  if(!rect){
    let [l,r]=locate(im,false),[t,b]=locate(im,true);rect=[l,t,r,b];
  }
  remember();
  const result=recognize(im,rect,patterns);
  board=result.board;flags=result.uncertain;original={...board};flipped=false;el("compare").hidden=false;paper(false);
  corners=null;canvas.style.cursor="";ctx.putImageData(im,0,0);
  info(rect[3]>=im.height?"사진 아래쪽이 잘렸습니다. 마지막 줄을 확인하거나 전체 사진을 선택하세요.":Object.keys(board).length?"":"기물을 찾지 못했습니다. 판 모서리를 지정하거나 오른쪽 장기판에서 직접 입력하세요.");
  render();
}
el("scan").onclick=()=>scan();
el("align").onclick=()=>{
  paper(false);canvas.style.transform="";corners=[];ctx.putImageData(im,0,0);canvas.style.cursor="crosshair";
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
  const current=++seq;el("result").hidden=true;el("complete").disabled=true;
  checkBoard(true);
  info("사진을 읽고 있습니다…");
  try{
    const pic=await createImageBitmap(file);
    if(current!==seq){pic.close();return}
    const scale=Math.min(1,1400/Math.max(pic.width,pic.height));
    canvas.width=Math.max(1,Math.round(pic.width*scale));canvas.height=Math.max(1,Math.round(pic.height*scale));
    ctx.drawImage(pic,0,0,canvas.width,canvas.height);pic.close();
    im=ctx.getImageData(0,0,canvas.width,canvas.height);
    el("start").hidden=true;canvas.hidden=false;el("align").disabled=el("scan").disabled=false;
    el("first").value=el("win").value="H";bikjang=true;scan();historyList=[];render();
  }catch{if(current!==seq)return;render();info("사진을 읽지 못했습니다. JPG 또는 PNG 파일로 다시 시도하세요.")}
}
el("start").onclick=el("pick").onclick=()=>el("file").click();
el("file").onchange=e=>{const f=e.target.files[0];e.target.value="";if(f)read(f)};
document.addEventListener("dragover",e=>e.preventDefault());
document.addEventListener("drop",e=>{e.preventDefault();read(e.dataTransfer.files[0])});
document.addEventListener("paste",e=>{if(e.clipboardData.files.length)read(e.clipboardData.files[0])});
render();
