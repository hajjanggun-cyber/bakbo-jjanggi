const glyphs = {
  g: "漢",
  r: "車",
  h: "馬",
  E: "象",
  C: "包",
  A: "士",
  p: "兵",
  k: "楚",
  R: "車",
  m: "馬",
  e: "象",
  c: "包",
  a: "士",
  s: "卒",
};
function validation(a) {
  if (!a || typeof a !== "object" || Array.isArray(a)) return "잘못된 배치입니다.";
  for (const [i, c] of Object.entries(a)) {
    if (!/^(?:[0-9]|[1-8][0-9])$/.test(i)) return "칸 번호는 0부터 89까지입니다.";
    if (typeof c !== "string" || !Object.prototype.hasOwnProperty.call(glyphs, c))
      return "잘못된 기물 기호입니다.";
  }
  const values = Object.values(a);
  for (const c of ["g", "k"])
    if (values.filter((v) => v === c).length !== 1)
      return "漢과 楚 궁을 하나씩 놓아 주세요.";
  const g = Number(Object.keys(a).find((i) => a[i] === "g")),
    k = Number(Object.keys(a).find((i) => a[i] === "k"));
  const palace = (i) => i % 9 >= 3 && i % 9 <= 5 && (i < 27 || i >= 63);
  if (!palace(g) || !palace(k) || g < 27 === k < 27)
    return "두 궁을 위아래 궁성 안에 하나씩 놓아 주세요.";
  for (const c of Object.keys(glyphs))
    if (values.filter((v) => v === c).length > ("ps".includes(c) ? 5 : 2))
      return glyphs[c] + "의 개수가 너무 많습니다.";
  for (const i of Object.keys(a))
    if (
      "aA".includes(a[i]) &&
      (!palace(+i) || +i < 27 !== (a[i] === "A" ? g : k) < 27)
    )
      return "사는 자기 궁성 안에 놓아 주세요.";
  return "";
}
function encodeBoard(a, h, w) {
  return (
    (h ? "H" : "C") +
    (w ? "H" : "C") +
    Object.entries(a)
      .map(([i, c]) => i.padStart(2, "0") + c)
      .join("")
  );
}
function decodeBoard(raw) {
  let code = raw.trim();
  if (/^https?:/i.test(code)) code = new URL(code).searchParams.get("p") || "";
  if (!/^[HC]{2}(?:[0-8][0-9][grhECApkRmecas]){2,32}$/.test(code))
    throw Error("배치 코드를 다시 확인해 주세요.");
  const a = {};
  for (let t = 2; t < code.length; t += 3) {
    const i = +code.slice(t, t + 2),
      c = code[t + 2];
    if (a[i] || !glyphs[c])
      throw Error("기물 위치가 겹치거나 기호가 잘못됐습니다.");
    a[i] = c;
  }
  return { a, h: code[0] === "H", w: code[1] === "H" };
}
function topHan(a) {
  return Object.keys(a).some((i) => a[i] === "g" && +i < 27);
}
globalThis.BakboPosition = { decodeBoard, validation };
