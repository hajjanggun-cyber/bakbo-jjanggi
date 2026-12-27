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
function encodeBoard(a, h, w, bikjang) {
  return (
    (h ? "H" : "C") +
    (w ? "H" : "C") +
    (typeof bikjang === "boolean" ? String(Number(bikjang)) : "") +
    Object.entries(a)
      .map(([i, c]) => i.padStart(2, "0") + c)
      .join("")
  );
}
function decodeBoard(raw) {
  let code = raw.trim();
  if (/^https?:/i.test(code)) code = new URL(code).searchParams.get("p") || "";
  // Legacy codes have 2 header characters. Extended codes carry one additional bit.
  let bikjang;
  if (code.includes("|")) return fromScannerFen(code);
  if (/^[HC]{2}[01]/.test(code) && code.length % 3 === 0) {
    bikjang = code[2] === "1";
    code = code.slice(0,2) + code.slice(3);
  }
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
  return { a, h: code[0] === "H", w: code[1] === "H", ...(bikjang === undefined ? {} : {bikjang}) };
}
function topHan(a) {
  return Object.keys(a).some((i) => a[i] === "g" && +i < 27);
}
globalThis.BakboPosition = { decodeBoard, validation };

function fromScannerFen(text) {
  const match = /^([1-9rheakcpRHEAKCP/]+) ([bw]) - - 0 1\s*\|\s*선수:\s*([한초])\s*\|\s*승리:\s*([한초])\s*\|\s*남쪽:\s*([한초])\s*\|\s*빅장:\s*(있음|없음|적용|미적용)(?:\s*\|\s*문제번호:\s*([0-9]{1,9}))?$/.exec(text);
  if (!match) throw Error("스캐너에서 설정 포함 FEN 전체를 복사하세요.");
  const rows=match[1].split("/"), h=match[2]==="b", south=match[5]==="한", a={};
  if (h !== (match[3]==="한")) throw Error("FEN 차례와 선수 정보가 다릅니다.");
  const map={k:"g",r:"r",h:"h",e:"E",a:"A",c:"C",p:"p",K:"k",R:"R",H:"m",E:"e",A:"a",C:"c",P:"s"};
  if (rows.length!==10) throw Error("장기판은 10줄입니다.");
  rows.forEach((row,y)=>{
    let x=0;
    for (const v of row) {
      if (+v) x+=Number(v);
      else {const i=y*9+x++; a[south?89-i:i]=map[v];}
    }
    if(x!==9)throw Error("한 줄은 9칸입니다.");
  });
  const err=validation(a);
  if(err || topHan(a)===south) throw Error(err||"궁의 위치를 확인하세요.");
  return {a,h,w:match[4]==="한",bikjang:["있음","적용"].includes(match[6]),...(match[7]?{problemNumber:match[7].padStart(3,"0")}:{})};
}
