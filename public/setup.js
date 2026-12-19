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
