// Browser test: the real app on two simulated devices sharing a simulated account. Nothing here touches the real Supabase.
// Run:  node verify/sync_browser_test.js            (needs Playwright with Chromium)
//       LIFTLY_ROOT=/other/copy node verify/sync_browser_test.js [scenario,scenario]
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = process.env.LIFTLY_ROOT || path.join(__dirname, '..'), only = process.argv[2] && process.argv[2].split(',');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const eq = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : `\n       wanted ${JSON.stringify(want)}\n       got    ${JSON.stringify(got)}`)); };
const until = async (fn, ms = 9000) => { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await fn(); if (v) return v; await sleep(100); } return v; };

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png' };
const serve = () => new Promise((ok) => { const s = http.createServer((q, a) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(ROOT, p);
  if (p === '/liftly-config.js' || !fs.existsSync(f)) { a.writeHead(p === '/liftly-config.js' ? 200 : 404, { 'content-type': 'text/javascript' }); return a.end(''); }
  let body = fs.readFileSync(f); if (p === '/index.html' && /old-index/.test(q.url)) body = String(body).replace(/.*liftly-sync\.js.*\n/, '');
  a.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'text/plain' }); a.end(body); }); s.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() })); });

/* The simulated account: one table, version-checked writes, and knobs for slow reads, dropped replies and lost live updates. */
let tick = 0;
const cloud = () => ({ rows: {}, pages: [], loseKey: null });
const notify = (c) => setTimeout(() => c.pages.forEach((d) => { if (d.online && d.live) d.pg.evaluate(() => window.__rt.forEach((f) => f())).catch(() => {}); }), 30);
async function device(browser, url, c, opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 }, serviceWorkers: 'block', timezoneId: 'Asia/Kolkata' }), pg = await ctx.newPage();
  const d = { pg, online: true, live: opt.live !== false, readDelay: 0, errs: [] }; pg.on('pageerror', (e) => d.errs.push(String(e)));
  await pg.route(/fonts\.g|esm\.run|jsdelivr/, (r) => r.abort());
  await pg.exposeFunction('__srv', async (q) => {
    const down = { error: { message: 'Failed to fetch' } }; if (!d.online) return down;
    if (q.op === 'select') { const data = Object.values(c.rows).map((r) => ({ ...r })); await sleep(d.readDelay); return { data }; }
    const k = q.v ? q.v.key || q.f.key : q.f.key, row = c.rows[k]; let data = [];
    if (q.op === 'insert' && row) return { error: { code: '23505', message: 'duplicate key' } };
    if (q.op === 'insert' || q.op === 'upsert') { c.rows[k] = { key: k, json: q.v.json, updated_at: q.v.updated_at + '#' + (++tick) }; data = [{ ...c.rows[k] }]; }
    else if (row && (!q.f.updated_at || q.f.updated_at === row.updated_at)) { if (q.op === 'delete') delete c.rows[k]; else Object.assign(row, { json: q.v.json, updated_at: q.v.updated_at + '#' + (++tick) }); data = [{ ...row }]; }
    if (data.length) notify(c);
    if (c.loseKey && k.startsWith(c.loseKey)) { c.loseKey = null; d.online = false; return down; } // saved, but the reply never arrives
    return { data };
  });
  await pg.addInitScript((o) => {
    window.LIFTLY_CLOUD_TEST = true; window.LIFTLY_CONFIG = { supabaseUrl: 'http://fake', supabaseAnonKey: 'k', ai: false }; window.__rt = [];
    if (localStorage.getItem('__full')) window.__fill = true;
    const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (window.__fill && /^liftly-/.test(k) && String(v).length > (this.getItem(k) || '').length) throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); };
    const session = { user: { id: 'u1', email: 't@example.com' }, access_token: 't' };
    window.supabase = { createClient: () => ({
      auth: { onAuthStateChange() {}, getSession: async () => ({ data: { session } }), signOut: async () => ({}) },
      from: () => { const q = { op: 'select', f: {}, v: null }, a = { then: (y, n) => window.__srv(q).then(y, n), eq: (k, v) => { q.f[k] = v; return a; }, select: () => a }; ['insert', 'update', 'upsert', 'delete'].forEach((op) => { a[op] = (v) => { q.op = op; q.v = v || null; return a; }; }); return a; },
      channel: () => { const ch = { on(_, __, cb) { window.__rt.push(cb); return ch; }, subscribe: () => ch }; return ch; }, removeChannel() {} }) };
    if (o && !localStorage.getItem('__seeded')) { set.call(localStorage, '__seeded', '1'); for (const k in o) set.call(localStorage, k, JSON.stringify(o[k])); }
    if (!localStorage.getItem('liftly-view-v1')) set.call(localStorage, 'liftly-view-v1', '{"pick":"table"}'); // these look at Training as the Table
  }, opt.local);
  c.pages.push(d);
  d.go = async (v = 'today') => { await pg.goto(url + (opt.query || '') + '#/' + v); await until(() => pg.evaluate(() => !!(window.__liftlyTest && __liftlyTest.sync.ready))); await sleep(300); };
  d.st = () => pg.evaluate(() => ({ a: __liftlyTest.app(), l: __liftlyTest.logger(), r: __liftlyTest.research() }));
  d.meals = async () => (await d.st()).a.meals.map((m) => m.name + ' ' + m.kcal).sort();
  d.add = (name, kcal) => pg.evaluate((m) => { __liftlyTest.app().meals.push(m); __liftlyTest.save(); }, meal(name, kcal, { id: name }));
  d.wake = () => { d.online = true; return pg.evaluate(() => dispatchEvent(new Event('online'))); };
  d.settled = async () => { await sleep(1100); await until(() => pg.evaluate(() => __liftlyTest.sync.status === 'synced')); await sleep(200); };
  return d;
}
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const meal = (name, kcal, x = {}) => ({ name, amount: 1, unit: 'serving', kcal, p: 20, c: 20, f: 5, date: today, slot: 'lunch', source: 'manual', ...x });
const routine = (id, name, ex) => ({ id, name, day: '', type: 'Strength', minutes: 60, source: 'custom', exercises: ex.map((n, i) => ({ id: id + '-e' + i, name: n, sets: 3, reps: '6-10', weight: '50' })) });
const build = { sex: 'male', age: 28, height: 176, weight: 78, targetWeight: 74, goal: 'lose', pace: 'balanced', protein: 'high', steps: 8000, days: 4, experience: 'regular', equipment: 'Full gym', savedAt: '2026-10-01T05:00:00.000Z' };
const data = ({ meals = [], workouts = [], foodDays = {}, history = [] } = {}) => ({
  'liftly-functional-v1': { name: 'Tester', profileCompletedAt: '2026-01-01', goal: 'recomp', days: 4, equipment: 'Full gym', meals, weights: [], activities: [], logs: {}, readiness: 'Ready', build, readinessLog: [], targetLog: [], yesterdayCheck: today },
  'liftly-hevy-v1': { workouts, history, sessions: {}, customExercises: [], restSeconds: 90, steps: {}, loads: {}, activeId: workouts[0] && workouts[0].id },
  'liftly-research-v1': { confirmedFood: {}, blockStart: '2026-12-01', recipes: {}, foodDays, proposals: {} } });
