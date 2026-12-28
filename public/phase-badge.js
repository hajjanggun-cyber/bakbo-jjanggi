// Shared clean shooting and PNG card geometry. Keep the initial board fixed.
// Longform shares the countdown center; shortform fits the SNS safe area.
// This function is self-contained so the independent short OBS export
// can embed it without another network request.
globalThis.BakboPhaseBadge = function(ctx,vertical,word){
  if(word!=='해설'&&word!=='정답')return;
  const x=vertical?465:240,y=vertical?globalThis.BakboShort.bottom+106:540,r=vertical?90:169;
  ctx.save();
  ctx.translate(x,y);ctx.scale(r/169,r/169);
  ctx.shadowColor='transparent';ctx.lineCap='butt';
  function circle(radius,fill,stroke,width){
    ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
  }
  circle(166.5,'#1f4037','#e2c77f',5);
  circle(154,null,'#b9a473',1.7);
  ctx.strokeStyle='#b9a473';ctx.lineWidth=3;
  for(const y of [-84,84]){
    ctx.beginPath();ctx.moveTo(-62,y);ctx.lineTo(62,y);ctx.stroke();
  }
  ctx.fillStyle='#fffdf2';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='700 112px Bakbo, "Noto Sans CJK KR", "Malgun Gothic", sans-serif';
  ctx.fillText(word,0,0);
  ctx.restore();
};
