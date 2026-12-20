async function boot() {
  const num = Number(puzzleId);
  if (studio) {
    given = { a: {} };
  } else if (free) {
    given = { a: start };
    hanTop = true;
  } else if (num >= 1 && !params.has("ref")) {
    const response = await fetch("/api/position/" + num, {
      cache: "no-store",
    });
    if (response.ok) {
      const record = await response.json();
      given = decodeBoard(record.code);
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
      script.src = file + "?v=20261221a";
      script.onload = resolve;
      script.onerror = () => reject(Error("화면을 불러오지 못했습니다."));
      document.body.append(script);
    });
  }
  if (studio) $("loginPane").hidden = false;
  else document.querySelector("main").hidden = false;
  $("loading").remove();
}
boot().catch(
  (e) => (document.getElementById("loading").textContent = e.message),
);
