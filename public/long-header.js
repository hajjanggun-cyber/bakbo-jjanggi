// 1920×1080 title/side artwork shared by recorded footage and editing
// materials. Fixed coordinates prevent a title or star shifting at a cut.
globalThis.BakboLongHeader = function(c,{seal,first,win,title,rating,bikjang=true}){
  const gold='#ffe58e',milk='#fffdf2';
  function text(str,x,y,size,color=milk,max=1920){
    c.save();c.font='700 '+size+'px Bakbo';c.textAlign='center';c.textBaseline='middle';
    c.shadowColor='#193b36aa';c.shadowBlur=5;c.shadowOffsetY=4;
    c.fillStyle=color;c.fillText(str,x,y,max);c.restore();
  }
  // A안: 숏폼의 금색 전통 격자 모서리를 롱폼의 두 제목판에도 적용.
  // 원래 텍스트·기물·별점·빅장판 좌표는 그대로 둔다.
  function titlePlate(x){
    const y=35,w=464,h=108;
    c.save();
    c.shadowColor='transparent';
    c.lineJoin='round';
    c.beginPath();c.roundRect(x,y,w,h,7);
    c.fillStyle='#104637';c.fill();
    c.strokeStyle='#f3d273';c.lineWidth=3;c.stroke();
    const cornerPaths=[
      [[0,18],[0,0],[18,0],[18,6],[12,6],[12,0]],
      [[0,12],[6,12],[6,18],[0,18]],
      [[0,6],[12,6],[12,12],[6,12],[6,0]]
    ];
    c.lineWidth=2;
    for(const [cx,cy,sx,sy] of [[x+8,y+8,1,1],[x+w-8,y+8,-1,1],
        [x+8,y+h-8,1,-1],[x+w-8,y+h-8,-1,-1]]){
      c.beginPath();
      for(const path of cornerPaths){
        for(const [i,[u,v]] of path.entries()){
          if(i===0)c.moveTo(cx+sx*u,cy+sy*v);
          else c.lineTo(cx+sx*u,cy+sy*v);
        }
      }
      c.stroke();
    }
    c.restore();
  }
  c.save();
  titlePlate(20);titlePlate(1436);
  c.drawImage(seal,48,50,78,78);
  text('박보장기',224,89,45,milk,170);
  text(title,399,89,41,gold,153);
  c.drawImage(first,1462,50,78,78);text('선수',1596,89,45);
  text('/',1663,89,45);c.drawImage(win,1690,50,78,78);text('승리',1826,89,45);
  // A안: centered directly below the objective, consistent across all cards.
  c.save();c.shadowColor='transparent';
  c.beginPath();c.roundRect(1484,150,372,78,17);
  c.fillStyle='#234a3e';c.fill();c.strokeStyle='#e4cb88';c.lineWidth=2;c.stroke();
  c.beginPath();c.roundRect(1491,157,358,64,11);
  c.strokeStyle='#a89c67';c.lineWidth=2;c.stroke();
  c.textAlign='center';c.textBaseline='middle';c.font='700 41px Bakbo';
  c.fillStyle=milk;c.fillText('빅장 '+(bikjang?'있음':'없음'),1670,189);
  c.restore();
  if(Number.isInteger(rating)&&rating>=1&&rating<=5){
    for(let i=0;i<5;i++){
      c.beginPath();
      for(let j=0;j<10;j++){
        const a=j*Math.PI/5-Math.PI/2,r=j%2?14:29;
        c.lineTo(78+i*67+r*Math.cos(a),181+r*Math.sin(a));
      }
      c.closePath();c.lineJoin='round';c.lineWidth=4;
      c.strokeStyle=i<rating?'#ffda62':milk;c.fillStyle=i<rating?'#ffda62':'#526f67';
      c.fill();c.stroke();
    }
  }else text('매니저에서 난이도를 설정해 주세요.',247,181,24,milk,425);
  c.restore();
};
