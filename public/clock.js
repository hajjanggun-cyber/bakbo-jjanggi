import './short-layout.js?v=boardScale1';
// E안: the short countdown and its search notice share one plaque.
function shortNotice(ctx,answer){
  const [x,y,w,h]=[72,1240,786,190], r=15;
  ctx.beginPath();
  ctx.moveTo(x+r*2,y);ctx.lineTo(x+w-r*2,y);
  ctx.quadraticCurveTo(x+w-r*2,y+r,x+w-r,y+r);
  ctx.quadraticCurveTo(x+w,y+r,x+w,y+r*2);
  ctx.lineTo(x+w,y+h-r*2);
  ctx.quadraticCurveTo(x+w,y+h-r,x+w-r,y+h-r);
  ctx.quadraticCurveTo(x+w-r*2,y+h-r,x+w-r*2,y+h);
  ctx.lineTo(x+r*2,y+h);
  ctx.quadraticCurveTo(x+r*2,y+h-r,x+r,y+h-r);
  ctx.quadraticCurveTo(x,y+h-r,x,y+h-r*2);
  ctx.lineTo(x,y+r*2);
  ctx.quadraticCurveTo(x,y+r,x+r,y+r);
  ctx.quadraticCurveTo(x+r*2,y+r,x+r*2,y);
  ctx.closePath();
  ctx.fillStyle='#143d34';ctx.fill();
  ctx.lineWidth=4;ctx.strokeStyle='#e9cc82';ctx.stroke();
  ctx.beginPath();ctx.moveTo(318,1270);ctx.lineTo(318,1400);
  ctx.lineWidth=1.5;ctx.stroke();
  ctx.textAlign='left';ctx.textBaseline='middle';
  if(answer){
    const center=(318+x+w)/2;
    ctx.textAlign='center';
    ctx.font='700 39px Bakbo';ctx.fillStyle='#fffdf2';
    ctx.fillText('함정수와 해설은',center,1281,490);
    ctx.font='700 44px Bakbo';ctx.fillStyle='#ffe58e';
    ctx.fillText('[박보장기 놀이터]에서',center,1335,490);
    ctx.font='700 39px Bakbo';ctx.textAlign='left';
    const prefix=ctx.measureText('확인').width;
    const start=center-(prefix+ctx.measureText('하세요').width)/2;
    ctx.fillText('확인',start,1389);
    ctx.fillStyle='#fffdf2';ctx.fillText('하세요',start+prefix,1389);
    return;
  }
  ctx.font='700 39px Bakbo';ctx.fillStyle='#fffdf2';ctx.fillText('실제 놓아보기는',342,1281,490);
  ctx.font='700 44px Bakbo';ctx.fillStyle='#ffe58e';ctx.fillText('[박보장기 놀이터]를',342,1335,490);
  ctx.font='700 39px Bakbo';ctx.fillStyle='#fffdf2';ctx.fillText('검색하세요',342,1389,490);
}

// Same timer for the live player and the exported frames.
function drawClock(ctx,vertical,frame,total,answer=false){
  ctx.save();
  if(vertical){ctx.translate(0,globalThis.BakboShort.shift);shortNotice(ctx,answer);}
  ctx.translate(vertical?197:240,vertical?1335:540);
  if(vertical)ctx.scale(.46,.46);
  const circle=(r,color,width,end=1.5*Math.PI)=>{
    ctx.beginPath();ctx.arc(0,0,r,-Math.PI/2,end);
    if(width){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()}
    else{ctx.fillStyle=color;ctx.fill()}
  };
  circle(169,'#173734');circle(167,'#ffe18a',4);circle(161,'#b18754',2);
  circle(146,'#526359',13);circle(129,'#a7895b',2);
  const end=Math.PI*(1.5-2*frame/total);
  ctx.lineCap='round';
  for(const [w,c] of [[17,'#ed943c'],[12,'#ffcb68'],[6,'#fff3b3']])circle(146,c,w,end);
  ctx.fillStyle='#ffe58e';ctx.textAlign='center';ctx.textBaseline='middle';
  if(answer){
    ctx.fillStyle='#fffdf2';ctx.font='700 112px Bakbo';ctx.fillText('정답',0,0);
  }else{
    ctx.font='700 139px Bakbo';ctx.fillText(String(Math.ceil((total-frame)/30)),0,-26);
    ctx.font='700 44px Bakbo';ctx.fillText('초',0,82);
  }
  ctx.restore();
}

export function clock(ctx,vertical,frame,total){drawClock(ctx,vertical,frame,total);}
// Static short answer PNG: reuse the first-frame plaque and ring, without a timer.
export function shortAnswer(ctx){drawClock(ctx,true,0,1,true);}
