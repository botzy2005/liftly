// Unit tests: one workout finished on two devices becomes one history entry (liftly-sync.js, pure functions). No network,
// no real data. SEED=123 node verify/finish_unit_test.js replays one randomized run.
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = { window: {}, console, Date, Math, JSON }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'liftly-sync.js'), 'utf8'), ctx);
const S = ctx.window.LiftlySync, J = JSON.stringify, C = (x) => JSON.parse(J(x)); let pass = 0, fail = 0;
const chk = (n, ok, d) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' — ' + String(J(d)).slice(0, 900))); };
// the app's own count (sessionStats in liftly-app.js, read from the file so it cannot drift from it)
const src = fs.readFileSync(path.join(__dirname, '..', 'liftly-app.js'), 'utf8'), fn = src.slice(src.indexOf('  function sessionStats('), src.indexOf('  function previousSet('));
const stats = new Function('num', fn + '; return historyStats;')((v) => Number(v) || 0);
const T0 = Date.parse('2026-12-20T10:00:00Z'), at = (min) => new Date(T0 + min * 6e4).toISOString();
const st = (id, kg, x = {}) => ({ weight: String(kg), reps: '8', rpe: '', type: 'Normal', done: false, id, ...x });
const dn = (id, kg, min, x = {}) => st(id, kg, { done: true, rir: 2, rpe: '8', doneAt: at(min), editedAt: at(min), ...x });
const H = (id, min, ex, x = {}) => { const exercises = Object.entries(ex).map(([k, sets]) => ({ id: k, name: k, sets })); return { id, name: 'Push', workoutId: 'w', run: T0, date: at(min), duration: min * 60, ...stats(exercises), exercises, ...x }; };
const docs = (list) => { const o = {}; list.forEach((h) => { const k = 'hist-' + h.date.slice(0, 7); (o[k] = o[k] || []).push(h); }); Object.keys(o).forEach((k) => { o[k] = J(o[k]); }); return o; };
const flat = (o) => Object.keys(o).filter((k) => /^hist-/.test(k)).sort().flatMap((k) => JSON.parse(o[k]));
const M = (l, r, b) => S.mergeDocs(docs(l), docs(r), docs(b || []), null, stats);
const show = (h) => h.exercises.map((e) => e.id + '[' + e.sets.map((s) => s.id + ':' + s.weight + (s.done ? '*' : '')).join(' ') + ']').join(' ');
const both = (x, y, b) => { const p = flat(M([x], [y], b)), q = flat(M([y], [x], b)); return { p, sym: J(p) === J(q) }; };
const one = (n, x, y, want) => { const o = both(x, y); chk(n, o.sym && o.p.length === 1 && show(o.p[0]) === want, { got: o.p.map(show), want, sameFromEitherSide: o.sym }); return o.p[0]; };
const two = (n, x, y) => { const o = both(x, y); chk(n, o.p.length === 2 && [x, y].every((h) => o.p.some((g) => J(g) === J(h))), o.p.map(show)); };

