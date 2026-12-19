const params = new URLSearchParams(location.search);
const studio = document.body.hasAttribute("data-studio");
let editing = studio,
  firstHan = true,
  winHan = true,
  hanTop = false,
  draft = {},
  undo = [],
  tool = "move";
const hanTurn = () => (n % 2 === 0 ? firstHan : !firstHan);
let given = null;
const free = !studio && location.hash === "#free";
const defaultId = "001";
const rawId = params.get("id") || defaultId;
const puzzleId = /^\d{1,9}$/.test(rawId) ? String(Number(rawId)).padStart(3,"0") : "";
let activeId = puzzleId;
const start = {};
[
  "rhEA.AhEr",
  "....g....",
  ".C.....C.",
  "p.p.p.p.p",
  ".........",
  ".........",
  "s.s.s.s.s",
  ".c.....c.",
  "....k....",
  "Rema.aemR",
]
  .join("")
  .split("")
  .forEach((v, i) => {
    if (v !== ".") start[i] = v;
  });
