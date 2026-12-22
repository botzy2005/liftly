// Unit tests: how two devices' copies are combined (liftly-sync.js, pure functions). No network, no real data.
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = { window: {}, console, Date, Math, JSON }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'liftly-sync.js'), 'utf8'), ctx);
const S = ctx.window.LiftlySync; let pass = 0, fail = 0;
const chk = (n, ok, d) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' — ' + JSON.stringify(d))); };
const J = JSON.stringify, P = JSON.parse;
const m = (name, kcal, x = {}) => ({ name, kcal, date: '2026-12-20', ...x });
const list = (l, r, b) => P(S.mergeList(J(l), J(r), b == null ? undefined : J(b)));
const names = (a) => a.map((x) => x.name + (x.kcal || '')).sort().join(',');
const a = m('a', 1, { id: 'a' }), b = m('b', 2, { id: 'b' }), c = m('c', 3, { id: 'c' }), oa = m('oa', 1), ob = m('ob', 2);
let r;

// records with ids
r = list([a, b], [a, c], [a]); chk('both devices added: both kept', names(r) === 'a1,b2,c3', r);
r = list([a, b], [a], []); chk('reply lost, then one more added: nothing twice', names(r) === 'a1,b2', r);
r = list([a, b], [a, b], null); chk('same data on both, no base: nothing twice', r.length === 2, r);
r = list([b], [a, b, c], [a, b]); chk('deleted here, added there', names(r) === 'b2,c3', r);
r = list([a, b], [b, c], [a, b]); chk('deleted there, added there', names(r) === 'b2,c3', r);
const a1 = { ...a, kcal: 10, updatedAt: '2026-12-20T10:00:00Z' }, a2 = { ...a, kcal: 20, updatedAt: '2026-12-20T11:00:00Z' };
r = list([a1], [a2], [a]); chk('edited on both: the later edit, once', names(r) === 'a20', r);
r = list([a2], [a1], [a]); chk('edited on both: same answer from the other side', names(r) === 'a20', r);
r = list([a1, b], [a, b, c], [a, b]); chk('edited here only', names(r) === 'a10,b2,c3', r);
r = list([a1], [], [a]); chk('edited here, deleted there: kept', names(r) === 'a10', r);
r = list([], [a1], [a]); chk('deleted here, edited there: kept', names(r) === 'a10', r);
r = list([a, { ...a, date: '2026-12-21' }], [a], [a]); chk('a copy on another day with the same id stays separate', r.length === 2, r);
r = list([a, a], [a, b], [a, a]); chk('an id repeated inside one list is counted, not folded', r.length === 2, r);
r = list([a, a], [a, a, b], [a, a]); chk('repeated ids survive another device adding', r.length === 3, r);

// records from before ids existed
r = list([oa, ob], [oa], []); chk('old records: reply lost, nothing twice', r.length === 2, r);
r = list([oa, oa], [oa, oa], null); chk('old records: a genuine repeat (two identical snacks) stays two', r.length === 2, r);
r = list([oa, oa, b], [oa, oa, c], [oa, oa]); chk('old records: repeats kept while both devices add', r.length === 4, r);
r = list([ob], [oa, ob, c], [oa, ob]); chk('old records: delete here carries over', names(r) === 'c3,ob2', r);
r = list([oa, ob, c], [ob], [oa, ob]); chk('old records: delete there carries over', names(r) === 'c3,ob2', r);
r = list([oa], [oa, c], [oa]); chk('old records are never rewritten', J(r[0]) === J(oa) && !r[0].id, r);
const e1 = { ...oa, id: S.recId(oa), kcal: 11, updatedAt: '2026-12-20T10:00:00Z' }, e2 = { ...oa, id: S.recId(oa), kcal: 22, updatedAt: '2026-12-20T12:00:00Z' };
chk('an edited record keeps the same id', S.recId(e1) === S.recId(oa));
r = list([e1], [e2], [oa]); chk('old record edited on both: one record, the later edit', names(r) === 'oa22', r);
r = list([e1, ob], [oa, ob, c], [oa, ob]); chk('old record edited here, other added there', names(r) === 'c3,oa11,ob2', r);

