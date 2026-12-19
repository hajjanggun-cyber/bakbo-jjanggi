let editMove, editTap;
(() => {
  const main = document.querySelector("main"),
    num = (i) => String(i).padStart(3, "0");
  let key = "",
    row = null,
    original = "",
    cursor;
  const code = () => encodeBoard(draft, firstHan, winHan);
  const notify = (m) => ($("result").textContent = m);
  const discard = () =>
    !original || original === code() || confirm("저장하지 않은 배치를 버릴까요?");
  window.addEventListener("beforeunload", (e) => {
    if (key && original && original !== code()) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  async function api(query = "", data) {
    const res = await fetch("/api/manage" + query, {
      method: data ? "POST" : "GET",
      headers: {
        Authorization: "BakboKey " + encodeURIComponent(key),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
      cache: "no-store",
    });
    const obj = await res.json();
    if (!res.ok) throw Error(obj.error || "저장소에 연결하지 못했습니다.");
    return obj;
  }
  function choose(t) {
    tool = t;
    sel = null;
    for (const b of document.querySelectorAll("[data-tool]"))
      b.setAttribute("aria-pressed", String(b.dataset.tool === t));
    draw();
  }
  for (const t of ["move", "erase", ..."grhECApkRmecas"]) {
    const b = glyphs[t] ? document.createElement("button") : $(t);
    if (glyphs[t]) {
      b.textContent = glyphs[t];
      b.className = red(t) ? "han" : "cho";
      b.title = (red(t) ? "한 " : "초 ") + nameOf(t);
      b.setAttribute("aria-label", b.title);
      $("palette").append(b);
    }
    b.dataset.tool = t;
    b.onclick = () => choose(t);
  }
  let pendingLink = null;
  function updateAddress() {
    const valid = !validation(draft) && !row?.archived;
    const current = code();
    if (!valid || (row && current === original)) pendingLink = null;
    else if (!pendingLink || pendingLink.code !== current) {
      pendingLink = { token: crypto.randomUUID(), code: current };
    }
    const link = pendingLink || row?.link;
    const url = !valid ? "" : location.origin + "/play?" +
      (link ? "p=" + link.code + "&ref=" + link.token : "id=" + num(row.id));
    $("commentAddress").hidden = !url;
    $("outLink").value = url;
    if (url) $("openLink").href = url;
    else $("openLink").removeAttribute("href");
  }
  function refresh(test = false) {
    editing = !test;
    document.body.classList.toggle("editing", editing);
    $("work").hidden = test;
    $("backPanel").hidden = !test;
    $("share").hidden = false;
    $("who").value = firstHan ? "H" : "C";
    $("win").value = winHan ? "H" : "C";
    $("amount").textContent = "기물 " + Object.keys(draft).length + "개";
    $("undo").disabled = !undo.length;
    $("note").textContent =
      validation(draft) || "기물을 선택하고 놓을 자리를 누르세요.";
    $("status").textContent = row
      ? "제" + num(row.id) + "문" + (row.archived ? " · 비공개" : " · 공개")
      : "새 문제";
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
      pendingLink
        ? "지금 이 주소로 놓아볼 수 있습니다. 저장하면 문제와 주소가 함께 저장됩니다."
        : "",
    );
  }
  function change(a, h = firstHan, w = winHan) {
    undo.push({ a: draft, h: firstHan, w: winHan });
    draft = a;
    firstHan = h;
    winHan = w;
    refresh();
  }
  editMove = (i, j) => {
    const a = { ...draft };
    if (!a[i]) return;
    a[j] = a[i];
    delete a[i];
    change(a);
  };
  editTap = (j) => {
    if (tool === "move") {
      if (sel !== null && sel !== j) return editMove(sel, j);
      sel = draft[j] && sel !== j ? j : null;
      draw();
      return;
    }
    const a = { ...draft };
    if (tool === "erase") delete a[j];
    else a[j] = tool;
    change(a);
  };
  $("undo").onclick = () => {
    const x = undo.pop();
    if (!x) return;
    draft = x.a;
    firstHan = x.h;
    winHan = x.w;
    refresh();
  };
  $("who").onchange = $("win").onchange = () =>
    change(draft, $("who").value === "H", $("win").value === "H");
  $("clear").onclick = () => change({});
  $("try").onclick = () =>
    validation(draft) ? notify(validation(draft)) : refresh(true);
  $("backEdit").onclick = () => refresh();
  $("apply").onclick = () => {
    try {
      const x = decodeBoard($("inCode").value);
      change(x.a, x.h, x.w);
      choose("move");
      $("inCode").value = "";
    } catch (e) {
      notify(e.message);
    }
  };
  function openRecord(r, sample, initial = false) {
    if (!r && !sample && !initial) {
      const current = row ? "제" + num(row.id) + "문" : "현재 배치";
      if (!confirm(current + (row ? "을" : "를") + " 닫고 새 문제를 시작할까요?\n저장하지 않은 변경 사항은 사라집니다. 이미 저장한 문제는 그대로 남습니다.")) return;
    } else if (!discard()) return;
    const x = r
      ? decodeBoard(r.code)
      : { a: { ...(sample ? example(sample) || {} : {}) }, h: true, w: true };
    $("inCode").value = "";
    $("numberField").value = "";
    $("catalog").open = false;
    pendingLink = null;
    row = r;
    undo = [];
    draft = x.a;
    firstHan = x.h;
    winHan = x.w;
    original = code();
    refresh();
    choose("move");
    if (sample && example(sample)) notify("예시를 새 문제로 복사했습니다.");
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
  $("copyLink").onclick = () => copy($("outLink").value);
  function renderList(list, append = false, query = "") {
    if (!append) $("rows").replaceChildren();
    const filterId = new URLSearchParams(query).get("id");
    if (!append) {
      for (const id of ["001", "002"]) {
        if ((filterId && Number(filterId) !== Number(id)) || !example(id)) continue;
        const button = document.createElement("button");
        button.textContent = "제" + id + "문 · 기본 예시 · 열기";
        button.onclick = () => openRecord(null, id);
        $("rows").append(button);
      }
      if (!list.length && !$("rows").children.length)
        $("rows").textContent = "검색 결과가 없습니다.";
      $("rows").scrollTop = 0;
    }
    for (const item of list) {
      const b = document.createElement("button");
      b.textContent =
        "제" +
        num(item.id) +
        "문 · " +
        (item.archived ? "비공개" : "공개") +
        " · " +
        item.updated.slice(0, 10) +
        "  열기";
      b.onclick = () => openRecord(item);
      $("rows").append(b);
    }
    cursor = list[list.length - 1]?.id;
    $("more").hidden = list.length < 40;
  }
  let listRequest = 0;
  async function load(query = "", append = false) {
    const request = ++listRequest;
    try {
      const list = await api(query);
      if (request === listRequest) renderList(list, append, query);
    } catch (e) {
      notify(e.message);
    }
  }
  $("search").onsubmit = (e) => {
    e.preventDefault();
    load($("numberField").value ? "?id=" + Number($("numberField").value) : "");
  };
  $("allRows").onclick = () => {
    $("numberField").value = "";
    load();
  };
  $("more").onclick = () => load("?before=" + cursor, true);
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
      const list = await api();
      $("keyField").value = "";
      form.hidden = true;
      main.hidden = false;
      renderList(list);
      openRecord(null, null, true);
    } catch (err) {
      key = "";
      $("errorMsg").textContent = err.message;
    } finally {
      form.inert = false;
    }
  };
  $("logout").onclick = () => {
    if (discard()) {
      key = "";
      location.reload();
    }
  };
  async function save(toggle, copyAsNew = false) {
    if (validation(draft)) return notify(validation(draft));
    if (toggle && code() !== original)
      return notify("배치 변경을 먼저 저장하세요.");
    const archived = copyAsNew ? false : toggle ? !row.archived : !!row?.archived;
    if (
      row && !copyAsNew &&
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
      let expectedId;
      if (copyAsNew || !row) {
        const latest = await api();
        expectedId = (latest[0]?.id ?? 2) + 1;
        if (expectedId > 999999999) return notify("저장 가능한 번호를 초과했습니다.");
        const prefix = row ? "제" + num(row.id) + "문은 그대로 두고, " : "";
        if (!confirm(prefix + "제" + num(expectedId) + "문으로 새로 저장하고 공개할까요?")) return;
      }
      row = await api("", {
        expectedId,
        id: copyAsNew ? null : row?.id ?? null,
        revision: copyAsNew ? undefined : row?.revision,
        link: pendingLink || (copyAsNew ? { token: crypto.randomUUID(), code: code() } : null),
        code: code(),
        archived,
      });
      original = code();
      undo = [];
      refresh();
      notify(
        "제" +
          num(row.id) +
          "문 저장 완료 · " +
          (row.archived ? "비공개" : "공개"),
      );
      $("numberField").value = "";
      await load();
    } catch (e) {
      notify(e.message);
    } finally {
      main.inert = false;
    }
  }
  $("save").onclick = () => save(false);
  $("saveAs").onclick = () => save(false, true);
  $("openSaved").onclick = () => {
    $("numberField").value = "";
    $("catalog").open = true;
    $("catalog").scrollIntoView({ block: "start" });
    load();
  };
  $("archive").onclick = () => save(true);
})();