const cloudMeals = (c) => Object.keys(c.rows).filter((k) => /^meals/.test(k)).flatMap((k) => JSON.parse(c.rows[k].json)).map((m) => m.name + ' ' + m.kcal).sort();
const pair = async (b, u, seed, view, opt = {}) => { const c = cloud(), A = await device(b, u, c, { local: data(seed), ...opt }); await A.go(view); await A.settled(); const B = await device(b, u, c, opt); await B.go(view); return [c, A, B]; };
const ticked = (l) => (((l.sessions || {}).w1 || { sets: {} }).sets['w1-e0'] || []).filter((x) => x.done).length;
const sets = (l, eid) => (((l.sessions || {}).w1 || { sets: {} }).sets[eid] || []);
const field = (d, eid, si, f, v) => d.pg.fill(`[data-set-field="${f}"][data-eid="${eid}"][data-si="${si}"]`, String(v));
const tickSet = async (d, eid, si) => { await d.pg.click(`[data-action="toggle-set"][data-eid="${eid}"][data-si="${si}"]`); await sleep(150); };
const PUSH = [routine('w1', 'Push', ['Bench Press']), routine('w2', 'Pull', ['Row'])];

const shut = (d) => d.pg.evaluate(() => { for (let i = 0; i < 2 && document.querySelector('.fz'); i++) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); }); // the screen after Finish
const S = {
  async 'normal-sync'(b, u, t) {
    const [c, A, B] = await pair(b, u); await A.add('m1', 1); await A.settled(); await until(async () => (await B.meals()).length === 1);
    eq(t + 'a meal appears on the other device', await B.meals(), ['m1 1']);
    A.online = false; await A.add('offline', 2); await B.add('online', 3); await B.settled(); await A.pg.reload(); await sleep(900);
    eq(t + 'an offline entry survives a reload', (await A.meals()).includes('offline 2'), true);
    await A.wake(); if (!(await A.pg.evaluate(() => __liftlyTest.sync.ready))) { await A.pg.reload(); } await until(async () => cloudMeals(c).length === 3); await sleep(600);
    eq(t + 'both sides end up with everything', [await A.meals(), await B.meals(), cloudMeals(c)], Array(3).fill(['m1 1', 'offline 2', 'online 3'])); eq(t + 'no page errors', [A.errs, B.errs], [[], []]);
  },
  async 'steps-on-both'(b, u, t) { // each device enters the day's total while apart: one reading, the later one
    const [c, A, B] = await pair(b, u), put = async (d, v) => { await d.pg.fill('.quick-activity-form [name="value"]', String(v)); await d.pg.click('.quick-activity-form button'); await sleep(200); }, all = (l) => l.filter((a) => a.kind === 'steps').map((a) => a.value);
    await put(A, 4000); await A.settled(); await until(async () => all((await B.st()).a.activities).length === 1); A.online = false; await put(A, 7000); await put(B, 9000); await B.settled(); await A.wake(); await A.settled(); await B.settled();
    eq(t + 'steps are not added together', [all((await A.st()).a.activities), all((await B.st()).a.activities), all(Object.keys(c.rows).filter((k) => /^acts/.test(k)).flatMap((k) => JSON.parse(c.rows[k].json)))], [[9000], [9000], [9000]]); eq(t + 'no page errors', [A.errs, B.errs], [[], []]);
  },
  async 'stale-device'(b, u, t) { // 1
    const [c, A, B] = await pair(b, u, {}, 'today', { live: false }); await A.add('lunch', 1); await A.settled(); await B.add('snack', 2); await B.settled();
    eq(t + 'a device that missed an update does not erase it', cloudMeals(c), ['lunch 1', 'snack 2']);
  },
  async 'stale-workout'(b, u, t) { // 1
    const [c, A, B] = await pair(b, u, { workouts: PUSH }, 'training', { live: false });
    await A.pg.click('[data-action="toggle-set"] >> nth=0'); await sleep(200); await A.pg.click('[data-action="toggle-set"] >> nth=1'); await A.settled();
    await B.pg.selectOption('[data-action-change="select-workout"]', 'w2'); await B.settled(); await A.wake(); await A.pg.evaluate(() => __liftlyTest.sync.onSnap && window.__rt.forEach((f) => f())); await sleep(900);
    eq(t + 'sets ticked on the phone survive a workout switch on a stale laptop', [ticked(JSON.parse(c.rows.logger.json)), ticked((await A.st()).l)], [2, 2]);
  },
  async 'extra-sets'(b, u, t) { // both devices add and complete their own set, offline from each other
    const [c, A, B] = await pair(b, u, { workouts: [routine('w1', 'Push', ['Bench Press', 'Row', 'Dips'])] }, 'training'), all = (l) => sets(l, 'w1-e0').map((x) => x.weight + (x.done ? '*' : '')).join(' ');
    const extra = async (d, kg, reps) => { await d.pg.click('[data-action="add-set"][data-eid="w1-e0"]'); await sleep(150); await field(d, 'w1-e0', 3, 'weight', kg); await field(d, 'w1-e0', 3, 'reps', reps); await tickSet(d, 'w1-e0', 3); await d.pg.click('[data-action="set-rir"][data-eid="w1-e0"][data-si="3"][data-rir="' + (reps % 4) + '"]'); await sleep(150); };
    A.online = false; await extra(A, 61, 9); await B.pg.click('[data-action="move-ex"][data-eid="w1-e2"][data-dir="-1"]'); await extra(B, 63, 7); await B.settled(); c.loseKey = 'logger'; await A.wake(); await until(() => !A.online); await A.wake(); await A.settled(); await sleep(500);
    const a = (await A.st()).l, bb = (await B.st()).l, k = JSON.parse(c.rows.logger.json), done = (l) => sets(l, 'w1-e0').filter((x) => x.done).map((x) => [x.weight, x.reps, x.rir].join('/'));
    eq(t + 'both extra sets are kept once, with weight, reps and reps left', [done(a), done(bb), done(k)], Array(3).fill(['61/9/1', '63/7/3'])); eq(t + 'five sets everywhere', [a, bb, k].map((l) => sets(l, 'w1-e0').length), [5, 5, 5]);
    eq(t + 'the new exercise order is kept', [a, bb, k].map((l) => l.workouts[0].exercises.map((e) => e.name).join()), Array(3).fill('Bench Press,Dips,Row'));
    await A.pg.click('[data-action="finish"]'); await shut(A); await A.settled(); await until(async () => (await B.st()).l.history.length === 1); const h = (await B.st()).l.history[0], ex = h.exercises[0];
    eq(t + 'finishing saves both', [h.sets, ex.sets.filter((x) => x.done).map((x) => x.weight)], [2, ['61', '63']]); eq(t + 'no page errors', [A.errs, B.errs], [[], []]);
  },
  async 'finished-twice'(b, u, t) { // both press Finish while apart; the save that meets the other one loses its reply
    const old = { name: 'Push', workoutId: 'w1', date: '2026-12-01T10:00:00.000Z', duration: 60, sets: 1, volume: 400, exercises: [{ name: 'Bench Press', sets: [{ weight: '50', reps: '8', rpe: '', type: 'Normal', done: true }] }] };
    const [c, A, B] = await pair(b, u, { workouts: [routine('w1', 'Push', ['Bench Press', 'Row'])], history: [old, old] }, 'training'), hist = (l) => l.history || Object.keys(c.rows).filter((k) => /^hist/.test(k)).flatMap((k) => JSON.parse(c.rows[k].json)), fresh = (l) => hist(l).filter((h) => h.id);
    const v = (l) => fresh(l).map((h) => h.sets + ' sets ' + h.volume + ' kg: ' + h.exercises.map((e) => e.sets.filter((x) => x.done).map((x) => x.weight + 'x' + x.reps + '@' + x.rir).join(' ')).join(' | '));
    const log = async (d, eid, si, kg, reps, rir) => { await field(d, eid, si, 'weight', kg); await field(d, eid, si, 'reps', reps); await tickSet(d, eid, si); await d.pg.click(`[data-action="set-rir"][data-eid="${eid}"][data-si="${si}"][data-rir="${rir}"]`); await sleep(150); };
    const finish = async (d) => { await d.pg.click('[data-action="finish"]'); await sleep(250); const yes = d.pg.locator('[data-lc="yes"]'); if (await yes.count()) await yes.first().click(); await until(async () => !sets((await d.st()).l, 'w1-e0').some((x) => x.done)); await shut(d); };
    await log(A, 'w1-e0', 0, 60, 8, 2); await A.settled(); await until(async () => sets((await B.st()).l, 'w1-e0').some((x) => x.done));
    A.online = false; await log(A, 'w1-e0', 1, 62, 7, 1); await finish(A); await log(B, 'w1-e1', 0, 40, 10, 3); await finish(B); await B.settled(); c.loseKey = 'hist'; await A.wake(); await until(() => !A.online); await A.wake(); await A.settled(); await B.settled();
    const want = ['3 sets 1314 kg: 60x8@2 62x7@1 | 40x10@3']; eq(t + 'one entry on both devices and in the account, with every set', [v((await A.st()).l), v((await B.st()).l), v({})], [want, want, want]);
    eq(t + 'older entries are untouched, even identical ones', hist({}).filter((h) => !h.id), [old, old]);
    await A.pg.evaluate(() => { location.hash = '#/progress'; }); await sleep(500); eq(t + 'shown once', await A.pg.locator('.progress-history .hl-history-item').count(), 3);
    // Finish here, one more set there afterwards: still the same workout
    await A.pg.evaluate(() => { location.hash = '#/training'; }); await sleep(400); await log(A, 'w1-e0', 0, 70, 5, 2); await A.settled(); await until(async () => sets((await B.st()).l, 'w1-e0').some((x) => x.done));
    B.online = false; await log(B, 'w1-e0', 2, 71, 5, 0); await finish(A); await A.settled(); await B.wake(); await B.settled(); eq(t + 'the extra set waits in the open workout', sets((await B.st()).l, 'w1-e0').some((x) => x.done && x.weight === '71'), true);
    await finish(B); await B.settled(); await A.settled(); const two = ['2 sets 705 kg: 70x5@2 71x5@0 | ', ...want]; eq(t + 'finishing it adds it to that workout', [v((await A.st()).l), v((await B.st()).l)], [two, two]); eq(t + 'no page errors', [A.errs, B.errs], [[], []]);
  },
  async 'removed-while-training'(b, u, t) {
    const [c, A, B] = await pair(b, u, { workouts: [routine('w1', 'Push', ['Bench Press', 'Row'])] }, 'training');
    A.online = false; await field(A, 'w1-e0', 2, 'weight', 77); await tickSet(A, 'w1-e0', 2); await field(A, 'w1-e1', 0, 'weight', 44); await tickSet(A, 'w1-e1', 0);
    await B.pg.click('[data-action="remove-set"][data-eid="w1-e0"][data-si="2"]'); await sleep(150); await B.pg.click('[data-action="remove-set"][data-eid="w1-e0"][data-si="1"]'); await sleep(150); await B.pg.click('[data-action="remove-ex"][data-eid="w1-e1"]'); await B.settled(); await A.wake(); await A.settled(); await sleep(500);
    const v = (l) => ['w1-e0', 'w1-e1'].map((e) => sets(l, e).filter((x) => x.done).map((x) => x.weight).join()).join('|') + ' sets ' + sets(l, 'w1-e0').length;
    eq(t + 'completed sets survive the set and the exercise being removed elsewhere', [v((await A.st()).l), v((await B.st()).l), v(JSON.parse(c.rows.logger.json))], Array(3).fill('77|44 sets 2'));
  },
  async 'swapped-today'(b, u, t) { // another exercise for one day: the same on both devices, and both plans are whole again afterwards
    const [c, A, B] = await pair(b, u, { workouts: [routine('w1', 'Push', ['Barbell Bench Press', 'Chest Dip'])] }, 'training'), list = (l) => l.workouts[0].exercises.map((e) => e.name + (e.just ? ' (today)' : '')), was = (await A.st()).l.workouts[0].exercises;
    const everywhere = async () => [(await A.st()).l, (await B.st()).l, JSON.parse(c.rows.logger.json)], swap = async (d, eid, name) => { await d.pg.click(`[data-action="replace-ex"][data-eid="${eid}"]`); await sleep(250); await d.pg.click(`.lp-near [data-name="${name}"]`); await sleep(200); };
    const finish = async (d) => { await d.pg.click('[data-action="finish"]'); await sleep(250); const yes = d.pg.locator('[data-lc="yes"]'); if (await yes.count()) await yes.first().click(); await sleep(300); await shut(d); };
    await swap(A, 'w1-e0', 'Flat Dumbbell Press'); await A.settled(); await until(async () => list((await B.st()).l)[0] !== 'Barbell Bench Press'); eq(t + 'the other device shows it too', (await everywhere()).map(list), Array(3).fill(['Flat Dumbbell Press (today)', 'Chest Dip']));
    // apart: a set of the stand-in here, a set of the other exercise there
    const id = (await A.st()).l.workouts[0].exercises[0].id; A.online = false; await field(A, id, 0, 'weight', 24); await tickSet(A, id, 0); await field(B, 'w1-e1', 0, 'weight', 10); await tickSet(B, 'w1-e1', 0); await B.settled(); await A.wake(); await A.settled(); await B.settled();
    eq(t + 'sets logged on both are all there', (await everywhere()).map((l) => [id, 'w1-e1'].map((e) => sets(l, e).filter((x) => x.done).map((x) => x.weight).join())), Array(3).fill(['24', '10']));
    await finish(B); await B.settled(); await until(async () => (await A.st()).l.history.length === 1); await A.settled(); const end = await everywhere();
    eq(t + 'finished there: both plans are whole again', end.map((l) => l.workouts[0].exercises), [was, was, was]); eq(t + 'and the workout says what was done', end.slice(0, 2).map((l) => l.history[0].exercises.filter((e) => e.sets.some((x) => x.done)).map((e) => e.name)), Array(2).fill(['Flat Dumbbell Press', 'Chest Dip']));
    // swapped here while the other one is already doing it there: nothing is lost
    A.online = false; await swap(A, 'w1-e0', 'Push-up'); await field(B, 'w1-e0', 0, 'weight', 60); await tickSet(B, 'w1-e0', 0); await B.settled(); await A.wake(); await A.settled(); await B.settled(); eq(t + 'a set logged meanwhile on the other device stays', (await everywhere()).map((l) => sets(l, 'w1-e0').filter((x) => x.done).map((x) => x.weight).join()), ['60', '60', '60']);
    await finish(A); await A.settled(); await B.settled(); await sleep(300); eq(t + 'and the plan has each exercise once', (await everywhere()).map(list), Array(3).fill(['Barbell Bench Press', 'Chest Dip'])); eq(t + 'no page errors', [A.errs, B.errs], [[], []]);
  },
  async 'sets-shift-while-typing'(b, u, t) {
    const [, A, B] = await pair(b, u, { workouts: [routine('w1', 'Push', ['Bench Press'])] }, 'training'), kg = '[data-set-field="weight"][data-eid="w1-e0"][data-si="2"]';
    await A.pg.click(kg); await A.pg.keyboard.press('Control+A'); await A.pg.keyboard.type('8'); await A.settled(); await B.pg.click('[data-action="remove-set"][data-eid="w1-e0"][data-si="0"]'); await B.settled(); await until(async () => sets((await A.st()).l, 'w1-e0').length === 2); await A.pg.keyboard.type('5'); await sleep(300);
    eq(t + 'what you type goes to the set you are typing in', sets((await A.st()).l, 'w1-e0').map((x) => x.weight), ['50', '85']);
    await A.pg.evaluate(() => document.activeElement.blur()); await sleep(300); await A.settled(); await sleep(400);
    await A.pg.evaluate(() => { const x = document.createElement('button'); x.dataset.action = 'toggle-set'; x.dataset.eid = 'w1-e0'; x.dataset.si = '1'; x.dataset.sid = 'gone'; document.querySelector('#view-training').appendChild(x); x.click(); }); await sleep(200);
    eq(t + 'a button for a set that is gone changes nothing', ticked((await A.st()).l), 0);
  },
  async 'slow-read'(b, u, t) { // 2
    const [c, A] = await pair(b, u, {}, 'today', { live: false }); await A.add('m1', 1); await A.settled();
    A.readDelay = 2200; await A.pg.evaluate(() => window.__rt.forEach((f) => f())); await sleep(500); await A.add('m2', 2); await sleep(2600);
    eq(t + 'a slow read does not undo a newer save', await A.meals(), ['m1 1', 'm2 2']);
    A.readDelay = 0; await A.add('m3', 3); await A.settled(); eq(t + 'and the account keeps it', cloudMeals(c), ['m1 1', 'm2 2', 'm3 3']);
  },
  async 'lost-reply-meal'(b, u, t) { // 3
    const [c, A] = await pair(b, u, {}, 'fuel'); c.loseKey = 'meals'; await A.pg.click('[data-preset="bowl"]'); await until(() => !A.online); await A.pg.click('[data-preset="chicken"]'); await sleep(1200); await A.wake(); await until(async () => cloudMeals(c).length > 1); await A.settled();
    eq(t + 'a dropped reply does not duplicate a meal', [(await A.meals()).length, cloudMeals(c).length], [2, 2]);
  },
  async 'lost-reply-reload'(b, u, t) { // 3
    const [c, A] = await pair(b, u, {}, 'fuel'); c.loseKey = 'meals'; await A.pg.click('[data-preset="bowl"]'); await until(() => !A.online); await A.pg.click('[data-preset="chicken"]'); await sleep(300); A.online = true; await A.pg.reload(); await sleep(800); await A.settled();
    eq(t + 'nor after closing and reopening the app', [(await A.meals()).length, cloudMeals(c).length], [2, 2]);
  },
  async 'lost-reply-workout'(b, u, t) { // 3
    const [c, A] = await pair(b, u, { workouts: PUSH }, 'training'); const finish = async () => { await A.pg.click('[data-action="toggle-set"] >> nth=0'); await sleep(150); await A.pg.click('[data-action="finish"]'); await sleep(150); await shut(A); };
    c.loseKey = 'hist'; await finish(); await until(() => !A.online); await finish(); await sleep(1200); await A.wake(); await A.settled();
    eq(t + 'a dropped reply does not duplicate a workout', (await A.st()).l.history.length, 2);
  },
  async 'edit-during-sync'(b, u, t) { // 4
    const [c, A, B] = await pair(b, u, { meals: [meal('Breakfast', 300), meal('Lunch', 700), meal('Snack', 150)] }, 'fuel');
    await A.pg.click('[data-action="edit-meal"][data-index="1"]'); await A.pg.fill('#fix-custom-food [name=kcal]', '800'); await B.pg.click('[data-action="remove-meal"][data-index="0"]'); await B.settled(); await until(async () => (await A.meals()).length === 2);
    await A.pg.evaluate(() => document.activeElement.blur()); await sleep(300); eq(t + 'what you are typing is not reset by a sync', await A.pg.inputValue('#fix-custom-food [name=kcal]'), '800');
    await A.pg.evaluate(() => document.querySelector('#fix-custom-food').requestSubmit()); await A.settled();
    eq(t + 'an edit changes only the entry being edited', [await A.meals(), cloudMeals(c)], Array(2).fill(['Lunch 800', 'Snack 150']));
  },
  async 'edited-on-both'(b, u, t) { // 15
    const [c, A, B] = await pair(b, u, { meals: [meal('Rice', 300)] }, 'fuel');
    const edit = async (d, k) => { await d.pg.click('[data-action="edit-meal"] >> nth=0'); await d.pg.fill('#fix-custom-food [name=kcal]', String(k)); await d.pg.evaluate(() => document.querySelector('#fix-custom-food').requestSubmit()); };
    A.online = false; await edit(A, 350); await sleep(1200); await edit(B, 400); await B.settled(); await A.wake(); await A.settled();
    eq(t + 'an entry edited on both devices stays one entry, the later edit', [await A.meals(), cloudMeals(c)], Array(2).fill(['Rice 400']));
  },
  async 'first-sign-in'(b, u, t) { // 9
    const shared = [meal('a', 1), meal('b', 2)], c = cloud(), A = await device(b, u, c, { local: data({ meals: shared, workouts: [PUSH[0]] }) }); await A.go(); await A.settled();
    const B = await device(b, u, c, { local: data({ meals: [...shared, meal('c', 3)], workouts: [routine('g', 'Guest routine', ['Row'])], foodDays: { [today]: { state: 'incomplete', at: 'x' } } }) }); await B.go(); await B.settled(); const s = await B.st();
    eq(t + 'matching meals are not doubled', [await B.meals(), cloudMeals(c)], Array(2).fill(['a 1', 'b 2', 'c 3']));
    eq(t + 'routines and food-day marks from both are kept', [s.l.workouts.map((w) => w.name).sort(), (s.r.foodDays[today] || {}).state], [['Guest routine', 'Push'], 'incomplete']);
    const copies = () => B.pg.evaluate(() => new Promise((ok) => { const r = indexedDB.open('liftly-safety'); r.onsuccess = () => { const q = r.result.transaction('copies').objectStore('copies').getAll(); q.onsuccess = () => { r.result.close(); ok(q.result.filter((x) => /joining/.test(x.reason)).map((x) => x.counts.meals)); }; }; }));
    const first = await copies(); await B.pg.evaluate(() => Object.keys(localStorage).filter((k) => /^liftly-sync-base/.test(k)).forEach((k) => localStorage.removeItem(k))); await B.pg.reload(); await sleep(1200); await B.settled();
    eq(t + 'one safety copy of this device’s own data is kept, not one per launch', [first, await copies()], [[3], [3]]);
    eq(t + 'old entries are not rewritten', s.a.meals.filter((m) => m.name !== 'c').every((m) => !m.id && !m.updatedAt), true);
  },
  async 'storage-full'(b, u, t) { // 8
    const [c, A] = await pair(b, u); A.online = false; await A.pg.evaluate(() => { localStorage.setItem('__full', '1'); window.__fill = true; }); await A.add('kept', 5); await sleep(700);
    eq(t + 'you are told storage is full while signed in and offline', /storage is full/i.test(await A.pg.evaluate(() => (document.querySelector('#liftly-toast') || {}).textContent || '')), true);
    await A.pg.reload(); await sleep(1000); eq(t + 'the entry is still there after reopening', await A.meals(), ['kept 5']);
    await A.pg.reload(); await sleep(1000); eq(t + 'and after reopening again', await A.meals(), ['kept 5']);
    await A.pg.evaluate(() => { localStorage.removeItem('__full'); window.__fill = false; }); A.online = true; await A.add('later', 6); await A.pg.reload(); await sleep(1000); await A.settled();
    eq(t + 'normal saving resumes and everything reaches the account', [await A.meals(), cloudMeals(c)], Array(2).fill(['kept 5', 'later 6']));
  },
  async 'restore-copy'(b, u, t) {
    const [c, A, B] = await pair(b, u, { meals: [meal('a', 1), meal('b', 2), meal('c', 3)] }, 'progress'); const ok = async () => { await sleep(300); await A.pg.click('[data-lc="yes"]'); };
    await A.pg.evaluate(() => document.querySelector('[data-action="make-safety"]').click()); await sleep(900);
    await A.pg.evaluate(() => { __liftlyTest.app().meals.splice(0, 2); __liftlyTest.save(); }); await A.settled(); await until(async () => (await B.meals()).length === 1); /* the other device fetches it a moment later */ eq(t + 'a deletion syncs', [cloudMeals(c), await B.meals()], Array(2).fill(['c 3']));
    await A.pg.evaluate(() => LiftlyApp.setView('progress')); await A.pg.waitForSelector('[data-action="restore-safety"]', { state: 'attached' });
    await A.pg.evaluate(() => { const r = [...document.querySelectorAll('.safety-row')]; (r.find((x) => /3 food/.test(x.textContent)) || r[0]).querySelector('[data-action="restore-safety"]').click(); }); await ok(); await sleep(1200); await A.settled(); await until(async () => (await B.meals()).length === 3);
    eq(t + 'restoring a safety copy brings entries back everywhere, once', [await A.meals(), cloudMeals(c), await B.meals()], Array(3).fill(['a 1', 'b 2', 'c 3']));
  },
  async 'cached-old-page'(b, u, t) {
    const c = cloud(), A = await device(b, u, c, { local: data({ meals: [meal('a', 1)] }), query: '?old-index' }); await A.go(); eq(t + 'a cached older page still starts the new app', [await A.meals(), A.errs], [['a 1'], []]);
  }
};
(async () => {
  const s = await serve(), b = await chromium.launch(), todo = Object.keys(S).filter((k) => !only || only.includes(k));
  await Promise.all([0, 1, 2, 3, 4].map(async () => { while (todo.length) { const k = todo.shift(); try { await S[k](b, s.url, k + ': '); } catch (e) { fail++; console.log('FAIL ' + k + ': ' + String(e).slice(0, 300)); } } }));
  await b.close(); s.close(); console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
