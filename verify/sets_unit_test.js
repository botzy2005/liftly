// Unit tests: sets and exercises changed on several devices at once (liftly-sync.js, pure functions). No network, no real data.
// SEED=123 node verify/sets_unit_test.js replays one randomized run.
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = { window: {}, console, Date, Math, JSON }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'liftly-sync.js'), 'utf8'), ctx);
const S = ctx.window.LiftlySync; let pass = 0, fail = 0;
const chk = (n, ok, d) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' — ' + String(JSON.stringify(d)).slice(0, 900))); };
const J = JSON.stringify, C = (x) => JSON.parse(J(x));
const st = (id, w, x = {}) => ({ weight: String(w), reps: '8', rpe: '', type: 'Normal', done: false, id, ...x });
const dn = (id, w, at = '1', x = {}) => st(id, w, { done: true, rir: 2, rpe: '8', doneAt: at, editedAt: at, ...x });
const doc = (rows, x = {}) => ({ workouts: [{ id: 'w', name: 'Push', source: 'custom', exercises: [{ id: 'e', name: 'Bench', sets: rows.length, reps: '6-10' }] }], sessions: { w: { startedAt: null, sets: { e: rows }, notes: {} } }, activeId: 'w', ...x });
const M = (l, r, b) => JSON.parse(S.mergeLogger(J(l), J(r), b ? J(b) : undefined, false));
const both = (l, r, b) => { const x = S.mergeRows(C(l), C(r), b && C(b)), y = S.mergeRows(C(r), C(l), b && C(b)); return { x: C(x), sym: J(x) === J(y) }; };
const show = (rows) => rows.map((s) => s.id + ':' + s.weight + (s.done ? '*' : '')).join(' ');
const t = (name, l, r, b, want) => { const o = both(l, r, b); chk(name, show(o.x) === want && o.sym, { got: show(o.x), want, sameFromEitherSide: o.sym }); return o.x; };
const B = [st('p1', 50), st('p2', 50)];
let r;

// the reported problem
r = t('both devices add and complete a different extra set: both kept', [...B, dn('s-1', 60, '2')], [...B, dn('s-2', 62, '3', { rir: 0, rpe: '10', type: 'Failure', target: { reps: 9, rir: 1 } })], B, 'p1:50 p2:50 s-1:60* s-2:62*');
chk('every recorded value stays with its own set', !!r[3] && r[3].rir === 0 && r[3].rpe === '10' && r[3].type === 'Failure' && r[3].target.reps === 9 && r[2].rir === 2 && r[2].rpe === '8', r);
t('one removes a set, the other completes a different one', [st('p1', 50), dn('p2', 50)], [st('p1', 50), st('p3', 50)], [...B, st('p3', 50)], 'p1:50 p2:50* p3:50'.replace(' p3:50', ''));
t('both of those plus an extra set', [dn('p1', 50), st('p3', 50)], [st('p1', 50), dn('p2', 55), dn('p3', 60), dn('s-1', 65)], [...B, st('p3', 50)], 'p1:50* p2:55* p3:60* s-1:65*');
t('a set completed there is not lost to its removal here', [st('p1', 50)], [st('p1', 50), dn('p2', 50)], B, 'p1:50 p2:50*');
t('a set removed after both saw it completed stays removed', [st('p1', 50)], [dn('p1', 50), dn('p2', 50)], [st('p1', 50), dn('p2', 50)], 'p1:50*');
t('completed values corrected there beat a removal here', [st('p1', 50)], [st('p1', 50), dn('p2', 52.5, '4')], [st('p1', 50), dn('p2', 50)], 'p1:50 p2:52.5*');
t('an untouched or only retyped set stays removed', [st('p1', 50)], [st('p1', 50), st('p2', 45, { editedAt: '9' })], B, 'p1:50');
t('several sets added on both', [...B, dn('s-1', 1), st('s-3', 3)], [...B, dn('s-2', 2), dn('s-4', 4)], B, 'p1:50 p2:50 s-1:1* s-2:2* s-3:3 s-4:4*');
t('each removes the other’s last set: one is left, never none', [st('p1', 50)], [st('p2', 50)], B, 'p1:50');