const p1 = dn('p1', 50, 5), p2 = dn('p2', 52, 10), p3 = dn('p3', 54, 15, { rir: 0, rpe: '10', type: 'Failure', target: { reps: 9, rir: 1 } }), x1 = dn('s-1', 40, 20);
let h = one('finished on both, one had more sets: one entry with all of them', H('h-2', 30, { a: [p1, p2, p3] }), H('h-1', 12, { a: [p1, p2, st('p3', 50)] }), 'a[p1:50* p2:52* p3:54*]');
chk('its totals, end and duration are right', h.id === 'h-1' && h.sets === 3 && h.volume === 8 * 156 && h.date === at(30) && h.duration === 1800, h);
chk('weight, reps, RIR, RPE, type and target are kept', J(h.exercises[0].sets[2]) === J(p3), h);
h = one('different sets completed on each: all kept', H('h-1', 12, { a: [p1, p2, st('p3', 50)], b: [st('p1', 30)] }), H('h-2', 30, { a: [p1, st('p2', 50), p3, x1], b: [dn('p1', 31, 25)] }), 'a[p1:50* p2:52* p3:54* s-1:40*] b[p1:31*]');
h = one('finished again later without new sets: the first finish is the end', H('h-2', 300, { a: [p1, p2] }), H('h-1', 12, { a: [p1, p2] }), 'a[p1:50* p2:52*]'); chk('… and gives the date and duration', h.date === at(12) && h.duration === 720, h);
one('an exercise added on each device', H('h-1', 12, { a: [p1], b: [dn('p1', 1, 6)] }), H('h-2', 30, { a: [p1], c: [dn('p1', 2, 7)] }), 'a[p1:50*] b[p1:1*] c[p1:2*]');
one('unticked sets and exercises removed on one side do not come back', H('h-2', 30, { a: [p1, p2] }), H('h-1', 12, { a: [p1, st('s-9', 1)], z: [st('p1', 9)] }), 'a[p1:50* p2:52*]');
one('a weight corrected after ticking: the correction', H('h-1', 12, { a: [p1] }), H('h-2', 30, { a: [{ ...p1, weight: '55', editedAt: at(9) }] }), 'a[p1:55*]');
one('the same set ticked on both with the same numbers counts once', H('h-1', 12, { a: [p1, p2] }), H('h-2', 30, { a: [p1, dn('p2', 52, 11)] }), 'a[p1:50* p2:52*]');
h = one('RIR entered on only one of them is kept', H('h-1', 12, { a: [p1, { ...p2, rir: undefined, rpe: '' }] }), H('h-2', 30, { a: [p1, dn('p2', 52, 11)] }), 'a[p1:50* p2:52*]'); chk('… with its value', h.exercises[0].sets[1].rir === 2, h);
one('start times that differ, but a shared ticked set proves it', H('h-1', 12, { a: [p1, p2] }), H('h-2', 30, { a: [p1, st('p2', 50), p3] }, { run: T0 - 999 }), 'a[p1:50* p2:52* p3:54*]');
{ const last = Date.parse('2026-12-31T23:58:00Z'), m = (last - T0) / 6e4, a = dn('p1', 50, m - 9), b = dn('p2', 50, m + 3), o = both(H('h-1', m, { a: [a, st('p2', 50)] }), H('h-2', m + 5, { a: [a, b] })), k = M([H('h-1', m, { a: [a, st('p2', 50)] })], [H('h-2', m + 5, { a: [a, b] })]);
  chk('finished either side of midnight on New Year’s Eve: one entry, in one month', o.sym && o.p.length === 1 && J(Object.keys(k)) === '["hist-2027-01"]', Object.keys(k)); }

{ // exercise notes
  const note = (h, t) => ({ ...h, exercises: h.exercises.map((e) => (t ? { ...e, note: t } : e)) }), A = (t) => note(H('h-1', 12, { a: [p1, p2] }), t), Z = (t) => note(H('h-2', 30, { a: [p1, p3] }), t), said = (x, y) => { const o = both(x, y); return [o.sym, o.p.length, o.p[0].exercises[0].note]; };
  chk('a different note on each device: both kept, the same from either side', J(said(A('elbows in'), Z('felt easy'))) === J([true, 1, 'elbows in\nfelt easy']), said(A('elbows in'), Z('felt easy')));
  chk('a note on one device only is kept', J(said(A(''), Z('felt easy'))) === J([true, 1, 'felt easy']) && J(said(A('felt easy'), Z(''))) === J([true, 1, 'felt easy']));
  chk('the same note is not repeated, also when combined again', said(A('x'), Z('x'))[2] === 'x' && said(both(A('elbows in'), Z('felt easy')).p[0], Z('felt easy'))[2] === 'elbows in\nfelt easy');
  chk('without notes no note is added', !('note' in both(A(''), Z('')).p[0].exercises[0])); }

