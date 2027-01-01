(() => {
  const parts = ['series','drafts','masks'];
  const labels = ['정식 문제','임시저장','학습 기록'];
  const limit = 48 * 1024 * 1024;
  function check(ok) {
    if (!ok) throw Error('백업 형식이나 데이터가 올바르지 않습니다.');
  }
  // Only fixed schema names from this module are cached, never user values.
  const schemas=new Map();
  function exact(obj,keys) {
    if (!schemas.has(keys)) schemas.set(keys,keys.split(' '));
    const fields=schemas.get(keys);
    check(obj && typeof obj==='object' && !Array.isArray(obj) &&
      Object.keys(obj).length===fields.length && fields.every(k=>Object.hasOwn(obj,k)));
  }
  const positive = n=>Number.isSafeInteger(n) && n>0;
  const nullable = (n,max)=>n===null || (positive(n) && n<=max);
  function validate(data,positions,remember=false) {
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
        // Only the code-dependent checks can be shared. Settings and hints
        // belong to the individual record even when two codes are identical.
        let position=positions?.get(r.code);
        if (!position) {
          const {a,h,bikjang}=BakboPosition.decodeBoard(r.code);
          check(!BakboPosition.validation(a));
          position={units:Object.values(a),h,bikjang};
          if (remember && positions.size<fullLimits.rows) positions.set(r.code,position);
        }
        const {units,h,bikjang}=position;
        check(bikjang===undefined || +bikjang===r.bikjang);
        check(r.unit===null || (units.includes(r.unit) && (h?'prhEACg':'sRmeack').includes(r.unit)));
      }
    }
    return data;
  }
  function parseChunks(raw,mode) {
    const data = {sequence:raw.sequence};
    for (const p of parts) data[p] = raw[p].flatMap(chunk=>JSON.parse(chunk));
    if (mode==='drafts') data.sequence=data.drafts[0].id;
    return data;
  }
  function unpack(raw,mode) {
    return validate(parseChunks(raw,mode));
  }
  function restoreReader() {
    // One reader per HTTP request. Bound memory even for a large live database.
    const positions=new Map();
    return {
      inspectUpload:file=>inspectFile(file,positions),
      snapshot(raw,date=new Date().toISOString()) {
        check(typeof date==='string' && Number.isFinite(Date.parse(date)) && new Date(date).toISOString()===date);
        return makeFile(parseChunks(raw,'all'),'all',date,positions);
      }
    };
  }
  async function digest(body) {
    const bytes = new TextEncoder().encode(JSON.stringify(body));
    if (bytes.length>limit-256) throw Error('백업 파일 크기 제한을 초과했습니다. SQL 백업이 필요합니다.');
    const hash = await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
  }
  function pack(data,mode,date=new Date().toISOString()) {
    return makeFile(data,mode,date);
  }
  async function makeFile(data,mode,date,positions) {
    const body={format:'bakbo-2026',version:1,date,mode,
      counts:parts.map(p=>data[p].length),data:validate(data,positions)};
    return {body,sha256:await digest(body)};
  }
  function inspect(file) {
    return inspectFile(file);
  }
  async function inspectFile(file,positions) {
    exact(file,'body sha256');
    const b=file.body;
    exact(b,'format version date mode counts data');
    check(b.format==='bakbo-2026' && b.version===1 && ['all','series','drafts'].includes(b.mode));
    check(typeof b.date==='string' && Number.isFinite(Date.parse(b.date)) && new Date(b.date).toISOString()===b.date);
    if (file.sha256!==await digest(b)) throw Error('파일이 손상되었거나 변경되었습니다.');
    validate(b.data,positions,!!positions);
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
  async function prepareAll(source,getKey,env=globalThis,expected=null,approvedIds=[],deletions={}) {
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
    const reviewedIds=plan.changes.series.changed.slice();
    check(reviewedIds.length===approvedIds.length && reviewedIds.every((id,i)=>id===approvedIds[i]));
    const approvedDeletions={};
    for(const kind of ['drafts','masks']) {
      const count=plan.changes[kind].removed.length;
      check((deletions[kind]??0)===count);
      if(count) approvedDeletions[kind]=count;
    }
    const name='박보장기_전체복구전_'+snapshot.date.replace(/[:.]/g,'-')+'.json';
    check(await save(folder,name,new Blob([JSON.stringify(before)],{type:'application/json'}),before.sha256));
    let used=false;
    return {name,plan,date:snapshot.date,async commit(confirm,acceptReplacement,acceptDuplicates) {
      if (used || confirm!=='전체 복구' || acceptReplacement!==true ||
          (plan.duplicates.length && acceptDuplicates!==true)) throw Error('전체 복구 승인 내용을 확인하세요.');
      used=true;
      const result=await post('apply',{ticket,date:snapshot.date,savedHash:before.sha256,
        confirm,acceptReplacement,acceptDuplicates,reviewedIds,deletions:approvedDeletions});
      check(result.sequence===plan.sequence && JSON.stringify(result.counts)===JSON.stringify(target.counts));
      return result;
    }};
  }
  // Use the editor's existing renderer on separate canvases. Never modify the live board.
  function renderDifference(container,old,row) {
    const before=BakboPosition.decodeBoard(old.code), after=BakboPosition.decodeBoard(row.code);
    const side=h=>h?'한':'초';
    const piece=c=>c?side('grhECAp'.includes(c))+' '+nameOf(c):'빈칸';
    const rating=n=>['미설정','입문','초보','중수','고수','초고수'][n??0];
    const cells=[], lines=[];
    const add=(title,a,b)=>{if(a!==b) lines.push([title,a,b]);};
    for(let i=0;i<90;i++) {
      if(before.a[i]===after.a[i]) continue;
      cells.push(i);
      add((1+Math.floor(i/9))+'행 '+(1+i%9)+'열',piece(before.a[i]),piece(after.a[i]));
    }
    if(cells.length) {
      const pair=document.createElement('div');
      pair.className='reviewBoards';
      for(const [title,position] of [['현재 장기판',before],['백업 적용 후',after]]) {
        const figure=document.createElement('figure'), canvas=document.createElement('canvas');
        figure.textContent=title;
        canvas.setAttribute('aria-label',title);
        const ctx=paintBoard(position.a,canvas);
        if(!ctx) throw Error('board');
        for(const i of cells) {
          ctx.beginPath();
          ctx.arc(xs[i%9],ys[Math.floor(i/9)],62,0,Math.PI*2);
          ctx.strokeStyle='#922719';
          ctx.lineWidth=10;
          ctx.stroke();
        }
        figure.append(canvas);
        pair.append(figure);
      }
      container.append(pair);
    }
    add('선수',side(before.h),side(after.h));
    add('승리 진영',side(before.w),side(after.w));
    add('난이도',rating(old.rating),rating(row.rating));
    add('빅장',old.bikjang?'있음':'없음',row.bikjang?'있음':'없음');
    add('외통 수',old.moves?old.moves+'수':'미설정',row.moves?row.moves+'수':'미설정');
    add('첫 기물 힌트',old.unit?piece(old.unit):'미설정',row.unit?piece(row.unit):'미설정');
    if(old.code!==row.code && !cells.length && before.h===after.h && before.w===after.w)
      add('배치코드',old.code,row.code);
    add('수정 버전',old.revision,row.revision);
    add('수정 시각 (UTC)',old.updated,row.updated);
    const table=document.createElement('table');
    table.setAttribute('aria-label','정식 문제 변경 항목');
    for(const [i,line] of [['변경 항목','현재','백업 적용 후'],...lines].entries()) {
      const tr=table.insertRow();
      line.forEach((value,j)=>{
        const cell=document.createElement(i&&j?'td':'th');
        cell.textContent=value;
        tr.append(cell);
      });
    }
    container.append(table);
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
      <section id="bulkRestore" hidden>
        <h3>누락된 정식 문제만 대량 복구</h3>
        <small>기존 자료는 수정·삭제하지 않습니다. 임시저장과 학습 기록은 제외됩니다.</small>
        <div class="backupStats"><div>복구 대상<b id="bulkTotal"></b></div><div>확인 완료<b id="bulkDone"></b></div><div>남은 문제<b id="bulkLeft"></b></div></div>
        <strong id="bulkPercent"></strong> <progress id="bulkBar" aria-label="대량 복구 확인 진행률"></progress>
        <small id="bulkCost"></small>
        <p>최대 500개까지 승인하고 50개씩 저장합니다. 중단해도 완료된 묶음은 남습니다.</p>
        <div id="bulkNote" role="status"></div>
        <details id="bulkRange" hidden><summary id="bulkSummary"></summary><div id="bulkIds"></div></details>
        <label id="bulkAgree" hidden><input type="checkbox" autocomplete="off" id="bulkCheck"><span id="bulkLabel"></span></label>
        <button class="backupAction" id="bulkGo" disabled>복구 전 전체 백업 저장</button>
        <button id="bulkStop" hidden>현재 묶음 처리 후 멈추기</button>
      </section>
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
        <div id="overwriteReview" hidden>
          <p>기존 유튜브 영상과 내용이 달라질 수 있습니다. 변경된 문제를 각각 확인해 주세요.</p>
          <small>문제번호 · 고정주소 · 랜덤주소 · 공개 상태 일치</small>
          <h3 id="overwriteTitle"></h3>
          <div id="overwriteDiff"></div>
          <label><input id="overwriteCheck" type="checkbox"><span id="overwriteLabel"></span></label>
          <div id="overwriteNav"><button id="overwritePrev">이전 문제</button><button id="overwriteNext">다음 문제</button></div>
          <small id="overwriteCount" role="status"></small>
        </div>
        <div id="deleteReview" hidden>
          <div id="deleteNotice" role="alert"></div>
          <small>현재 저장된 자료 중 백업 파일에 없는 항목입니다. 시각은 한국 기준입니다.</small>
          <div id="deleteGroups"></div>
          <small id="deleteCount" role="status"></small>
          <button id="keepExisting">삭제 없이 누락 자료만 선택 복구하기</button>
        </div>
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
    const review=q('#overwriteReview'), consent=q('#overwriteCheck');
    const reviewed=new Set();
    let changesToReview=[], reviewIndex=0;
    function resetReview() {
      reviewed.clear();
      changesToReview=[];
      reviewIndex=0;
      review.hidden=true;
      consent.checked=false;
      q('#overwriteDiff').replaceChildren();
    }
    function showReview() {
      const item=changesToReview[reviewIndex];
      if(!item) return;
      const {old,row}=item, title='제'+number(row.id)+'문';
      const diff=q('#overwriteDiff');
      diff.replaceChildren();
      review.hidden=false;
      q('#overwriteTitle').textContent=title+' · '+(old.archived?'비공개':'공개')+
        ' ('+(reviewIndex+1)+' / '+changesToReview.length+')';
      q('#overwriteLabel').textContent=title+' 덮어쓰기를 승인합니다';
      consent.checked=reviewed.has(row.id);
      try {
        renderDifference(diff,old,row);
        consent.disabled=false;
      } catch {
        reviewed.delete(row.id);
        clearApproval();
        consent.checked=false;
        consent.disabled=true;
        diff.textContent='장기판을 표시할 수 없습니다. 이미지가 준비되면 비교표를 접었다가 다시 열어 주세요.';
      }
      syncFull();
    }
    consent.onchange=()=>{
      const item=changesToReview[reviewIndex];
      if(!item || busy || consent.disabled) return;
      clearApproval();
      if(consent.checked) reviewed.add(item.row.id);
      else reviewed.delete(item.row.id);
      syncFull();
    };
    function moveReview(delta) {
      if(busy || !changesToReview[reviewIndex+delta]) return;
      reviewIndex+=delta;
      showReview();
      review.scrollIntoView?.({block:'start'});
    }
    q('#overwritePrev').onclick=()=>moveReview(-1);
    q('#overwriteNext').onclick=()=>moveReview(1);
    function needsReview() {
      return !comparison || reviewed.size!==comparison.changes.series.changed.length;
    }
    const deletion=q('#deleteReview'), removalKinds=['drafts','masks'];
    const checks=new Map();
    function resetDeletions() {
      checks.clear();
      deletion.hidden=true;
      q('#deleteGroups').replaceChildren();
    }
    function deletionCounts() {
      const counts={};
      for(const [kind,box] of checks) {
        if(box.checked) counts[kind]=comparison.changes[kind].removed.length;
      }
      return counts;
    }
    function pendingDeletion() {
      return removalKinds.some(k=>comparison?.changes[k].removed.length && !checks.get(k)?.checked);
    }
    function showDeletions() {
      resetDeletions();
      const changes=comparison.changes;
      const total=removalKinds.reduce((n,k)=>n+changes[k].removed.length,0);
      if(!total) return;
      deletion.hidden=false;
      const notice=['전체 복구 시 '+total+'건이 삭제됩니다.'];
      const clock=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'});
      function time(value) {
        const d=new Date(value);
        return Number.isFinite(d.getTime())?clock.format(d):'시각 미확인';
      }
      for(const kind of removalKinds) {
        const ids=new Set(changes[kind].removed);
        if(!ids.size) continue;
        const drafts=kind==='drafts', title=drafts?'임시저장':'스캐너 학습 기록';
        const amount=ids.size+(drafts?'문제':'건');
        if(ids.size===changes[kind].current)
          notice.push('기존 '+title+' '+amount+' 모두 삭제');
        const group=document.createElement('div'), heading=document.createElement('h3');
        heading.textContent=title+' · '+amount+' 삭제';
        const entries=document.createElement('div');
        entries.className='deleteEntries';
        entries.tabIndex=0;
        entries.setAttribute('aria-label',title+' 삭제 목록');
        function entry(main,detail) {
          const line=document.createElement('p'), sub=document.createElement('small');
          sub.textContent=detail;
          line.append(main,sub);
          entries.append(line);
        }
        if(drafts) {
          for(const r of baseline.drafts) if(ids.has(r.id)) {
            const level=['미설정','입문','초보','중수','고수','초고수'][r.rating??0];
            const first=BakboPosition.decodeBoard(r.code).h?'한':'초';
            entry('임시 '+number(r.id)+'번 · '+level+' · '+first+' 선수',
              '수정 '+time(r.updated.replace(' ','T')+'Z'));
          }
        } else {
          const batches=new Map();
          for(const r of baseline.masks) {
            if(!batches.has(r.batch)) batches.set(r.batch,[]);
            batches.get(r.batch).push(r);
          }
          for(const rows of batches.values()) {
            const removed=rows.filter(r=>ids.has(r.id));
            if(!removed.length) continue;
            const pieces=new Map();
            for(const r of removed) pieces.set(r.c,(pieces.get(r.c)??0)+1);
            const names=[...pieces].map(([c,n])=>('grhECAp'.includes(c)?'한 ':'초 ')+nameOf(c)+' '+n+'건');
            entry('학습 묶음 #'+rows[0].id+' · '+rows.length+'건 중 '+removed.length+'건 삭제',
              time(removed[0].created)+' · '+names.join(', ')+' · 기록 '+removed.map(r=>number(r.id)).join(', '));
          }
        }
        const label=document.createElement('label'), box=document.createElement('input');
        box.type='checkbox';
        box.id='delete-'+kind;
        box.autocomplete='off';
        box.onchange=()=>{clearApproval();syncFull();};
        checks.set(kind,box);
        label.append(box,title+' '+amount+' 삭제를 승인합니다');
        group.append(heading,entries,label);
        q('#deleteGroups').append(group);
      }
      q('#deleteNotice').textContent=notice.join('\n');
      q('#keepExisting').textContent=panel.hidden?'삭제 없이 전체 복구 취소':'삭제 없이 누락 자료만 선택 복구하기';
    }
    q('#keepExisting').onclick=()=>{
      if(busy) return;
      clearApproval();
      resetReview();
      resetDeletions();
      full.open=false;
      syncFull();
      if(panel.hidden) {
        out.textContent='전체 복구를 취소했습니다. 추가할 누락 자료가 없습니다.';
        full.querySelector('summary').focus();
      } else {
        q('#restoreNote').textContent='기존 자료는 유지됩니다. 추가할 자료를 선택하세요.';
        list.querySelector('input')?.focus();
        panel.scrollIntoView?.({block:'start'});
      }
    };
    function clearApproval() {
      job=null;
      phrase.value='';
      q('#fullApproval').hidden=true;
      q('#fullReceipt').textContent='';
      applyAll.disabled=true;
    }
    function resetFull() {
      clearApproval();
      resetReview();
      resetDeletions();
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
      bulkView();
      const selectionNotice='선택 복구 체크를 모두 해제한 후 진행하세요.';
      if (chosen.size && comparison && !comparison.issues.length && window.showDirectoryPicker)
        warning.textContent=selectionNotice;
      else if (warning.textContent===selectionNotice) warning.textContent='';
      if(!review.hidden) {
        q('#overwritePrev').disabled=busy || !reviewIndex;
        q('#overwriteNext').disabled=busy || reviewIndex+1>=changesToReview.length;
        q('#overwriteNav').hidden=changesToReview.length<2;
        q('#overwriteCount').textContent='승인 '+reviewed.size+' / '+changesToReview.length+
          (needsReview()?' · 모든 문제를 승인해야 진행할 수 있습니다.':' · 모두 승인했습니다.');
        consent.disabled=busy || !q('#overwriteDiff table');
      }
      if(!deletion.hidden) {
        for(const box of checks.values()) box.disabled=busy;
        q('#deleteCount').textContent='삭제 승인 '+Object.keys(deletionCounts()).length+' / '+checks.size+
          (pendingDeletion()?' · 모두 승인해야 전체 복구를 진행할 수 있습니다.':' · 삭제 대상 확인 완료');
      }
      const unavailable=busy || pendingDeletion() || needsReview() || !full.open || !comparison || comparison.issues.length>0 ||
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
          if(tr.childElementCount===5 && value>0) cell.className='deleteNumber';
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
      if (!full.open) {clearApproval();resetReview();resetDeletions();}
      else if (!comparison.issues.length && comparison.changes.series.changed.length && review.hidden) {
        const old=new Map(baseline.series.map(row=>[row.id,row]));
        const rows=new Map(fullFile.body.data.series.map(row=>[row.id,row]));
        changesToReview=comparison.changes.series.changed.map(id=>({old:old.get(id),row:rows.get(id)}));
        showReview();
      }
      if(full.open && deletion.hidden) showDeletions();
      syncFull();
    };
    phrase.oninput=syncFull;
    saveAll.onclick=()=>run(async()=>{
      if (!full.open || !comparison || comparison.issues.length || chosen.size || job || needsReview() || pendingDeletion()) return;
      warning.textContent='현재 자료를 백업하고 저장한 파일을 검사합니다…';
      try {
        const next=await prepareAll(fullFile,getKey,window,baseline,comparison.changes.series.changed.filter(id=>reviewed.has(id)),deletionCounts());
        if (!full.open || needsReview() || pendingDeletion()) {warning.textContent='사전 백업만 저장했습니다.';return;}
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
      if (!job || needsReview() || pendingDeletion() || !full.open || chosen.size || phrase.value!=='전체 복구') return;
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
    const bulk=q('#bulkRestore'), bulkGo=q('#bulkGo'), bulkStop=q('#bulkStop');
    const bulkCheck=q('#bulkCheck'), bulkNote=q('#bulkNote');
    let batchJob=null;
    function bulkCompare(rows,live) {
      const existing=new Map(live.series.map(r=>[r.id,r]));
      const keys=new Set(live.series.map(r=>r.public_key).filter(Boolean));
      const boards=new Set(live.series.map(r=>boardKey(r.code)));
      const missing=[], duplicates=new Set();
      for(const r of rows) {
        const old=existing.get(r.id);
        if(old) {
          if(Object.keys(r).some(k=>r[k]!==old[k]))
            throw Error('제'+number(r.id)+'문의 내용·주소 또는 공개 상태가 다릅니다. 기존 문제는 유지됩니다.');
          continue;
        }
        if(r.public_key && keys.has(r.public_key))
          throw Error('제'+number(r.id)+'문의 랜덤주소가 다른 문제에 사용 중입니다.');
        const key=boardKey(r.code);
        if(boards.has(key)) duplicates.add(r.id);
        boards.add(key);
        missing.push(r);
      }
      return {missing,duplicates};
    }
    function bulkView() {
      const s=batchJob;
      if(!s) return;
      const ready=s.phase==='ready', active=s.phase==='running', done=s.phase==='done';
      const blocked=s.phase==='blocked', paused=s.phase==='paused';
      const left=s.missing.length, range=s.missing.slice(0,500);
      q('#bulkTotal').textContent=s.total.toLocaleString('ko-KR');
      q('#bulkDone').textContent=(s.total-left).toLocaleString('ko-KR');
      q('#bulkLeft').textContent=left.toLocaleString('ko-KR');
      q('#bulkBar').max=Math.max(1,s.total);
      q('#bulkBar').value=s.total-left;
      q('#bulkPercent').textContent=(100*(s.total-left)/s.total).toFixed(1)+'%';
      q('#bulkCost').textContent='남은 예상 쓰기 약 '+(left*4).toLocaleString('ko-KR')+
        '행 · 인덱스 생성 비용과 오늘의 잔여 한도는 별도 확인';
      q('#bulkRange').hidden=!ready;
      if(!ready) q('#bulkIds').textContent='';
      q('#bulkAgree').hidden=!ready;
      bulkCheck.disabled=busy || !ready;
      if(ready) {
        const hidden=range.filter(r=>r.archived).length;
        q('#bulkLabel').textContent='다음 '+range.length+'문제 추가 승인 · 공개 '+(range.length-hidden)+' / 비공개 '+hidden;
        q('#bulkIds').textContent=range.map(r=>number(r.id)).join(', ');
        q('#bulkSummary').textContent='대상 번호 확인 · '+number(range[0].id)+' ~ '+number(range.at(-1).id);
      }
      bulkGo.textContent=ready?'승인한 범위 복구 시작':paused?'서버 자료 재비교 후 이어가기':
        active?'저장 결과 확인 중':done?'복구 완료':blocked?'충돌로 복구 중단':'복구 전 전체 백업 저장';
      bulkGo.disabled=busy || done || blocked || active || !window.showDirectoryPicker ||
        chosen.size>0 || full.open || (ready && !bulkCheck.checked);
      bulkStop.hidden=!active;
      bulkStop.disabled=!active || s.stop;
      bulkStop.textContent=s.stop?'중지 요청됨':'현재 묶음 처리 후 멈추기';
      bulkNote.textContent=!window.showDirectoryPicker?'폴더 선택을 지원하는 PC 브라우저가 필요합니다.':
        chosen.size || full.open?'선택 체크를 해제하고 전체 복구 비교표를 접어 주세요.':s.message;
    }
    function offerBulk(file,live) {
      if(file.body.mode!=='all' || file.body.data.series.length<=50) return;
      const rows=file.body.data.series.slice().sort((a,b)=>a.id-b.id);
      const existing=new Set(live.series.map(r=>r.id));
      const missing=rows.filter(r=>!existing.has(r.id));
      if(!missing.length) return;
      batchJob={file,rows,missing,total:missing.length,phase:'start',stop:false,
        message:'현재 자료를 먼저 저장하고 파일을 다시 읽어 검사합니다.'};
      bulk.hidden=false;
      bulkCheck.checked=false;
      bulkView();
    }
    async function bulkPost(data) {
      const key=getKey();
      if(!key) throw Error('다시 로그인하세요.');
      const response=await fetch('/api/restore-bulk',{method:'POST',cache:'no-store',redirect:'error',
        headers:{Authorization:'BakboKey '+encodeURIComponent(key),'Content-Type':'application/json'},
        body:JSON.stringify(data)});
      const result=await response.json();
      if(!response.ok) throw Error(result.error || '서버에서 복구를 승인하지 않았습니다.');
      return result;
    }
    function reconcile(s,live) {
      let next;
      try { next=bulkCompare(s.rows,live); }
      catch(error) {s.phase='blocked';throw error;}
      const pending=new Set(s.missing.map(r=>r.id));
      if(next.missing.some(r=>!pending.has(r.id))) {
        s.phase='blocked';
        throw Error('이미 확인한 문제가 사라졌습니다. 파일을 다시 열어 비교하세요.');
      }
      Object.assign(s,next);
      if(!s.missing.length) {
        s.phase='done';
        s.message='확인 완료 · 백업의 정식 문제 전체가 번호·주소·공개 상태와 내용까지 일치합니다.';
      }
    }
    async function prepareBulk(s) {
      const folder=s.folder || await window.showDirectoryPicker({id:'bakbo-backups',mode:'readwrite'});
      const fileHash=s.file.sha256;
      const {raw,date,empty,snapshot,ticket}=await bulkPost({action:'start',fileHash});
      check(await digest(raw)===snapshot && typeof ticket==='string');
      const live=unpack(raw,'all');
      reconcile(s,live);
      if(s.phase==='done') return;
      if(!s.savedHash) {
        const before=await pack(live,'all',new Date(date).toISOString());
        const name='박보장기_대량복구전_'+before.body.date.replace(/[:.]/g,'-')+'.json';
        check(await save(folder,name,new Blob([JSON.stringify(before)],{type:'application/json'}),before.sha256));
        s.savedHash=before.sha256;
        s.name=name;
        s.folder=folder;
        try {localStorage.setItem(stamp,before.body.date);} catch {}
      }
      s.session={date,empty,snapshot,ticket,fileHash,savedHash:s.savedHash};
      s.phase='ready';
      s.message='사전 백업 확인 · '+s.name+'\n다음 범위의 문제번호를 확인하세요.';
    }
    async function applyBulk(s) {
      const range=s.missing.slice(0,500);
      const dup=range.filter(r=>s.duplicates.has(r.id));
      if(dup.length && !window.confirm('중복 배치 후보 '+dup.map(r=>number(r.id)).join(', ')+'번을 포함할까요?')) return;
      if(!window.confirm('누락된 정식 문제 '+range.length+'개를 추가할까요?\n최대 50개씩 저장하며 완료된 묶음은 중단해도 유지됩니다.')) return;
      if(Date.now()-s.session.date>5*60*1000) {
        s.phase='paused';
        s.message='승인 시간이 지났습니다. 다시 비교한 뒤 승인하세요.';
        return;
      }
      s.phase='running';
      s.stop=false;
      s.message='승인 범위를 확인하고 있습니다.';
      bulkView();
      const files=[];
      for(let i=0;i<range.length;i+=50)
        files.push(await pack({series:range.slice(i,i+50),drafts:[],masks:[],sequence:0},'all'));
      const approval={...s.session,manifest:files.map(f=>f.sha256),confirm:'누락 추가',acceptDuplicates:true};
      const {ticket}=await bulkPost({...approval,action:'approve'});
      for(let index=0;index<files.length && !s.stop;index++) {
        const selection=files[index], rows=selection.body.data.series;
        s.message=number(rows[0].id)+' ~ '+number(rows.at(-1).id)+'번 저장 및 검증 중';
        bulkView();
        const {ids}=await bulkPost({...approval,action:'apply',ticket,index,selection});
        check(Array.isArray(ids) && ids.length===rows.length && rows.every((r,i)=>r.id===ids[i]));
        s.missing.splice(0,rows.length);
        bulkView();
      }
      if(!s.missing.length) {
        s.message='전체 정식 문제를 다시 확인하고 있습니다.';
        bulkView();
        reconcile(s,unpack(await request('all'),'all'));
      } else {
        s.phase=s.stop?'paused':'ready';
        s.message=s.stop?'중지했습니다. 완료된 묶음은 유지됩니다.':'승인 범위 저장 완료 · 다음 범위를 확인하세요.';
      }
    }
    bulkCheck.onchange=bulkView;
    bulkStop.onclick=()=>{
      if(batchJob?.phase==='running') {batchJob.stop=true;bulkView();}
    };
    bulkGo.onclick=()=>{
      const s=batchJob;
      if(!s || busy || bulkGo.disabled || chosen.size || full.open) return;
      const applying=s.phase==='ready';
      if(applying && !bulkCheck.checked) return;
      bulkCheck.checked=false;
      return run(async()=>{
        try {
          if(applying) await applyBulk(s);
          else await prepareBulk(s);
        } catch(error) {
          if(s.phase!=='blocked') s.phase='paused';
          s.message=error.name==='AbortError'?'사전 백업 저장을 취소했습니다.':
            (error.name==='Error'?error.message:'통신 또는 파일 오류가 발생했습니다.')+
            '\n자동 재시도하지 않습니다. 완료된 묶음은 유지됩니다.';
        } finally {
          bulkCheck.checked=false;
          q('#bulkRange').open=false;
          if(s.savedHash || s.phase==='blocked' || s.phase==='done') {
            resetFull();
            panel.hidden=true;
            source=prepared=null;
            candidates=[];
            list.replaceChildren();
            out.textContent='정식 문제 대량 복구 · 다른 복구 방식은 파일을 다시 열어 비교하세요.';
          }
        }
      },true);
    };
    function resetRestore() {
      batchJob=null;
      bulk.hidden=true;
      bulkCheck.checked=false;
      q('#bulkRange').open=false;
      q('#bulkIds').textContent='';
      bulkNote.textContent='';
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
            offerBulk(parsed,live);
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
  globalThis.BakboBackup={mount,pack,digest,inspect,preview,unpack,restoreReader,boardKey,maskGroups,prepareRecovery,compareAll,fullLimits,prepareAll};
})();
