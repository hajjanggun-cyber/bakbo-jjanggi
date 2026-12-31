"use strict";
const learningUI=(()=>{
  const dialog=el("learnDialog"),auth=el("learnAuth"),message=el("learnMessage");
  let pending=null, busy=false, ready=false, limit=20;
  let freshUntil=0;
  const status=text=>{message.textContent=text;el("learnStatus").textContent=text};
  function controls(){
    auth.hidden=ready;
    el("learnChoice").hidden=!pending;
    el("learnTools").hidden=!!pending||!ready;
    el("learnAll").disabled=!ready||busy;
    el("learnChanged").disabled=!ready||busy||!pending?.some(r=>r.changed);
    el("undoMasks").disabled=el("resetMasks").disabled=!library.length;
  }
  async function sync(data, startup=false){
    if(busy||(!startup&&!scannerKey&&!ready))return;
    freshUntil=0; // A failed refresh or uncertain write must allow an immediate retry.
    busy=true;controls();
    const key=scannerKey, offered=pending;
    try{
      const res=await fetch("/api/scanner-masks",{
        method:data?"POST":"GET",cache:"no-store",
        headers:{...(key?{Authorization:"BakboKey "+encodeURIComponent(key)}:{}),"Content-Type":"application/json"},
        body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(12000)
      });
      if(scannerKey!==key)return;
      if(!res.ok){
        if(startup&&res.status===401)return;
        if(res.status===401){ready=false;library=[];scannerKey=""}
        throw Error(res.status===401?"관리자 비밀번호를 확인하세요.":res.status===400?"같은 모양에 다른 정답이 있습니다. 배치를 확인하세요.":"학습 서버 응답 오류");
      }
      library=(await res.json()).map(r=>({...r,...PieceLearning.unpack(r.mask)}));
      ready=true;
      freshUntil=Date.now()+60000;
      status((data?"학습 반영 완료":"학습 동기화 완료")+" · "+library.length+"종"+(im?" · 현재 사진에 적용하려면 다시 인식하세요.":""));
      if(data?.action==="save"&&pending===offered)dialog.close();
      else if(dialog.open&&!pending)list();
    }catch(e){
      status((e.name==="Error"?e.message:"학습 연결 실패")+" · 배치코드와 FEN은 그대로 사용할 수 있습니다.");
    }finally{
      busy=false;controls();
      if(startup&&scannerKey)sync();
    }
  }
  function list(){
    const root=el("maskRows");root.replaceChildren();
    for(const row of library.slice(0,limit)){
      const line=document.createElement("div"),cv=document.createElement("canvas");
      cv.width=cv.height=32;
      const ctx=cv.getContext("2d");
      ctx.fillStyle=row.mask[0]==="0"?"#a32e29":"#145843";
      row.bits.forEach((v,y)=>{for(let x=0;x<32;x++)if((v>>>x)&1)ctx.fillRect(x,y,1,1)});
      const select=document.createElement("select"),remove=document.createElement("button");
      select.setAttribute("aria-label","학습 정답");
      for(const c of Object.keys(glyphs))select.add(new Option(label(c),c));
      select.value=row.c;
      select.onchange=()=>{
        const c=select.value;select.value=row.c;
        if(confirm(label(c)+"로 학습 정답을 바꿀까요?"))sync({action:"edit",mask:row.mask,c});
      };
      remove.textContent="삭제";
      remove.onclick=()=>{if(confirm("이 모양의 학습 기록을 모두 삭제할까요?"))sync({action:"remove",mask:row.mask})};
      line.append(cv,select,remove,new Date(row.created).toLocaleDateString()+" · "+row.n+"회");
      root.append(line);
    }
    el("moreMasks").hidden=limit>=library.length;
  }
  function open(rows){
    pending=rows;
    el("learnTitle").textContent=rows?"장기알 학습":"학습 관리";
    message.textContent=ready?"학습 표본 "+library.length+"종":"관리자 로그인 후 기물 모양을 동기화합니다.";
    if(rows){
      el("learnAll").textContent="전체 학습 ("+rows.length+"개)";
      el("learnChanged").textContent="수정만 학습 ("+rows.filter(r=>r.changed).length+"개)";
    }else{limit=20;list()}
    controls();dialog.showModal();
    if((scannerKey||ready)&&!busy&&(!ready||(!rows&&Date.now()>=freshUntil)))sync();
  }
  auth.onsubmit=e=>{
    e.preventDefault();if(busy&&scannerKey)return;
    scannerKey=el("learnKey").value;el("learnKey").value="";
    sync();checkBoard(validation(board));
  };
  dialog.onclose=()=>{pending=null;el("learnKey").value=""};
  el("learnSkip").onclick=el("learnClose").onclick=()=>dialog.close();
  el("manageMasks").onclick=()=>open(null);
  el("reloadMasks").onclick=()=>sync();
  el("moreMasks").onclick=()=>{limit+=20;list()};
  el("learnAll").onclick=()=>sync({action:"save",rows:pending});
  el("learnChanged").onclick=()=>sync({action:"save",rows:pending.filter(r=>r.changed)});
  el("undoMasks").onclick=()=>{
    if(confirm("마지막으로 저장한 한 묶음을 취소할까요?"))sync({action:"undo",batch:library[0].batch});
  };
  el("resetMasks").onclick=()=>{
    if(confirm("모든 기기의 학습 기록을 삭제하고 기본 패턴만 남길까요? 복구할 수 없습니다."))sync({action:"reset",confirm:true});
  };
  if(["/scanner","/scanner/","/scanner.html"].includes(location.pathname))sync(null,true);
  return {sync,disconnect(){ready=false;freshUntil=0;controls()},offer(rows){if(rows.length)open(rows)}};
})();
