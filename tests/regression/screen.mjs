import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInContext} from 'node:vm';
import {JSDOM} from 'jsdom';
import {origin} from './local.mjs';

const read = path => readFileSync(new URL('../../public/'+path,import.meta.url),'utf8');
export async function screen(t,db,suffix,page='play') {
  const dom = new JSDOM(read(page+'.html'),{url:origin+'/'+page+suffix,runScripts:'outside-only'});
  const w = dom.window;
  t.after(()=>w.close());
  w.fetch = path => db.request(path);
  w.HTMLMediaElement.prototype.pause = () => {};
  w.HTMLMediaElement.prototype.play = async () => {};
  const run = (text,filename='probe') => runInContext(text,dom.getInternalVMContext(),{filename});
  function load(script) {
    const name = new URL(script.src).pathname.slice(1);
    assert.match(name,/^[\w-]+\.js$/);
    return run(read(name),name);
  }
  const scripts=[];
  const append = w.document.body.append.bind(w.document.body);
  w.document.body.append = el => {
    if (el.tagName !== 'SCRIPT') return append(el);
    scripts.push(el.src);
    load(el);
    el.onload();
  };
  // boot.js 마지막 식의 Promise를 기다린다. 외부 자원과 실제 네트워크는 사용하지 않는다.
  for(const script of [...w.document.scripts]) await load(script);
  const get = id => w.document.getElementById(id);
  return {run,get,w,scripts,ready() {
    assert.equal(get('stage').hidden,false,get('loading')?.textContent);
    assert.ok(get('board'));
  }};
}
