async function boot() {
  const num = Number(puzzleId);
  const publicKey = params.get("key");
  const preview = new URLSearchParams(location.hash.slice(1));
  const legacy = !params.has("id") && !free && params.has("p") && document.body.hasAttribute("data-viewer");
  const temporary = preview.has("draft") && document.body.hasAttribute("data-play");
  if (studio) {
    given = { a: {} };
  } else if (temporary || legacy) {
    given = decodeBoard(temporary ? preview.get("draft") : params.get("p"));
    const error = validation(given.a);
    if (error) throw Error(error);
    if (temporary && preview.has("bikjang")) given.bikjang = preview.get("bikjang") !== "0";
    if (temporary) given.rating = Number(preview.get("rating"));
    firstHan = given.h;
    winHan = given.w;
    hanTop = topHan(given.a);
    if (!params.has("id")) activeId = "";
  } else if (free) {
    given = { a: start };
    hanTop = true;
  } else if (publicKey !== null || num >= 1) {
    if(publicKey !== null && !/^[a-f0-9]{32}$/.test(publicKey)) throw Error("공개되지 않은 문제입니다.");
    const response = await fetch("/api/position/" + (publicKey !== null ? "key/"+publicKey : num), {
      cache: "no-store",
    });
    if (response.ok) {
      const record = await response.json();
      given = decodeBoard(record.code);
      if(publicKey!==null) activeId="";
      given.rating = record.rating;
      given.bikjang = record.bikjang !== 0;
      if (validation(given.a)) throw Error("배치를 확인해 주세요.");
      firstHan = given.h;
      winHan = given.w;
      hanTop = topHan(given.a);
    } else if (response.status !== 404) {
      throw Error("문제를 불러오지 못했습니다. 잠시 후 다시 열어 주세요.");
    } else {
      throw Error("아직 공개된 문제가 없습니다. 문제 번호를 확인해 주세요.");
    }
  } else {
    throw Error("공개되지 않은 문제입니다.");
  }
  for (const file of studio
    ? ["game.js", "editor.js"]
    : ["game.js"]) {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = file + (file === "editor.js" ? "?v=20261227duplicate1" : "?v=20261227pass1");
      script.onload = resolve;
      script.onerror = () => reject(Error("화면을 불러오지 못했습니다."));
      document.body.append(script);
    });
  }
  if (studio) $("loginPane").hidden = false;
  else document.querySelector("main").hidden = false;
  if (!studio && preview.has("draft") && document.body.hasAttribute("data-viewer")) document.title = "임시 배치 · " + (activeId ? "제" + activeId + "문" : "박보장기");
  $("loading").remove();
}
boot().catch(
  (e) => (document.getElementById("loading").textContent = e.message),
);
