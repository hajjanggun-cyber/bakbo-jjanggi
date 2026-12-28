import './short-layout.js?v=shortSafe1';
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
  let data, layout, background, board, busy = false;
  const folderSupported=typeof window.showDirectoryPicker==='function';
  let zipFolder=null;
  const image = async src => {
    const img = new Image();
    img.src = src;
    await img.decode();
    return img;
  };
  function measure(text, size) {
    ctx.font = "700 " + size + "px Cover, sans-serif";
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
    const split = cuts[preset.selectedIndex];
    const text = split ? preset.value : custom.value.trim().normalize("NFC");
    const lines = split ? [split, text.slice(split.length).trim()] : text.split("\n");
    // C안: 굵은 고딕 두 줄, 흰 첫 줄과 더 큰 금색 둘째 줄.
    if (data.vertical) {
      const line = (value, cy, limit, color) => {
        if (!value.trim()) return;
        const size = Math.min(limit, Math.floor(limit * width / Math.max(1, measure(value, limit).width)));
        const m = measure(value, size);
        const baseline = cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
        ctx.save();
        ctx.beginPath();
        ctx.rect(70, 334, 790, 208);
        ctx.clip(); // Keep text and shadow clear of the divider and board.
        ctx.lineJoin = "round";
        // Widen and embolden the existing Korean gothic face without a dark outline.
        const stretch = Math.min(1.22, (width - 12) / Math.max(1, m.width));
        ctx.translate(x, baseline);
        ctx.scale(stretch, 1);
        ctx.lineWidth = size * .049;
        ctx.strokeStyle = color;
        ctx.shadowColor = "#071d19bb";
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 4;
        ctx.strokeText(value, 0, 0);
        ctx.shadowColor = "transparent";
        ctx.fillStyle = color;
        ctx.fillText(value, 0, 0);
        ctx.restore();
      };
      if (split) {
        const question = split === "이 수가";
        line(lines[0], 376, question ? 68 : 57, "#ffffff");
        line(lines[1], 464, question ? 80 : maximum - 6, "#ffdf13");
      } else {
        const slot = height / lines.length;
        lines.forEach((value, i) => line(value, y + (i - (lines.length - 1) / 2) * slot,
          Math.min(maximum, slot * .94), i === lines.length - 1 ? "#ffdf37" : white));
      }
      return;
    }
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
    ctx.drawImage(board, x, y, w, layout.board[3] ?? Math.round(w * board.height / board.width));
    label(data.title, ...layout.number, gold);
    side(...layout.side);
    stars(...layout.rating);
    headline();
    const empty = preset.selectedIndex === cuts.length && !custom.value.trim();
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
    canvas.width = layout.width;
    canvas.height = layout.height;
    el("format").textContent = data.vertical ? "숏폼 썸네일" : "롱폼 썸네일";
    el("info").textContent = data.title + " · " + data.level + "　" + layout.width + " × " + layout.height;
    [background, board] = await Promise.all([
      image("/assets/mountains.webp"), image(data.board),
      document.fonts.load("700 56px Cover", "한글漢楚").then(fonts => {
        if (!fonts.length) throw Error();
      }),
    ]);
    if(folderSupported)zipFolder=await recallZipFolder();
    canvas.hidden = false;
    render();
    custom.disabled = preset.disabled = el("reset").disabled = false;
    preset.onchange = () => {
      if (preset.selectedIndex === cuts.length) custom.focus();
      render();
    };
    custom.oninput = () => {
      preset.selectedIndex = cuts.length;
      render();
    };
    el("reset").onclick = () => {
      preset.selectedIndex = 0;
      custom.value = "";
      render();
    };
    for (const ext of ["jpg", "png"]) el(ext).onclick = () => download(ext);
  }
  init().catch(() => message("이미지나 글꼴을 불러오지 못했습니다. 매니저에서 다시 열어 주세요."));
})();
