const $ = (id) => document.getElementById(id),
  board = $("board");
const source = new Image();
source.onload = () => draw();
const step = 135,
  margin = 97,
  W = 2 * margin + 8 * step,
  H = 2 * margin + 9 * step;
const gridPoint = (_, i) => margin + i * step;
const xs = Array.from({ length: 9 }, gridPoint),
  ys = Array.from({ length: 10 }, gridPoint);
board.style.aspectRatio = W + " / " + H;
const pieces = {
  m: [369, 1080, 79],
  k: [630, 968, 109],
  r: [99, 102, 79],
  p: [908, 437, 68],
  h: [233, 103, 80],
  s: [637, 747, 68],
  g: [634, 217, 110],
  E: [372, 103, 80],
  e: [236, 1082, 80],
  R: [100, 1083, 80],
  A: [508, 106, 65],
  a: [506, 1083, 65],
  C: [234, 328, 80],
  c: [236, 859, 80],
};
draft = { ...given.a };
let states = [{ a: draft }],
  n = 0,
  sel = null;
function showTitle() {
  $("condition").innerHTML =
    "(" +
    (firstHan ? "<b>漢</b>" : "<b style='color:#15583e'>楚</b>") +
    " 선수 / " +
    (winHan ? "<b>漢</b>" : "<b style='color:#15583e'>楚</b>") +
    " 승리)";

  if (document.body.hasAttribute("data-viewer")) {
    const king = han => '<img class="viewer-king" src="/assets/' +
      (han ? 'han' : 'cho') + '-king.png" alt="' + (han ? '한' : '초') + '">';
    $("condition").innerHTML = '(' + king(firstHan) + ' 선수 / ' + king(winHan) + ' 승리)';
  }
  $("condition").hidden = free;
  if($("viewerBikjang")) $("viewerBikjang").textContent=free?"":"빅장 "+(given.bikjang===false?"없음":"있음");
  if (!studio && !document.body.hasAttribute("data-play")) {
    document.title = "박보장기 · " + (free ? "자유 놓기" : "제" + activeId + "문");
  }
}
showTitle();
function paint(a, canvas) {
  if (!source.naturalWidth) return;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(source, 0, 0, W, 46, 0, 0, W, 46);
  ctx.drawImage(source, 0, 46, W, 1101, 0, 46, W, H - 92);
  ctx.drawImage(source, 0, 1147, W, 46, 0, H - 46, W, 46);
  function oct(x, y, w) {
    ctx.beginPath();
    for (let j = 0; j < 8; j++) {
      let t = ((j + 0.5) * Math.PI) / 4;
      ctx.lineTo(x + w * 0.54 * Math.cos(t), y + w * 0.54 * Math.sin(t));
    }
    ctx.closePath();
  }
  {
    ctx.save();
    ctx.beginPath();
    ctx.rect(44, 46, 1185, H - 92);
    ctx.clip();
    for (let y = 46; y < H - 46; y += 84)
      for (let x = 44; x < 1230; x += 119)
        ctx.drawImage(
          source,
          110 + 135 * ((x + y) % 8),
          557,
          110,
          79,
          x,
          y,
          119,
          84,
        );
    ctx.beginPath();
    for (let x of xs) {
      ctx.moveTo(x, ys[0]);
      ctx.lineTo(x, ys[9]);
    }
    for (let y of ys) {
      ctx.moveTo(xs[0], y);
      ctx.lineTo(xs[8], y);
    }
    for (let t of [0, 7])
      for (let f of [3, 5]) {
        ctx.moveTo(xs[f], ys[t]);
        ctx.lineTo(xs[8 - f], ys[t + 2]);
      }
    ctx.strokeStyle = "#261300";
    ctx.lineWidth = 2.6;
    ctx.stroke();
    // Initial cannon and soldier intersections, clipped at the outer files.
    ctx.beginPath();
    for (const row of [2, 3, 6, 7]) {
      const files = row === 2 || row === 7 ? [1, 7] : [0, 2, 4, 6, 8];
      for (const file of files) {
        for (const dx of [-10, 10]) {
          if ((file === 0 && dx < 0) || (file === 8 && dx > 0)) continue;
          for (const dy of [-11, 11]) {
            ctx.moveTo(xs[file], ys[row]);
            ctx.lineTo(xs[file] + dx, ys[row] + dy);
          }
        }
      }
    }
    ctx.lineCap = "round";
    ctx.lineWidth = 2.8;
    ctx.stroke();
    ctx.restore();
  }
  for (let key in a) {
    let c = a[key],
      x = xs[X(key)],
      y = ys[Y(key)],
      [u, v, w] = pieces[c];
    let size = w;
    {
      ctx.save();
      oct(x, y, size);
      ctx.clip();
      ctx.drawImage(
        source,
        u - w / 2,
        v - w / 2,
        w,
        w,
        x - size / 2,
        y - size / 2,
        size,
        size,
      );
      ctx.restore();
    }
    if (+key === sel) {
      ctx.save();
      oct(x, y, size + 9);
      ctx.lineWidth = 7;
      ctx.strokeStyle = red(c) ? "#ff4630" : "#adff42";
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#fff9ca";
      ctx.stroke();
      ctx.restore();
    }
  }
  if (!editing && sel !== null)
    for (let j = 0; j < 90; j++)
      if (legal(a, sel, j)) {
        ctx.beginPath();
        ctx.arc(xs[X(j)], ys[Y(j)], 18, 0, Math.PI * 2);
        ctx.fillStyle = red(a[sel]) ? "#bc1a10bf" : "#407912bf";
        ctx.fill();
        ctx.strokeStyle = "#ffdf95";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
}
const red = (c) => "rphgEAC".includes(c),
  X = (i) => i % 9,
  Y = (i) => Math.floor(i / 9),
  pal = (x, y) => x >= 3 && x <= 5 && (y <= 2 || y >= 7),
  center = (x, y) => x === 4 && (y === 1 || y === 8);
function can(a, i, j) {
  if (!Number.isInteger(j) || j < 0 || j > 89) return false;
  let c = a[i],
    x = X(i),
    y = Y(i),
    u = X(j),
    v = Y(j),
    dx = u - x,
    dy = v - y,
    d = Math.abs(dx),
    e = Math.abs(dy),
    sx = Math.sign(dx),
    sy = Math.sign(dy);
  if (!c || i === j || (a[j] && red(c) === red(a[j]))) return false;
  let diag =
    d === e &&
    pal(x, y) &&
    pal(u, v) &&
    e <= 2 &&
    (center(x, y) || center(u, v) || (center(x + sx, y + sy) && d === 2));
  if (c === "k" || c === "g")
    return (
      pal(u, v) &&
      ((c === "k") === hanTop ? v > 6 : v < 3) &&
      (d + e === 1 || (diag && d === 1))
    );
  if (c === "e" || c === "E")
    return (
      d * e === 6 &&
      d + e === 5 &&
      !a[i + (d === 3 ? sx : 9 * sy)] &&
      !a[i + (d === 3 ? 2 * sx + 9 * sy : sx + 18 * sy)]
    );
  if (c === "a" || c === "A")
    return (
      pal(u, v) &&
      ((c === "a") === hanTop ? v > 6 : v < 3) &&
      (d + e === 1 || (diag && d === 1))
    );
  if (c === "m" || c === "h")
    return d * e === 2 && !a[i + (d === 2 ? sx : 9 * sy)];
  if (c === "s" || c === "p")
    return (
      (!dy && d === 1) ||
      (dy === ((c === "p") === hanTop ? 1 : -1) &&
        (!d || (diag && ((c === "p") === hanTop ? y >= 7 : y <= 2))))
    );
  if (dx && dy && !diag) return false;
  if (c === "C" || c === "c") {
    let screen = 0;
    if (["c", "C"].includes(a[j])) return false;
    for (let t = 1; t < Math.max(d, e); t++) {
      let b = a[i + t * (sx + 9 * sy)];
      if (b) {
        if (["C", "c"].includes(b)) return false;
        screen++;
      }
    }
    return screen === 1;
  }
  for (let t = 1; t < Math.max(d, e); t++)
    if (a[i + t * (sx + 9 * sy)]) return false;
  return true;
}
function moved(a, i, j) {
  let b = { ...a, [j]: a[i] };
  delete b[i];
  return b;
}
let bikjangEnabled = given.bikjang !== false;
function facing(a) {
  if (!bikjangEnabled || free || editing) return false;
  const g = +Object.keys(a).find(i => a[i] === "g");
  const k = +Object.keys(a).find(i => a[i] === "k");
  if (X(g) !== X(k)) return false;
  for (let i = Math.min(g,k) + 9; i < Math.max(g,k); i += 9)
    if (a[i]) return false;
  return true;
}
function check(a, r) {
  let j = +Object.keys(a).find((i) => a[i] === (r ? "g" : "k"));
  if (!Number.isInteger(j)) throw Error("궁이 없는 배치입니다.");
  return Object.keys(a).some((i) => red(a[i]) !== r && can(a, +i, j));
}
function hasMove(a, side) {
  for (const i of Object.keys(a)) {
    if (red(a[i]) !== side) continue;
    for (let j = 0; j < 90; j++) if (legal(a, +i, j)) return true;
  }
  return false;
}
if (!studio && !free && (check(draft,true) || check(draft,false)))
  console.warn("제" + activeId + "문은 장군 상태로 시작합니다.");
function moveError(a, i, j) {
  const side = red(a[i]), next = moved(a, i, j);
  if (check(next, side)) return "이렇게 두면 우리 궁이 장군을 받습니다.";
  if (!facing(next)) return null;
  // An existing face-off must end, even on a checking reply. Thus the
  // mate probe below cannot start a second mate probe in hasMove().
  if (facing(a)) return "두 궁이 마주 보지 않도록 빅장을 해소하세요.";
  if (side === firstHan && (!check(next, !side) || hasMove(next, !side)))
    return "선수는 즉시 외통이 되는 경우에만 빅장을 만들 수 있습니다.";
  return null;
}
function legal(a, i, j) {
  return !["k", "g"].includes(a[j]) && can(a, i, j) && !moveError(a, i, j);
}
let gesture = null,
  ignoreClickUntil = 0;
function cell(e) {
  const rect = board.getBoundingClientRect();
  if (!(rect.width > 0 && rect.height > 0)) return null;
  const x = Math.round(
    (((e.clientX - rect.left) * W) / rect.width - margin) / step,
  );
  const y = Math.round(
    (((e.clientY - rect.top) * H) / rect.height - margin) / step,
  );
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return x < 0 || x > 8 || y < 0 || y > 9 ? null : y * 9 + x;
}
board.onpointerdown = (e) => {
  if (ended || gesture || e.button !== 0 || e.isPrimary === false) return;
  const from = cell(e);
  if (from === null) return;
  gesture = { from, id: e.pointerId, old: sel };
  board.setPointerCapture?.(e.pointerId);
};
board.onpointermove = (e) => {
  const g = gesture;
  if (!g || g.id !== e.pointerId || g.drag || cell(e) === g.from) return;
  const c = states[n].a[g.from];
  if (c && (editing || free || red(c) === hanTurn())) {
    g.drag = true;
    sel = g.from;
    draw();
  }
};
board.onpointerup = (e) => {
  const g = gesture;
  if (!g || g.id !== e.pointerId) return;
  gesture = null;
  ignoreClickUntil = Date.now() + 500;
  const to = cell(e),
    c = states[n].a[g.from];
  if (to === null || (g.drag && to === g.from)) {
    sel = g.old;
    draw();
    return;
  }
  if (editing && to !== g.from) {
    if (c) editMove(g.from, to);
    return;
  }
  if (to !== g.from) {
    if (!c) return;
    if (!free && red(c) !== hanTurn()) {
      wrongTurn(c);
      return;
    }
    sel = g.from;
    draw();
  }
  play(to);
};
board.onlostpointercapture = board.onpointercancel = (e) => {
  if (gesture?.id === e.pointerId) {
    sel = gesture.old;
    gesture = null;
    draw();
  }
};
board.oncontextmenu = (e) => e.preventDefault();
const mateMessage = "외통입니다";
let passLift = null, passSpeech = null;
let ended = false,
  ctx,
  serial = 0,
  playing = [],
  testing = false;
const stone = $("placeSound"),
  clip = $("mateSound"),
  info = $("soundInfo");
const capture = $("captureSound"),
  callCheck = $("checkSound"),
  reply = $("replySound");
const callCheckMale = $("checkSoundMale"),
  replyMale = $("replySoundMale"),
  clipMale = $("mateSoundMale");
const bikjangFemale = new Audio("assets/bikjang.wav?v=20261221a"),
  bikjangMale = new Audio("assets/bikjang-male.wav?v=20261221a");
const sounds = [
  bikjangFemale, bikjangMale,
  stone,
  clip,
  capture,
  callCheck,
  reply,
  callCheckMale,
  replyMale,
  clipMale,
];
const effectGain = Number(document.body.dataset.effectGain ?? 1);
const callGain = Number(document.body.dataset.callGain ?? 1);
function trackGain(track) {
  return track === stone || track === capture ? effectGain : callGain;
}
const buffers = new Map();
let voice = "male";
// Prime browser Korean voices without a network request from our app.
try{window.speechSynthesis?.getVoices()}catch{}
const muteControl = $("muteSound");
const viewerMuted = () => !!muteControl?.checked;
if (muteControl) muteControl.onchange = () => {
  stopSound();
  for (const track of sounds) track.muted = viewerMuted();
};
function voiceTracks() {
  return voice === "male"
    ? { check: callCheckMale, reply: replyMale, mate: clipMale, bikjang: bikjangMale }
    : { check: callCheck, reply: reply, mate: clip, bikjang: bikjangFemale };
}
function updateVoiceButtons() {
  for (const btn of $("voicePicker").querySelectorAll("button")) {
    btn.setAttribute("aria-pressed", String(btn.dataset.voice === voice));
  }
}
updateVoiceButtons();
for (const btn of $("voicePicker").querySelectorAll("button")) {
  btn.onclick = () => {
    voice = btn.dataset.voice === "male" ? "male" : "female";
    updateVoiceButtons();
    sound([voiceTracks().check]);
  };
}
function soundLabel(on) {
  testing = on;
  $("testSound").classList.toggle("playing", on);
  $("soundLabel").textContent = on ? "재생 중…" : "소리 확인";
}
function unlock() {
  if (viewerMuted()) return;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!ctx || ctx.state === "closed") {
      ctx = new Audio();
      buffers.clear();
    }
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    for (const track of sounds) {
      if (buffers.has(track) || track.src.startsWith("file:")) continue;
      const data = track.src.startsWith("data:")
        ? Promise.resolve(
            Uint8Array.from(atob(track.src.split(",")[1]), (c) =>
              c.charCodeAt(0),
            ).buffer,
          )
        : fetch(track.src).then((r) => {
            if (!r.ok) throw Error("오디오 불러오기 실패");
            return r.arrayBuffer();
          });
      const context = ctx;
      const pending = data
        .then((bytes) => context.decodeAudioData(bytes))
        .catch(() => {
          // A closed context may already have been replaced by a new request.
          if (buffers.get(track) === pending) buffers.delete(track);
          return null;
        });
      buffers.set(track, pending);
    }
  } catch {}
}
for (const type of ["pointerdown", "touchend", "keydown"])
  document.addEventListener(type, unlock, { passive: true, capture: true });
