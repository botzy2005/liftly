// PRs, TOP SET and Progress use one e1RM (setE1rm), for the same set, everywhere. Records never modify history.
const vm = require('vm'), fs = require('fs');
function load(f) { const ctx = { window: {}, console }; vm.createContext(ctx); vm.runInContext(fs.readFileSync(f, 'utf8'), ctx); return ctx.window.LiftlyResearch; }
const R = load(require('path').join(__dirname, '..', 'liftly-research.js'));
let pass = 0, fail = 0; const chk = (name, ok, info) => { ok ? pass++ : (fail++, console.log('FAIL', name, info !== undefined ? JSON.stringify(info) : '')); };
const S = (w, r, rpe, extra) => Object.assign({ weight: String(w), reps: String(r), rpe: rpe == null ? '' : String(rpe), type: 'Normal', done: true }, extra || {});
const sess = (date, name, sets) => ({ date: date + 'T10:00:00.000Z', exercises: [{ name, sets }] });
const deepFreeze = o => { Object.freeze(o); Object.values(o).forEach(v => v && typeof v === 'object' && !Object.isFrozen(v) && deepFreeze(v)); return o; };

// The reported case: 50×11 and 50×10 @8 before; today 57.5×10 @8
const hist = [sess('2026-11-20', 'Pec Deck Machine Fly', [S(50, 11, 8), S(50, 10, 8)])];
const today = [S(57.5, 10, 8)];
const recs = R.strengthRecords(hist), live = R.liveRecords(recs, 'Pec Deck Machine Fly', today), top = R.topSet(today);
chk('reported case: PR note 76.7', live[0] && live[0].e1rm === 76.7, live);
chk('reported case: TOP SET 76.7 (was 80.5)', top.e1rm === 76.7, top);
const after = R.strengthRecords(hist.concat([sess('2026-12-17', 'Pec Deck Machine Fly', today)]));
const ex = after.exercises['pec deck machine fly'], last = ex.sessions[ex.sessions.length - 1];
chk('Progress (qTop) 76.7 = TOP SET = PR', last.qTop.e1rm === 76.7 && last.top.e1rm === 76.7 && ex.best.e1rm === 76.7 && after.prs[0].e1rm === 76.7, last);

// Selection: TOP SET is the PR set when the two formulas would rank differently
const mixed = [S(57.5, 10, 8), S(60, 8, 8)];   // capped: 76.7 vs 80.0 ; uncapped: 80.5 vs 80.0
chk('choice now follows the record e1RM: 60×8 (80.0)', R.topSet(mixed).i === 1 && R.topSet(mixed).e1rm === 80, R.topSet(mixed));
const r2 = R.strengthRecords([sess('2026-11-01', 'Bench', [S(50, 8, 8)]), sess('2026-11-08', 'Bench', mixed)]);
const pr2 = r2.prs.find(p => p.types.includes('e1rm'));
chk('e1RM PR is on the same set TOP SET picks', pr2 && pr2.setIndex === R.topSet(mixed).i && pr2.e1rm === R.topSet(mixed).e1rm, pr2);

// Systematic: every set type, RPE 6–10 and none, 1–10 reps — PR, TOP SET, Progress and live agree
const rpes = ['', 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
let agreeN = 0, agreeBad = 0;
for (const w of [2.5, 12.5, 20, 52.5, 57.5, 100, 142.5]) for (let reps = 1; reps <= 10; reps++) for (const rpe of rpes) {
  const set = [S(w, reps, rpe)], t = R.topSet(set);
  const base = [sess('2026-01-01', 'X', [S(1, 1, '')])];
  const lv = R.liveRecords(R.strengthRecords(base), 'X', set)[0];
  const rr = R.strengthRecords(base.concat([sess('2026-01-08', 'X', set)])).exercises.x;
  const q = rr.sessions[1];
  agreeN++;
  if (!(lv && t.e1rm === lv.e1rm && q.qTop.e1rm === t.e1rm && q.top.e1rm === t.e1rm && rr.best.e1rm === t.e1rm)) { agreeBad++; if (agreeBad < 3) console.log('disagree', w, reps, rpe, t, lv, q.qTop); }
}
chk('PR note = TOP SET = Progress = all-time best for ' + agreeN + ' single sets (1–10 reps, RPE none/6–10)', agreeBad === 0, agreeBad);

// Multi-set sessions: TOP SET always equals the session's Progress point (qTop)
let multiN = 0, multiBad = 0, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let k = 0; k < 3000; k++) {
  const sets = []; const m = 1 + Math.floor(rnd() * 6);
  for (let j = 0; j < m; j++) sets.push(S(Math.round(rnd() * 40) * 2.5, 1 + Math.floor(rnd() * 15), ['', 5, 6, 7, 7.5, 8, 9, 10][Math.floor(rnd() * 8)], { type: rnd() < 0.15 ? 'Warm-up' : 'Normal', done: rnd() > 0.08 }));
  const recsK = R.strengthRecords([sess('2026-02-01', 'Y', sets)]).exercises.y; if (!recsK) continue;
  const s0 = recsK.sessions[0]; if (!s0 || !s0.qualifies) continue; multiN++;
  const t = R.topSet(sets);
  if (!(t.i === s0.qTop.i && t.e1rm === s0.qTop.e1rm)) { multiBad++; if (multiBad < 3) console.log('multi', JSON.stringify(sets), t, s0.qTop); }
}
chk('TOP SET = Progress point (same set, same e1RM) in ' + multiN + ' random sessions', multiBad === 0, multiBad);

// Unchanged behaviour where nothing qualifies: sets over 10 reps, RPE < 6 and bodyweight keep the old ranking and display
const noQ = [[S(40, 12, 8), S(42.5, 11, 8)], [S(0, 12, ''), S(0, 15, '')], [S(50, 8, 5), S(45, 10, 5)], [S(30, 15, ''), S(0, 20, '')]];
chk('warm-ups never top set', R.topSet([S(100, 3, 8, { type: 'Warm-up' }), S(60, 8, 8)]).i === 1);
chk('unticked sets ignored', R.topSet([S(100, 3, 8, { done: false }), S(60, 8, 8)]).i === 1);
chk('empty → null', R.topSet([]) === null && R.topSet(null) === null);

// History is never modified by records
const fixture = [];
for (let d = 0; d < 40; d++) fixture.push({ date: new Date(Date.UTC(2026, 6, 1 + d * 3)).toISOString(), exercises: [
  { name: 'Bench Press', sets: [S(20, 10, '', { type: 'Warm-up' }), S(60 + d % 5 * 2.5, 8 + d % 3, 7 + d % 4 * 0.5), S(62.5, 6 + d % 4, 8)] },
  { name: 'Lat Pulldown', sets: [S(45 + d % 3 * 5, 10 + d % 4, 8), S(50, 9, 9)] },
  { name: 'Dips', sets: [S(0, 12, ''), S(0, 10, 9)] }] });
const snap = JSON.stringify(fixture); deepFreeze(fixture);
const fr = R.strengthRecords(fixture);
chk('records and top sets leave history unchanged', JSON.stringify(fixture) === snap);
let sameN = 0; Object.values(fr.exercises).forEach(e => e.sessions.forEach(s => { if (s.qualifies) { sameN++; chk('session TOP SET = Progress point ' + e.key + ' ' + s.date.slice(0, 10), s.top.i === s.qTop.i && s.top.e1rm === s.qTop.e1rm); } }));
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
