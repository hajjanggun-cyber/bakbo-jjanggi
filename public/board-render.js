// Keep this factory self-contained: OBS exports embed its source.
function BakboBoard(source) {
  const step = 135,
    margin = 97,
    W = 2 * margin + 8 * step,
    H = 2 * margin + 9 * step;
  const gridPoint = (_, i) => margin + i * step;
  const xs = Array.from({ length: 9 }, gridPoint),
    ys = Array.from({ length: 10 }, gridPoint);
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
  function oct(ctx, x, y, w) {
    ctx.beginPath();
    for (let j = 0; j < 8; j++) {
      let t = ((j + 0.5) * Math.PI) / 4;
      ctx.lineTo(x + w * 0.54 * Math.cos(t), y + w * 0.54 * Math.sin(t));
    }
    ctx.closePath();
  }

  // One sprite and one clipping path for board pieces and the first-move hint.
  function drawPiece(context, code, x, y, size = pieces[code][2]) {
    const [u, v, w] = pieces[code];
    context.save();
    context.shadowColor='transparent';
    oct(context,x,y,size);
    context.clip();
    context.drawImage(source,u-w/2,v-w/2,w,w,x-size/2,y-size/2,size,size);
    context.restore();
  }
  function paint(a, canvas, selected = null, selectedRed = false) {
    if (!source.naturalWidth) return;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(source, 0, 0, W, 46, 0, 0, W, 46);
    ctx.drawImage(source, 0, 46, W, 1101, 0, 46, W, H - 92);
    ctx.drawImage(source, 0, 1147, W, 46, 0, H - 46, W, 46);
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
    for (const [key, code] of Object.entries(a)) {
      const x = xs[key % 9], y = ys[Math.floor(key / 9)];
      drawPiece(ctx, code, x, y);
      if (+key === selected) {
        ctx.save();
        oct(ctx, x, y, pieces[code][2] + 9);
        ctx.lineWidth = 7;
        ctx.strokeStyle = selectedRed ? "#ff4630" : "#adff42";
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
    return ctx;
  }
  function pieceRegions(a) {
    return Object.entries(a).map(([key, code]) =>
      [xs[key % 9], ys[Math.floor(key / 9)], pieces[code][2]]);
  }
  return {step, margin, W, H, xs, ys, pieces, drawPiece, paint, pieceRegions};
}