function stopSound() {
  serial++;
  if(passSpeech && window.speechSynthesis){window.speechSynthesis.cancel();passSpeech=null;}
  for (const node of playing) {
    node.onended = null;
    try {
      node.stop();
    } catch {}
  }
  playing = [];
  for (const track of sounds) {
    track.onended = null;
    track.pause();
  }
  info.textContent = "";
  soundLabel(false);
}
async function sound(tracks, test = false) {
  stopSound();
  if (viewerMuted()) return;
  unlock();
  const id = serial;
  if (test) soundLabel(true);
  const done = () => {
    if (id !== serial) return;
    playing = [];
    soundLabel(false);
    if (test)
      info.textContent =
        "재생 완료 · 안 들리면 기기의 미디어 음량과 탭 음소거를 확인하세요.";
  };
  const fail = () => {
    if (id === serial) {
      soundLabel(false);
      info.textContent =
        "소리를 재생할 수 없습니다. 브라우저의 소리 권한을 확인하세요.";
    }
  };

  if (ctx && buffers.has(stone)) {
    try {
      const decoded = await Promise.all(tracks.map((t) => buffers.get(t)));
      if (id !== serial) return;
      if (ctx.state === "running" && decoded.every(Boolean)) {
        let start = ctx.currentTime + 0.015;
        decoded.forEach((buffer, i) => {
          const node = ctx.createBufferSource();
          node.buffer = buffer;
          const level = trackGain(tracks[i]);
          if (level === 1) node.connect(ctx.destination);
          else {
            const gain = ctx.createGain();
            gain.gain.value = level;
            node.connect(gain);
            gain.connect(ctx.destination);
          }
          if (i === decoded.length - 1) node.onended = done;
          playing.push(node);
          node.start(start);
          start += buffer.duration + (test ? 0.18 : 0.025);
        });
        return;
      }
    } catch {}
  }
  function run(i) {
    if (id !== serial) return;
    const track = tracks[i];
    try {
      track.volume = trackGain(track);
      track.currentTime = 0;
      track.onended = i + 1 < tracks.length ? () => run(i + 1) : done;
      track.play().catch(fail);
    } catch {
      fail();
    }
  }
  run(0);
}
$("testSound").onclick = () => {
  const v = voiceTracks();
  sound([stone, capture, v.check, v.reply, v.mate], true);
};
function clearPassLift(restore=false) {
  if(!passLift)return;
  const {overlay,animation}=passLift;passLift=null;
  animation?.cancel();overlay.remove();
  if(restore)paint(states[n].a,board.firstChild);
}
function liftPassingKing(han) {
  if(!source.naturalWidth || typeof board.animate!=="function") return;
  const a=states[n].a, kind=han?"g":"k", key=Object.keys(a).find(i=>a[i]===kind);
  if(key==null)return;
  const [u,v,w]=pieces[kind], overlay=document.createElement("canvas");
  overlay.width=overlay.height=w;
  const c=overlay.getContext("2d");
  c.beginPath();
  for(let i=0;i<8;i++){
    const t=(i+.5)*Math.PI/4;
    c.lineTo(w/2+w*.54*Math.cos(t),w/2+w*.54*Math.sin(t));
  }
  c.closePath();c.clip();c.drawImage(source,u-w/2,v-w/2,w,w,0,0,w,w);
  Object.assign(overlay.style,{position:"absolute",left:100*(xs[X(key)]-w/2)/W+"%",top:100*(ys[Y(key)]-w/2)/H+"%",
    width:100*w/W+"%",height:100*w/H+"%",pointerEvents:"none",zIndex:2});
  overlay.dataset.passKing=kind;
  const without={...a};delete without[key];paint(without,board.firstChild);board.append(overlay);
  const animation=overlay.animate([{transform:"translateY(0) scale(1)"},{transform:"translateY(-13%) scale(1.08)",offset:.5},{transform:"translateY(0) scale(1)"}],{duration:360,easing:"ease-in-out"});
  passLift={overlay,animation};
  animation.onfinish=()=>{if(passLift?.overlay===overlay)clearPassLift(true)};
}
function announcePass(){
  // Browser fallback is deliberately used until matching recorded assets are available.
  // This respects the viewer's mute setting and does not block the next move.
  if(viewerMuted()||window.bakboAudioEnabled===false)return stopSound();
  if(typeof window.SpeechSynthesisUtterance!=="function"||!window.speechSynthesis)return sound([stone]);
  stopSound();
  const utterance=new SpeechSynthesisUtterance("한수쉼");
  utterance.lang="ko-KR";utterance.rate=.95;utterance.pitch=voice==="male"?.85:1.15;utterance.volume=callGain;
  const voices=window.speechSynthesis.getVoices().filter(v=>/^ko/i.test(v.lang));
  const pattern=voice==="male"?/male|남성|인준|현우|injoon|hyunwoo/i:/female|여성|선희|지민|sunhi|jimin/i;
  const selected=voices.find(v=>pattern.test(v.name)&&!(voice==="male"&&/female/i.test(v.name)))||voices[0];
  if(selected)utterance.voice=selected;
  passSpeech=utterance;utterance.onend=()=>{if(passSpeech===utterance)passSpeech=null};
  try{window.speechSynthesis.speak(utterance)}catch{passSpeech=null;sound([stone]);}
}
function go(t, announce = false) {
  gesture = null;
  const previous = n;
  n = Math.min(states.length - 1, Math.max(0, t));
  sel = null;
  draw();
  if (states[n].pass) {
    if(n===previous+1){
      liftPassingKing(!hanTurn());
      announcePass();
    }else stopSound();
    return;
  }
  if (announce || n === previous + 1) {
    const { a, j } = states[n],
      before = states[n - 1].a;
    const tracks = [before[j] ? capture : stone];
    if (announce && !free) {
      const redTurn = hanTurn(),
        v = voiceTracks();
      if (ended) {
        tracks.push(v.mate);
      } else {
        if (check(a, redTurn)) tracks.push(v.check);
        else if (check(before, !redTurn) && !facing(a)) tracks.push(v.reply);
        if (facing(a)) tracks.push(v.bikjang);
      }
    }
    sound(tracks);
  } else stopSound();
}
const nameOf = (c) =>
  ({
    h: "마",
    m: "마",
    e: "상",
    E: "상",
    C: "포",
    c: "포",
    r: "차",
    R: "차",
    p: "병",
    s: "졸",
    a: "사",
    A: "사",
    g: "궁",
    k: "궁",
  })[c];
