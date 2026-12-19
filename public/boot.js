function example(id) {
  if (typeof puzzles === "undefined" || !puzzles ||
      !Object.prototype.hasOwnProperty.call(puzzles, id)) return null;
  const a = puzzles[id];
  return validation(a) || topHan(a) ? null : a;
}

async function boot() {
  const num = Number(puzzleId);
  if (studio) {
    given = { a: example("002") || example(defaultId) || {} };
  } else if (free) {
    given = { a: start };
    hanTop = true;
  } else if (document.body.hasAttribute("data-play") && !params.has("id") && params.has("ref")) {
    const token = params.get("ref");
    if (!/^[a-f0-9-]{36}$/.test(token)) throw Error("잘못된 문제 주소입니다.");
    const response = await fetch("/api/comment/" + token, { cache: "no-store" });
    if (!response.ok) throw Error(response.status === 404
      ? "공개되지 않은 문제입니다." : "문제를 불러오지 못했습니다. 잠시 후 다시 열어 주세요.");
    const record = await response.json();
    given = decodeBoard(record.code || params.get("p") || "");
    if (validation(given.a)) throw Error("배치를 확인해 주세요.");
    activeId = record.id ? String(record.id).padStart(3,"0") : "";
    firstHan = given.h;
    winHan = given.w;
    hanTop = topHan(given.a);
  } else if (num >= 3) {
    const response = await fetch("/api/position/" + num, {
      cache: "no-store",
    });
    if (response.ok) {
      given = decodeBoard((await response.json()).code);
      if (validation(given.a)) throw Error("배치를 확인해 주세요.");
      firstHan = given.h;
      winHan = given.w;
      hanTop = topHan(given.a);
    } else if (response.status !== 404) {
      throw Error("문제를 불러오지 못했습니다. 잠시 후 다시 열어 주세요.");
    } else if (document.body.hasAttribute("data-play")) {
      throw Error("공개되지 않은 문제입니다.");
    }
  }
  if (!given) {
    if (!example(activeId)) {
      activeId = example(defaultId) ? defaultId : "002";
      if (!example(activeId)) throw Error("문제 배치를 확인해 주세요.");
      const notice = document.getElementById("notice");
      notice.textContent = "문제를 열 수 없어 제" + activeId + "문을 표시합니다.";
      notice.hidden = false;
    }
    given = { a: example(activeId) };
  }
  for (const file of studio
    ? ["game.js", "editor.js"]
    : ["game.js"]) {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = file === "editor.js" ? "editor.js?v=comment1" : file;
      script.onload = resolve;
      script.onerror = () => reject(Error("화면을 불러오지 못했습니다."));
      document.body.append(script);
    });
  }
  if (!studio && !activeId && params.has("ref")) document.title = "박보장기 · 놓아보기";
  if (studio) $("loginPane").hidden = false;
  else document.querySelector("main").hidden = false;
  $("loading").remove();
}
boot().catch(
  (e) => (document.getElementById("loading").textContent = e.message),
);
