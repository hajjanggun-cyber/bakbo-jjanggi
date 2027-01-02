// 1920×1080 title/side artwork shared by recorded footage and editing
// materials. Fixed coordinates prevent a title or star shifting at a cut.
// Same 1920×1080 raster and shadow for live play and exported materials.
globalThis.BakboLongBoard = function(c,board,regions){
  c.save();
  c.beginPath();c.rect(486,0,948,1080);c.clip();
  c.fillStyle='#829e96';c.fillRect(486,0,948,1080);
  c.shadowColor='#132e2877';c.shadowBlur=9;c.shadowOffsetY=6;
  const rect = [496,27,928,1026];
  const scaled = globalThis.BakboScaleShortBoard(board, regions, rect);
  c.drawImage(scaled,...rect);
  c.restore();
};
globalThis.BakboLongHeader = function(c,{seal,first,win,title,rating,bikjang=true}){
  const gold='#ffe58e',milk='#fffdf2';
  function text(str,x,y,size,color=milk,max=1920){
    c.save();c.font='700 '+size+'px Bakbo';c.textAlign='center';c.textBaseline='middle';
    c.shadowColor='#193b36aa';c.shadowBlur=5;c.shadowOffsetY=4;
    c.fillStyle=color;c.fillText(str,x,y,max);c.restore();
  }
  // A안: 왼쪽은 격자, 오른쪽은 모서리를 꺾은 단선.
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
  titlePlate(20);
  c.save();c.lineJoin='round';c.shadowColor='transparent';
  c.beginPath();c.moveTo(1453,35);c.lineTo(1883,35);
  c.lineTo(1900,52);c.lineTo(1900,126);c.lineTo(1883,143);
  c.lineTo(1453,143);c.lineTo(1436,126);c.lineTo(1436,52);c.closePath();
  c.fillStyle='#104637';c.fill();
  c.strokeStyle='#f3d273';c.lineWidth=3;c.stroke();
  c.lineWidth=2;
  for(const [x,y,sx,sy] of [[1436,35,1,1],[1900,35,-1,1],[1436,143,1,-1],[1900,143,-1,-1]]){
    c.beginPath();c.moveTo(x+sx*6,y+sy*18);
    c.lineTo(x+sx*18,y+sy*18);c.lineTo(x+sx*18,y+sy*6);c.stroke();
  }
  c.restore();
  c.save();c.imageSmoothingQuality="high";
  c.drawImage(seal,48,50,78,78);c.restore();
  text('박보장기',224,89,45,milk,170);
  text(title,399,89,41,gold,153);
  c.drawImage(first,1462,50,78,78);text('선수',1596,89,45);
  // A path avoids different fallback glyphs in recording and export.
  c.save();c.beginPath();c.moveTo(1670,66);c.lineTo(1656,112);
  c.lineWidth=5;c.strokeStyle=milk;c.stroke();c.restore();
  c.drawImage(win,1690,50,78,78);text('승리',1826,89,45);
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
