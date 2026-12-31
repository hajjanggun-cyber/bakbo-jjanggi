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
globalThis.BakboScaleShortBoard = function(source) {
  const [, , width, height] = globalThis.BakboShort.board;
  const scaled = document.createElement('canvas');
  scaled.width = width;
  scaled.height = height;
  const ctx = scaled.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);
  return scaled;
};
