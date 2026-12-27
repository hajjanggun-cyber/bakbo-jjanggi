// Compare from the starting side's perspective. A 9×10 board has four
// axis-preserving orientations, including viewing either end from behind.
function duplicateKey({a,h}) {
  const invalid = validation(a);
  if (invalid) throw Error(invalid);
  const han = "grhECAp", cho = "kRmecas";
  const variants = Array.from({length:4},()=>Array(90).fill("."));
  for (const [square,piece] of Object.entries(a)) {
    const i = Number(square), mirror = i + 8 - 2*(i%9);
    const symbol = h ? piece : (han.includes(piece) ? cho[han.indexOf(piece)] : han[cho.indexOf(piece)]);
    variants[0][i] = variants[1][mirror] = variants[2][89-i] = variants[3][89-mirror] = symbol;
  }
  return variants.map(v=>v.join("")).sort()[0];
}

async function duplicateIds(position,loadPage) {
  const wanted = duplicateKey(position), ids = [], seen = new Set();
  let total;
  for (let page=1;;page++) {
    const result = await loadPage(page);
    total ??= result.total;
    if (!Number.isSafeInteger(total) || total<0 || result.total!==total ||
        !Array.isArray(result.rows) || result.rows.length!==Math.min(20,total-seen.size))
      throw Error("목록 확인 실패");
    for (const {id,code} of result.rows) {
      if (!Number.isSafeInteger(id) || id<1 || seen.has(id)) throw Error("문제번호 확인 실패");
      seen.add(id);
      if (duplicateKey(decodeBoard(code))===wanted) ids.push(id);
    }
    if (seen.size===total) return ids.sort((a,b)=>a-b);
  }
}

// Only a scanner opened via this login's random link can ask for matching IDs.
function connectScanner(api) {
  const link = document.querySelector('a[href="/scanner"]');
  if (!link || !window.BroadcastChannel || !crypto.randomUUID) return;
  const name = crypto.randomUUID(), channel = new BroadcastChannel(name);
  link.hash = "check=" + name;
  channel.onmessage = async ({data})=>{
    const {request,position} = data;
    if (!position) return;
    let ids;
    try {
      ids = await duplicateIds(position,page=>api("?page="+page+"&sort=asc"));
    } catch { ids = null; }
    channel.postMessage({request,ids});
  };
  return channel;
}
