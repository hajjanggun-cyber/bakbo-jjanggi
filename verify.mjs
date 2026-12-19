import "./public/position.js";
export function validCode(code) {
  if (
    typeof code !== "string" ||
    code.length > 98 ||
    !/^([HC]){2}[0-9A-Za-z]+$/.test(code)
  )
    return false;
  try {
    return !globalThis.BakboPosition.validation(
      globalThis.BakboPosition.decodeBoard(code).a,
    );
  } catch {
    return false;
  }
}
