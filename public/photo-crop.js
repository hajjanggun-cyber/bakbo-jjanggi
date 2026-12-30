"use strict";
// The crop rectangle uses the visible image's coordinates. Re-read the source
// bitmap on confirmation to avoid downsampling the same region repeatedly.
const PhotoCrop=(()=>{
  let source,region,box,drag;
  const clamp=(x,max)=>Math.min(max,Math.max(0,x));
  function setSource(pic){
    source?.close();source=pic;
    region=[0,0,pic.width,pic.height];
    el("cropStart").disabled=false;el("cropRestore").disabled=true;
    el("cropDialog").close();
  }
  const area=el("cropCanvas"),pen=area.getContext("2d");
  function draw(){
    const [x,y,r,b]=box,rad=8*area.width/(area.clientWidth||area.width);
    pen.drawImage(canvas,0,0);
    pen.fillStyle="rgba(0,0,0,.48)";
    pen.beginPath();pen.rect(0,0,area.width,area.height);pen.rect(x,y,r-x,b-y);pen.fill("evenodd");
    pen.lineWidth=Math.max(1,rad/4);pen.strokeStyle="#00dfb4";
    pen.strokeRect(x,y,r-x,b-y);
    pen.fillStyle="white";
    for(const i of [x,(x+r)/2,r])for(const j of [y,(y+b)/2,b]){
      if(i===(x+r)/2&&j===(y+b)/2)continue;
      pen.beginPath();pen.arc(i,j,rad*.7,0,2*Math.PI);pen.fill();pen.stroke();
    }
    el("cropApply").disabled=r-x<72||b-y<81;
  }
  function point(e){
    const d=area.getBoundingClientRect();
    return [clamp((e.clientX-d.left)*area.width/d.width,area.width),clamp((e.clientY-d.top)*area.height/d.height,area.height)];
  }
  area.onpointerdown=e=>{
    if(drag)return;
    const [x,y]=point(e),[l,t,r,b]=box,tol=14*area.width/area.clientWidth;
    const near=(a,b)=>Math.abs(a-b)<tol;
    let h=near(x,l)?-1:near(x,r)?1:0,v=near(y,t)?-1:near(y,b)?1:0;
    const fresh=x<l-tol||x>r+tol||y<t-tol||y>b+tol||e.shiftKey;
    drag={x,y,h,v,fresh,box,id:e.pointerId};area.setPointerCapture(e.pointerId);
  };
  area.onpointermove=e=>{
    if(!drag||e.pointerId!==drag.id)return;
    const [x,y]=point(e),{x:a,y:c,h,v,fresh,box:[l,t,r,b]}=drag;
    if(fresh)box=[Math.min(a,x),Math.min(c,y),Math.max(a,x),Math.max(c,y)];
    else if(!h&&!v){
      const u=clamp(l+x-a,area.width-r+l),w=clamp(t+y-c,area.height-b+t);
      box=[u,w,u+r-l,w+b-t];
    }else box=[h<0?Math.min(r-1,x):l,v<0?Math.min(b-1,y):t,h>0?Math.max(l+1,x):r,v>0?Math.max(t+1,y):b];
    draw();
  };
  area.onlostpointercapture=area.onpointercancel=()=>{drag=null};
  el("cropStart").onclick=()=>{
    if(!source)return;
    corners=null;paper(false);paintPhoto(visibleRotation());canvas.style.cursor="";
    area.width=canvas.width;area.height=canvas.height;drag=null;
    const w=area.width,h=area.height;
    box=[.1*w,.1*h,.9*w,.9*h];
    el("cropDialog").showModal();draw();
  };
  el("cropCancel").onclick=()=>el("cropDialog").close();
  function apply(reset){
    if(!source)return;
    if((historyList.length||Object.keys(board).length)&&!confirm("현재 배치와 편집 기록을 지우고 다시 인식할까요? 저장된 학습 자료는 유지됩니다."))return;
    const rotated=visibleRotation(),[x,y,w,h]=region;
    const [l,t,r,b]=box||[0,0,0,0];
    region=reset?[0,0,source.width,source.height]:
      [x+(rotated?canvas.width-r:l)*w/canvas.width,y+(rotated?canvas.height-b:t)*h/canvas.height,
       (r-l)*w/canvas.width,(b-t)*h/canvas.height];
    const scale=Math.min(1,1400/Math.max(region[2],region[3]));
    canvas.width=Math.round(region[2]*scale);canvas.height=Math.round(region[3]*scale);
    ctx.drawImage(source,...region,0,0,canvas.width,canvas.height);
    im=ctx.getImageData(0,0,canvas.width,canvas.height);turnedImage=null;
    scanRotation=rotated;flipped=false;corners=null;canvas.style.cursor="";
    el("cropRestore").disabled=reset;el("cropDialog").close();
    scan();historyList=[];render();
  }
  el("cropApply").onclick=()=>apply(false);
  el("cropRestore").onclick=()=>apply(true);
  return {setSource};
})();
