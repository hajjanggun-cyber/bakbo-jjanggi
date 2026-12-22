import "./public/position.js";

// D1 stores the legacy two-letter header and a separate bikjang column.
// Let the shared decoder distinguish an optional bit from the first square.
export function parseCode(code) {
  if (
    typeof code !== "string" ||
    code.length > 99 ||
    !/^[HC]{2}[0-9A-Za-z]+$/.test(code)
  )
    return null;
  const { decodeBoard, validation } = globalThis.BakboPosition;
  let position;
  try {
    position = decodeBoard(code);
  } catch {
    return null;
  }
  if (validation(position.a)) return null;
  const { bikjang } = position;
  return {
    code: bikjang === undefined ? code : code.slice(0, 2) + code.slice(3),
    bikjang,
  };
}

export function validCode(code) {
  return parseCode(code) !== null;
}