function wrongTurn(c) {
  const han = hanTurn();
  $("help").textContent =
    (han
      ? "지금은 한(빨강) 차례입니다. 초"
      : "지금은 초(초록) 차례입니다. 한") +
    "의 " +
    nameOf(c) +
    " 대신 " +
    (han ? "빨간" : "초록") +
    " 말을 선택하세요.";
}
function reason(a, i, j) {
  const c = a[i],
    kind = nameOf(c);
  if (j != null && ["g", "k"].includes(a[j]))
    return "궁은 직접 잡지 않고 외통수로 끝납니다.";
  if (j != null && can(a, i, j)) return moveError(a, i, j);
  if (
    j == null &&
    Array.from({ length: 90 }, (_, t) => t).some(
      (t) => can(a, i, t) && !["g", "k"].includes(a[t]),
    )
  )
    return "이 말로는 우리 궁을 지킬 수 없습니다. 다른 말을 선택하세요.";
  if (kind === "포")
    return "포는 중간에 말 하나를 넘어야 합니다. 다른 포는 넘거나 잡을 수 없습니다.";
  if (kind === "상")
    return "상은 직선 한 칸 뒤 대각선 두 칸으로 갑니다. 중간 두 자리가 모두 비어야 합니다.";
  if (kind === "마")
    return "마는 직선 한 칸 뒤 대각선 한 칸으로 갑니다. 첫 칸이 막히면 갈 수 없습니다.";
  return j == null
    ? "갈 수 있는 자리가 없습니다. 다른 말을 선택하세요."
    : "표시된 자리로 이동하세요.";
}
function play(j) {
  if (editing) return editTap(j);
  if (ended) return;
  let { a } = states[n];
  if (sel !== null && legal(a, sel, j)) {
    states.splice(n + 1, Infinity, { a: moved(a, sel, j), j });
    go(n + 1, true);
    return;
  }
  if (a[j] && (free || red(a[j]) === hanTurn())) {
    sel = sel === j ? null : j;
    draw();
  } else if (sel === null && a[j]) wrongTurn(a[j]);
  else
    $("help").textContent =
      sel === null ? "움직일 말을 먼저 선택하세요." : reason(a, sel, j);
}
function draw() {
  clearPassLift();
  board.classList.toggle("cho", !hanTurn());
  let { a, j } = states[n],
    r = hanTurn(),
    ck = !editing && check(a, r);
  if (!board.firstChild) board.innerHTML = "<canvas></canvas>";
  paint(a, board.firstChild);
  for (let i = 0; i < 90; i++) {
    let b = board.children[i + 1] || document.createElement("button"),
      c = a[i];
    const left = xs[X(i)] - step / 2,
      top = ys[Y(i)] - step / 2;
    Object.assign(b.style, {
      left: (100 * left) / W + "%",
      top: (100 * top) / H + "%",
      width: (100 * step) / W + "%",
      height: (100 * step) / H + "%",
    });
    b.setAttribute("aria-pressed", String(i === sel));
    b.setAttribute(
      "aria-label",
      Y(i) +
        1 +
        "행 " +
        (X(i) + 1) +
        "열 " +
        ({
          E: "한 상",
          e: "초 상",
          a: "초 사",
          A: "한 사",
          R: "초 차",
          c: "초 포",
          C: "한 포",
          m: "초 마",
          h: "한 마",
          r: "한 차",
          g: "한 궁",
          k: "초 궁",
          p: "한 병",
          s: "초 졸",
        }[c] || "빈자리"),
    );
    b.onclick = (e) => {
      if (!e || !e.detail || Date.now() > ignoreClickUntil) play(i);
    };
    if (!board.children[i + 1]) board.append(b);
  }
  if (editing) {
    ended = false;
    return;
  }
  const blocked = !free && !hasMove(a, r);
  const mate = ck && blocked;
  const pending = !mate && facing(a);
  $("pass").hidden = free;
  $("pass").disabled = free || ck || pending;
  $("pass").title = pending ? "빅장을 해소해야 하므로 쉴 수 없습니다."
    : ck ? "장군을 받으면 쉴 수 없습니다." : "말을 움직이지 않고 차례를 넘깁니다.";
  ended = mate;

  const han = free && sel !== null ? red(a[sel]) : mate ? !r : r;
  const label = $("turn");
  label.classList.toggle("mate", ended);
  label.style.setProperty("--side", han ? "#a32a1f" : "#15583e");
  const mark = han ? "漢" : "楚";
  label.innerHTML =
    free && sel === null
      ? "자유 놓기"
      : mate
        ? document.body.hasAttribute("data-viewer")
          ? '<span class="viewer-mate-message">' + mateMessage + ' · </span><b>' + mark + '</b> 승리'
          : mateMessage + " · " + mark + " 승리"
        : "<b>" +
          mark +
          "</b> " +
          (free ? "선택" : "차례") +
          (ck && !free ? " <em>장군!</em>" : "");
  if (pending) label.innerHTML += " <em>빅장!</em>";
  label.setAttribute(
    "aria-label",
    label.textContent.replace("漢", "한").replace("楚", "초"),
  );
  $("count").innerHTML = "<b>" + n + "</b> / " + (states.length - 1) + "수";
  $("prev").disabled = $("first").disabled = !n;
  $("next").disabled = n === states.length - 1;
  $("help").textContent = mate
    ? "이전 수로 돌아가 다시 놓아보세요."
    : sel !== null
      ? "이동할 자리를 누르세요."
      : n < states.length - 1
        ? "다른 수를 두면 이후 기록이 바뀝니다."
        : "한과 초를 번갈아 직접 두세요.";
  if (!free) {
    if (!mate && sel === null && n === states.length - 1)
      $("help").textContent = n
        ? "한과 초를 번갈아 직접 두세요."
        : document.body.hasAttribute("data-viewer")
          ? ""
          : (firstHan ? "빨간" : "초록") +
            " 말을 누른 뒤 표시된 곳을 누르거나, 말을 끌어서 놓으세요.";
  }
  if (!free && !mate && sel === null) {
    if (ck) $("help").textContent = "장군을 막아야 합니다. 지금은 쉴 수 없습니다.";
    else if (states[n].pass) $("help").textContent =
      (r ? "초가" : "한이") + " 한 수 쉬었습니다. " + (r ? "한" : "초") + " 차례입니다.";
  }
  if (free) {
    $("help").textContent =
      sel === null
        ? "원하는 말을 누르거나 끌어서 놓으세요."
        : "표시된 자리로 옮기거나 같은 말을 눌러 취소하세요.";
  }
  if (
    sel !== null &&
    !Array.from({ length: 90 }, (_, i) => legal(a, sel, i)).some(Boolean)
  )
    $("help").textContent = reason(a, sel, null);
  if (pending) {
    $("help").textContent = blocked
      ? (n ? "빅장을 해소할 수 없습니다. 이전 수로 돌아가세요." : "빅장을 해소할 수 없습니다. 초기 배치를 확인하세요.")
      : ck ? "장군을 막고 빅장도 해소하세요."
      : "궁을 옮기거나 두 궁 사이를 막아 빅장을 해소하세요.";
  }
  if (blocked && !ck && !pending) $("help").textContent = "움직일 수 있는 말이 없습니다. ‘한 수 쉬기’를 누르세요.";
}
$("pass").onclick = () => {
  const a = states[n].a;
  if (editing || free || ended || facing(a) || check(a, hanTurn())) return;
  states.splice(n + 1, Infinity, { a, pass: true });
  go(n + 1);
};
$("first").onclick = () => go(0);
$("prev").onclick = () => go(n - 1);
$("next").onclick = () => go(n + 1);
source.onerror = () => {
  $("help").textContent =
    "장기판 파일을 불러오지 못했습니다. 새로고침해 주세요.";
};
source.src = "assets/p.png?v=20261221a";
onkeydown = (e) => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return;
  if (editing || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (e.key === "ArrowLeft") go(n - 1);
  if (e.key === "ArrowRight") go(n + 1);
  if (e.key === "Home") go(0);
};
draw();
