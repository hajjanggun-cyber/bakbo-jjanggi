// Shared by the classic OBS page, preview modules and MP4 worker.
globalThis.BakboShort = (() => {
  const board = Object.freeze([70, 478, 790, 874]);
  const [left, top, width, height] = board;
  const center = left + width / 2;
  const bottom = top + height;
  return Object.freeze({board, center, bottom, shift: top - 348, badge: bottom + 64, caption: bottom + 150,
    clock: bottom + 110, separator: bottom + 107, channel: bottom + 156});
})();

// Scale at the origin once so placement cannot affect interpolation rounding.
// Keep self-contained for the standalone OBS export.
globalThis.BakboScaleShortBoard = function(source, regions = [], target = globalThis.BakboShort.board) {
  const [, , width, height] = target;
  const scaled = document.createElement('canvas');
  scaled.width = width;
  scaled.height = height;
  const ctx = scaled.getContext('2d', {willReadFrequently:true});
  // Decode PNG input onto the same canvas path as the live board.
  if (regions.length && source.tagName === "IMG") {
    const raw = document.createElement("canvas");
    raw.width = source.naturalWidth;
    raw.height = source.naturalHeight;
    raw.getContext("2d").drawImage(source, 0, 0);
    source = raw;
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);
  if (!regions.length) return scaled;

  // A single readback per position. Sharpen luminance only, fading out
  // before the octagonal rim. Neighbours always come from the original.
  const frame = ctx.getImageData(0, 0, width, height);
  const pixels = frame.data;
  const sx = width / source.width, sy = height / source.height;
  for (const [x, y, size] of regions) {
    const cx = x * sx, cy = y * sy, r = size * Math.min(sx, sy) * 0.46;
    const left = Math.max(1, Math.floor(cx-r)), top = Math.max(1, Math.floor(cy-r));
    const right = Math.min(width-1, Math.ceil(cx+r)), bottom = Math.min(height-1, Math.ceil(cy+r));
    const stride = right-left+2;
    const light = new Uint8Array(stride*(bottom-top+2));
    for (let j=top-1, k=0; j<=bottom; j++) {
      for (let i=left-1; i<=right; i++) {
        const p = (j*width+i)*4;
        light[k++] = (54*pixels[p]+183*pixels[p+1]+19*pixels[p+2]) >> 8;
      }
    }
    for (let j=top; j<bottom; j++) {
      for (let i=left; i<right; i++) {
        const d2 = ((i+0.5-cx)**2+(j+0.5-cy)**2)/(r*r);
        if (d2 >= 1) continue;
        const k = (j-top+1)*stride+i-left+1;
        const detail = light[k] - (light[k-1]+light[k+1]+light[k-stride]+light[k+stride])/4;
        const delta = Math.round(Math.max(-10, Math.min(10, detail*0.22))*Math.min(1,(1-d2)*4));
        const p = (j*width+i)*4;
        for (let c=0; c<3; c++) pixels[p+c] += delta;
      }
    }
  }
  ctx.putImageData(frame, 0, 0);
  return scaled;
};