// the same set
t('same set completed on both: the later one, whole', [dn('p1', 60, '2', { rir: 3 }), B[1]], [dn('p1', 62, '3', { rir: 1 }), B[1]], B, 'p1:62* p2:50');
t('completed beats a later uncompleted change', [dn('p1', 60, '2'), B[1]], [st('p1', 70, { editedAt: '9' }), B[1]], B, 'p1:60* p2:50');
t('unticking a set the other device did not touch works', [st('p1', 50, { editedAt: '5' })], [dn('p1', 50)], [dn('p1', 50)], 'p1:50');
t('weight corrected after ticking: the later correction', [dn('p1', 61, '1', { editedAt: '5' })], [dn('p1', 62, '1', { editedAt: '4' })], [dn('p1', 60)], 'p1:61*');
t('same moment, different values: same answer on every device', [dn('p1', 60, '2')], [dn('p1', 62, '2')], [st('p1', 50)], 'p1:62*');

// retries and first contact
{ const l = [...B, dn('s-1', 60)], once = S.mergeRows(C(l), C(B), C(B)), again = S.mergeRows(C(once), C(once), C(B)), third = S.mergeRows(C(l), C(once), C(B)); chk('a retried update adds nothing twice', [once, again, third].every((x) => show(x) === 'p1:50 p2:50 s-1:60*'), [once, again, third].map(show)); }
{ const rows = S.nameSets([st(undefined, 50), st(undefined, 50)].map(C)); chk('two devices opening the same workout agree on its sets', show(C(rows)) === 'p1:50 p2:50' && show(both(rows, S.nameSets([st(undefined, 50), st(undefined, 50)].map(C))).x) === 'p1:50 p2:50'); }
{ const old = (w, d) => { const x = d ? dn('', w) : st('', w); delete x.id; return x; }; t('an open workout from before set ids: ticks on both kept', [old(50, true), old(50)], [old(50), old(55, true)], [old(50), old(50)], 'p1:50* p2:55*'); }
t('no shared history: sets matched, extras kept', [dn('p1', 50), dn('s-1', 60)], [st('p1', 50), dn('p2', 55)], null, 'p1:50* p2:55* s-1:60*');
{ const x = C(S.mergeRows([dn('a', 1), dn('a', 2)], [dn('a', 1)], [])); chk('an id repeated inside one list folds nothing away', x.length === 2 && new Set(x.map((s) => s.id)).size === 2, x); }

// a suggestion for the next set follows the set it was based on
{ const g = (from) => ({ suggestion: { status: 'pending', from, weight: 62.5, reps: 8 } }), base = [st('p1', 50), st('p2', 60), st('p3', 60)];
  let x = both([st('p1', 50), dn('p2', 60), st('p3', 60, g(1))], [st('p2', 60), st('p3', 60)], base); chk('suggestion moves with its source set', x.sym && !!(x.x[1] || {}).suggestion && x.x[1].suggestion.from === 0 && x.x[1].suggestion.weight === 62.5, x);
  x = both([st('p1', 50), dn('p2', 60, '2'), st('p3', 60, g(1))], [st('p1', 50), dn('p2', 70, '3'), st('p3', 60)], base); chk('suggestion dropped when its source set ended up different', x.sym && !x.x[2].suggestion && x.x[1].weight === '70', x);
  x = both([st('p1', 50), dn('p2', 60), st('p3', 60, g(1))], [st('p1', 50), st('p2', 60)], base); chk('a suggestion alone does not bring a removed set back', x.sym && x.x.length === 2, x); }

