import './short-layout.js?v=boardScale1';
import {recallZipFolder,rememberZipFolder,chooseZipFolder,problemFolder,savedFolderPath,showSavedStatus,showPlainStatus,saveFileToFolder,thumbnailFilename} from './zip-folder.js?v=11';
"use strict";
(() => {
  const el = id => document.getElementById(id);
  const canvas = el("cover"), ctx = canvas.getContext("2d");
  const preset = el("preset"), custom = el("custom");
  const message = text => showPlainStatus(el("status"),text);
  const gold = "#ffdf65", white = "#fffbeb";
  const layouts = {
    long: {
      width: 1280, height: 720, board: [30, 30, 596],
      number: [821, 104, 52, 215], side: [1022, 104, 75],
      rating: [766, 613, 60, 52], headline: [952, 367, 523, 295, 124],
    },
    short: {
      // C안: 썸네일만 두 줄 제목 공간을 확보한다. 판 크기와 SNS 우측 여백은 유지.
      width: 1080, height: 1920, board: [70, 548, 790, 874],
      number: [398, 199, 55, 245], side: [584, 199, 76],
      rating: [292, 276, 48, 42], headline: [globalThis.BakboShort.center, 431, 775, 188, 97],
    },
  };
  const cuts = ["당신의", "첫 수,", "외통이", "숨겨진", "이 수가", "어떤 말을", "외통까지"];
  const defaultHook = "당신의 첫 수는?";
  const shortHooks = [
    ["고수라면", "풀어봐!"],
    ["고수만", "보이는 수"],
    ["초보는", "못 찾음"],
    ["1단 이상만", "클릭"],
    ["당신은", "몇 급?"],
    ["이 정도는", "기본?"],
    ["진짜", "고수 감별기"],
    ["장기 실력", "테스트!"],
    ["장기 좀", "두십니까?"],
    ["고수도", "고민하는 수"],
    ["정답 맞히면", "인정"],
    ["장기 내공을", "보여줘"],
    ["당신도", "장기 고수?"],
    ["3초 안에", "가능?"],
    ["5초 안에", "풀어봐!"],
    ["지금 안 두면", "끝"],
    ["단 한 수의", "기적"],
    ["마지막", "한 수!"],
    ["멈추고", "풀어보세요"],
    ["과연", "풀 수 있나?"],
    ["이 수", "보이십니까?"],
    ["기막힌", "한 수!"],
    ["숨겨진", "묘수는?"],
    ["당신의", "첫 수는?"],
    ["막힌 듯", "보이지만?"],
    ["이게", "가능하다고?"],
    ["신의", "한 수는?"],
    ["절묘한", "승부수!"],
    ["어디에", "두시나요?"],
    ["놓치기", "쉬운 수"],
    ["그 수 두면", "망함"],
    ["보이는 건", "함정!"],
    ["욕심내면", "끝장"],
    ["대박", "반전 묘수"],
    ["설마", "이 수를?"],
    ["상식을 깨는", "첫수"],
    ["절대", "속지 마세요"],
    ["첫 수가", "전부다"],
    ["장군이", "정답일까?"],
    ["다 진 판,", "역전?"],
    ["기적의", "대역전극"],
    ["살 길은", "단 하나"],
    ["이걸 어떻게", "이겨?"],
    ["이 판을", "뒤집어라!"],
    ["승부를 가를", "묘수!"],
    ["승리의", "첫 수는?"],
    ["외통이", "보이시나요?"],
    ["기막힌", "외통수!"],
    ["외통까지", "몇 수?"],
    ["과연", "외통일까요?"],
    ["외통의 길을", "찾아!"],
    ["벼랑 끝", "외통수"],
    ["1초 뒤", "외통!"],
    ["소름 돋는", "외통수"],
    ["첫 수,", "어디에?"],
    ["이 수가", "보이시나요?"],
    ["어떤 말을", "둘까요?"],
  ];
  const accents = new Map(shortHooks.map(([lead, end]) => [lead + " " + end, lead]));
  const customIndex = () => data.vertical ? 0 : cuts.length;

  function shortHeadline() {
    const [x, y, width, , maximum] = layout.headline;
    const text = (preset.selectedIndex ? preset.value : custom.value)
      .normalize("NFC").trim().replace(/\s+/g, " ");
    if (!text) return;
    const lead = accents.get(text) ?? text.split(" ").slice(0, -1).join(" ");
    const end = text.slice(lead.length).trim();
    const metrics = measure(text, maximum, "ShortHeadline");
    const gap = lead ? maximum * .29 : 0;
    const left = measure(lead, maximum, "ShortHeadline").width;
    const right = measure(end, maximum, "ShortHeadline").width;
    const total = left + gap + right;
    const scale = Math.min(1, width / Math.max(1, total));
    const baseline = (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.shadowColor = "#071d19bb";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = "#ffffff";
    if (lead) ctx.fillText(lead, -(right + gap) / 2, baseline);
    ctx.fillStyle = "#ffdf23";
    ctx.fillText(end, (left + gap) / 2, baseline);
    ctx.restore();
  }
  let data, layout, background, board, scaledBoard, busy = false;
  const folderSupported=typeof window.showDirectoryPicker==='function';
  let zipFolder=null;
  const image = async src => {
    const img = new Image();
    img.src = src;
    await img.decode();
    return img;
  };
  function measure(text, size, family = "Cover") {
    ctx.font = "700 " + size + "px " + family + ", sans-serif";
    return ctx.measureText(text);
  }
  function label(text, x, y, size, maxWidth, color = white) {
    const m = measure(text, size);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2, maxWidth);
  }
  function side(x, y, size) {
    ctx.fillStyle = data.firstHan ? "#b52716" : "#10533e";
    ctx.beginPath();
    for (let j = 0; j < 8; j++) {
      const angle = (j + .5) * Math.PI / 4;
      ctx.lineTo(x + size * .54 * Math.cos(angle), y + size * .54 * Math.sin(angle));
    }
    ctx.closePath();
    ctx.fill();
    label(data.firstHan ? "漢" : "楚", x, y, size * .68, size * .73);
    label("선수", x + size * 1.32, y, size * .65, size * 1.24);
  }
  function stars(x, y, step, size) {
    ctx.lineJoin = "round";
    ctx.lineWidth = 3.5;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      for (let j = 0; j < 10; j++) {
        const angle = j * Math.PI / 5, r = step * (j % 2 ? .21 : .46);
        ctx.lineTo(x + i * step + Math.sin(angle) * r, y - Math.cos(angle) * r);
      }
      ctx.closePath();
      ctx.strokeStyle = i < data.rating ? gold : white;
      if (i < data.rating) {
        ctx.fillStyle = gold;
        ctx.fill();
      }
      ctx.stroke();
    }
    const w = Math.min(measure(data.level, size).width, 155);
    label(data.level, x + 4.9 * step + w / 2, y, size, w);
  }
  function headline() {
    const [x, y, width, height, maximum] = layout.headline;
    if (data.vertical) return shortHeadline();
    const split = cuts[preset.selectedIndex];
    const text = split ? preset.value : custom.value.trim().normalize("NFC");
    const lines = split ? [split, text.slice(split.length).trim()] : text.split("\n");
    const slot = height / lines.length;
    lines.forEach((line, i) => {
      if (!line.trim()) return;
      const size = Math.min(slot * .93, maximum * (i ? 1.12 : 1), maximum * width / measure(line, maximum).width);
      label(line, x, y + (i - (lines.length - 1) / 2) * slot, size, width, i === lines.length - 1 ? gold : white);
    });
  }
  function shortChannel() {
    const w = Math.round(layout.board[2] * .72), x = globalThis.BakboShort.center - w/2, y = layout.board[1] + layout.board[3] + 16, h = 100, r = 25;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x + 2*r, y); ctx.lineTo(x + w - 2*r, y);
    ctx.quadraticCurveTo(x + w - r, y, x + w - r, y + r);
    ctx.quadraticCurveTo(x + w, y + r, x + w, y + h/2);
    ctx.quadraticCurveTo(x + w, y + h-r, x+w-r, y+h-r);
    ctx.quadraticCurveTo(x + w - r, y+h, x+w-2*r, y+h);
    ctx.lineTo(x + 2*r, y+h);
    ctx.quadraticCurveTo(x+r, y+h, x+r, y+h-r);
    ctx.quadraticCurveTo(x, y+h-r, x, y+h/2);
    ctx.quadraticCurveTo(x, y+r, x+r, y+r);
    ctx.quadraticCurveTo(x+r, y, x+2*r, y);
    ctx.closePath();
    ctx.fillStyle = "#0a3528";
    ctx.strokeStyle = "#ffdf65";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    ctx.shadowColor = "#081b17bb";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;
    ctx.fill(); ctx.stroke();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "#ffdf65";
    for (const cx of [x+24,x+w-24]) {
      ctx.beginPath(); ctx.arc(cx,y+h/2,5,0,Math.PI*2); ctx.fill();
    }
    label("박보장기 놀이터", globalThis.BakboShort.center, y+h/2, 58, w-86, "#ffedac");
    ctx.restore();
  }
  function render() {
    const { width, height, board: [x, y, w] } = layout;
    ctx.textAlign = "center";
    ctx.imageSmoothingQuality = "high";
    ctx.save();
    if (data.vertical) ctx.translate(0, 113);
    ctx.drawImage(background, 0, 0, background.width * height / background.height, height);
    if (data.vertical) {
      const tint = ctx.createLinearGradient(0, 0, 0, height);
      tint.addColorStop(0, "#03242211");
      tint.addColorStop(1, "#012e28aa");
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, width, height);
      // Reframe the original moon in the left margin. Fade the sky into the
      // original mountains below the title, keeping the plaque and board intact.
      const sky = ctx.createLinearGradient(0, 0, 0, 660);
      sky.addColorStop(0, "#03241f");
      sky.addColorStop(.65, "#03241f");
      sky.addColorStop(1, "#03241f00");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, 660);
      ctx.save();
      ctx.drawImage(background, 0, 0, 600, 420, -48, 0, 600, 420);
      const shade = ctx.createLinearGradient(125, 0, 212, 0);
      shade.addColorStop(0, "#03241f00");
      shade.addColorStop(1, "#03241f");
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, 553, 420);
      const fade = ctx.createLinearGradient(0, 205, 0, 420);
      fade.addColorStop(0, "#03241f00");
      fade.addColorStop(.68, "#03241f");
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, 553, 420);
      ctx.restore();
      ctx.restore();
      // Extend the sky without repeating the moon or cloud ornaments.
      ctx.fillStyle = "#03241f";
      ctx.fillRect(0,0,width,113);
      const mist = ctx.createLinearGradient(0,0,0,126);
      mist.addColorStop(0,"#03241f");
      mist.addColorStop(.6,"#09332cf0");
      mist.addColorStop(1,"#03241f00");
      ctx.fillStyle = mist;
      ctx.fillRect(0,0,width,126);
      ctx.fillStyle = "#ffdf65";
      ctx.fillRect(150, 319, 630, 3);
      shortChannel();
    } else {
      ctx.restore();
      ctx.fillStyle = "#01272280";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#ebd898";
      ctx.fillRect(710, 170, 484, 2);
    }
    if (data.vertical) {
      scaledBoard ??= globalThis.BakboScaleShortBoard(board);
      ctx.drawImage(scaledBoard, x, y);
    } else {
      ctx.drawImage(board, x, y, w, Math.round(w * board.height / board.width));
    }
    label(data.title, ...layout.number, gold);
    side(...layout.side);
    stars(...layout.rating);
    headline();
    const empty = preset.selectedIndex === customIndex() && !custom.value.trim();
    el("jpg").disabled = el("png").disabled = empty || busy;
    message(empty ? "문구를 입력해 주세요." : "문구는 이 창에만 적용됩니다.");
  }
  function encode(type, quality) {
    return new Promise((resolve, reject) =>
      canvas.toBlob(blob => blob ? resolve(blob) : reject(Error()), type, quality));
  }
  async function download(ext) {
    if (busy) return;
    busy = true;
    for (const item of [custom, preset, el("reset"), el("jpg"), el("png")]) item.disabled = true;
    message("이미지 저장 중…");
    let result, savedPath, saving=false;
    try {
      let destination;
      if(folderSupported){
        message("저장 폴더 확인 중 · 바탕화면의 11 박보장기 OBS 폴더를 선택해 주세요.");
        zipFolder=await chooseZipFolder(await recallZipFolder()||zipFolder);
        saving=true;
        destination=await problemFolder(zipFolder,data.title,data.vertical);
        saving=false;
        message("이미지 저장 중…");
      }
      let blob;
      if (ext === "png") blob = await encode("image/png");
      else {
        for (const quality of [.96, .92, .88, .83, .76, .68]) {
          blob = await encode("image/jpeg", quality);
          if (blob.size < 2000000) break;
        }
      }
      const link = document.createElement("a");
      link.download = thumbnailFilename(data,ext);
      if(folderSupported){
        saving=true;
        const filename=await saveFileToFolder(destination,link.download,blob);
        if(filename===null){result="덮어쓰기를 취소했습니다.";return}
        savedPath=savedFolderPath(zipFolder,data.title,data.vertical,filename);
      }else{
        link.href = URL.createObjectURL(blob);
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      }
    } catch(e) {
      if(folderSupported&&saving){
        zipFolder=null;await rememberZipFolder(null);
        result="폴더 저장 실패 · 다운로드 버튼을 다시 눌러 저장 폴더를 선택해 주세요.";
      }else if(folderSupported&&e.name==="AbortError"){
        result="폴더 선택이 취소되었습니다. 다시 눌러 선택해 주세요.";
      }else if(folderSupported&&["NotAllowedError","SecurityError","NotFoundError"].includes(e.name)){
        zipFolder=null;await rememberZipFolder(null);
        result="폴더 접근 실패 · 다운로드 버튼을 다시 눌러 폴더를 선택해 주세요.";
      }else result="이미지를 저장하지 못했습니다. 다시 시도해 주세요.";
    } finally {
      busy = false;
      custom.disabled = preset.disabled = el("reset").disabled = false;
      render();
      if (savedPath) showSavedStatus(el("status"),savedPath);
      else if (result) message(result);
    }
  }
  el("close").onclick = () => window.close();
  async function init() {
    data = JSON.parse(sessionStorage.getItem("bakbo:cover"));
    if (!data || !Number.isInteger(data.rating) || data.rating < 1 || data.rating > 5 ||
        !data.board.startsWith("data:image/png;base64,")) {
      return message("매니저에서 문제와 난이도를 선택한 뒤 썸네일을 열어 주세요.");
    }
    layout = data.vertical ? layouts.short : layouts.long;
    if (data.vertical) {
      preset.replaceChildren(preset.lastElementChild);
      for (const phrase of accents.keys()) {
        const option = document.createElement("option");
        option.textContent = phrase;
        preset.append(option);
      }
      preset.selectedIndex = 0;
      custom.value = defaultHook;
      custom.rows = 1;
      custom.placeholder = "한 줄 문구를 입력하세요.";
    }
    canvas.width = layout.width;
    canvas.height = layout.height;
    el("format").textContent = data.vertical ? "숏폼 썸네일" : "롱폼 썸네일";
    el("info").textContent = data.title + " · " + data.level + "　" + layout.width + " × " + layout.height;
    [background, board] = await Promise.all([
      image("/assets/mountains.webp"), image(data.board),
      document.fonts.load("700 56px Cover", "한글漢楚").then(fonts => {
        if (!fonts.length) throw Error();
      }),
      ...(data.vertical ? [
        document.fonts.load("700 56px ShortHeadline", "외통이 보이시나요?").then(fonts => {
          if (!fonts.length) throw Error();
        }),
      ] : []),
    ]);
    if(folderSupported)zipFolder=await recallZipFolder();
    canvas.hidden = false;
    render();
    custom.disabled = preset.disabled = el("reset").disabled = false;
    preset.onchange = () => {
      if (preset.selectedIndex === customIndex()) custom.focus();
      render();
    };
    custom.oninput = () => {
      preset.selectedIndex = customIndex();
      render();
    };
    el("reset").onclick = () => {
      preset.selectedIndex = 0;
      custom.value = data.vertical ? defaultHook : "";
      render();
    };
    for (const ext of ["jpg", "png"]) el(ext).onclick = () => download(ext);
  }
  init().catch(() => message("이미지나 글꼴을 불러오지 못했습니다. 매니저에서 다시 열어 주세요."));
})();
