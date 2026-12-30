"use strict";
const PieceLearning=(()=>{
  // Sample ink inside the rim. Keep only a monochrome 32x32 mask, never the source photo.
  function extract(im,x,y,step){
    const radius=.46*step, f=feature(im,x,y,radius);
    if(!f)return;
    const ink=[];
    for(let j=Math.max(0,Math.floor(y-radius));j<=Math.min(im.height-1,y+radius);j++)
      for(let i=Math.max(0,Math.floor(x-radius));i<=Math.min(im.width-1,x+radius);i++){
        const dx=i-x,dy=j-y;
        if(dx*dx+dy*dy>radius*radius)continue;
        const n=(j*im.width+i)*4,r=im.data[n],g=im.data[n+1],b=im.data[n+2];
        if(f.side?Math.max(g,b)-r>27&&r<125:r-g>55&&r-b>50&&g<130)
          ink.push([dx,dy]);
      }
    const extent=ink.reduce((m,[a,b])=>Math.max(m,Math.abs(a),Math.abs(b)),0);
    if(extent<3)return;
    // Detect a continuous border in most angular sectors before trimming it.
    const sectors=new Set();
    for(const [a,b] of ink)if(Math.hypot(a,b)>.85*extent)
      sectors.add(Math.floor((Math.atan2(b,a)+Math.PI)*12/Math.PI)%24);
    const rim=sectors.size>=21, half=extent*(rim ? .78 : 1.04);
    const bits=new Uint32Array(32);
    for(const [a,b] of ink){
      if(rim&&Math.hypot(a,b)>half)continue;
      const left=Math.max(0,Math.floor(16+(a-.5)*15/half)),right=Math.min(31,Math.ceil(16+(a+.5)*15/half)-1);
      for(let j=Math.max(0,Math.floor(16+(b-.5)*15/half));j<Math.min(32,Math.ceil(16+(b+.5)*15/half));j++)
        for(let i=left;i<=right;i++)bits[j]|=1<<i;
    }
    const size=count(bits);
    if(size<30||size>890)return;
    return String(f.side)+Array.from(bits,v=>v.toString(16).padStart(8,'0')).join('');
  }
  function pop(v){
    v-=(v>>>1)&0x55555555;
    v=(v&0x33333333)+((v>>>2)&0x33333333);
    return (((v+(v>>>4))&0x0f0f0f0f)*0x01010101)>>>24;
  }
  const count=a=>a.reduce((n,v)=>n+pop(v),0);
  function unpack(mask){
    const bits=Uint32Array.from(mask.slice(1).match(/.{8}/g),v=>parseInt(v,16));
    const rev=bits.map((_,j)=>parseInt(bits[31-j].toString(2).padStart(32,'0').split('').reverse().join(''),2));
    return {mask,bits,rev,n:count(bits)};
  }
  function score(a,b){
    if(a.mask[0]!==b.mask[0])return 0;
    let same=0,rot=0;
    for(let i=0;i<32;i++){
      same+=pop(a.bits[i]&b.bits[i]);rot+=pop(a.bits[i]&b.rev[i]);
    }
    return 2*Math.max(same,rot)/(a.n+b.n);
  }
  function refine(im,[l,t,r,b],result,library){
    const samples={},dx=(r-l)/8,dy=(b-t)/9;
    for(const key in result.board){
      const i=+key,mask=extract(im,l+i%9*dx,t+Math.floor(i/9)*dy,Math.min(dx,dy));
      if(!mask)continue;
      const sample=samples[i]=unpack(mask), scores={};
      for(const row of library){
        if('gkAa'.includes(row.c)&&(i%9<3||i%9>5||(i>=27&&i<63)))continue;
        scores[row.c]=Math.max(scores[row.c]||0,score(sample,row));
      }
      const [first,next]=Object.entries(scores).sort((a,b)=>b[1]-a[1]);
      if(!first)continue;
      const clear=first[1]>=.86&&first[1]-(next?.[1]||0)>=.07;
      if(clear){
        result.board[i]=first[0];
        result.uncertain=result.uncertain.filter(v=>v!==i);
      }else if(first[1]>.69&&!result.uncertain.includes(i))result.uncertain.push(i);
    }
    return samples;
  }
  function conflicts(board){
    const bad=new Set(),groups={};
    for(const k in board)(groups[board[k]]??=[]).push(+k);
    const palace=i=>i%9>=3&&i%9<=5?(i<27?1:i>=63?2:0):0;
    for(const [c,list] of Object.entries(groups)){
      if(list.length>('gk'.includes(c)?1:'ps'.includes(c)?5:2))list.forEach(i=>bad.add(i));
      if('gkAa'.includes(c))for(const i of list){
        const king=groups[c==='A'?'g':'k'];
        if(!palace(i)||('Aa'.includes(c)&&king?.length===1&&palace(i)!==palace(king[0])))bad.add(i);
      }
    }
    if(groups.g?.length===1&&groups.k?.length===1&&palace(groups.g[0])===palace(groups.k[0])){
      bad.add(groups.g[0]);bad.add(groups.k[0]);
    }
    return bad;
  }
  const collect=(samples,original,board,flipped)=>Object.entries(samples).flatMap(([i,s])=>{
    const c=board[flipped?89-i:i];
    return c&&(original[i]||s.manual)?[{mask:s.mask,c,changed:c!==original[i]}]:[];
  });
  return {extract,unpack,score,refine,conflicts,collect};
})();