// exercises and the whole workout document
{ const ex = (...ids) => ids.map((id) => ({ id, name: id, sets: 1, reps: '6-10' })), d = (order, sets) => ({ workouts: [{ id: 'w', name: 'W', exercises: ex(...order) }], sessions: { w: { startedAt: null, notes: {}, sets: Object.fromEntries(order.map((e) => [e, (sets || {})[e] || [st('p1', 50)]])) } }, activeId: 'w' });
  const ids = (x) => x.workouts[0].exercises.map((e) => e.id).join(''), b = d(['a', 'b', 'c']);
  const o = (n, l, rr, want) => { const p = M(l, rr, b), q = M(rr, l, b); chk(n, ids(p) === want && ids(q) === want, [ids(p), ids(q), want]); };
  o('exercise order: a reorder on one device survives an exercise added on the other', d(['c', 'a', 'b']), d(['a', 'b', 'c', 'x']), 'cxab');
  o('exercise order: ticking sets changes no order', d(['a', 'b', 'c'], { b: [dn('p1', 9)] }), d(['a', 'b', 'c'], { c: [dn('p1', 9)] }), 'abc');
  o('exercise order: one added on each device', d(['a', 'b', 'c', 'x']), d(['a', 'b', 'c', 'y']), 'abcxy');
  o('an unused exercise removed on one device stays removed', d(['a', 'c']), d(['a', 'b', 'c'], { a: [dn('p1', 9)] }), 'ac');
  let x = M(d(['a', 'c']), d(['a', 'b', 'c'], { b: [dn('p1', 77)] }), b); chk('an exercise removed here but trained there is kept, with its sets', ids(x) === 'abc' && !!x.sessions.w.sets.b && x.sessions.w.sets.b[0].weight === '77' && x.sessions.w.sets.b[0].done, x);
  x = M(d(['a', 'c']), d(['a', 'b', 'c'], { a: [dn('p1', 9)] }), b); chk('sets of a removed exercise do not linger', !x.sessions.w.sets.b, x.sessions);
  x = M({ workouts: [], sessions: {} }, d(['a', 'b', 'c'], { a: [dn('p1', 9)] }), b); chk('a routine deleted here but trained there is kept', x.workouts.length === 1 && x.sessions.w.sets.a[0].done, x);
  x = M({ workouts: [], sessions: {} }, b, b); chk('a routine deleted here and untouched there stays deleted', !x.workouts.length && !Object.keys(x.sessions).length, x); }
{ const b = doc(B), x = M(doc([...B, dn('s-1', 60)]), doc([...B, dn('s-2', 62)]), b); chk('the stored number of sets matches after both add one', x.workouts[0].exercises[0].sets === 4 && x.sessions.w.sets.e.length === 4, x); }
{ const live = doc([dn('p1', 50), dn('p2', 50), st('p3', 50)]), fresh = doc([st('p1', 50), st('p2', 50), st('p3', 50)]), x = M(doc([dn('p1', 50), dn('p2', 50), dn('p3', 55, '7')]), fresh, live);
  chk('finished there, one more set completed here: that set stays, finished ones do not come back', show(x.sessions.w.sets.e) === 'p1:50 p2:50 p3:55*', x.sessions); }