// never combined
two('the same routine started separately on each device', H('h-1', 12, { a: [p1] }), H('h-2', 30, { a: [dn('p1', 50, 6)] }, { run: T0 + 5000 }));
two('identical numbers a week apart', H('h-1', 12, { a: [p1] }), H('h-2', 10090, { a: [dn('p1', 50, 10085)] }, { run: T0 + 10080 * 6e4 }));
two('the same set completed separately with different numbers: neither is lost', H('h-1', 12, { a: [p1, p2] }), H('h-2', 30, { a: [p1, dn('p2', 60, 25)] }));
two('left open and continued two days later', H('h-1', 12, { a: [p1, p2] }), H('h-2', 2900, { a: [p1, p2, dn('p3', 54, 2890)] }));
two('two different routines', H('h-1', 12, { a: [p1] }), H('h-2', 30, { a: [p1] }, { workoutId: 'w2' }));
{ const old = (id, min) => { const o = C(H(id, min, { a: [p1] })); delete o.run; o.exercises.forEach((e) => { delete e.id; e.sets.forEach((s) => { delete s.id; delete s.editedAt; }); }); return o; }, a = old('h-1', 12), b = old('h-2', 12); two('entries from before this change, even identical ones', a, b);
  const keep = J([a, b]), o = S.mergeDocs({ 'hist-2026-12': keep }, { 'hist-2026-12': keep }, { 'hist-2026-12': keep }, null, stats); chk('existing history is byte for byte unchanged by a sync', o['hist-2026-12'] === keep);
  const mix = S.mergeDocs(docs([H('h-8', 12, { a: [p1, p2] }), a, b]), docs([H('h-9', 30, { a: [p1, p3] }), a, b]), docs([a, b]), null, stats), out = flat(mix); chk('old entries stay as they are when a new pair next to them is combined', out.length === 3 && [a, b].every((h) => out.some((g) => J(g) === J(h))), out.map(show)); }

// retries, deletion, three devices, the open session
{ const a = H('h-1', 12, { a: [p1, p2] }), b = H('h-2', 30, { a: [p1, p3] }), c1 = M([b], [a], []), again = S.mergeDocs(docs([b]), c1, docs([a]), null, stats), third = S.mergeDocs(again, c1, c1, null, stats); chk('a retried save changes nothing', J(flat(again)) === J(flat(c1)) && J(third) === J(c1), [flat(c1), flat(again)].map((x) => x.map(show)));
  const phone = S.mergeDocs(docs([a]), c1, docs([a]), null, stats); chk('the other device ends with the same single entry', J(flat(phone)) === J(flat(c1)));
  chk('deleting the combined entry removes it everywhere', flat(S.mergeDocs({}, c1, c1, null, stats)).length === 0 && flat(S.mergeDocs(c1, {}, c1, null, stats)).length === 0);
  chk('finishing on this device what the account already has', S.foldHistory([b, a], stats).length === 1); const l = [a]; chk('… and nothing is touched when there is nothing to combine', S.foldHistory(l, stats) === l);
  const c = H('h-3', 31, { a: [p1, x1] }), ab = flat(M([a], [b]))[0], ac = flat(M([a], [c]))[0], all = flat(M([ab], [ac], [a])); chk('three devices, two combined at the same time: one entry, nothing lost', all.length === 1 && all[0].sets === 4, all.map(show)); }
{ const lg = (s) => J({ workouts: [{ id: 'w', name: 'Push', exercises: [{ id: 'a', name: 'a', sets: 3 }] }], sessions: s ? { w: { notes: {}, ...s } } : {} }), base = lg({ startedAt: T0, sets: { a: [p1, st('p2', 50), st('p3', 50)] } }), here = lg({ startedAt: T0, sets: { a: [p1, st('p2', 50), p3] } });
  [['with the next session already open there', lg({ startedAt: null, sets: { a: [st('p1', 50), st('p2', 50), st('p3', 50)] } })], ['with no session there', lg(null)]].forEach(([n, there]) => { const w = JSON.parse(S.mergeLogger(here, there, base, false)).sessions.w, two = [H('h-1', 12, { a: [p1, p2] }), H('h-2', 40, w.sets, { run: w.startedAt })], out = S.foldHistory(two, stats);
    chk('finished there, the rest finished here afterwards, ' + n + ': one entry', out.length === 1 && show(out[0]) === 'a[p1:50* p2:52* p3:54*]', [w, out.map(show)]); }); }

