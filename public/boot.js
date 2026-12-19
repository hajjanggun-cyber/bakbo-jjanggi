async function boot() {
  const num = params.get("id") || "";
  if (!studio) {
    if (!/^\d{1,9}$/.test(num) || Number(num) < 3)
      throw Error("문제 번호를 확인하세요.");
    const response = await fetch("/api/position/" + Number(num), {
      cache: "no-store",
    });
    if (!response.ok)
      throw Error(
        response.status === 404
          ? "공개되지 않은 문제입니다."
          : "문제를 불러오지 못했습니다. 잠시 후 다시 열어 주세요.",
      );
    given = decodeBoard((await response.json()).code);
    if (validation(given.a)) throw Error("배치를 확인해 주세요.");
    firstHan = given.h;
    winHan = given.w;
    hanTop = topHan(given.a);
  }
  for (const file of studio
    ? ["board-admin.js", "editor.js"]
    : ["board-admin.js"]) {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = file;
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
