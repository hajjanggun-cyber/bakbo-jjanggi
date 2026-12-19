import { JSDOM } from "jsdom";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { readFileSync as read } from "node:fs";
import worker from "../worker.mjs";
const sql = new DatabaseSync(":memory:");
const key = crypto.randomUUID();
const env = {
  ADMIN_KEY: key,
  DB: {
    prepare(q) {
      const s = sql.prepare(q);
      return {
        run: () => s.run(),
        bind: (...args) => ({
          first: () => s.get(...args),
          all: () => ({ results: s.all(...args) }),
        }),
      };
    },
  },
};
const origin = "https://test.invalid";
const call = (path, opt = {}) =>
  worker.fetch(
    new Request(origin + path, {
      ...opt,
      headers: { Origin: origin, ...opt.headers },
    }),
    env,
  );
const post = (data) =>
  call("/api/manage", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
assert.equal((await call("/api/manage")).status, 401);
const wait = () => new Promise((r) => setTimeout(r, 30));
async function screen(page) {
  const w = new JSDOM(read("public/" + page.split("?")[0] + ".html", "utf8"), {
    url: origin + "/" + page,
    runScripts: "dangerously",
  }).window;
  w.HTMLMediaElement.prototype.pause = () => {};
  w.HTMLMediaElement.prototype.play = () => Promise.resolve();
  w.fetch = call;
  w.confirm = () => true;
  w.URL.revokeObjectURL = () => {};
  const load = (file) => {
    const el = w.document.createElement("script");
    el.textContent = read("public/" + file, "utf8");
    w.document.head.append(el);
  };
  w.document.body.append = (s) => {
    load(s.getAttribute("src"));
    s.onload();
  };
  for (const f of ["puzzles.js", "position.js", "setup.js", "boot.js"]) load(f);
  await wait();
  return w;
}
const w = await screen("admin");
const $ = (i) => w.document.getElementById(i),
  click = (i) => $(i).click();
$("keyField").value = key;
$("loginPane").requestSubmit();
await wait();
assert.ok(!w.document.querySelector("main").hidden, $("errorMsg").textContent);
assert.equal($("board").children.length, 91);
click("ex1");
const cell = (i) => $("board").children[i + 1].click();
cell(32);
cell(31);
assert.equal(w.eval("draft")[31], "p");
click("undo");
assert.equal(w.eval("draft")[32], "p");
click("try");
cell(32);
cell(31);
assert.equal(w.eval("n"), 1);
click("save");
await wait();
assert.equal(
  $("outLink").value,
  origin + "/play?id=003",
  $("result").textContent,
);
const game = await screen("play?id=003");
assert.equal(game.eval("draft")[32], "p");
assert.equal(game.eval("n"), 0);
assert.equal(
  (
    await post({
      id: 1,
      revision: 1,
      code: w.encodeBoard(w.eval("draft"), true, true),
    })
  ).status,
  400,
);
assert.equal((await post({ id: null, code: "HH00g00k" })).status, 400);
click("archive");
await wait();
assert.equal((await call("/api/position/3")).status, 404);
click("archive");
await wait();
assert.equal((await call("/api/position/3")).status, 200);
assert.equal(
  (
    await post({
      id: 3,
      revision: 1,
      code: w.encodeBoard(w.eval("draft"), true, true),
    })
  ).status,
  409,
);
click("create");
$("inCode").value = "CC13k32p49h67s85g";
click("apply");
click("save");
await wait();
assert.ok($("outLink").value.endsWith("004"));
$("numberField").value = "003";
$("search").requestSubmit();
await wait();
$("rows").firstChild.click();
cell(32);
cell(31);
click("save");
await wait();
assert.equal((await screen("play?id=003")).eval("draft")[31], "p");
assert.equal(w.eval("puzzles")["001"][32], "p");
assert.equal((await screen("play?id=004")).eval("firstHan"), false);
console.log("PASS");
