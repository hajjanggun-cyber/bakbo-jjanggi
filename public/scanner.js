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
// Use the viewer's original wood and octagonal piece artwork (game.js).
const drawPreview = (() => {
  const source = new Image(), preview = el("preview");
  const X = i => i % 9, Y = i => Math.floor(i / 9);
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
      if (flags.includes(+key)) {
        oct(x, y, size + 10);
        ctx.strokeStyle = "#ed8918";
        ctx.lineWidth = 6;
        ctx.stroke();
      }
    }
  }
  const redraw = () => {
    if (!source.naturalWidth) return;
    paint(board, preview);
    el("grid").classList.add("wood");
  };
  source.onload = redraw;
  source.src = "/assets/p.png?v=20261221a";
  return redraw;
})();
function render(){
  drawPreview();
  resetCopy();
  cells.forEach((b,i)=>{
    const c=board[i];b.replaceChildren();b.className=flags.includes(i)?"review":"";
    b.setAttribute("aria-label",where(i)+" "+label(c));
    if(c){let piece=document.createElement("i");piece.className=sideOf(c);piece.dataset.kind=names[c];piece.textContent=glyphs[c];b.append(piece)}
  });
  el("count").textContent="기물 "+Object.keys(board).length+"개";
  const err=validation(board);
  el("codeStatus").hidden=true;
  el("codeStatus").textContent="";
  el("status").hidden=false;
  el("status").textContent=err||"원본과 기물, 선수, 승리를 확인한 후 코드를 복사하세요.";
  el("code").value=err?"":encodeBoard(board,el("first").value==="H",el("win").value==="H");
  el("fen").value=err?"":gulbiFen(board,el("first").value==="H");
  el("copyFen").disabled=!!err;
  el("copy").disabled=!!err;el("undo").disabled=!historyList.length;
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
el("undo").onclick=()=>{if(historyList.length){[board,flags]=historyList.pop();render()}};
el("clear").onclick=()=>{remember();board={};flags=[];render()};
el("first").onchange=el("win").onchange=render;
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
el("copyFen").onclick=e=>copyField(e.currentTarget,el("fen"),"스톡피시 분석기의 FEN 입력란에 코드를 붙여넣으세요.");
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
