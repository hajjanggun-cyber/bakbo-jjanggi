// Shared 1080×1920 recording and editing artwork. The board starts at y=478.
globalThis.BakboShortHeader = function(c,{seal,first,win,title,rating,bikjang=true}){
  const cream='#fffdf2',gold='#ffe58e';
  c.save();
  c.translate(0,globalThis.BakboShort.shift);
  c.shadowColor='transparent';
  c.imageSmoothingQuality='high';
  c.textAlign='center';
  c.textBaseline='middle';
  c.lineJoin='round';
  function plate(x,y,w,h,r){
    c.beginPath();
    c.roundRect(x,y,w,h,r);
    c.fillStyle='#104637';
    c.fill();
    c.strokeStyle='#f3d273';
    c.lineWidth=3;
    c.stroke();
  }
  function label(value,x,y,size,max,color=cream){
    c.font='700 '+size+'px Bakbo,"Malgun Gothic",sans-serif';
    c.fillStyle=color;
    c.fillText(value,x,y,max);
  }
  // A-2 title, centered on the board, with room for longer problem numbers.
  plate(70,70,790,120,7);
  // A: traditional geometric fretwork mirrored into the four inside corners.
  // Keep the original plate, seal, text and adjacent status row untouched.
  const cornerPaths=[
    [[0,30],[0,0],[30,0],[30,10],[20,10],[20,0]],
    [[0,20],[10,20],[10,30],[0,30]],
    [[0,10],[20,10],[20,20],[10,20],[10,0]]
  ];
  c.strokeStyle='#f3d273';
  c.lineWidth=3;
  for(const [x,y,sx,sy] of [[80,80,1,1],[850,80,-1,1],[80,180,1,-1],[850,180,-1,-1]]){
    c.beginPath();
    for(const path of cornerPaths){
      for(const [i,[u,v]] of path.entries()){
        if(i===0)c.moveTo(x+sx*u,y+sy*v);
        else c.lineTo(x+sx*u,y+sy*v);
      }
    }
    c.stroke();
  }
  c.save();
  c.imageSmoothingQuality="high";
  c.drawImage(seal,182,86,88,88);
  c.restore();
  label('박보장기',400,130,57,226);
  label(title,643,130,48,224,gold);

  const y=252;
  if(Number.isInteger(rating)&&rating>=1&&rating<=5){
    for(let i=0;i<5;i++){
      c.beginPath();
      for(let j=0;j<10;j++){
        const a=j*Math.PI/5-Math.PI/2,r=j%2?10:20;
        c.lineTo(91+i*44+r*Math.cos(a),y+r*Math.sin(a));
      }
      c.closePath();
      c.lineWidth=3;
      c.strokeStyle=i<rating?'#ffda62':cream;
      c.fillStyle=i<rating?'#ffda62':'#526f67';
      c.fill();
      c.stroke();
    }
  }else label('매니저에서 난이도 설정',179,y,23,217,gold);
  c.drawImage(first,303,y-33,66,66);
  label('선수',414,y,39,78);
  c.beginPath();
  c.moveTo(477,y-17);c.lineTo(465,y+17);
  c.strokeStyle=cream;c.lineWidth=4;c.stroke();
  c.drawImage(win,490,y-33,66,66);
  label('승리',601,y,39,78);
  // A-3 capsule, one gold outline in both states.
  plate(656,y-35,204,70,35);
  label(bikjang?'빅장 있음':'빅장 없음',758,y,36,168);
  c.restore();
};
