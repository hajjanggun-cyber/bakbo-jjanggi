let editMove, editTap;
(() => {
  const main = document.querySelector("main"),
    num = (i) => String(i).padStart(3, "0");
  let key = "",
    row = null,
    temporary = null,
    original = "",
    rating = null,
    randomAddress = false,
    linkRequest = null;
  // Keep the record as loaded, independently of the editable board and hints.
  const editBase = r => r ? {
    id:r.id, revision:r.revision, code:r.code, bikjang:r.bikjang ?? 1,
    rating:r.rating ?? null, moves:r.moves ?? null, unit:r.unit ?? null,
    archived:r.archived, updated:r.updated
  } : undefined;
  const code = () => encodeBoard(draft, firstHan, winHan);
  const moves = $("hintMoves"), unit = $("hintUnit");
  const picker = $("hintPickerButton"), options = $("hintOptions");
  function closePicker(focus=false){
    options.hidden=true;
    picker.setAttribute("aria-expanded","false");
    if(focus) picker.focus();
  }
  function renderOptions(){
    options.replaceChildren();
    for(const item of unit.options){
      const button=document.createElement("button");
      button.type="button";
      button.dataset.piece=item.value;
      button.setAttribute("aria-pressed",String(item.value===unit.value));
      button.setAttribute("aria-label",item.textContent);
      const art=pieceArt(item.value);
      if(art){
        const img=document.createElement("img");
        img.src=art;img.alt="";
        button.append(img);
      }
      if(!item.value)button.append(document.createTextNode(item.textContent));
      button.onclick=()=>{
        unit.value=item.value;
        closePicker(true);
        unit.dispatchEvent(new Event("change",{bubbles:true}));
      };
      options.append(button);
    }
  }
  function openPicker(){
    if(picker.disabled)return;
    renderOptions();
    picker.setAttribute("aria-expanded","true");
    options.hidden=false;
    (options.querySelector('[aria-pressed="true"]')||options.firstElementChild)?.focus();
  }
  picker.onclick=()=>{if(options.hidden)openPicker();else closePicker(true);};
  picker.onkeydown=e=>{
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();openPicker();
    }
  };
  options.onkeydown=e=>{
    const list=[...options.children], index=list.indexOf(document.activeElement);
    if(e.key==="Escape"){e.preventDefault();closePicker(true);}
    else if(["ArrowDown","ArrowUp","Home","End"].includes(e.key)){
      e.preventDefault();
      const next=e.key==="Home"?0:e.key==="End"?list.length-1:
        (index+(e.key==="ArrowDown"?1:-1)+list.length)%list.length;
      list[next]?.focus();
    }
  };
  document.addEventListener("pointerdown",e=>{
    if(!options.hidden&&!picker.parentElement.contains(e.target))closePicker();
  });
  picker.parentElement.addEventListener("focusout",e=>{
    if(!picker.parentElement.contains(e.relatedTarget))closePicker();
  });
  const hints = () => ({ moves: moves.value ? Number(moves.value) : null, unit: unit.value || null });
  function pieceArt(c) {
    if (!c || !source.naturalWidth) return "";
    const [x,y,w] = pieces[c], canvas = document.createElement("canvas");
    canvas.width = canvas.height = 120;
    const ctx = canvas.getContext("2d");
    for(let i=0;i<8;i++){
      const angle=(i+.5)*Math.PI/4;
      ctx.lineTo(60+64*Math.cos(angle),60+64*Math.sin(angle));
    }
    ctx.clip();
    ctx.drawImage(source,x-w/2,y-w/2,w,w,0,0,120,120);
    return canvas.toDataURL();
  }
  function showUnit(){
    moves.style.width=moves.value ? Math.max(1,moves.value.length)+"ch" : "4em";
    $("hintSuffix").hidden=!moves.value;
    $("hintUnitName").textContent=unit.selectedOptions[0]?.textContent || "미설정";
    $("hintUnitName").hidden=!!unit.value;
    const art=pieceArt(unit.value);
    $("hintArt").hidden=!art;
    if(art) $("hintArt").src=art;
  }
  source.addEventListener("load",()=>{showUnit();if(!options.hidden)renderOptions();});
  function setHints(record){
    moves.value=record?.moves??"";
    unit.replaceChildren(new Option("미설정",""));
    for(const c of (firstHan?"grhECAp":"kRmecas"))
      if(Object.values(draft).includes(c)) unit.add(new Option(nameOf(c),c));
    unit.value=record?.unit||"";
    moves.disabled=unit.disabled=picker.disabled=!!validation(draft);
    closePicker();
    showUnit();
  }
  moves.oninput=unit.onchange=()=>{showUnit();updateAddress();notify(moves.validationMessage);};
  // Scanner coordinates always start on Han's side, regardless of screen orientation.
  const fenPieces = {
    g:"k", r:"r", h:"h", E:"e", C:"c", A:"a", p:"p",
    k:"K", R:"R", m:"H", e:"E", c:"C", a:"A", s:"P",
  };
  function extendedFen() {
    const upright = topHan(draft);
    const ranks = [];
    for (let row = 0; row < 10; row++) {
      let rank = "";
      for (let col = 0; col < 9; col++) {
        const i = row * 9 + col;
        rank += fenPieces[draft[upright ? i : 89 - i]] ?? ".";
      }
      ranks.push(rank.replace(/\.+/g, (gap) => gap.length));
    }
    const side = (han) => han ? "한" : "초";
    return ranks.join("/") + (firstHan ? " b" : " w") + " - - 0 1" +
      " | 선수:" + side(firstHan) + " | 승리:" + side(winHan) +
      " | 남쪽:" + side(!upright) + " | 빅장:" + (bikjangEnabled ? "있음" : "없음") +
      (row ? " | 문제번호:" + num(row.id) : "");
  }
  let copyTimer;
  const copyLabel = $("copyFen").querySelector("span");
  function resetCopy() {
    clearTimeout(copyTimer);
    $("copyFen").classList.remove("done");
    copyLabel.textContent = "복사";
  }
  $("copyFen").onclick = async () => {
    const fen = $("outFen").value;
    if (!fen || $("fenRow").hidden) return;
    try {
      await navigator.clipboard.writeText(fen);
      if ($("outFen").value !== fen || $("fenRow").hidden) return;
      clearTimeout(copyTimer);
      $("copyFen").classList.add("done");
      copyLabel.textContent = "✓ 복사 완료";
      copyTimer = setTimeout(resetCopy, 1600);
    } catch {
      prompt("전체 FEN을 복사하세요.", fen);
    }
  };
  const pending = () => {
    const input = $("inCode").value.trim();
    return !!input && input !== encodeBoard(draft, firstHan, winHan, bikjangEnabled);
  };
  $("inCode").onfocus = () => $("inCode").select();
  $("inCode").oninput = () => {
    resetCopy();
    updateAddress();
    $("fenRow").hidden = !$("outFen").value ||
      $("inCode").value.trim() !== encodeBoard(draft, firstHan, winHan, bikjangEnabled);
  };
  const snapshot = () =>
    code() + ":" + Number(bikjangEnabled) + ":" + (rating ?? "") + ":" + moves.value + ":" + unit.value;
  const notify = (m) => ($("result").textContent = m);
  const changed = () => !!original && original !== snapshot();
  window.BakboBackup?.mount(() => key, () => (changed() || pending()) ? null :
    row ? {mode:"series", ...row} : temporary ? {mode:"drafts", ...temporary} : null);
  const discard = (applying = false) =>
    (!changed() && (applying || !pending())) ||
    confirm("저장하지 않은 배치를 버릴까요?");
  window.addEventListener("beforeunload", (e) => {
    if (key && (changed() || pending())) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  async function api(query = "", data, {drafts=false, session} = {}) {
    let res, obj;
    const failure = query === "?link=1"
      ? "랜덤주소 발급 결과를 확인할 수 없습니다. 다시 시도해 주세요."
      : data
      ? "저장 결과를 확인할 수 없습니다. 다시 저장하기 전에 불러오기에서 해당 문제를 확인해 주세요."
      : "서버 응답을 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.";
    try {
      res = await fetch(
        (drafts ? "/api/drafts" : "/api/manage") + "?series=2026" + (query ? "&" + query.slice(1) : ""),
        {
          method: data ? "POST" : "GET",
          headers: {
            ...(session ? {"X-Learning-Session":session} : {}),
            Authorization: "BakboKey " + encodeURIComponent(key),
            "Content-Type": "application/json",
          },
          body: JSON.stringify(data),
          cache: "no-store",
        },
      );
      obj = await res.json();
    } catch {
      throw Error(failure);
    }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw Error(failure);
    if (!res.ok) {
      if (res.status >= 500 || typeof obj.error !== "string") throw Error(failure);
      throw Error(obj.error || failure);
    }
    if (query === "?duplicates=1") return obj; // duplicateIds validates the response.
    if (query === "?link=1") {
      if (obj.id !== data.id || obj.revision !== data.revision ||
          !/^[a-f0-9]{32}$/.test(obj.public_key ?? "")) throw Error(failure);
    } else if (drafts && data?.action === "delete") {
      if (obj.id !== data.id) throw Error(failure);
    } else if (data) {
      const expected = data.id ?? data.expectedId;
      if (!Number.isSafeInteger(obj.id) || obj.id < 1 || (!(drafts && data.id === null) && obj.id !== expected) ||
          !Number.isSafeInteger(obj.revision) || obj.code !== data.code ||
          (obj.moves ?? null) !== data.moves || (obj.unit ?? null) !== data.unit)
        throw Error(failure);
    } else if (query === "?latest=1") {
      if (!Number.isSafeInteger(obj.id) || obj.id < 0) throw Error(failure);
    } else if (
      !Array.isArray(obj.rows) || !Number.isInteger(obj.total) ||
      !Number.isInteger(obj.hidden) || obj.hidden < 0 || obj.total < obj.hidden
    ) {
      throw Error(failure);
    }
    return obj;
  }
  const shareable = () => !pending() && row && !row.archived && snapshot() === original;
  function updateAddress() {
    const url = shareable()
      ? location.origin + (randomAddress && row.public_key ? "/play?key=" + row.public_key : "/play?id=" + num(row.id))
      : "";
    const mode = $("addressMode");
    mode.disabled = !url || (linkRequest !== null && linkRequest === row);
    mode.textContent = randomAddress ? "고정주소" : "랜덤주소";
    mode.title = randomAddress ? "문제번호 주소로 전환" : "랜덤주소로 전환";
    const invalid = pending() || validation(draft);
    const id = row ? "?id=" + num(row.id) : "";
    // Draft fragments stay out of HTTP requests and never include credentials.
    const suffix =
      id +
      (url ? "" : "#draft=" + code() + "&bikjang=" + Number(bikjangEnabled));
    for (const [name, path] of [
      ["openComment", "/play"],
      ["longLink", "/longform"],
      ["shortLink", "/shortform"],
    ]) {
      const link = $(name);
      const filming = name !== "openComment";
      const withHints = filming && (name === "shortLink" || moves.value || unit.value);
      const capture = new URLSearchParams({draft:code(),bikjang:Number(bikjangEnabled),
        rating:rating??"", moves:moves.value,unit:unit.value});
      if (invalid) link.removeAttribute("href");
      else
        link.href =
          path +
          (filming && (withHints || !url || row?.public_key) ? id + "#" + capture : name === "openComment" && url ? (randomAddress && row.public_key ? "?key=" + row.public_key : id) : suffix);
      link.setAttribute("aria-disabled", String(!!invalid));
    }
    $("longMedia").disabled = $("shortMedia").disabled = !!invalid || !moves.validity.valid;
    $("longCover").disabled = $("shortCover").disabled = !!invalid;
    $("linkHint").textContent = invalid
      ? "코드를 적용하거나 문제를 불러오면 링크가 활성화됩니다."
      : url
        ? ""
        : "현재 배치로 열립니다. 임시 주소에는 배치 코드가 포함되므로 공유하지 마세요.";
    const open = $("openComment");
    open.title = invalid ? "배치를 먼저 적용해 주세요." :
      url ? "고정댓글 주소 새 창에서 열기" : "현재 배치 미리 놓아보기 (임시)";
    open.setAttribute("aria-label", open.title);
    $("outLink").value = url;
    $("outLink").placeholder = pending() ? "배치 코드를 먼저 적용하세요." :
      invalid ? "미설정" : row?.archived ? "비공개 문제입니다." :
      "저장하고 공개하면 주소가 표시됩니다.";
    $("copyLink").disabled = !url;
  }
  const levels = ["미설정", "입문", "초보", "중수", "고수", "초고수"];
  function openCover(vertical, media=false) {
    if (pending() || validation(draft)) return notify("배치 코드를 먼저 적용해 주세요.");
    if (!levels[rating] || !rating) return notify("매니저에서 난이도를 먼저 선택해 주세요.");
    if (!source.naturalWidth) return notify("장기판 이미지가 준비된 후 다시 시도해 주세요.");
    const tab = window.open("about:blank", "_blank");
    if (!tab) return notify("팝업을 허용하고 다시 시도해 주세요.");
    try {
      tab.opener = null;
      // Render the initial draft with the manager's painter, independent of play history.
      const canvas = document.createElement("canvas");
      paint(draft, canvas);
      tab.sessionStorage.setItem(media?"bakbo:media":"bakbo:cover", JSON.stringify({
        vertical, title: row ? "제" + num(row.id) + "문" : temporary ? "임시 " + num(temporary.id) : "새 문제",
        firstHan, rating, level: levels[rating], board: canvas.toDataURL(),
        ...((vertical || media) ? {regions:pieceRegions(draft)} : {}),
        ...(media ? {...hints(),winHan,bikjang:bikjangEnabled,art:pieceArt(unit.value),name:unit.value?nameOf(unit.value):""} : {}),
      }));
      tab.location.replace(media?"/media?v=intro1":"/thumbnail?v=coverC1");
    } catch {
      tab.close();
      notify("제작 화면을 열 수 없습니다. 브라우저 저장 공간 설정을 확인해 주세요.");
    }
  }
  $("longMedia").onclick=()=>openCover(false,true);
  $("shortMedia").onclick=()=>openCover(true,true);
  $("longCover").onclick = () => openCover(false);
  $("shortCover").onclick = () => openCover(true);
  function renderRating() {
    [...$("ratingStars").children].forEach((star, i) => {
      const active = i < rating;
      star.textContent = active ? "★" : "☆";
      star.classList.toggle("active", active);
      star.setAttribute("aria-pressed", String(i + 1 === rating));
    });
    $("level").textContent = levels[rating ?? 0];
  }
  for (let i = 1; i <= 5; i++) {
    const star = document.createElement("button");
    star.className = "star";
    star.setAttribute("aria-label", "난이도 " + i + "점 " + levels[i]);
    star.onclick = () => {
      rating = i;
      renderRating();
      updateAddress();
      notify(
        row && original !== snapshot()
          ? "난이도를 저장하면 촬영 화면에 반영됩니다."
          : "",
      );
    };
    $("ratingStars").append(star);
  }
  function refresh() {
    const invalid = validation(draft);
    resetCopy();
    $("inCode").value = invalid ? "" : encodeBoard(draft, firstHan, winHan, bikjangEnabled);
    $("outFen").value = $("outFen").title = invalid ? "" : extendedFen();
    $("fenRow").hidden = !!invalid;
    $("save").disabled = $("saveAs").disabled = $("saveDraft").disabled = !!invalid;
    $("deleteDraft").hidden = !temporary;
    const team = (han) => (han ? "漢" : "楚");
    const values = [
      team(!topHan(draft)),
      team(firstHan),
      team(winHan),
      bikjangEnabled ? "적용" : "미적용",
    ];
    document.querySelectorAll(".stats strong").forEach((el, i) => {
      el.textContent = invalid ? "—" : values[i];
      const cho = values[i] === "楚";
      el.classList.toggle("cho", !invalid && cho);
      if (!invalid && i < 3) {
        const img = document.createElement("img");
        img.src = cho ? "/assets/cho-king.png" : "/assets/han-king.png";
        img.alt = cho ? "초" : "한";
        img.width = img.height = 26;
        el.replaceChildren(img);
      }
    });
    renderRating();
    $("status").textContent = row ? "제" + num(row.id) + "문" : temporary ? "임시 " + num(temporary.id) : "새 문제";
    $("visibility").hidden = !row;
    $("visibility").textContent = row?.archived ? "비공개" : "공개";
    $("visibility").classList.toggle("private", !!row?.archived);
    $("save").textContent = row
      ? row.archived
        ? "저장 (비공개 유지)"
        : "저장"
      : "저장하고 공개";
    $("archive").hidden = !row;
    $("archive").textContent = row?.archived ? "다시 공개" : "비공개로 전환";
    updateAddress();
    hanTop = topHan(draft);
    states = [{ a: { ...draft } }];
    showTitle();
    go(0);
    notify(
      !row?.archived && !validation(draft) && (!row || snapshot() !== original)
        ? "저장하고 공개하면 댓글용 놓아보기 주소가 표시됩니다."
        : "",
    );
  }
  function change(a, h = firstHan, w = winHan, enabled = bikjangEnabled) {
    const reset=code()!==encodeBoard(a,h,w) || enabled!==bikjangEnabled;
    bikjangEnabled = enabled;
    draft = a;
    firstHan = h;
    winHan = w;
    if(reset) setHints(null);
    refresh();
  }
  editMove = editTap = () => {};
  $("apply").onclick = () => {
    try {
      const x = decodeBoard($("inCode").value);
      if (validation(x.a)) throw Error(validation(x.a));
      if (!discard(true)) return;
      change(x.a, x.h, x.w, x.bikjang ?? bikjangEnabled);
      if (x.bikjang === undefined)
        notify("기존 코드입니다. 현재 빅장 설정을 유지했습니다.");

    } catch (e) {
      notify(e.message);
    }
  };
  $("inCode").onkeydown = (e) => {
    if (e.key === "Enter") $("apply").click();
  };
  function openRecord(r, initial = false, isDraft = false) {
    if (!r && !initial) {
      const current = row ? "제" + num(row.id) + "문" : "현재 배치";
      if (
        !confirm(
          current +
            (row ? "을" : "를") +
            " 닫고 새 문제를 시작할까요?\n저장하지 않은 변경 사항은 사라집니다. 이미 저장한 문제는 그대로 남습니다.",
        )
      )
        return;
    }
    let x = { a: {}, h: true, w: true };
    if (r) {
      try {
        x = decodeBoard(r.code);
        if (validation(x.a)) throw Error();
      } catch {
        $("listStatus").textContent =
          "제" + num(r.id) + "문의 배치가 올바르지 않아 열 수 없습니다. 다른 문제를 선택해 주세요.";
        return;
      }
    }
    if ((r || initial) && !discard()) return;
    $("numberField").value = "";
    if ($("catalog").open) $("catalog").close();
    temporary = isDraft ? r : null;
    row = isDraft ? null : r;
    randomAddress = false;
    rating = r?.rating ?? null;
    bikjangEnabled = r?.bikjang !== 0;
    undo = [];
    draft = x.a;
    firstHan = x.h;
    winHan = x.w;
    setHints(r);
    original = snapshot();
    refresh();
  }
  $("create").onclick = () => openRecord(null);
  async function copy(v) {
    try {
      await navigator.clipboard.writeText(v);
      notify("복사했습니다.");
    } catch {
      prompt("아래 내용을 복사하세요.", v);
    }
  }
  $("copyLink").onclick = () => { if ($("outLink").value) return copy($("outLink").value); };
  $("addressMode").onclick = async () => {
    if (!shareable() || linkRequest === row) return;
    if (randomAddress || row.public_key) {
      randomAddress = !randomAddress;
      updateAddress();
      return;
    }
    const target = row;
    linkRequest = target;
    updateAddress();
    try {
      const linked = await api("?link=1", {id:target.id, revision:target.revision, base:editBase(target)});
      // A different problem or save may have been opened while awaiting the reply.
      if (row !== target) return;
      const unchanged = shareable();
      row = {...row, public_key:linked.public_key};
      randomAddress = !!unchanged;
    } catch (err) {
      if (row === target) notify(err.message);
    } finally {
      if (linkRequest === target) linkRequest = null;
      updateAddress();
    }
  };
  let filter = "all",
    query = "",
    requestId = 0;
  let folder = false;
  function renderList(list, isDraft) {
    for (const item of list) {
      if (
        !Number.isSafeInteger(item?.id) || item.id < 1 ||
        typeof item.updated !== "string" ||
        (item.rating != null && (!Number.isInteger(item.rating) || item.rating < 1 || item.rating > 5))
      ) {
        $("listStatus").textContent = "일부 문제의 응답이 올바르지 않아 목록에서 제외했습니다.";
        continue;
      }
      const button = document.createElement("button");
      const name = document.createElement("strong");
      name.textContent = isDraft ? "임시 " + num(item.id) : "제" + num(item.id) + "문";
      const stars = document.createElement("span");
      stars.className = "rating";
      stars.textContent = item.rating ? "★".repeat(item.rating) : "미설정";
      if (item.rating) {
        const empty = document.createElement("i");
        empty.textContent = "☆".repeat(5 - item.rating);
        stars.append(empty);
        stars.setAttribute("aria-label", "난이도 " + item.rating + "점");
      }
      const state = document.createElement("em");
      state.textContent = item.archived ? "비공개" : "공개";
      state.classList.toggle("private", !!item.archived);
      const date = document.createElement("time");
      date.textContent = item.updated.slice(5, 10);
      date.title = item.updated.slice(0, 10);
      button.append(name, stars, state, date);
      button.onclick = () => openRecord(item, false, isDraft);
      $("rows").append(button);
    }
  }
  function paginate(page, count) {
    const last = Math.max(1, Math.ceil(count / 20));
    const first = Math.max(1, Math.min(page - 2, last - 4));
    const add = (target, label, title) => {
      const b = document.createElement("button");
      b.textContent = label;
      b.setAttribute("aria-label", title);
      b.disabled = target < 1 || target > last || target === page;
      if (target === page && typeof label === "number") {
        b.setAttribute("aria-current", "page");
        b.disabled = false;
      }
      b.onclick = () => load(target);
      $("pages").append(b);
    };
    add(1, "«", "처음");
    add(page - 1, "‹", "이전");
    for (let i = first; i <= Math.min(last, first + 4); i++)
      add(i, i, i + "페이지");
    add(page + 1, "›", "다음");
    add(last, "»", "마지막");
    $("range").textContent =
      (count ? (page - 1) * 20 + 1 : 0) +
      "–" +
      Math.min(count, page * 20) +
      " / " +
      count.toLocaleString() +
      "문제";
    $("pageInfo").textContent = page + " / " + last + " 페이지";
  }
  const filters = [...document.querySelectorAll(".filters button")];
  async function load(page = 1) {
    const request = ++requestId;
    $("draftFolder").textContent = folder ? "정식 목록" : "임시저장";
    $("draftFolder").setAttribute("aria-pressed",String(folder));
    $("numberField").placeholder = folder ? "임시 번호 입력" : "문제 번호 입력";
    for (const b of filters) b.hidden = folder;
    for (const id of ["rows", "pages", "range", "pageInfo", "summary"])
      $(id).replaceChildren();
    $("rows").scrollTop = 0;
    $("listStatus").textContent = "불러오는 중입니다…";
    for (const b of filters)
      b.setAttribute("aria-pressed", String(b.value === filter));
    try {
      const params = new URLSearchParams({
        page,
        filter,
        sort: $("order").value,
      });
      if (query) params.set("id", query);
      const { total, hidden, rows } = await api("?" + params, undefined, {drafts:folder});
      if (request !== requestId || !$("catalog").open) return;
      const counts = [total, total - hidden, hidden];
      const count = counts[filters.findIndex((b) => b.value === filter)];
      if (!rows.length && page > 1) return load(1);
      $("summary").textContent =
        (folder ? "임시 " : query ? "검색 " : "총 ") + total.toLocaleString() + "문제";
      filters.forEach(
        (b, i) =>
          (b.textContent =
            ["전체", "공개", "비공개"][i] + " " + counts[i].toLocaleString()),
      );
      $("listStatus").textContent = rows.length
        ? ""
        : "해당하는 문제가 없습니다.";
      renderList(rows, folder);
      paginate(page, count);
    } catch (err) {
      if (request === requestId) $("listStatus").textContent = err.message;
    }
  }
  for (const b of filters)
    b.onclick = () => {
      filter = b.value;
      load();
    };
  $("order").onchange = () => load();
  $("search").onsubmit = (e) => {
    e.preventDefault();
    query = $("numberField").value;
    filter = "all";
    load();
  };
  function resetCatalog() {
    $("numberField").value = query = "";
    filter = "all";
    $("order").value = "desc";
    load();
  }
  $("draftFolder").onclick = () => {
    folder = !folder;
    resetCatalog();
  };
  $("allRows").onclick = resetCatalog;
  let scannerChannel;
  $("loginPane").onsubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    $("errorMsg").textContent = "";
    key = $("keyField").value;
    if ([...key].length < 8) {
      key = "";
      $("errorMsg").textContent = "비밀번호를 8자 이상 입력하세요.";
      return;
    }
    form.inert = true;
    try {
      await api("?latest=1", undefined, {session:"start"});
      $("keyField").value = "";
      form.hidden = true;
      if (typeof connectScanner==="function") scannerChannel=connectScanner(api);
      main.hidden = false;
      openRecord(null, true);
    } catch (err) {
      key = "";
      $("errorMsg").textContent = err.message;
    } finally {
      form.inert = false;
    }
  };
  $("logout").onclick = async () => {
    if (discard()) {
      main.inert = true;
      try { await api("?latest=1", undefined, {session:"end"}); }
      catch { alert("학습관리 로그아웃을 확인하지 못했습니다. 공용 기기라면 사이트 쿠키를 삭제하세요."); }
      key = "";
      scannerChannel?.close();
      location.reload();
    }
  };
  async function save(toggle, copyAsNew = false) {
    if(!moves.reportValidity()) return;
    if (pending())
      return notify("입력한 코드를 먼저 적용하세요.");
    if (validation(draft)) return notify(validation(draft));
    if (toggle && snapshot() !== original)
      return notify("배치 변경을 먼저 저장하세요.");
    let archived = copyAsNew
      ? false
      : toggle
        ? !row.archived
        : !!row?.archived;
    if (
      row &&
      !copyAsNew &&
      !confirm(
        "제" +
          num(row.id) +
          "문을 " +
          (toggle ? (archived ? "비공개로 전환" : "다시 공개") : "수정") +
          "할까요?",
      )
    )
      return;
    main.inert = true;
    try {
      let expectedId, target = copyAsNew ? null : row;
      if (copyAsNew || !row) {
        notify("새 문제 번호를 확인하고 있습니다…");
        const latest = await api("?latest=1");
        expectedId = (latest.id ?? 0) + 1;
        if (expectedId > 999999999)
          return notify("저장 가능한 번호를 초과했습니다.");
        if(copyAsNew){
          const proposed=prompt("저장할 문제번호를 입력하세요. 기존 번호는 확인 후 덮어쓸 수 있습니다.",num(expectedId));
          if(proposed===null)return notify("저장을 취소했습니다.");
          if(!/^\d{1,9}$/.test(proposed.trim())||Number(proposed)<1||Number(proposed)>expectedId)
            return notify("기존 문제번호 또는 다음 번호를 입력하세요.");
          const wanted=Number(proposed);
          if(wanted!==expectedId){
            // Keep the loaded revision for this draft so a concurrent edit returns 409.
            if (row?.id === wanted) {
              target = row;
            } else {
              const found = await api("?page=1&id=" + wanted);
              target = found.rows.find(r => r.id === wanted);
            }
            if(!target)return notify("해당 문제번호가 없습니다.");
            if(!confirm("제"+num(wanted)+"문을 현재 장기판으로 덮어쓸까요? 기존 공개 링크와 공개 상태는 그대로 유지됩니다."))
              return notify("저장을 취소했습니다.");
            archived=!!target.archived;
          }
        }
        if(!target){
          const prefix = row ? "제" + num(row.id) + "문은 그대로 두고, " : "";
          if(!confirm(prefix+"제"+num(expectedId)+"문으로 새로 저장하고 공개할까요?"))
            return notify("저장을 취소했습니다.");
        }
      }
      notify("저장 중입니다…");
      row = await api("", {
        expectedId,
        id: target?.id ?? null,
        revision: target?.revision, base:editBase(target),
        ...(!target ? {randomLink:true} : {}),
        code: code(),
        bikjang: bikjangEnabled,
        rating,
        ...hints(),
        archived,
      });
      temporary = null;
      original = snapshot();
      randomAddress = false;
      undo = [];
      refresh();
      notify(
        "제" +
          num(row.id) +
          "문 저장 완료 · " +
          (row.archived ? "비공개" : "공개"),
      );
      $("numberField").value = "";
    } catch (e) {
      notify(e.message);
      alert(e.message);
    } finally {
      main.inert = false;
    }
  }
  $("saveDraft").onclick = async () => {
    if (!moves.reportValidity()) return;
    if (pending()) return notify("입력한 코드를 먼저 적용하세요.");
    if (validation(draft)) return notify(validation(draft));
    if (temporary && !confirm("임시 " + num(temporary.id) + "번을 수정할까요?")) return;
    main.inert = true;
    try {
      temporary = await api("", {
        id:temporary?.id ?? null, revision:temporary?.revision, base:editBase(temporary),
        code:code(), bikjang:bikjangEnabled, rating, ...hints()
      }, {drafts:true});
      row = null;
      randomAddress = false;
      original = snapshot();
      undo = [];
      refresh();
      notify("임시 " + num(temporary.id) + "번 저장 완료 · 비공개");
    } catch (e) { notify(e.message); alert(e.message); }
    finally { main.inert = false; }
  };
  $("deleteDraft").onclick = async () => {
    if (!temporary || !discard() || !confirm("임시 " + num(temporary.id) + "번을 삭제할까요? 복구할 수 없습니다.")) return;
    main.inert = true;
    try {
      await api("", {action:"delete", id:temporary.id, revision:temporary.revision, base:editBase(temporary)}, {drafts:true});
      original = snapshot();
      $("inCode").value = "";
      openRecord(null, true);
      notify("임시본 삭제 완료");
    } catch (e) { notify(e.message); alert(e.message); }
    finally { main.inert = false; }
  };
  $("save").onclick = () => save(false);
  $("saveAs").onclick = () => save(false, true);
  $("closeCatalog").onclick = () => $("catalog").close();
  $("openCatalog").onclick = () => {
    $("numberField").value = "";
    folder = false;
    $("catalog").showModal();
    resetCatalog();
  };
  $("archive").onclick = () => save(true);
})();
