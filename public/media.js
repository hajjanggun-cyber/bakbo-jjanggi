import './short-header.js?v=shortSafe1';
import './short-layout.js?v=boardScale1';
import './long-header.js?v=longAlign1';
import './phase-badge.js?v=shortSafe1';
import {clock,shortAnswer} from './clock.js?v=boardScale1';
const short=globalThis.BakboShort;
import {recallZipFolder,rememberZipFolder,chooseZipFolder,problemFolder,savedFolderPath,showSavedStatus,showPlainStatus,saveFileToFolder,mediaFilename} from './zip-folder.js?v=10';
const $=id=>document.getElementById(id);
$('close').onclick=()=>window.close();
async function image(src){
  const img=new Image();img.src=src;await img.decode();return img;
}
async function init(){
  const data=JSON.parse(sessionStorage.getItem('bakbo:media'));
  if(!data?.board?.startsWith('data:image/png;base64,')||!data.rating)
    throw Error('매니저에서 문제와 난이도를 선택한 뒤 영상 편집을 열어 주세요.');
  const {vertical:v,firstHan,winHan,moves,name,title,rating,level}=data;
  const king=han=>image('/assets/'+(han?'han':'cho')+'-king.png');
  const [board,seal,first,win,piece,fonts]=await Promise.all([
    image(data.board),image('/assets/title-piece.png'),king(firstHan),king(winHan),
    data.art?image(data.art):null,document.fonts.load('700 50px Bakbo','한글')
  ]);
  if(!fonts.length)throw Error('한글 글꼴을 불러오지 못했습니다.');
  const format=v?'숏폼':'롱폼', gold='#ffe58e', milk='#fffdf2';
  const canvas=$('preview'),base=document.createElement('canvas');
  const W=canvas.width=base.width=v?1080:1920,H=canvas.height=base.height=v?1920:1080;
  const ctx=canvas.getContext('2d'),bg=base.getContext('2d');
  function text(c,str,x,y,size,color=milk,max=W){
    c.save();c.font='700 '+size+'px Bakbo';c.textAlign='center';c.textBaseline='middle';
    c.shadowColor='#193b36aa';c.shadowBlur=5;c.shadowOffsetY=4;
    c.fillStyle=color;c.fillText(str,x,y,max);c.restore();
  }
  bg.fillStyle='#829e96';bg.fillRect(0,0,W,H);
  if(!v)globalThis.BakboLongBoard(bg,board);
  else{
    bg.save();bg.shadowColor='#132e2877';bg.shadowBlur=9;bg.shadowOffsetY=6;
    bg.imageSmoothingQuality="high";
    bg.drawImage(globalThis.BakboScaleShortBoard(board),short.board[0],short.board[1]);bg.restore();
  }
  if(!v)globalThis.BakboLongHeader(bg,{seal,first,win,title,rating,bikjang:data.bikjang!==false});
  else globalThis.BakboShortHeader(bg,{seal,first,win,title,rating,bikjang:data.bikjang!==false});
  const labels=['카운트다운','힌트 1','힌트 2','마무리 화면','해설','정답'];
  const order=v?[0,1,2,5,3]:[0,1,2,4,5,3];
  const phrases=['더 많은 박보 문제는?','더 많은 문제를 만나보세요','다음 문제에 도전하세요',
    '재미있는 박보장기가 가득한 곳','날마다 새로운 장기 문제','장기 실력을 키우고 싶다면?',
    '또 다른 묘수가 궁금하다면?','구독하고 다음 문제도 만나보세요'];
  const phrase=$('endingPhrase'), custom=$('endingCustom'), storageKey='bakbo:ending:'+(v?'short':'long');
  phrases.forEach((value,i)=>phrase.add(new Option(value,String(i))));
  phrase.add(new Option('직접 입력','custom'));
  let saved;
  try{saved=JSON.parse(localStorage.getItem(storageKey));}catch{}
  if(saved && [...phrase.options].some(o=>o.value===saved.choice))phrase.value=saved.choice;
  if(typeof saved?.custom==='string')custom.value=saved.custom.slice(0,60);
  custom.hidden=phrase.value!=='custom';
  function endingPhrase(){
    return phrase.value==='custom' ? custom.value.replace(/\s+/g,' ').trim() || phrases[0] : phrases[Number(phrase.value)];
  }
  function updateEnding(){
    custom.hidden=phrase.value!=='custom';
    try{localStorage.setItem(storageKey,JSON.stringify({choice:phrase.value,custom:custom.value.slice(0,60)}));}catch{}
    select(3);
  }
  phrase.onchange=updateEnding;custom.oninput=updateEnding;
  $('endingReset').onclick=()=>{phrase.value='0';custom.value='';updateEnding();};
  function endingText(x,offset=0){
    const value=endingPhrase(), width=v?510:425, size=39;
    ctx.save();ctx.font='700 '+size+'px Bakbo';
    const measured=ctx.measureText(value).width;
    if(measured<=width){
      ctx.restore();
      if(v)return [{value,y:short.bottom+76,size}];
      text(ctx,value,x,469+offset,size,milk,width);return;
    }
    // Split close to the middle, preferring a nearby space. Fit both lines
    // without changing the board, separator or channel name.
    const chars=Array.from(value);
    let mid=Math.ceil(chars.length/2),split=mid;
    for(let d=0;d<=Math.min(8,mid-1);d++){
      if(chars[mid-d]===' '){split=mid-d;break;}
      if(chars[mid+d]===' '){split=mid+d;break;}
    }
    const lines=[chars.slice(0,split).join('').trim(),chars.slice(split).join('').trim()];
    const longest=Math.max(...lines.map(s=>ctx.measureText(s).width));
    const fitted=Math.min(v?32:size,Math.floor(size*width/Math.max(1,longest)));
    ctx.restore();
    const center=v?short.bottom+72:469+offset,step=Math.min(v?36:43,fitted+5);
    const rows=lines.map((value,i)=>({value,y:center+(i-.5)*step,size:fitted}));
    if(v)return rows;
    rows.forEach(row=>text(ctx,row.value,x,row.y,row.size,milk,width));
  }
  const enabled=[true,!!moves,!!piece,true,true,true];
  function panel(x,y,w,h,r){
    ctx.beginPath();ctx.roundRect(x-w/2,y-h/2,w,h,r);ctx.fillStyle='#1f4037';ctx.fill();
    if(!v){ctx.lineWidth=2;ctx.strokeStyle='#decf96';ctx.stroke();}
  }
  // Longform 10-second countdown only. Rasterize once so preview and MP4 share the same notice.
  let noticeFont;
  if(!v){
    try{
      const face=await new FontFace('CountdownNotice','url(https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/packages/pretendard/dist/web/static/woff2/Pretendard-Bold.woff2)',{weight:'700'}).load();
      document.fonts.add(face);noticeFont='CountdownNotice';
    }catch{noticeFont='Bakbo';}
  }
  function countdownNotice(c){
    c.save();c.translate(1672,540);
    c.beginPath();c.roundRect(-200,-110,400,220,16);
    c.fillStyle='#143d34';c.fill();c.strokeStyle='#e9cc82';c.lineWidth=2.5;c.stroke();
    c.beginPath();c.roundRect(-193,-103,386,206,11);
    c.strokeStyle='#bda46b';c.lineWidth=.9;c.stroke();
    c.textAlign='center';c.textBaseline='middle';
    c.font='700 40px '+noticeFont+', sans-serif';c.fillStyle='#ffe397';
    c.textAlign='left';c.fillText('📌',-177,-59);
    c.textAlign='center';c.fillText('고정댓글창 링크',14,-59);
    c.beginPath();c.moveTo(-165,-24);c.lineTo(165,-24);c.lineWidth=1;c.stroke();
    c.font='700 35px '+noticeFont+', sans-serif';
    const a='미리 놓아보기',b='로',aw=c.measureText(a).width,bw=c.measureText(b).width;
    c.fillText(a,-bw/2,17);c.fillStyle='#fffdf3';c.fillText(b,aw/2,17);
    c.font='700 33px '+noticeFont+', sans-serif';c.fillText('문제를 풀어보세요!',0,64);
    c.restore();
  }
  function render(i,frame=0){
    ctx.drawImage(base,0,0);
    if(!i){if(!v&&total()===300)countdownNotice(ctx);return clock(ctx,v,frame,total());}
    const x=v?short.center:247;
    // The separate phase PNGs use the original position, not a played move.
    // Shortform exports only the answer card.
    if(i===4||i===5){
      if(v&&i===5)shortAnswer(ctx);
      else globalThis.BakboPhaseBadge(ctx,v,labels[i]);
      return;
    }
    if(i===3){
      if(v){
        const w=Math.round(short.board[2]*.72), y=short.bottom+20, h=172;
        ctx.save();
        ctx.translate(x-w/2,y);
        for(const d of [0,8]){
          const r=22, right=w-d, bottom=h-d;
          ctx.beginPath();
          ctx.moveTo(d+r,d);ctx.lineTo(right-r,d);ctx.lineTo(right,d+r);
          ctx.lineTo(right,bottom-r);ctx.lineTo(right-r,bottom);
          ctx.lineTo(d+r,bottom);ctx.lineTo(d,bottom-r);ctx.lineTo(d,d+r);
          ctx.closePath();
          if(!d){ctx.fillStyle='#043b2c';ctx.fill();}
          ctx.strokeStyle='#ffdb58';ctx.lineWidth=d?2:4;ctx.stroke();
        }
        ctx.restore();
        const rows=endingText(x);
        const channel={value:'박보장기 놀이터',y:y+121,size:52};
        // Center the visible glyphs together, preserving the line spacing.
        ctx.save();
        ctx.textBaseline='middle';
        const bounds=row=>{
          ctx.font='700 '+row.size+'px Bakbo';
          return ctx.measureText(row.value);
        };
        const top=rows[0].y-bounds(rows[0]).actualBoundingBoxAscent;
        const bottom=channel.y+bounds(channel).actualBoundingBoxDescent;
        ctx.restore();
        const dy=Math.round(y+(h-top-bottom)/2);
        rows.forEach(row=>text(ctx,row.value,x,row.y+dy,row.size,milk,510));
        text(ctx,channel.value,x,channel.y+dy,channel.size,'#ffda43',w-52);
        return;
      }
      // C안: 롱폼만 청록색 패널을 추가하고 외곽선 밑변을 맨 아래 줄 초 궁의 팔각형 밑변(1022px)에 정렬한다.
      // game.js paint(): y=97+9*135, radius=109*.54, octagon bottom=radius*cos(π/8).
      const offset=v?0:386;
      if(!v){
        ctx.save();ctx.beginPath();ctx.roundRect(19,798,456,222,20);
        ctx.fillStyle='#496e64';ctx.fill();ctx.strokeStyle='#f1dfa3';ctx.lineWidth=4;ctx.stroke();ctx.restore();
      }
      endingText(x,offset);
      ctx.save();ctx.strokeStyle=gold;ctx.lineWidth=v?3:2;
      ctx.beginPath();ctx.moveTo(x-(v?300:168),v?short.separator:523+offset);ctx.lineTo(x+(v?300:168),v?short.separator:523+offset);ctx.stroke();ctx.restore();
      text(ctx,'박보장기 놀이터',x,v?short.channel:582+offset,v?59:57,gold,v?900:432);
      return;
    }
    if(v)panel(x,short.badge,200,70,32);else panel(x,540,402,298,26);
    text(ctx,v?labels[i]:'[HINT'+i+']',x,v?short.badge:452,v?44:41,gold);
    if(i===1){
      const totalMoves=2*moves-(firstHan===winHan?1:0),who=win;
      const value='의 '+moves+'수 (총 '+totalMoves+'수)에';
      if(v){
        const parts=[value,' 외통'],size=47;
        ctx.font='700 '+size+'px Bakbo';
        const widths=parts.map(p=>ctx.measureText(p).width);
        const icon=65,gap=7;
        let left=x-(icon+gap+widths.reduce((a,b)=>a+b,0))/2;
        ctx.drawImage(who,left,short.caption-icon/2,icon,icon);left+=icon+gap;
        parts.forEach((p,k)=>{text(ctx,p,left+widths[k]/2,short.caption,size,k===1?gold:milk);left+=widths[k]});
      }else{
        const size=43,icon=61,gap=6,part='의 '+moves+'수';
        ctx.font='700 '+size+'px Bakbo';
        const width=ctx.measureText(part).width;
        const left=x-(icon+gap+width)/2;
        ctx.drawImage(who,left,539-icon/2,icon,icon);
        text(ctx,part,left+icon+gap+width/2,539,size);
        text(ctx,'(총 '+totalMoves+'수)에 외통',x,614,42,gold,355);
      }
    }else{
      if(v){
        const size=56,icon=94,gap=12,a='첫 기물은',b='입니다';
        ctx.font='700 '+size+'px Bakbo';
        const w1=ctx.measureText(a).width,w2=ctx.measureText(b).width;
        const left=x-(w1+w2+icon+2*gap)/2;
        text(ctx,a,left+w1/2,short.caption,size);
        ctx.drawImage(piece,left+w1+gap,short.caption-icon/2,icon,icon);
        text(ctx,b,left+w1+gap+icon+gap+w2/2,short.caption,size);
      }else{
        text(ctx,'첫 기물은',x,530,47);
        ctx.drawImage(piece,x-47,568,94,94);
      }
    }
  }
  $('title').textContent='박보장기 '+format+' 영상 편집';
  const stars=document.createElement('b');stars.textContent='★'.repeat(rating)+'☆'.repeat(5-rating);
  $('meta').append(title,first,'선수',stars,level);
  $('size').textContent=W+' × '+H+' px';
  $('details').textContent='외통까지 '+(moves?moves+'수':'미설정')+'　·　첫 기물 '+(name||'미설정');
  let selected=0,raf,cache;
  const folderSupported=typeof window.showDirectoryPicker==='function';
  let zipFolder=folderSupported?await recallZipFolder():null;
  // Keep the fixed download filename; short videos start at five seconds.
  $('duration').value=v?'5':'10';
  const total=()=>Number($('duration').value)*30;
  const seek=$('seek');
  function pause(){cancelAnimationFrame(raf);raf=null;$('play').textContent='▶ 재생'}
  function show(frame){
    seek.value=frame;
    $('time').textContent=(frame/30).toFixed(1)+' / '+$('duration').value+'초';
    render(selected,frame);
  }
  function select(i){
    pause();selected=i;
    document.querySelectorAll('.item button:first-child').forEach((el,j)=>el.setAttribute('aria-pressed',String(i===order[j])));
    $('player').hidden=i!==0;seek.max=total();show(0);
  }
  seek.oninput=()=>{pause();show(+seek.value)};
  $('duration').onchange=()=>{cache=null;select(0)};
  $('play').onclick=()=>{
    if(raf)return pause();
    const start=performance.now()-(+seek.value===total()?0:+seek.value*1000/30);
    $('play').textContent='Ⅱ 정지';
    function loop(now){
      const frame=Math.min(total(),Math.floor(Math.max(0,now-start)*.03));show(frame);
      if(frame===total())pause();else raf=requestAnimationFrame(loop);
    }
    raf=requestAnimationFrame(loop);
  };
  const status=s=>showPlainStatus($('status'),s);
  async function video(){
    if(cache)return cache;
    let source=base;
    if(!v&&total()===300){
      source=document.createElement('canvas');source.width=W;source.height=H;
      const c=source.getContext('2d');c.drawImage(base,0,0);countdownNotice(c);
    }
    const bitmap=await createImageBitmap(source);
    const worker=new Worker('/encode.js?v=boardScale1');
    try{
      cache=await new Promise((resolve,reject)=>{
        worker.onmessage=({data:d})=>{
          if(d.error)reject(Error(d.error));
          else if(d.bytes)resolve(d.bytes);
          else status('카운트다운 만드는 중 · '+d.progress+'%');
        };
        worker.onerror=e=>reject(Error(e.message));
        worker.postMessage({base:bitmap,vertical:v,total:total()},[bitmap]);
      });
      return cache;
    }finally{worker.terminate()}
  }
  async function download(which){
    const all=which===undefined;
    if(!all)select(which);
    pause();document.querySelector('main').inert=true;
    const folderSave=folderSupported;
    let saving=false, destination;
    try{
      if(folderSave){
        status('저장 폴더 확인 중 · 바탕화면의 11 박보장기 OBS 폴더를 선택해 주세요.');
        zipFolder=await chooseZipFolder(await recallZipFolder()||zipFolder);
        saving=true;
        destination=await problemFolder(zipFolder,title,v);
        saving=false;
      }
      status('파일 준비 중…');
      const files={};
      for(const i of all?order:[which]){
        const filename=mediaFilename(title,v,i,labels[i]);
        if(!i)files[filename]=await video();
        else{
          render(i);
          const blob=await new Promise(resolve=>canvas.toBlob(resolve));
          files[filename]=new Uint8Array(await blob.arrayBuffer());
        }
      }
      const a=document.createElement('a');
      a.download=all?'박보장기_'+title+'_'+format+'.zip':Object.keys(files)[0];
      const bytes=all?fflate.zipSync(files,{level:0}):Object.values(files)[0];
      if(folderSave){
        saving=true;
        const filename=await saveFileToFolder(destination,a.download,bytes);
        if(filename===null)return status('덮어쓰기를 취소했습니다.');
        showSavedStatus($('status'),savedFolderPath(zipFolder,title,v,filename));
        return;
      }
      a.href=URL.createObjectURL(new Blob([bytes],{type:all?'application/zip':which?'image/png':'video/mp4'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);status('다운로드를 시작했습니다.');
    }catch(e){
      if(folderSave&&saving){
        zipFolder=null;await rememberZipFolder(null);
        status('폴더 저장 실패 · 다운로드 버튼을 다시 눌러 저장 폴더를 선택해 주세요.');
      }else if(folderSave&&e.name==='AbortError'){
        status('폴더 선택이 취소되었습니다. 다시 눌러 선택해 주세요.');
      }else if(folderSave&&['NotAllowedError','SecurityError','NotFoundError'].includes(e.name)){
        zipFolder=null;await rememberZipFolder(null);
        status('폴더 접근 실패 · 다운로드 버튼을 다시 눌러 폴더를 선택해 주세요.');
      }else status('생성 실패 · '+e.message);
    }
    finally{show(+seek.value);document.querySelector('main').inert=false}
  }
  order.forEach(i=>{
    const label=labels[i];
    const row=document.createElement('div');row.className='item';
    const view=document.createElement('button'),save=document.createElement('button');
    view.textContent=label;save.textContent=i?'PNG ↓':'MP4 ↓';
    save.setAttribute('aria-label',label+' 다운로드');
    view.disabled=save.disabled=!enabled[i];
    view.onclick=()=>select(i);save.onclick=()=>download(i);row.append(view,save);$('items').append(row);
  });
  $('zip').disabled=enabled.includes(false);
  if($('zip').disabled)status('전체 ZIP을 받으려면 매니저에서 두 힌트를 입력하세요.');
  $('zip').onclick=()=>download();
  select(order[0]);$('error').hidden=true;document.querySelector('main').hidden=false;
}
init().catch(e=>{$('error').textContent=e.message});
