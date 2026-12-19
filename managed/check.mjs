import { JSDOM } from "jsdom";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { readFileSync as read } from "node:fs";
import worker from "../worker.mjs";
const data = read("public/puzzles.js","utf8");
// 객체 생성으로 같은 키가 사라지기 전에 원본의 문제 번호와 위치를 검사합니다.
const stack = [];
for (const token of data.match(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|["'][^"']*["'](?=\s*:)|\d+(?=\s*:)|[{}]/g) || []) {
  if (token.startsWith("/")) continue;
  if (token === "{") stack.push(new Set());
  else if (token === "}") stack.pop();
  else {
    const key = token.replace(/["']/g,"");
    const keys = stack[stack.length - 1];
    assert(!keys.has(key), (stack.length === 1 ? "문제 번호" : "칸 번호") + " 중복 " + key);
    keys.add(key);
  }
}
const sql = new DatabaseSync(":memory:");
const key = "한글암호!aA1";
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
      Authorization: "BakboKey " + encodeURIComponent(key),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
assert.equal((await call("/api/manage")).status, 401);
for (const candidate of ["abcdefgh", "ABCDEFGH", "12345678", "!@#$%^&*", "한글비밀번호가나"]) {
  env.ADMIN_KEY = candidate;
  const response = await call("/api/manage", {headers: {Authorization: "BakboKey " + encodeURIComponent(candidate)}});
  assert.equal(response.status, 200, candidate);
}
env.ADMIN_KEY = "1234567";
assert.equal((await call("/api/manage", {headers: {Authorization: "BakboKey 1234567"}})).status, 401);
env.ADMIN_KEY = key;
assert.equal((await call("/api/manage", {headers: {Authorization: "BakboKey " + encodeURIComponent(key.toLowerCase())}})).status, 401);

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
  w.Object.hasOwn = undefined;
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
  for (const f of ["controls.js","puzzles.js", "position.js", "setup.js", "boot.js"]) load(f);
  await wait();
  return w;
}
const initial = await screen("index");
assert.equal(initial.eval("activeId"), "001");
assert.equal(initial.eval("Object.keys(draft).length"), 9);
assert.equal((await screen("index?id=002")).eval("Object.keys(draft).length"), 13);
assert.equal((await screen("index?id=xyz#free")).eval("free && $('notice').hidden && $('pass').hidden"), true);
assert.equal((await screen("index?id=999")).eval("activeId==='001' && !$('notice').hidden"), true);
for (const a of [{13:"k"}, {13:"k",85:"g",90:"p"}, {13:"k",85:"g",0:"K"},
                 {13:"k",85:"g",86:"g"}, {13:"k",42:"g"}]) assert.ok(initial.validation(a));
initial.eval('["pass","prev","next","pass","first","pass"].forEach(id=>$(id).click())');
assert.ok(initial.eval('n===1 && states.length===2 && !hanTurn() && states[0].a===states[1].a'));
initial.eval('$("first").click(); play(20); play(22); $("pass").click()');
assert.ok(initial.eval('n===1 && $("pass").disabled && check(states[n].a,false)'));
initial.eval('states=[{a:{13:"k",84:"g",72:"R",40:"R"}}];go(0)');
assert.ok(initial.eval('!ended && !hasMove(states[0].a,true) && !$("pass").disabled'));
initial.eval('states[0].a[65]="m";draw()');
assert.ok(initial.eval('ended && $("pass").disabled'));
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
const viewer = (await import("../public-worker.mjs")).default;
const view = path => viewer.fetch(new Request(origin+path),env);
assert.equal((await view("/api/manage")).status,404);
assert.equal((await view("/api/position/3")).status,200);
assert.equal((await view("/admin")).status,302);
const cho = await screen("index?id=004");
cho.eval('$("pass").click()');
assert.ok(cho.eval('n===1 && hanTurn()'));
console.log("PASS");
