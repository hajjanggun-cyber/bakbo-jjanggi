(() => {
  const parts = ['series','drafts','masks'];
  const labels = ['정식 문제','임시저장','학습 기록'];
  const limit = 48 * 1024 * 1024;
  function check(ok) {
    if (!ok) throw Error('백업 형식이나 데이터가 올바르지 않습니다.');
  }
  function exact(obj,keys) {
    check(obj && typeof obj==='object' && !Array.isArray(obj) &&
      Object.keys(obj).sort().join('|')===keys.split(' ').sort().join('|') &&
      keys.split(' ').every(k=>Object.hasOwn(obj,k)));
  }
  const positive = n=>Number.isSafeInteger(n) && n>0;
  const nullable = (n,max)=>n===null || (positive(n) && n<=max);
  function validate(data) {
    exact(data,'series drafts masks sequence');
    check(Number.isSafeInteger(data.sequence) && data.sequence>=0);
    const keys = new Set(), masks = new Set();
    for (const part of parts) {
      const ids = new Set();
      check(Array.isArray(data[part]));
      for (const r of data[part]) {
        check(r && positive(r.id) && !ids.has(r.id));
        ids.add(r.id);
        if (part==='masks') {
          exact(r,'id batch mask c created');
          const pair = r.batch+':'+r.mask;
          check(typeof r.batch==='string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(r.batch) &&
            typeof r.mask==='string' && /^[01][a-f0-9]{256}$/.test(r.mask) &&
            typeof r.c==='string' && /^[grhECApkRmecas]$/.test(r.c) && positive(r.created) && !masks.has(pair));
          masks.add(pair);
          continue;
        }
        const official = part==='series';
        exact(r,'id code rating bikjang moves unit archived revision updated'+(official?' public_key':''));
        check(positive(r.revision) && nullable(r.rating,5) && nullable(r.moves,999) &&
          [0,1].includes(r.bikjang) && [0,1].includes(r.archived) &&
          typeof r.updated==='string' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(r.updated) &&
          Number.isFinite(Date.parse(r.updated.replace(' ','T')+'Z')));
        if (official) {
          check(r.id<=999999999);
          if (r.public_key!==null) {
            check(typeof r.public_key==='string' && /^[a-f0-9]{32}$/.test(r.public_key) && !keys.has(r.public_key));
            keys.add(r.public_key);
          }
        } else check(r.archived===1 && r.id<=data.sequence);
        check(typeof r.code==='string' && /^[HC]{2}[A-Za-z0-9]{6,97}$/.test(r.code));
        const {a,h,bikjang} = BakboPosition.decodeBoard(r.code);
        check(!BakboPosition.validation(a) && (bikjang===undefined || +bikjang===r.bikjang));
        check(r.unit===null || (Object.values(a).includes(r.unit) && (h?'prhEACg':'sRmeack').includes(r.unit)));
      }
    }
    return data;
  }
  function unpack(raw,mode) {
    const data = {sequence:raw.sequence};
    for (const p of parts) data[p] = raw[p].flatMap(chunk=>JSON.parse(chunk));
    if (mode==='drafts') data.sequence=data.drafts[0].id;
    return validate(data);
  }
  async function digest(body) {
    const bytes = new TextEncoder().encode(JSON.stringify(body));
    if (bytes.length>limit-256) throw Error('백업 파일 크기 제한을 초과했습니다. SQL 백업이 필요합니다.');
    const hash = await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
  }
  async function pack(data,mode,date=new Date().toISOString()) {
    const body={format:'bakbo-2026',version:1,date,mode,
      counts:parts.map(p=>data[p].length),data:validate(data)};
    return {body,sha256:await digest(body)};
  }
  async function inspect(file) {
    exact(file,'body sha256');
    const b=file.body;
    exact(b,'format version date mode counts data');
    check(b.format==='bakbo-2026' && b.version===1 && ['all','series','drafts'].includes(b.mode));
    check(typeof b.date==='string' && Number.isFinite(Date.parse(b.date)) && new Date(b.date).toISOString()===b.date);
    if (file.sha256!==await digest(b)) throw Error('파일이 손상되었거나 변경되었습니다.');
    validate(b.data);
    check(Array.isArray(b.counts) && b.counts.length===3 && parts.every((p,i)=>
      b.counts[i]===b.data[p].length && (b.mode==='all' || b.counts[i]===(p===b.mode?1:0))));
    return b;
  }

  // Match reflected boards and swapped sides just like the scanner. Never merge rows.
  function boardKey(code) {
    const {a,h}=BakboPosition.decodeBoard(code);
    const han='grhECAp', cho='kRmecas';
    const forms=[[],[],[],[]];
    for (const [square,c] of Object.entries(a)) {
      const i=+square, mirror=i+8-2*(i%9);
      const symbol=h?c:han.includes(c)?cho[han.indexOf(c)]:han[cho.indexOf(c)];
      [i,mirror,89-i,89-mirror].forEach((n,j)=>forms[j].push(String(n).padStart(2,'0')+symbol));
    }
    return forms.map(f=>f.sort().join('')).sort()[0];
  }
  // A learning batch remains a single choice. Never overwrite a newer label.
  function maskGroups(rows,live) {
    const known=new Map(live.map(r=>[r.id,r]));
    const pairs=new Map(live.map(r=>[r.batch+r.mask,r.id]));
    const labels=new Map(), groups=new Map(), current=new Map();
    for (const r of live) {
      if (!current.has(r.batch)) current.set(r.batch,[]);
      current.get(r.batch).push(r);
    }
    for (const r of [...live,...rows]) {
      if (labels.has(r.mask) && labels.get(r.mask)!==r.c) labels.set(r.mask,null);
      else labels.set(r.mask,r.c);
    }
    for (const r of rows) {
      if (!groups.has(r.batch)) groups.set(r.batch,{id:r.id,created:r.created,ids:[],blocked:false});
      const group=groups.get(r.batch), old=known.get(r.id);
      if (group.created!==r.created || labels.get(r.mask)!==r.c ||
          (pairs.has(r.batch+r.mask) && pairs.get(r.batch+r.mask)!==r.id) ||
          (old && Object.keys(r).some(k=>r[k]!==old[k]))) group.blocked=true;
      if (!old) group.ids.push(r.id);
    }
    for (const [batch,g] of groups) {
      const kept=current.get(batch)??[];
      if (kept.some(r=>r.created!==g.created) || kept.length+g.ids.length>32) g.blocked=true;
    }
    return groups;
  }
  // Internal per-operation safeguards, not a reading of account usage.
  const fullLimits=Object.freeze({bytes:512*1024,writes:5000,rows:3000});
  function compareAll(target,current) {
    const issues=[],changes={};
    let writes=0;
    for (const p of parts) {
      const old=new Map(current[p].map(r=>[r.id,r]));
      const added=[],changed=[],removed=[],protectedIds=[];
      for (const r of target[p]) {
        const prior=old.get(r.id);
        if (!prior) added.push(r.id);
        else if (Object.keys(r).some(k=>prior[k]!==r[k])) {
          changed.push(r.id);
          if (p==='series' && (prior.archived!==r.archived || prior.public_key!==r.public_key)) protectedIds.push(r.id);
        }
        old.delete(r.id);
      }
      for (const id of old.keys()) removed.push(id);
      if (p==='series' && (removed.length || protectedIds.length))
        issues.push('기존 정식 문제 삭제 또는 주소·공개 상태 변경이 포함되어 있습니다.');
      changes[p]={current:current[p].length,target:target[p].length,added,changed,removed,protectedIds};
      writes+=(added.length+removed.length+2*changed.length)*(p==='series'?4:2);
    }
    const sequence=Math.max(target.sequence,current.sequence);
    if (sequence!==current.sequence) writes+=2;
    if (!parts.some(p=>target[p].length)) issues.push('빈 파일로 전체 복구할 수 없습니다.');
    if (Object.values(changes).every(c=>!c.added.length&&!c.changed.length&&!c.removed.length) &&
        sequence===current.sequence) issues.push('복구할 차이가 없습니다.');
    if (writes>fullLimits.writes) issues.push('예상 쓰기량이 전체 복구 제한을 넘습니다.');
    for (const data of [target,current]) {
      if (parts.reduce((n,p)=>n+data[p].length,0)>fullLimits.rows ||
          new TextEncoder().encode(JSON.stringify(data)).length>fullLimits.bytes-2048) {
        issues.push('전체 복구 크기 제한을 넘습니다. 선택 복구를 이용하세요.');
        break;
      }
    }
    const masks=maskGroups(target.masks,[]);
    if ([...masks.values()].some(g=>g.blocked)) issues.push('학습 묶음에 서로 다른 정답 또는 저장 시각이 있습니다.');
    const boards=new Set(),duplicates=[];
    for (const row of target.series) {
      const key=boardKey(row.code);
      if (boards.has(key)) duplicates.push(row.id);
      boards.add(key);
    }
    return {changes,issues,writes,sequence,duplicates};
  }
  function preview(data,live,mode,available=[]) {
    const keys=new Map(), boards=new Map(), pairs=new Map();
    for (const r of live.series) {
      if (r.public_key) keys.set(r.public_key,r.id);
      const k=boardKey(r.code);
      if (!boards.has(k)) boards.set(k,new Set());
      boards.get(k).add(r.id);
    }
    for (const r of live.masks) pairs.set(r.batch+r.mask,r.id);
    let links=0,duplicates=0,batches=0;
    const lines=[];
    parts.forEach((part,i)=>{
      if (mode!=='all' && part!==mode) return;
      const rows=new Map(live[part].map(r=>[r.id,r]));
      let missing=0,conflict=0,same=0;
      const examples=[];
      for (const r of data[part]) {
        const old=rows.get(r.id);
        let collision=false;
        if (part==='series') {
          if ((r.public_key && keys.has(r.public_key) && keys.get(r.public_key)!==r.id) ||
              (old && old.public_key!==r.public_key)) {links++;collision=true;}
          const k=boardKey(r.code), group=boards.get(k) || new Set();
          if (group.size>Number(group.has(r.id))) duplicates++;
          group.add(r.id);
          boards.set(k,group);
        }
        if (part==='masks' && pairs.has(r.batch+r.mask) && pairs.get(r.batch+r.mask)!==r.id) {
          batches++; collision=true;
        }
        if (collision || (old && Object.keys(r).some(k=>r[k]!==old[k]))) {
          conflict++;
          if (examples.length<8) examples.push(r.id);
        } else if (!old) {
          missing++;
          if (part!=='masks') available.push({...r,part,ids:[r.id]});
        }
        else same++;
      }
      lines.push(labels[i]+' · 누락 '+missing+' / 동일 '+same+' / 충돌 '+conflict+
        (examples.length?' (번호 '+examples.join(', ')+(conflict>8?' 외':'')+')':''));
    });
    if (mode!=='drafts') lines.push('주소 충돌 '+links+' · 중복 배치 후보 '+duplicates);
    if (mode==='all') {
      const groups=maskGroups(data.masks,live.masks);
      let excluded=0;
      for (const g of groups.values()) {
        if (g.blocked) excluded++;
        else if (g.ids.length) available.push({...g,part:'masks'});
      }
      lines.push('학습 묶음 충돌 '+excluded+' · 묶음 내 중복 키 '+batches);
    }
    return lines.join('\n');
  }
  async function save(folder,name,blob,expected) {
    if (!folder) {
      const a=document.createElement('a');
      a.download=name;
      a.href=URL.createObjectURL(blob);
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
      return false;
    }
    let handle;
    try {
      handle=await folder.getFileHandle(name);
      if (!confirm('기존 파일이 있습니다.\n'+name+'\n덮어쓰겠습니까?')) throw new DOMException('취소','AbortError');
    } catch (err) {
      if (err.name!=='NotFoundError') throw err;
      handle=await folder.getFileHandle(name,{create:true});
    }
    const stream=await handle.createWritable();
    try {
      await stream.write(blob);
      await stream.close();
    } catch (err) {
      await stream.abort().catch(()=>{});
      throw err;
    }
    const saved=JSON.parse(await (await handle.getFile()).text());
    await inspect(saved);
    check(saved.sha256===expected);
    return true;
  }
  // The UI can only obtain a one-shot commit function after a verified disk write.
  async function prepareRecovery(source, ids, getKey, env=globalThis, part='series') {
    const selected=new Set(ids);
    if (!selected.size || selected.size>50 || selected.size!==ids.length)
      throw Error('복구할 자료를 1~50건 선택하세요.');
    if (!env.showDirectoryPicker) throw Error('저장한 백업을 확인할 수 있는 PC 브라우저에서 진행하세요.');
    const folder=await env.showDirectoryPicker({id:'bakbo-backups',mode:'readwrite'});
    if (!folder) throw Error('백업 폴더를 선택하세요.');
    const body=await inspect(source);
    check(parts.includes(part));
    const rows=body.data[part].filter(r=>selected.has(r.id));
    if (rows.length!==ids.length) throw Error('선택한 번호를 파일에서 찾을 수 없습니다.');
    const data={series:[],drafts:[],masks:[],sequence:part==='drafts'?Math.max(...ids):0};
    data[part]=rows;
    const selection=await pack(data,'all');
    async function post(action,options={}) {
      const key=getKey();
      if (!key) throw Error('다시 로그인하세요.');
      const res=await env.fetch('/api/restore-missing',{
        method:'POST',cache:'no-store',redirect:'error',
        headers:{Authorization:'BakboKey '+encodeURIComponent(key),'Content-Type':'application/json'},
        body:JSON.stringify({action,selection,...options})
      });
      const result=await res.json();
      if (!res.ok) throw Error(result.error || '복구 상태를 확인하고 다시 비교하세요.');
      return result;
    }
    const {before,plan,ticket}=await post('prepare');
    const snapshot=await inspect(before);
    if (part==='masks') {
      const groups=maskGroups(body.data.masks,snapshot.data.masks);
      for (const batch of new Set(rows.map(r=>r.batch))) {
        const group=groups.get(batch);
        check(!group.blocked && group.ids.every(id=>selected.has(id)));
      }
    }
    check(snapshot.mode==='all' && plan.part===part && plan.missing.length===rows.length &&
      rows.every((r,i)=>plan.missing[i]===r.id) && !plan.conflicts.length);
    const name='박보장기_복구전_'+snapshot.date.replace(/[:.]/g,'-')+'.json';
    const saved=await save(folder,name,new Blob([JSON.stringify(before)],{type:'application/json'}),before.sha256);
    check(saved);
    let consumed=false;
    const duplicateCount=plan.duplicates.length;
    return {name,date:snapshot.date,plan,async commit(confirm,acceptDuplicates=false) {
      if (consumed || confirm!==true || (duplicateCount && acceptDuplicates!==true))
        throw Error('복구 대상과 중복 배치를 확인하세요.');
      consumed=true;
      try {
        const result=await post('apply',{date:snapshot.date,savedHash:before.sha256,ticket,confirm,acceptDuplicates});
        check(result.restored.length===rows.length && rows.every((r,i)=>result.restored[i]===r.id));
        return result.restored;
      } catch {
        throw Error('복구 결과를 확인하지 못했습니다. 파일을 다시 비교하세요.');
      }
    }};
  }
  async function prepareAll(source,getKey,env=globalThis,expected=null) {
    if (!env.showDirectoryPicker) throw Error('사전 백업을 재검사할 수 있는 PC 브라우저가 필요합니다.');
    const folder=await env.showDirectoryPicker({id:'bakbo-backups',mode:'readwrite'});
    check(folder);
    const selection=structuredClone(source);
    const target=await inspect(selection);
    check(target.mode==='all');
    async function post(action,options={}) {
      const key=getKey();
      if (!key) throw Error('관리자 로그인이 필요합니다.');
      const body=JSON.stringify({action,selection,...options});
      if (new TextEncoder().encode(body).length>fullLimits.bytes) throw Error('전체 복구 크기 제한을 넘습니다.');
      const res=await env.fetch('/api/restore-all',{method:'POST',cache:'no-store',redirect:'error',
        headers:{Authorization:'BakboKey '+encodeURIComponent(key),'Content-Type':'application/json'},body});
      const result=await res.json();
      if (!res.ok) throw Error(result.error || '전체 복구가 중단됐습니다. 현재 자료를 다시 비교하세요.');
      return result;
    }
    const {before,ticket,plan}=await post('prepare');
    const snapshot=await inspect(before);
    if (expected && JSON.stringify(expected)!==JSON.stringify(snapshot.data))
      throw Error('비교 후 서버 자료가 바뀌었습니다. 파일을 다시 선택하세요.');
    check(snapshot.mode==='all' && !plan.issues.length &&
      JSON.stringify(compareAll(target.data,snapshot.data))===JSON.stringify(plan));
    const name='박보장기_전체복구전_'+snapshot.date.replace(/[:.]/g,'-')+'.json';
    check(await save(folder,name,new Blob([JSON.stringify(before)],{type:'application/json'}),before.sha256));
    let used=false;
    return {name,plan,date:snapshot.date,async commit(confirm,acceptReplacement,acceptDuplicates) {
      if (used || confirm!=='전체 복구' || acceptReplacement!==true ||
          (plan.duplicates.length && acceptDuplicates!==true)) throw Error('전체 복구 승인 내용을 확인하세요.');
      used=true;
      const result=await post('apply',{ticket,date:snapshot.date,savedHash:before.sha256,
        confirm,acceptReplacement,acceptDuplicates});
      check(result.sequence===plan.sequence && JSON.stringify(result.counts)===JSON.stringify(target.counts));
      return result;
    }};
  }
  function mount(getKey,current) {
    const dialog=document.createElement('dialog');
    dialog.id='backupDialog';
    dialog.setAttribute('aria-labelledby','backupTitle');
    dialog.innerHTML=`
      <div class="backupHeading"><h2 id="backupTitle">백업·복구</h2><button aria-label="닫기">×</button></div>
      <div class="backupTabs"><button>백업</button><button>파일 검사</button><button>복구</button></div>
      <section>
        <div class="backupStats"></div>
        <p>정식·비공개 문제, 임시저장, 스캐너 학습 원본을 한 파일에 저장합니다.</p>
        <button class="backupAction" id="backupAll">전체 백업 파일 저장</button>
        <button id="backupOne">현재 문제만 저장</button>
        <small>현재 문제는 서버에 저장된 상태로 백업합니다. 미저장 편집, 구형 테이블과 브라우저 설정은 제외됩니다.</small>
        <footer></footer>
      </section>
      <section hidden>
        <p></p><button class="backupAction" id="backupSelect"></button>
        <input type="file" accept=".json,application/json" hidden>
      </section>
      <output role="status"></output>
      <section id="restorePanel" hidden>
        <h3>누락 자료 선택</h3>
        <div id="restoreList" role="group" aria-label="누락된 자료"></div>
        <div id="restorePages" hidden><button id="restorePrev">이전</button>
          <span id="restorePage"></span><button id="restoreNext">다음</button></div>
        <small id="restoreHelp"></small>
        <div id="restoreNote" role="status"></div>
        <button class="backupAction" id="restoreAction" disabled>복구할 번호를 선택하세요</button>
      </section>
      <details id="fullRestore" hidden>
        <summary>전체 복구 비교표 열기</summary>
        <p>전체 백업으로 세 종류의 자료를 복구합니다. 파일에 없는 임시저장과 학습 기록은 삭제됩니다.</p>
        <div class="fullTable">
          <table aria-label="전체 복구 전후 자료 수">
            <thead><tr><th>자료</th><th>현재</th><th>백업</th><th>추가</th><th>변경</th><th>삭제</th></tr></thead>
            <tbody></tbody>
          </table>
        </div>
        <div id="fullChanges"></div>
        <small id="fullUsage"></small>
        <p id="fullWarning" role="alert"></p>
        <button id="fullSave" class="backupAction" disabled>복구 전 전체 백업 저장</button>
        <div id="fullApproval" hidden>
          <p id="fullReceipt" role="status"></p>
          <label for="fullPhrase">계속하려면 ‘전체 복구’를 입력하세요.</label>
          <input id="fullPhrase" type="text" autocomplete="off" spellcheck="false" maxlength="20">
          <button id="fullApply" disabled>전체 복구 최종 확인</button>
        </div>
      </details>`;
    document.body.append(dialog);
    const q=s=>dialog.querySelector(s), tabs=[...dialog.querySelectorAll('.backupTabs button')];
    const [home,files]=dialog.querySelectorAll('section');
    const out=q('output'), input=q('input'), one=q('#backupOne');
    const stamp='bakbo:last-full-v1';
    let selected=0, busy=false, token=0;
    const date=s=>new Date(s).toLocaleString('ko-KR');
    const panel=q('#restorePanel'), list=q('#restoreList'), action=q('#restoreAction');
    const number=id=>String(id).padStart(3,'0');
    const chosen=new Map();
    const selectedIds=()=>[...chosen.values()].flatMap(r=>r.ids);
    const kind=()=>chosen.values().next().value?.part;
    const caption=p=>labels[parts.indexOf(p)];
    let source=null, candidates=[], page=0, prepared=null;
    const full=q('#fullRestore'), saveAll=q('#fullSave'), applyAll=q('#fullApply');
    const phrase=q('#fullPhrase'), warning=q('#fullWarning');
    let fullFile=null, baseline=null, comparison=null, job=null;
    function clearApproval() {
      job=null;
      phrase.value='';
      q('#fullApproval').hidden=true;
      q('#fullReceipt').textContent='';
      applyAll.disabled=true;
    }
    function resetFull() {
      clearApproval();
      full.open=false;
      full.hidden=true;
      fullFile=baseline=comparison=null;
      q('#fullChanges').textContent='';
      q('#fullUsage').textContent='';
      q('#fullRestore tbody').replaceChildren();
      warning.textContent='';
      saveAll.disabled=true;
    }
    function syncFull() {
      const selectionNotice='선택 복구 체크를 모두 해제한 후 진행하세요.';
      if (chosen.size && comparison && !comparison.issues.length && window.showDirectoryPicker)
        warning.textContent=selectionNotice;
      else if (warning.textContent===selectionNotice) warning.textContent='';
      const unavailable=busy || !full.open || !comparison || comparison.issues.length>0 ||
        !window.showDirectoryPicker || chosen.size>0;
      saveAll.disabled=!!unavailable || !!job;
      applyAll.disabled=!!unavailable || !job || phrase.value!=='전체 복구';
      phrase.disabled=busy;
    }
    function showComparison() {
      comparison=compareAll(fullFile.body.data,baseline);
      const {changes,issues,writes,duplicates}=comparison;
      const detail=[];
      const rows=parts.map((part,i)=>{
        const c=changes[part], tr=document.createElement('tr');
        for (const value of [labels[i],c.current,c.target,c.added.length,c.changed.length,c.removed.length]) {
          const cell=document.createElement(tr.childElementCount?'td':'th');
          cell.textContent=String(value);
          tr.append(cell);
        }
        for (const [key,title] of [['removed','삭제'],['changed','변경'],['protectedIds','주소·공개 상태 충돌'],['added','추가']]) {
          if (c[key].length) detail.push(labels[i]+' '+title+' · '+c[key].map(number).join(', '));
        }
        return tr;
      });
      q('#fullRestore tbody').replaceChildren(...rows);
      if (duplicates.length) detail.push('중복 배치 후보 · '+duplicates.map(number).join(', '));
      q('#fullChanges').textContent=detail.join('\n');
      q('#fullUsage').textContent='예상 쓰기 약 '+writes.toLocaleString('ko-KR')+'행 · 1회 자체 상한 5,000행 · 계정 잔여량은 별도 확인';
      warning.textContent=issues.join('\n') || (!window.showDirectoryPicker?
        '폴더 선택을 지원하는 PC 브라우저에서 진행하세요.':'');
    }
    full.ontoggle=()=>{
      if (full.hidden) return;
      if (full.open && !comparison) showComparison();
      if (!full.open) clearApproval();
      syncFull();
    };
    phrase.oninput=syncFull;
    saveAll.onclick=()=>run(async()=>{
      if (!full.open || !comparison || comparison.issues.length || chosen.size || job) return;
      warning.textContent='현재 자료를 백업하고 저장한 파일을 검사합니다…';
      try {
        const next=await prepareAll(fullFile,getKey,window,baseline);
        if (!full.open) {warning.textContent='사전 백업만 저장했습니다.';return;}
        job=next;
        try {localStorage.setItem(stamp,job.date);} catch {}
        warning.textContent='';
        q('#fullReceipt').textContent='사전 백업 검사 완료 · '+job.name+'\n5분 이내에 최종 확인하세요.';
        q('#fullApproval').hidden=false;
      } catch(e) {
        warning.textContent=e.name==='AbortError'?'사전 백업 저장을 취소했습니다.':
          '전체 복구를 중단했습니다. '+(e.name==='Error'?e.message:'파일과 저장 권한을 확인하세요.');
      }
    },true);
    applyAll.onclick=()=>run(async()=>{
      if (!job || !full.open || chosen.size || phrase.value!=='전체 복구') return;
      const {changes,duplicates}=job.plan;
      const summary=parts.map((part,i)=>{
        const c=changes[part];
        return labels[i]+' · 추가 '+c.added.length+' / 변경 '+c.changed.length+' / 삭제 '+c.removed.length;
      }).join('\n');
      if ((duplicates.length && !window.confirm('중복 배치 후보 '+duplicates.length+'건을 포함해 진행할까요?')) ||
          !window.confirm(summary+'\n\n표시된 변경과 삭제를 포함해 전체 복구를 실행할까요?')) {
        phrase.value='';
        warning.textContent='복구를 취소했습니다. 서버 자료는 그대로입니다.';
        return;
      }
      const active=job;
      resetRestore();
      out.textContent='전체 복구 결과를 확인하고 있습니다…';
      try {
        const result=await active.commit('전체 복구',true,true);
        out.textContent='전체 복구 및 검증 완료\n'+labels.map((label,i)=>label+' '+result.counts[i]).join(' · ')+
          '\n열려 있는 문제와 스캐너 학습 기록을 다시 불러오세요.';
      } catch {
        out.textContent='전체 복구 결과를 확인하지 못했습니다. 다시 실행하기 전에 파일과 서버 자료를 비교하세요.';
      }
    },true);
    function resetRestore() {
      resetFull();
      source=prepared=null;
      candidates=[];
      page=0;
      chosen.clear();
      list.replaceChildren();
      panel.hidden=true;
      q('#restoreNote').textContent='';
      action.disabled=true;
    }
    function refreshSelection() {
      syncFull();
      if (panel.hidden) {action.disabled=true;return;}
      const total=selectedIds().length;
      list.querySelectorAll('input').forEach(box=>{
        box.disabled=busy || (!box.checked && (total+Number(box.dataset.count)>50 ||
          (total>0 && kind()!==box.dataset.part)));
      });
      q('#restorePrev').disabled=busy || !page;
      q('#restoreNext').disabled=busy || (page+1)*50>=candidates.length;
      action.disabled=busy || !total || !window.showDirectoryPicker;
      const count=kind()==='masks'?chosen.size+'묶음 · '+total+'건':total+'개';
      action.textContent=prepared?'선택 자료 복구 확인 · '+count:
        total?'복구 전 전체 백업 저장 · 선택 '+count:'복구할 자료를 선택하세요';
    }
    function renderPage() {
      const frag=document.createDocumentFragment();
      for (const r of candidates.slice(page*50,page*50+50)) {
        const label=document.createElement('label'), box=document.createElement('input');
        const rating=document.createElement('span'), state=document.createElement('b');
        box.type='checkbox';
        box.value=r.part==='series'?String(r.id):r.part+'-'+r.id;
        box.dataset.part=r.part;
        box.dataset.count=String(r.ids.length);
        box.dataset.index=String(page*50+frag.childElementCount);
        box.checked=chosen.has(box.value);
        if (r.part==='masks') {
          rating.textContent=date(r.created);
          state.textContent=r.ids.length+'건';
          label.append(box,'학습 묶음 #'+r.id,rating,state);
        } else {
          rating.textContent=['미설정','입문','초보','중수','고수','초고수'][r.rating??0];
          state.textContent=r.archived?'비공개':'공개';
          label.append(box,r.part==='series'?'제'+number(r.id)+'문':'임시 '+number(r.id)+'번',rating,state);
        }
        frag.append(label);
      }
      list.replaceChildren(frag);
      list.scrollTop=0;
      q('#restorePages').hidden=candidates.length<=50;
      q('#restorePage').textContent=(page+1)+' / '+Math.ceil(candidates.length/50);
      refreshSelection();
    }
    list.onchange=event=>{
      const box=event.target, r=candidates[Number(box.dataset.index)];
      if (busy || !r || box.disabled || (box.checked &&
          (selectedIds().length+r.ids.length>50 || (kind() && kind()!==r.part)))) {
        box.checked=chosen.has(box.value);
        return;
      }
      if (box.checked && full.open) {full.open=false;clearApproval();}
      if (box.checked) chosen.set(box.value,r);
      else chosen.delete(box.value);
      if (prepared) q('#restoreNote').textContent='선택이 바뀌었습니다. 복구 전 백업을 다시 저장하세요.';
      prepared=null;
      refreshSelection();
    };
    q('#restorePrev').onclick=()=>{if (page>0) {page--;renderPage();}};
    q('#restoreNext').onclick=()=>{if ((page+1)*50<candidates.length) {page++;renderPage();}};
    action.onclick=()=>run(async()=>{
      if (!source || !chosen.size) return;
      const part=kind(), title=caption(part);
      if (!prepared) {
        prepared=await prepareRecovery(source,selectedIds(),getKey,window,part);
        try {localStorage.setItem(stamp,prepared.date);} catch {}
        const {missing,hidden,duplicates}=prepared.plan;
        prepared.summary=part==='masks'?
          '학습 묶음 '+[...chosen.values()].map(g=>'#'+g.id).join(', ')+' · 누락 '+missing.length+'건':
          title+' 번호 '+missing.map(number).join(', ')+'\n'+
          (part==='drafts'?'임시저장 전부 비공개':'공개 '+(missing.length-hidden)+'개 · 비공개 '+hidden+'개');
        q('#restoreNote').textContent='백업 저장 및 검사 완료 · '+prepared.name+
          '\n'+prepared.summary+(duplicates.length?'\n중복 배치 후보 '+duplicates.map(number).join(', '):'')+
          '\n5분 안에 복구를 확인하세요.';
        return;
      }
      const job=prepared, {duplicates}=job.plan;
      if (duplicates.length && !window.confirm('중복 배치 후보 '+duplicates.map(number).join(', ')+'번을 포함해 진행할까요?')) return;
      if (!window.confirm('선택한 자료를 복구할까요?\n'+job.summary+'\n기존 자료는 유지됩니다.')) return;
      resetRestore();
      const restored=await job.commit(true,duplicates.length>0);
      out.textContent='복구 완료 · '+title+' '+restored.length+'건\n'+job.summary+
        (part==='masks'?'\n열려 있는 스캐너는 학습관리를 새로고침하세요.':'')+
        '\n다른 자료를 복구하려면 파일을 다시 선택하세요.';
    },true);
    function last() {
      try {
        const time=localStorage.getItem(stamp);
        q('footer').textContent='이 컴퓨터의 마지막 전체 백업  ·  '+(time?date(time):'확인된 기록 없음');
      } catch {q('footer').textContent='이 컴퓨터에서 백업 날짜를 저장할 수 없습니다.';}
    }
    async function request(mode,id) {
      const key=getKey();
      if (!key) throw Error('관리자 로그인이 필요합니다.');
      const r=await fetch('/api/backup?mode='+mode+(id?'&id='+id:''),{
        headers:{Authorization:'BakboKey '+encodeURIComponent(key)},cache:'no-store',redirect:'error'
      });
      if (r.status===401) throw Error('다시 로그인하세요.');
      if (!r.ok) throw Error('서버 자료를 읽지 못했습니다. 저장 상태와 형식을 확인하세요.');
      return r.json();
    }
    function stats(counts) {
      q('.backupStats').replaceChildren(...['공개 문제','비공개','임시저장','학습 기록'].map((label,i)=>{
        const el=document.createElement('div'), b=document.createElement('b');
        el.textContent=label;
        b.textContent=counts?counts[i].toLocaleString('ko-KR')+(i===3?'건':'개'):'–';
        el.append(b);
        return el;
      }));
    }
    async function switchTab(index) {
      const seq=++token;
      resetRestore();
      selected=index;
      out.textContent='';
      input.value='';
      tabs.forEach((tab,i)=>tab.setAttribute('aria-pressed',String(i===index)));
      home.hidden=!!index;
      files.hidden=!index;
      if (index) {
        files.querySelector('p').textContent=index===1?'이 컴퓨터에서 파일 손상과 누락을 검사합니다. 서버에 파일을 보내지 않습니다.':
          '선택 복구는 누락된 자료만 추가합니다. 전체 백업 파일을 열면 아래에서 전체 복구 비교표도 확인할 수 있습니다.';
        q('#backupSelect').textContent=index===1?'검사할 파일 선택':'복구할 파일 선택';
        return;
      }
      last();
      stats(null);
      const row=current();
      one.disabled=!row;
      one.textContent='현재 문제만 저장'+(row?'　·　'+(row.mode==='series'?'제':'임시 ')+String(row.id).padStart(3,'0')+(row.mode==='series'?'문':'번'):'');
      try {
        const {series,drafts,masks}=await request('counts');
        const hidden=series.hidden??0;
        if (seq===token) stats([(series.total??0)-hidden,hidden,drafts.total??0,masks.total??0]);
      } catch {if (seq===token) out.textContent='저장 현황을 확인하지 못했습니다.';}
    }
    async function run(fn,restoring=false) {
      if (busy) return;
      busy=true;
      ++token;
      dialog.querySelectorAll('button').forEach(b=>b.disabled=true);
      if (restoring) refreshSelection();
      else out.textContent='확인 중입니다…';
      try {await fn();}
      catch(e) {
        out.textContent=e.name==='AbortError'?'저장을 취소했습니다.':
          e instanceof SyntaxError?'올바른 JSON 파일이 아닙니다.':
          e.name==='Error'?e.message:'처리하지 못했습니다. 파일과 접근 권한을 확인하세요.';
      } finally {
        busy=false;
        dialog.querySelectorAll('button').forEach(b=>b.disabled=false);
        one.disabled=!current();
        refreshSelection();
      }
    }
    function download(single) {
      return run(async()=>{
        const row=single?current():null;
        if (single&&!row) throw Error('저장된 문제를 다시 열어 주세요.');
        const folder=window.showDirectoryPicker?await window.showDirectoryPicker({id:'bakbo-backups',mode:'readwrite'}):null;
        const mode=row?.mode??'all';
        const data=unpack(await request(mode,row?.id),mode);
        if (!single) {
          const hidden=data.series.filter(r=>r.archived).length;
          stats([data.series.length-hidden,hidden,data.drafts.length,data.masks.length]);
        }
        if (!parts.some(p=>data[p].length)) throw Error('저장된 데이터가 없어 백업을 중단했습니다.');
        if (row && data[mode][0]?.revision!==row.revision) throw Error('문제가 변경되었습니다. 다시 불러오세요.');
        const file=await pack(data,mode);
        const name='박보장기_'+(row?(mode==='series'?'문제':'임시')+String(row.id).padStart(3,'0'):'전체백업')+
          '_'+file.body.date.replace(/[:.]/g,'-')+'.json';
        const confirmed=await save(folder,name,new Blob([JSON.stringify(file)],{type:'application/json'}),file.sha256);
        if (!single && confirmed) {
          try {localStorage.setItem(stamp,file.body.date);} catch {}
          last();
        }
        out.textContent=(confirmed?'저장 및 검사 완료':'다운로드를 요청했습니다. 저장 여부를 확인하세요.')+'\n'+name+
          '\n'+file.body.counts.map((n,i)=>labels[i]+' '+n).join(' · ');
      });
    }
    q('#backupAll').onclick=()=>download(false);
    one.onclick=()=>download(true);
    q('#backupSelect').onclick=()=>{input.value='';input.click();};
    input.onchange=()=>{
      const file=input.files[0];
      if (!file) return;
      resetRestore();
      return run(async()=>{
        if (!/\.json$/i.test(file.name) || !file.size || file.size>limit) throw Error('48MB 이하의 JSON 백업 파일을 선택하세요.');
        const parsed=JSON.parse(await file.text());
        const b=await inspect(parsed);
        let result=(b.mode==='all'?'전체 백업':'개별 백업')+' 검사 완료 · '+date(b.date)+'\n'+b.counts.map((n,i)=>labels[i]+' '+n).join(' · ');
        if (selected===2) {
          const available=[];
          const live=unpack(await request('all'),'all');
          result+='\n\n'+preview(b.data,live,b.mode,available);
          if (b.mode==='all') {
            fullFile=parsed;
            baseline=live;
            full.hidden=false;
          }
          if (available.length) {
            source=parsed;
            candidates=available.sort((a,b)=>parts.indexOf(a.part)-parts.indexOf(b.part) ||
              (a.part==='masks'?b.id-a.id:a.id-b.id));
            panel.hidden=false;
            q('#restoreHelp').textContent=window.showDirectoryPicker?
              '한 종류씩 최대 50건까지 선택하세요. 학습은 묶음별로 누락된 기록만 추가합니다. 선택을 모두 해제하면 다른 종류를 고를 수 있습니다.':
              '복구하려면 폴더 선택을 지원하는 PC 브라우저에서 열어 주세요.';
            renderPage();
          } else result+='\n선택 복구할 누락 자료가 없습니다.';
        }
        out.textContent=result;
      });
    };
    tabs.forEach((tab,i)=>tab.onclick=()=>switchTab(i));
    dialog.oncancel=e=>{if (busy) e.preventDefault();};
    q('.backupHeading button').onclick=()=>dialog.close();
    dialog.onclose=()=>{resetRestore();++token;input.value='';out.textContent='';stats(null);};
    document.getElementById('openBackup').onclick=()=>{dialog.showModal();return switchTab(0);};
  }
  globalThis.BakboBackup={mount,pack,inspect,preview,unpack,boardKey,maskGroups,prepareRecovery,compareAll,fullLimits,prepareAll};
})();
