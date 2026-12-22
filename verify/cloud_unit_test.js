// Unit tests: the account storage adapter in liftly-cloud.js against an in-memory stand-in for the liftly_docs table.
// Checks that a save never replaces something this page has not seen, and that a slow read never undoes a save.
const fs = require('fs'), vm = require('vm'), path = require('path');
let pass = 0, fail = 0;
const chk = (n, ok, d) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' — ' + JSON.stringify(d))); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const table = {}, knobs = { read: 0, write: 0 };
function client() {
  const from = () => {
    const q = { op: 'select', f: {}, v: null }, api = {
      select() { return api; }, update(v) { q.op = 'update'; q.v = v; return api; }, insert(v) { q.op = 'insert'; q.v = v; return api; }, delete() { q.op = 'delete'; return api; }, eq(k, v) { q.f[k] = v; return api; },
      then(ok, no) { return run(q).then(ok, no); }
    }; return api;
  };
  return { from, channel: () => { const c = { on: () => c, subscribe: () => c }; return c; }, removeChannel() {}, auth: { onAuthStateChange() {}, getSession: async () => ({ data: { session: { user: { id: 'u' } } } }) } };
}
async function run(q) {
  if (q.op === 'select') { const rows = Object.values(table).map((r) => ({ ...r })); await wait(knobs.read); return { data: rows }; }
  await wait(knobs.write);
  if (q.op === 'insert') { if (table[q.v.key]) return { error: { code: '23505', message: 'duplicate key' } }; table[q.v.key] = { ...q.v }; return { data: [{ updated_at: q.v.updated_at }] }; }
  const row = table[q.f.key]; if (!row || (q.f.updated_at && row.updated_at !== q.f.updated_at)) return { data: [] };
  if (q.op === 'delete') delete table[q.f.key]; else Object.assign(row, q.v);
  return { data: [{ updated_at: row.updated_at, key: row.key }] };
}
async function page() {
  const ls = {}, w = { LIFTLY_CLOUD_TEST: true, LIFTLY_CONFIG: { supabaseUrl: 'x', supabaseAnonKey: 'y' }, addEventListener() {}, matchMedia: () => ({ matches: true }), supabase: { createClient: client } };
  const ctx = { window: w, location: { hostname: 'localhost', protocol: 'http:', hash: '', search: '', pathname: '/' }, localStorage: { getItem: (k) => ls[k] ?? null, setItem: (k, v) => { ls[k] = v; }, removeItem: (k) => { delete ls[k]; } },
    document: { addEventListener() {}, readyState: 'complete', visibilityState: 'visible', documentElement: { classList: { add() {}, remove() {} } } }, navigator: { userAgent: '' }, console, Promise, Date, Math, JSON, setTimeout, setInterval: () => 0, clearInterval() {}, URLSearchParams, history: {} };
  vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'liftly-cloud.js'), 'utf8'), ctx);
  const col = (await w.claude.use('db')).collection('data/users/u'), seen = [];
  return { col, seen, listen: () => col.onSnapshot((s) => seen.push(Object.fromEntries(s.docs.map((d) => [d.id, d.data().json])))) };
}
const code = (p) => p.then(() => 'saved', (e) => e.code || e.message);
(async () => {
  const A = await page(), B = await page();
  await A.col.get(); await B.col.get();
  chk('a new record saves', await code(A.col.doc('meals').set({ json: 'A1' })) === 'saved' && table.meals.json === 'A1');
  chk('a stale device creating the same record is refused', await code(B.col.doc('meals').set({ json: 'B1' })) === 'conflict' && table.meals.json === 'A1');
  await B.col.get(); chk('after reading, its save lands', await code(B.col.doc('meals').set({ json: 'A1B1' })) === 'saved' && table.meals.json === 'A1B1');
  chk('the first device is now stale and cannot overwrite', await code(A.col.doc('meals').set({ json: 'A2' })) === 'conflict' && table.meals.json === 'A1B1');
  chk('a stale delete is refused', await code(A.col.doc('meals').delete()) === 'conflict' && !!table.meals);
  await A.col.get(); chk('several saves in a row from one device', await code(A.col.doc('meals').set({ json: '1' })) === 'saved' && await code(A.col.doc('meals').set({ json: '2' })) === 'saved' && table.meals.json === '2');
  // an older copy of Liftly still open elsewhere writes without a check; that write must still be noticed
  table.meals = { ...table.meals, json: 'old app', updated_at: new Date().toISOString() };
  chk('a write from an older app version is noticed', await code(A.col.doc('meals').set({ json: '3' })) === 'conflict');
  const C = await page(); C.listen(); await wait(20);
  knobs.read = 80; const slow = C.col.get(); await wait(10); knobs.read = 0; await C.col.doc('meals').set({ json: 'new' });
  const got = await slow; chk('a slow read that began before a save is not handed over', got.docs.find((d) => d.id === 'meals').data().json === 'new');
  const D = await page(); knobs.read = 60; D.listen(); await wait(10); await D.col.doc('fresh').set({ json: 'x' }); await wait(200);
  chk('live updates: the overlapped read is read again', D.seen.length > 0 && D.seen.every((s) => s.fresh === 'x'), D.seen);
  knobs.read = 0; await D.col.doc('fresh').delete(); chk('delete works', !table.fresh);
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