/* Randomized: 3 devices train one shared workout, each often offline, and most press Finish. The account only accepts a
   save made on the version last merged with; replies get lost. Some runs change the same set on two devices. */
{ const start = Number(process.env.SEED) || 1, runs = process.env.SEED ? 1 : 4000; let bad = null, fins = 0, single = 0, split = 0;
  for (let seed = start; seed < start + runs && !bad; seed++) {
    let q = seed * 7919 + 17; const rnd = (n) => (q = (q * 1103515245 + 12345) & 0x7fffffff, Math.floor(q / 65536) % n);
    const clash = !rnd(4); let min = 0, uniq = 100; const base = { logger: J({ workouts: [{ id: 'w', name: 'W', exercises: ['a', 'b'].map((id) => ({ id, name: id, sets: 3 })) }], sessions: { w: { startedAt: T0, notes: {}, sets: { a: [dn('p1', 40, 0), st('p2', 40), st('p3', 40)], b: [1, 2, 3].map((i) => st('p' + i, 40)) } } } }), 'hist-2026-12': J([{ id: 'old', name: 'W', workoutId: 'w', date: at(-9999), exercises: [] }]) };
    let cloud = C(base); const dev = [0, 1, 2].map((i) => ({ i, s: C(base), base: C(base), fin: false })), ticks = {};
    const act = (d, finish) => { const lg = JSON.parse(d.s.logger), s = lg.sessions.w; min += rnd(4); if (!s || d.fin) return;
      const e = 'ab'[rnd(2)], rows = s.sets[e], free = rows.filter((x) => !x.done && (clash || !ticks[e + x.id]));
      if ((finish || rnd(5) === 0) && s.startedAt && Object.values(s.sets).flat().some((x) => x.done)) { const hist = JSON.parse(d.s['hist-2026-12']), ex = lg.workouts[0].exercises.map((z) => ({ id: z.id, name: z.name, sets: s.sets[z.id] })); hist.unshift({ id: 'h-' + String(min).padStart(4, '0') + d.i, name: 'W', workoutId: 'w', run: s.startedAt, date: at(min), duration: min * 60, ...stats(ex), exercises: ex }); d.s['hist-2026-12'] = J(S.foldHistory(hist, stats)); delete lg.sessions.w; d.fin = true; fins++; }
      else { let x = free[rnd(free.length || 1)]; if (!x || !rnd(4)) { x = st('s-' + (++uniq), 40); rows.push(x); } Object.assign(x, dn(x.id, 40 + rnd(clash ? 3 : 60), min)); (ticks[e + x.id] = ticks[e + x.id] || []).push(J([x.weight, x.doneAt])); }
      d.s.logger = J(lg); };
    const sync = (d, lose) => { const m = S.mergeDocs(d.s, cloud, d.base, null, stats); cloud = C(m); d.s = C(m); if (!lose) d.base = C(m); };
    for (let k = 0; k < 24; k++) { act(dev[rnd(3)]); if (!rnd(4)) sync(dev[rnd(3)], !rnd(4)); }
    for (let k = 0; k < 3; k++) dev.forEach((d) => sync(d));
    // whatever is still open is finished on the first device
    { const d = dev[0], s = JSON.parse(d.s.logger).sessions.w; if (s && Object.values(s.sets).flat().some((x) => x.done)) { d.fin = false; act(d, true); } }
    for (let k = 0; k < 3; k++) dev.forEach((d) => sync(d));
    const hist = JSON.parse(cloud['hist-2026-12']), mine = hist.filter((x) => x.run != null), err = [];
    if (!dev.every((d) => J(d.s) === J(cloud))) err.push('devices differ'); if (!hist.some((x) => x.id === 'old')) err.push('old entry changed'); if (new Set(mine.map((x) => x.id)).size !== mine.length) err.push('same id twice');
    mine.forEach((x) => { if (J(stats(x.exercises)) !== J({ sets: x.sets, volume: x.volume })) err.push('totals'); x.exercises.forEach((e) => { if (new Set(e.sets.map((s) => s.id)).size !== e.sets.length) err.push('set twice'); }); });
    if (!clash) { if (mine.length > 1) err.push(mine.length + ' entries for one workout'); const have = {}; mine.forEach((x) => x.exercises.forEach((e) => e.sets.forEach((s) => { if (s.done) have[e.id + s.id] = J([s.weight, s.doneAt]); }))); Object.keys(ticks).forEach((k) => { if (mine.length && have[k] !== ticks[k][0]) err.push('lost ' + k); }); }
    if (mine.length === 1) single++; else if (mine.length > 1) split++;
    if (err.length) bad = { seed, clash, err: err.slice(0, 5), got: mine.map((x) => x.id + ' ' + show(x)) };
  }
  chk(`${runs.toLocaleString()} random three-device workouts (${fins.toLocaleString()} finishes → ${single.toLocaleString()} with one entry, ${split} kept apart over conflicting sets): nothing lost, doubled or miscounted; every device ends the same`, !bad, bad); }
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