// nothing is lost or invented, whatever the mix (random three-way histories; every record has its own id)
{ let bad = null, seed = 7; const rnd = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  for (let t = 0; t < 20000 && !bad; t++) {
    const base = Array.from({ length: rnd(5) }, (_, i) => m('x' + i, i, rnd(2) ? { id: 'x' + i } : {})), side = (tag) => base.filter(() => rnd(4)).concat(Array.from({ length: rnd(3) }, (_, i) => m(tag + i, i, rnd(2) ? { id: tag + i } : {})));
    const L = side('l'), R = side('r'), out = list(L, R, base), has = (z, x) => z.some((y) => y.name === x.name);
    const want = base.filter((x) => has(L, x) && has(R, x)).concat(L.filter((x) => !has(base, x)), R.filter((x) => !has(base, x)));
    if (names(out) !== names(want) || names(list(R, L, base)) !== names(out)) bad = { L, R, base, out };
  }
  chk('20,000 random histories: every add kept once, every delete honoured, same result from either side', !bad, bad); }

// workout document
const set = (w, done, x = {}) => ({ weight: String(w), reps: '8', rpe: '', type: 'Normal', done, ...x });
const W = (id, name, x = {}) => ({ id, name, source: 'custom', exercises: [{ id: id + 'e', name: 'Bench', sets: 3, reps: '6-10' }], ...x });
const sess = (rows, x = {}) => ({ startedAt: null, sets: { w1e: rows }, notes: {}, restUntil: null, ...x });
const lg = (x = {}) => ({ workouts: [W('w1', 'Push'), W('w2', 'Pull')], sessions: { w1: sess([set(50, false), set(50, false)]) }, activeId: 'w1', restSeconds: 90, customExercises: [], steps: {}, loads: {}, ...x });
const log = (l, rr, bb, j) => P(S.mergeLogger(J(l), J(rr), bb ? J(bb) : undefined, j));
const B = lg();
r = log(lg({ activeId: 'w2' }), lg({ sessions: { w1: sess([set(50, true), set(50, true)]) } }), B);
chk('sets ticked on the phone survive a workout switch on the laptop', r.sessions.w1.sets.w1e.every((x) => x.done) && r.activeId === 'w2', r);
r = log(lg({ sessions: { w1: sess([set(50, true), set(50, false)]) } }), lg({ sessions: { w1: sess([set(50, false), set(55, true)]) } }), B);
chk('different sets ticked on two devices: both kept, values not mixed', r.sessions.w1.sets.w1e.map((x) => x.weight + x.done).join() === '50true,55true', r.sessions);
r = log(lg({ sessions: { w1: sess([set(60, true, { doneAt: '2' }), set(50, false)]) } }), lg({ sessions: { w1: sess([set(62, true, { doneAt: '3' }), set(50, false)]) } }), B);
chk('the same set ticked on both: the later one, whole', r.sessions.w1.sets.w1e[0].weight === '62');
r = log(lg({ sessions: { w1: sess([set(50, true), set(50, false), set(50, false)]) } }), lg({ sessions: { w1: sess([set(50, false), set(50, true)]) } }), B);
chk('a set added here while one is ticked there', r.sessions.w1.sets.w1e.map((x) => x.done).join() === 'true,true,false', r.sessions);
const live = lg({ sessions: { w1: sess([set(50, true), set(50, false)]) } }), fin = lg({ sessions: {} });
r = log({ ...live, sessions: { w1: { ...live.sessions.w1, restUntil: 5 } } }, fin, live); chk('finished on the phone: a rest timer on the laptop does not bring it back', !r.sessions.w1, r.sessions);
r = log(lg({ sessions: { w1: sess([set(50, true), set(50, true)]) } }), fin, live); chk('finished there but another set ticked here: kept', !!r.sessions.w1);
r = log(lg({ sessions: { w1: sess([set(50, false)], { notes: { w1e: '' } }) } }), lg({ sessions: { w1: sess([set(50, false)], { notes: { w1e: 'shoulder' } }) } }), null);
chk('a note is not lost to a blank one', r.sessions.w1.notes.w1e === 'shoulder');
r = log(lg({ workouts: [W('w1', 'Push day'), W('w2', 'Pull')] }), lg({ workouts: [W('w1', 'Push'), W('w2', 'Pull'), W('w3', 'Legs')] }), B);
chk('a rename here and a new routine there', r.workouts.map((w) => w.name).join() === 'Push day,Pull,Legs', r.workouts);
r = log(lg({ workouts: [W('w2', 'Pull')] }), lg({ customExercises: ['Sled'] }), B); chk('a deleted routine stays deleted', r.workouts.length === 1 && r.customExercises[0] === 'Sled', r);
r = log(lg({ steps: { bench: 1 } }), lg({ steps: { row: 5 }, loads: { row: { type: 'x' } } }), B); chk('weight steps and load labels combine per exercise', r.steps.bench === 1 && r.steps.row === 5 && r.loads.row.type === 'x', r);