/* Randomized histories: 3 devices, each often offline, adding, removing, ticking, unticking and correcting sets in two
   exercises, moving and removing exercises, with lost replies and retries. The account behaves like the real one: a save
   only lands on the version the device last merged with. */
{ const start = Number(process.env.SEED) || 1, runs = process.env.SEED ? 1 : 3000; let bad = null, sets = 0, merges = 0, exs = 0;
  for (let seed = start; seed < start + runs && !bad; seed++) {
    let q = seed * 7919 + 17; const rnd = (n) => (q = (q * 1103515245 + 12345) & 0x7fffffff, Math.floor(q / 65536) % n);
    let clock = 0, n = 0; const now = () => String(++clock).padStart(6, '0');
    const mk = () => [1, 2, 3].map((i) => st('p' + i, 40 + i)), base0 = { workouts: [{ id: 'w', name: 'W', exercises: ['a', 'b'].map((id) => ({ id, name: id, sets: 3, reps: '6-10' })) }], sessions: { w: { startedAt: null, notes: {}, sets: { a: mk('a'), b: mk('b') } } }, activeId: 'w' };
    let cloud = J(base0); const dev = [0, 1, 2].map(() => ({ s: C(base0), base: J(base0) })), seen = {}, log = [];
    const info = (e, id) => (seen[e + '/' + id] = seen[e + '/' + id] || { versions: new Set(), unticked: false, removed: [], done: [] });
    ['a', 'b'].forEach((e) => base0.sessions.w.sets[e].forEach((x) => info(e, x.id).versions.add(J(x))));
    const act = (d, di) => {
      const w = d.s.workouts[0], all = d.s.sessions.w.sets, op = w.exercises.length ? rnd(14) : 13, ex = w.exercises[rnd(w.exercises.length || 1)], rows = ex ? all[ex.id] : [], i = rnd(rows.length || 1), x = rows[i], v = x && info(ex.id, x.id);
      if (op < 3) { x.done = true; x.doneAt = x.editedAt = now(); x.reps = String(5 + rnd(8)); x.rir = rnd(5); v.versions.add(J(x)); v.done.push({ di, j: J(x) }); log.push([di, 'tick', ex.id, x.id]); }
      else if (op < 5) { x.weight = String(40 + rnd(60)); x.editedAt = now(); v.versions.add(J(x)); if (x.done) v.done.push({ di, j: J(x) }); log.push([di, 'edit', ex.id, x.id]); }
      else if (op === 5) { x.done = false; x.editedAt = now(); v.unticked = true; v.versions.add(J(x)); log.push([di, 'untick', ex.id, x.id]); }
      else if (op < 9) { const y = st('s-' + now() + di, 50 + rnd(40)); rows.push(y); ex.sets = rows.length; sets++; info(ex.id, y.id).versions.add(J(y)); log.push([di, 'add', ex.id, y.id]); }
      else if (op < 11) { if (rows.length > 1) { v.removed.push(J(x)); rows.splice(i, 1); ex.sets = rows.length; log.push([di, 'remove', ex.id, x.id]); } }
      else if (op === 11) { w.exercises.reverse(); log.push([di, 'reorder']); }
      else if (op === 12) { if (w.exercises.length > 1) { rows.forEach((y) => info(ex.id, y.id).removed.push(J(y))); w.exercises.splice(w.exercises.indexOf(ex), 1); delete all[ex.id]; exs++; log.push([di, 'remove exercise', ex.id]); } }
      else { const id = 'x' + now() + di; w.exercises.push({ id, name: id, sets: 3, reps: '6-10' }); all[id] = mk(); all[id].forEach((y) => info(id, y.id).versions.add(J(y))); exs++; log.push([di, 'add exercise', id]); }
    };
    const sync = (d, lose) => { if (J(d.s) === cloud && d.base === cloud) return; const m = S.mergeLogger(J(d.s), cloud, d.base, false); merges++; cloud = m; d.s = JSON.parse(m); if (!lose) d.base = m; };
    for (let k = 0; k < 40; k++) { const di = rnd(3); act(dev[di], di); if (!rnd(3)) { const di2 = rnd(3); sync(dev[di2], !rnd(4)); } }
    for (let k = 0; k < 3; k++) dev.forEach((d) => sync(d)); // everyone back online
    const end = JSON.parse(cloud), err = [];
    if (!dev.every((d) => J(d.s) === cloud)) err.push('devices differ');
    const exIds = end.workouts[0].exercises.map((e) => e.id); if (exIds.slice().sort().join() !== Object.keys(end.sessions.w.sets).sort().join() || new Set(exIds).size !== exIds.length) err.push('exercises and their sets do not match');
    exIds.forEach((e) => { const rows = end.sessions.w.sets[e], ids = rows.map((x) => x.id); if (new Set(ids).size !== ids.length) err.push('duplicate set ' + e); if (!rows.length) err.push('no sets'); if (end.workouts[0].exercises.find((z) => z.id === e).sets !== rows.length) err.push('set count ' + e);
      if (rows.some((x) => /^s-/.test(x.id)) && ids.filter((x) => /^s-/.test(x)).join() !== ids.filter((x) => /^s-/.test(x)).sort().join()) err.push('added sets out of order ' + ids);
      rows.forEach((x) => { if (!info(e, x.id).versions.has(J(x))) err.push('mixed values ' + e + '/' + x.id); }); });
    Object.keys(seen).forEach((k) => { const [e, id] = k.split('/'), v = seen[k], x = (end.sessions.w.sets[e] || []).find((y) => y.id === id);
      if (!x && !v.removed.length) err.push('lost, never removed: ' + k);
      if (x && v.done.length && !v.unticked && !v.removed.length && !x.done) err.push('completion lost: ' + k);
      // gone although completed: only if someone removed it while looking at that completed version or a later one
      if (!x && v.done.length && !v.unticked && !v.removed.some((j) => JSON.parse(j).done)) err.push('completed set removed unseen: ' + k); });
    if (err.length) bad = { seed, err, log: log.slice(-12) };
  }
  chk(`${runs.toLocaleString()} random three-device histories (${sets.toLocaleString()} sets added, ${exs.toLocaleString()} exercises added or removed, ${merges.toLocaleString()} merges): nothing lost, doubled or mixed; every device ends the same`, !bad, bad); }
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
