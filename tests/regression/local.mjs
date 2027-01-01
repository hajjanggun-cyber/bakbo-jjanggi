import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import worker from '../../worker.mjs';

export const code = 'HH03k04a14R17C21p24h68s75s77s78C85g';
export const origin = 'https://harness.invalid';

export function local(t, observeQuery) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  const DB = {
    prepare(query) {
      const stmt = sql.prepare(query);
      if (observeQuery && /^(SELECT|PRAGMA)/i.test(query.trim()))
        observeQuery(query, sql);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first: () => stmt.get(...args),
        all: () => ({results: stmt.all(...args)}),
        run: () => stmt.run(...args),
      };
    },
    batch: list => list.map(q => q.all()),
  };
  const key = randomUUID();
  function request(path, data) {
    const url = new URL(path, origin);
    assert.equal(url.origin, origin);
    const headers = {Origin: origin};
    if (['/api/manage','/api/drafts'].includes(url.pathname)) headers.Authorization = 'BakboKey ' + key;
    if (data) headers['Content-Type'] = 'application/json';
    const req = new Request(url, {
      method: data ? 'POST' : 'GET', headers, body: JSON.stringify(data),
    });
    return worker.fetch(req, {DB, ADMIN_KEY: key});
  }
  const post = data => request('/api/manage?series=2026', data);
  const read = () => request('/api/position/1');
  async function save(data, status) {
    const r = await post(data);
    assert.equal(r.status, status, '저장 응답 ' + r.status + ' (기대 ' + status + ')');
    return r.json();
  }
  const create = (fields = {}) => save({id:null, expectedId:1, code, ...fields}, 201);
  const update = (row, fields) => save({id:row.id, revision:row.revision, base:row, code:row.code, ...fields}, 200);
  async function hidden() {
    const row = await update(await create({rating:4,bikjang:false}), {archived:true});
    assert.equal(row.archived, 1);
    assert.equal((await read()).status, 404);
    return row;
  }
  return {request, post, read, create, update, hidden, save};
}
