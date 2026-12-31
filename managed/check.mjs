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
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first: () => s.get(...args),
        all: () => ({ results: s.all(...args) }),
        run: () => s.run(...args),
      };
    },
    batch: (queries) => queries.map(q => q.all()),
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
  call("/api/manage?series=2026", {
    method: "POST",
    headers: {
      Authorization: "BakboKey " + encodeURIComponent(key),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
assert.equal((await call("/api/manage?series=2026")).status, 401);
for (const candidate of ["abcdefgh", "ABCDEFGH", "12345678", "!@#$%^&*", "한글비밀번호가나"]) {
  env.ADMIN_KEY = candidate;
  const response = await call("/api/manage?series=2026", {headers: {Authorization: "BakboKey " + encodeURIComponent(candidate)}});
  assert.equal(response.status, 200, candidate);
}
env.ADMIN_KEY = "1234567";
assert.equal((await call("/api/manage?series=2026", {headers: {Authorization: "BakboKey 1234567"}})).status, 401);
env.ADMIN_KEY = key;
assert.equal((await call("/api/manage?series=2026", {headers: {Authorization: "BakboKey " + encodeURIComponent(key.toLowerCase())}})).status, 401);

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
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  w.Object.hasOwn = undefined;
  w.URL.revokeObjectURL = () => {};
  const load = (file) => {
    const el = w.document.createElement("script");
    el.textContent = read("public/" + file, "utf8");
    w.document.head.append(el);
  };
  w.document.body.append = (s) => {
    load(s.getAttribute("src").split("?")[0]);
    s.onload();
  };
  for (const f of ["controls.js","puzzles.js", "position.js", "board-render.js", "setup.js", "boot.js"]) load(f);
  await wait();
  return w;
}
assert.equal((await call("/api/manage", {headers: {Authorization:"BakboKey " + encodeURIComponent(key)}})).status,409);
const han = "HH03k04a14R17C21p24h68s75s77s78C85g";
const cho = "CC03g04A14r17c21s24m68p75p77p78c85k";
for (const [i,code] of [han,cho].entries())
  assert.equal((await post({id:null,expectedId:i+1,code})).status,201);
assert.equal((await post({id:null,expectedId:2,code:cho})).status,409);
const initial = await screen("index");
assert.equal(initial.eval("activeId"), "001");
assert.equal(initial.eval("Object.keys(draft).length"), 11);
assert.equal((await screen("index?id=002")).eval("firstHan"),false);
assert.equal((await screen("index?id=xyz#free")).eval("free && $('notice').hidden && $('pass').hidden"), true);
assert.match((await screen("index?id=999")).document.querySelector("#loading").textContent,/공개/);
const legacy = await screen("play?p=CC0"+cho.slice(2));
assert.ok(legacy.eval("!firstHan && !bikjangEnabled && activeId===''"));
assert.equal((await screen("play?id=001&p="+cho)).eval("firstHan"), true);
for (const a of [{13:"k"}, {13:"k",85:"g",90:"p"}, {13:"k",85:"g",0:"K"},
                 {13:"k",85:"g",86:"g"}, {13:"k",42:"g"}]) assert.ok(initial.validation(a));
initial.eval('["pass","prev","next","pass","first","pass"].forEach(id=>$(id).click())');
assert.ok(initial.eval('n===1 && states.length===2 && !hanTurn() && states[0].a===states[1].a'));
const tc = await screen("play?id=002");
tc.eval('play(78); play(6); $("pass").click()');
assert.ok(tc.eval('n===1 && $("pass").disabled && check(states[n].a,true)'));
initial.eval('states=[{a:{13:"k",84:"g",72:"R",40:"R"}}];go(0)');
assert.ok(initial.eval('!ended && !hasMove(states[0].a,true) && !$("pass").disabled'));
initial.eval('states[0].a[65]="m";draw()');
assert.ok(initial.eval('ended && $("pass").disabled'));
const w = await screen("admin");
const $ = (i) => w.document.getElementById(i),
  click = (i) => $(i).click();
$("keyField").value = key;
$("loginPane").requestSubmit();
// Wait for the actual login result, not a fixed 30 ms after submitting.
const main = w.document.querySelector("main");
const loginDeadline = Date.now() + 5000;
while (main.hidden && !$("errorMsg").textContent) {
  if (Date.now() >= loginDeadline) assert.fail("관리자 로그인 응답 시간 초과 (5초)");
  await new Promise(resolve => setTimeout(resolve, 10));
}
assert.equal($("errorMsg").textContent, "", "관리자 로그인 오류 표시");
assert.ok($("loginPane").hidden && !main.hidden, "로그인 후 관리자 화면이 열려야 합니다.");
assert.equal($("board").children.length, 91);
const input = (value) => {
  $("inCode").value = value;
  $("inCode").dispatchEvent(new w.Event("input"));
};
input("HH0"+han.slice(2));
click("apply");
assert.match($("outFen").value,/빅장:없음$/);
assert.ok($("inCode").value);
click("save");
await wait();
assert.match($("outLink").value,/\/play\?id=\d{3,9}$/);
click("addressMode");
await wait();
assert.match($("outLink").value,/\/play\?key=[a-f0-9]{32}$/);
const link3=new URL($("outLink").value),read3="/api/position/key/"+link3.searchParams.get("key");
const game = await screen("play"+link3.search);
assert.ok(game.eval("!bikjangEnabled && n===0"));
input(cho);
assert.ok(!$("longLink").hasAttribute("href"));
click("save");
assert.match($("result").textContent,/먼저 적용/);
input("HH0"+han.slice(2));
assert.equal((await post({id:1,revision:1,code:han,rating:6})).status,400);
assert.equal((await post({ id: null, code: "HH00g00k" })).status, 400);
click("archive");
await wait();
assert.equal((await call(read3)).status, 404);
click("archive");
await wait();
assert.equal((await call(read3)).status, 200);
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
assert.match($("outLink").value,/\/play\?id=\d{3,9}$/);
click("addressMode");
await wait();
assert.match($("outLink").value,/\/play\?key=[a-f0-9]{32}$/);
const link4=new URL($("outLink").value);assert.notEqual(link4.search,link3.search);
click("openCatalog");
$("numberField").value = "003";
$("search").requestSubmit();
await wait();
$("rows").querySelector("button").click();
input("HH03k04a14R17C21p24h67s75s77s78C85g");
click("apply");
click("save");
await wait();
assert.equal((await screen("play"+link3.search)).eval("draft")[67],"s");
assert.equal((await screen("play?id=001")).eval("draft")[68],"s");
assert.equal((await screen("play"+link4.search)).eval("firstHan"), false);
const viewer = (await import("../public-worker.mjs")).default;
const view = path => viewer.fetch(new Request(origin+path),env);
assert.equal((await view("/api/manage")).status,404);
assert.equal((await view(read3)).status,200);
assert.equal((await view("/admin")).status,302);
const choPage = await screen("index"+link4.search);
choPage.eval('$("pass").click()');
assert.ok(choPage.eval('n===1 && hanTurn()'));
console.log("PASS");
