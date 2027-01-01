"use strict";
const BookScan=(()=>{
  // Contrast against both sides of a line cancels gradual illumination changes.
  function grid(im,axis){
    const {width:w,height:h,data:d}=im,n=axis?h:w,m=axis?w:h,k=axis?9:8;
    // Sample beyond the edges of bold printed lines.
    const edge=new Float32Array(n),gap=Math.max(4,Math.round(n/115));
    function strength(i,j){
      const p=4*(axis?i*w+j:j*w+i)+1,off=4*gap*(axis?w:1);
      return Math.max(0,Math.min(1,(Math.min(d[p-off],d[p+off])-d[p]-3)/(10+.09*d[p])));
    }
    for(let i=gap;i<n-gap;i++)for(let j=0;j<m;j+=2)edge[i]+=strength(i,j);
    const sm=edge.map((v,i)=>Math.sqrt(v+.62*((edge[i-1]||0)+(edge[i+1]||0))+.25*((edge[i-2]||0)+(edge[i+2]||0))));
    let best=0,start=0,step=(n-1)/k;
    for(let len=Math.floor(n*.42);len<n;len++)for(let a=0;a+len<n;a++){
      let sum=0;
      for(let j=0;j<=k;j++)sum+=sm[a+Math.round(j*len/k)];
      if(sum>best){best=sum;start=a;step=len/k}
    }
    return {start,step,strength,gap,n};
  }
  function autoCorners(im){
    const x=grid(im,false),y=grid(im,true);
    // Fit each outside line from short strips, omitting intersection neighbourhoods.
    function fit(a,b,index,steps,scoreOnly=false){
      let support=0;
      const center=a.start+a.step*index,pts=[];
      for(let j=0;j<steps;j++){
        let best=0,at=center;
        for(let i=Math.max(a.gap,Math.round(center-.24*a.step));i<Math.min(a.n-a.gap,center+.24*a.step);i++){
          let score=0;
          for(let t=2;t<=8;t++)score+=a.strength(i,Math.round(b.start+b.step*(j+t/10)));
          score/=1+Math.abs(i-center)/a.step;
          if(score>best){best=score;at=i}
        }
        support+=best;
        if(best>.65)pts.push([b.start+b.step*(j+.5),at]);
      }
      if(scoreOnly)return support;
      if(pts.length<4)return [center,0];
      const mean=f=>pts.reduce((s,p)=>s+f(...p),0)/pts.length;
      const u=mean(t=>t),v=mean((t,z)=>z);
      const slope=mean((t,z)=>(t-u)*(z-v))/mean(t=>(t-u)**2);
      return [v-slope*u,slope];
    }
    // A page border can shift the whole grid by one interval. Shift only
    // when the opposite continuation has substantially stronger line support.
    function align(a,b,steps,count){
      const support=index=>fit(a,b,index,steps,true);
      const forward=support(count+1)-support(0),back=support(-1)-support(count);
      if(Math.max(forward,back)>steps*2)a.start+=forward>back?a.step:-a.step;
    }
    align(x,y,9,8);align(y,x,8,9);
    const L=fit(x,y,0,9),R=fit(x,y,8,9),T=fit(y,x,0,8),B=fit(y,x,9,8);
    function cross([a,b],[c,d]){
      const u=(a+b*c)/(1-b*d);return [u,c+d*u];
    }
    return [cross(L,T),cross(R,T),cross(R,B),cross(L,B)];
  }
  function valid(q){
    return q.length===4&&q.every(([x,y],i)=>{
      const [u,v]=q[(i+1)%4],[a,b]=q[(i+2)%4];
      return Math.hypot(u-x,v-y)>=72&&(u-x)*(b-v)-(v-y)*(a-u)>2400;
    });
  }
  // Unit square to projective quadrilateral, TL TR BR BL.
  function mapping([[x,y],[a,b],[c,d],[e,f]]){
    const det=(a-c)*(f-d)-(e-c)*(b-d),dx=x-a+c-e,dy=y-b+d-f;
    const g=(dx*(f-d)-dy*(e-c))/det,h=((a-c)*dy-(b-d)*dx)/det;
    return (u,v)=>[(x+u*(a-x+g*a)+v*(e-x+h*e))/(1+g*u+h*v),
      (y+u*(b-y+g*b)+v*(f-y+h*f))/(1+g*u+h*v)];
  }
  // Printed glyph references: piece, ink group, 8x8 coverage (0–9).
  const printed=[
    ["g", "0", "0031001000581721026999560028875410489957003766560006886300598720"],
    ["s", "1", "0000000000010320011164120004671334167632024685310021513000021200"],
    ["E", "0", "0000101000056021174966120058761000869500078888000698780000777100"],
    ["R", "1", "0000200000310021030063013020974130687431201869500048862000168710"],
    ["p", "0", "0000200000002000000100100045142124498843002577030106780100005100"],
    ["k", "1", "0002111000054360004885843059797330873462203667950015594100289610"],
    ["r", "0", "0020100002106000223384323058983230599950206999900057977000007200"],
    ["C", "0", "0010000003466640106301600023867040069940203911530027676000000120"],
    ["a", "1", "0000020000000310000024120000293233367962003349300023767000023000"],
    ["h", "0", "0010000003330000119945400399995011799730003999300029893000154410"],
    ["A", "0", "0000000001323320002101220035763133303650249773000041341101023320"],
    ["m", "1", "0011000001333451010553670203789112004873010278480213766300254730"]
  ].map(([c,side,digits])=>[c,side,Array.from(digits,Number)]);
  // Coarse ink coverage per 3x3 block around each intersection. Compare
  // both orientations since the two armies may face opposite directions.
  function profile(bits,dx=0,dy=0){
    const bins=Array(64).fill(0);
    for(let y=0;y<24;y++)for(let x=0;x<24;x++)
      if((bits[y+4+dy]>>>(x+4+dx))&1)bins[8*Math.floor(y/3)+Math.floor(x/3)]++;
    return bins;
  }
  function printedMatch(sample,outside){
    const scores={};
    for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){
      const v=profile(sample.bits,dx,dy);
      for(const [c,side,ref] of printed){
        if(side!==sample.mask[0]||(outside&&"gkAa".includes(c)))continue;
        let normal=0,reverse=0;
        for(let j=0;j<64;j++){
          normal+=(v[j]-ref[j])**2;
          reverse+=(v[j]-ref[63-j])**2;
        }
        scores[c]=Math.min(scores[c]??Infinity,normal,reverse);
      }
    }
    const [first,next]=Object.entries(scores).sort((a,b)=>a[1]-b[1]);
    // Reject distant matches and close ties. Learned samples still take priority.
    return first&&first[1]<240&&first[1]<.88*(next?.[1]??Infinity)?first[0]:null;
  }
  function analyze(im,q,library){
    if(!valid(q))return null;
    const project=mapping(q),size=40,width=360,height=400;
    const data=new Uint8ClampedArray(width*height*4).fill(255),possible={},strong=new Set();
    for(let i=0;i<90;i++){
      const col=i%9,row=Math.floor(i/9),tile=[],levels=[];
      for(let y=-17;y<=17;y++)for(let x=-17;x<=17;x++){
        if(x*x+y*y>289)continue;
        const [u,v]=project((col+x/size)/8,(row+y/size)/9);
        const X=Math.round(u),Y=Math.round(v);
        if(X<0||Y<0||X>=im.width||Y>=im.height)continue;
        const p=4*(Y*im.width+X),r=im.data[p],g=im.data[p+1],b=im.data[p+2];
        levels.push(g);tile.push([x,y,g,r-(g+b)/2]);
      }
      if(levels.length<320)continue;
      levels.sort((a,b)=>a-b);
      const paper=levels[Math.floor(levels.length*.82)],dark=levels[Math.floor(levels.length*.04)];
      if(paper-dark<10)continue;
      const ink=tile.filter(([x,y,g])=>g<paper-Math.max(9,.46*(paper-dark),paper*.105));
      const body=ink.filter(([x,y])=>Math.abs(x)>2&&Math.abs(y)>2&&x*x+y*y<169);
      if(body.length<14)continue;
      // Empty intersections can contain thick grid strokes and palace diagonals.
      // Require ink beyond those strokes before treating them as a piece.
      const rank=Math.min(row,9-row);
      const diagonal=rank<=2&&Math.abs(col-4)===Math.abs(rank-1);
      const offGrid=body.filter(([x,y])=>Math.abs(x)>3&&Math.abs(y)>3&&
        (!diagonal||Math.abs(Math.abs(x)-Math.abs(y))>3));
      // Allow small alignment errors. Preserve isolated faint marks for manual learning.
      const red=ink.filter(p=>p[3]>10).length>ink.length*.18;
      if(!red&&offGrid.length<6&&ink.some(([x,y])=>x*x+y*y>=225))continue;
      const bits=new Uint32Array(32);
      for(const [x,y] of ink){
        if(x*x+y*y<=144)bits[16+y]|=1<<(16+x);
        const p=4*((row*size+20+y)*width+col*size+20+x);
        data.set(red?[152,20,18]:[12,102,72],p);
      }
      const sample=PieceLearning.unpack((red?'0':'1')+Array.from(bits,v=>v.toString(16).padStart(8,'0')).join(''));
      if(sample.n<20||sample.n>418)continue;
      possible[i]={...sample,manual:true};
      if((red||paper-dark>paper*.46)&&body.length>=42&&new Set(body.map(([x,y])=>(x>0?1:0)+(y>0?2:0))).size>=3)strong.add(i);
    }
    const result=recognize({width,height,data},[20,20,340,380],patterns);
    result.uncertain=[];
    for(const key in result.board)if(!strong.has(+key))delete result.board[key];
    for(const [key,s] of Object.entries(possible)){
      const scores={},i=Number(key);
      const outside=i%9<3||i%9>5||(i>=27&&i<63);
      if(outside&&"gkAa".includes(result.board[key]))delete result.board[key];
      if((strong.has(i)||s.mask[0]==="0")&&s.n>=95&&s.n<=330){
        const label=printedMatch(s,outside);
        if(label)result.board[key]=label;
      }
      for(const item of library){
        if(outside&&"gkAa".includes(item.c))continue;
        scores[item.c]=Math.max(scores[item.c]||0,PieceLearning.score(s,item));
      }
      const [best,next]=Object.entries(scores).sort((a,b)=>b[1]-a[1]);
      if(best&&best[1]>=.86&&best[1]-(next?.[1]||0)>=.07)result.board[key]=best[0];
      else if(result.board[key])result.uncertain.push(+key);
    }
    return {result,possible};
  }
  return {autoCorners,valid,mapping,analyze};
})();
