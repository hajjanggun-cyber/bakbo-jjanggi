import './short-layout.js?v=sns1';
// Same timer for the live player and the exported frames.
export function clock(ctx,vertical,frame,total){
  ctx.save();
  ctx.translate(vertical?BakboShort.center:240,vertical?BakboShort.clock:540);
  if(vertical)ctx.scale(.55,.55);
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
  ctx.font='700 139px Bakbo';ctx.fillText(String(Math.ceil((total-frame)/30)),0,-26);
  ctx.font='700 44px Bakbo';ctx.fillText('초',0,82);
  ctx.restore();
}
