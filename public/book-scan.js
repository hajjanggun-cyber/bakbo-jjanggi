"use strict";
const BookScan=(()=>{
  // Contrast against both sides of a line cancels gradual illumination changes.
  function grid(im,axis){
    const {width:w,height:h,data:d}=im,n=axis?h:w,m=axis?w:h,k=axis?9:8;
    const edge=new Float32Array(n),gap=Math.max(2,Math.round(n/280));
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
    function fit(a,b,index,steps){
      const center=a.start+a.step*index,pts=[];
      for(let j=0;j<steps;j++){
        let best=0,at=center;
        for(let i=Math.max(a.gap,Math.round(center-.24*a.step));i<Math.min(a.n-a.gap,center+.24*a.step);i++){
          let score=0;
          for(let t=2;t<=8;t++)score+=a.strength(i,Math.round(b.start+b.step*(j+t/10)));
          score/=1+Math.abs(i-center)/a.step;
          if(score>best){best=score;at=i}
        }
        if(best>.65)pts.push([b.start+b.step*(j+.5),at]);
      }
      if(pts.length<4)return [center,0];
      const mean=f=>pts.reduce((s,p)=>s+f(...p),0)/pts.length;
      const u=mean(t=>t),v=mean((t,z)=>z);
      const slope=mean((t,z)=>(t-u)*(z-v))/mean(t=>(t-u)**2);
      return [v-slope*u,slope];
    }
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
      const red=ink.filter(p=>p[3]>10).length>ink.length*.18;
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
      const scores={};
      for(const item of library)scores[item.c]=Math.max(scores[item.c]||0,PieceLearning.score(s,item));
      const [best,next]=Object.entries(scores).sort((a,b)=>b[1]-a[1]);
      if(best&&best[1]>=.86&&best[1]-(next?.[1]||0)>=.07)result.board[key]=best[0];
      else if(result.board[key])result.uncertain.push(+key);
    }
    return {result,possible};
  }
  return {autoCorners,valid,mapping,analyze};
})();
