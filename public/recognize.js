// Detect equally spaced lines by their contrast with pixels on either side.
function locate({width:w,height:h,data:d},horizontal) {
  const n=horizontal?h:w, m=horizontal?w:h, steps=horizontal?9:8;
  const a=new Float64Array(n), delta=Math.max(2,Math.round(n/300));
  const offset=4*delta*(horizontal?w:1);
  for(let i=delta;i<n-delta;i++){
    for(let j=0;j<m;j+=2){
      const k=4*(horizontal?i*w+j:j*w+i)+1;
      a[i]+=Math.max(0,Math.min(d[k-offset],d[k+offset])-d[k]-12);
    }
  }
  let best=0, pair=[.06*n,.94*n];
  for(let len=Math.floor(n*.43);len<n;len++){
    for(let start=0;start+len<n;start++){
      let score=0;
      for(let j=0;j<=steps;j++){
        let i=start+Math.round(j*len/steps);
        score+=Math.sqrt(a[i]);
      }
      if(score>best){best=score;pair=[start,start+len]}
    }
  }
  return pair;
}
function feature({width:w,height:h,data:d},cx,cy,radius){
  const groups=[[],[]];
  for(let y=Math.max(0,Math.floor(cy-radius));y<=Math.min(h-1,cy+radius);y++)
    for(let x=Math.max(0,Math.floor(cx-radius));x<=Math.min(w-1,cx+radius);x++){
      if((x-cx)**2+(y-cy)**2>radius*radius)continue;
      let i=4*(y*w+x),r=d[i],g=d[i+1],b=d[i+2];
      if(r-g>55&&r-b>50&&g<130)groups[0].push([x,y]);
      else if(Math.max(g,b)-r>27&&r<125)groups[1].push([x,y]);
    }
  const side=groups[0].length>groups[1].length?0:1,p=groups[side];
  if(p.length<Math.max(9,radius*radius*.045))return null;
  const bounds=[0,1].map(i=>{
    let v=p.map(t=>t[i]).sort((a,b)=>a-b);
    return [v[Math.floor(v.length*.035)],v[Math.floor(v.length*.965)]];
  });
  let [[l,r],[t,b]]=bounds;
  if(Math.min(r-l,b-t)<radius*.29||Math.abs((l+r)/2-cx)>radius*.55||Math.abs((t+b)/2-cy)>radius*.55)return null;
  let v=Array(100).fill(0);
  for(let [x,y] of p){
    let a=Math.round(9*(x-l)/(r-l)),j=Math.round(9*(y-t)/(b-t));
    if(a>=0&&a<10&&j>=0&&j<10)v[10*j+a]++;
  }
  let norm=Math.hypot(...v)||1;
  return {side,v:v.map(x=>Math.round(100*x/norm))};
}
function recognize(im,rect,templates){
  let [l,t,r,b]=rect,dx=(r-l)/8,dy=(b-t)/9;
  const board={},uncertain=[];
  for(let i=0;i<90;i++){
    let f=feature(im,l+i%9*dx,t+Math.floor(i/9)*dy,.46*Math.min(dx,dy));
    if(!f)continue;
    let scores={};
    for(let [c,z] of templates){
      if(!z||f.side!==z.side)continue;
      let score=f.v.reduce((s,x,j)=>s+x*z.v[j],0)/10000;
      scores[c]=Math.max(scores[c]||0,score);
    }
    let [first,second]=Object.entries(scores).sort((a,b)=>b[1]-a[1]);
    if(!first)continue;
    board[i]=first[0];
    if(first[1]<.78||first[1]-second[1]<.075)uncertain.push(i);
  }
  return {board,uncertain};
}
