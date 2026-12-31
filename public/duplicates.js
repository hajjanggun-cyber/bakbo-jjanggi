async function duplicateIds({a,h},lookup) {
  if (validation(a) || typeof h!=="boolean") throw Error("배치 확인 실패");
  const {ids} = await lookup({board:encodeBoard(a,h,true)});
  if (!Array.isArray(ids) || ids.some((id,i)=>!Number.isSafeInteger(id) || id<1 || (i && id<=ids[i-1])))
    throw Error("문제번호 확인 실패");
  return ids;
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
      ids = await duplicateIds(position,data=>api("?duplicates=1",data));
    } catch { ids = null; }
    channel.postMessage({request,ids});
  };
  return channel;
}
