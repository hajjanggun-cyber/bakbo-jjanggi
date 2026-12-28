// Shared by the classic OBS page, preview modules and MP4 worker.
globalThis.BakboShort = (() => {
  const board = Object.freeze([70, 478, 790, 874]);
  const [left, top, width, height] = board;
  const center = left + width / 2;
  const bottom = top + height;
  return Object.freeze({board, center, bottom, shift: top - 348, badge: bottom + 64, caption: bottom + 150,
    clock: bottom + 110, separator: bottom + 107, channel: bottom + 156});
})();