// first sign-in on a device that already has data (no base)
const D = (x) => ({ core: J({ name: 'Acc', build: 1 }), logger: J(B), research: J({ blockStart: 'acc', confirmedFood: { d1: 1 } }), fooddays: J({ d1: { state: 'complete' } }), proposals: '{}', recipes: '{}', ...x });
const guest = D({ core: J({ name: 'Guest' }), logger: J(lg({ workouts: [W('g', 'Mine'), W('gb', 'Upper A', { source: 'build' })], sessions: { gb: sess([set(1, false)]) }, activeId: 'g' })), research: J({ blockStart: 'guest', confirmedFood: { d2: 1 } }), fooddays: J({ d1: { state: 'incomplete' }, d2: { state: 'complete' } }), 'meals-2026-12': J([oa, b]) });
r = S.mergeDocs(guest, D({ 'meals-2026-12': J([oa, a]) }), null, (l) => l);
chk('joining: matching meals not doubled, both extras kept', names(P(r['meals-2026-12'])) === 'a1,b2,oa1', r['meals-2026-12']);
chk('joining: own routine kept, no second generated split', P(r.logger).workouts.map((w) => w.name).join() === 'Push,Pull,Mine' && !P(r.logger).sessions.gb && P(r.logger).activeId === 'w1', r.logger);
chk('joining: food-day marks combined, the account wins a clash', P(r.fooddays).d2.state === 'complete' && P(r.fooddays).d1.state === 'complete' && P(r.research).confirmedFood.d2 === 1, r.fooddays);
chk('joining: profile and targets stay the account’s', r.core === D().core && P(r.research).blockStart === 'acc');
r = S.mergeDocs(D(), D(), null, (l) => l); chk('joining with identical data changes nothing', J(r) === J(D()));
r = S.mergeDocs(D({ fooddays: J({ d1: 1, d3: 1 }) }), D({ fooddays: J({ d1: 1, d4: 1 }) }), D({ fooddays: J({ d1: 1 }) }), (l) => l);
chk('food-day marks on different days both survive', Object.keys(P(r.fooddays)).sort().join() === 'd1,d3,d4');
r = S.mergeDocs({ core: J({ t: { kcal: 1, p: 1 }, n: 1 }) }, { core: J({ t: { kcal: 2, p: 2 }, n: 0 }) }, { core: J({ t: { kcal: 0, p: 0 }, n: 0 }) });
chk('targets are taken whole, never half from each device', ['{"kcal":1,"p":1}'].includes(J(P(r.core).t)) && P(r.core).n === 1, r);
chk('a month emptied on both sides is dropped', S.mergeDocs({}, { 'meals-1': J([a]) }, { 'meals-1': J([a]) })['meals-1'] === undefined);
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
