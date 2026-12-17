// Set verdicts (Phase 2): exact rules, the five approved decisions, special cases, hints, exclusivity, purity.
const vm = require('vm'), fs = require('fs'), path = require('path');
const ctx = { window: {}, console }; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'liftly-research.js'), 'utf8'), ctx);
const R = ctx.window.LiftlyResearch;
let pass = 0, fail = 0; const chk = (n, ok, info) => { if (ok) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (info !== undefined ? ' — ' + JSON.stringify(info) : '')); } };
const S = (w, r, rpe, x) => Object.assign({ weight: String(w), reps: String(r), rpe: rpe == null ? '' : String(rpe), type: 'Normal', done: true }, x || {});
const T = (reps, rir) => ({ target: { reps, rir } });
const V = (set, est, extra) => R.setVerdict(Object.assign({ set, estimate: est, hasHistory: true, rir: set.rir != null ? set.rir : (set.rpe !== '' ? Math.min(5, 10 - Number(set.rpe)) : (set.type === 'Failure' ? 0 : null)) }, extra || {}));
const kind = (set, est, extra) => { const v = V(set, est, extra); return v ? v.kind : null; };

// --- rule boundaries (aim 10 with 3 left; estimate 66.7 at 50 kg) ---
const est = 66.7;
chk('10 with 3 left at 50 kg = On plan (meets aim)', kind(S(50, 10, 7, T(10, 3)), est) === 'onplan');
chk('10 with 2 left = On plan (one short counts)', kind(S(50, 10, 8, T(10, 3)), est) === 'onplan');
chk('9 with 2 left = Under (two short)', kind(S(50, 9, 8, T(10, 3)), est) === 'under');
chk('52.5 × 10 with 2 left = Stronger (70.0 ≥ 66.7 + 1.75 = 68.5)', kind(S(52.5, 10, 8, T(10, 3)), est) === 'stronger');
// exact boundary: e1RM equal to the Stronger line counts (rounded to 0.1 as PRs)
const v60 = V(S(60, 6, 8, T(6, 2)), 60 * (1 + 7 / 30));   // e = 60×(1+8/30)=76.0 ; need = est + 2 = 76.0
chk('e1RM exactly equal to estimate + one rep counts as Stronger', v60.kind === 'stronger' && v60.e1rm === 76 && v60.need === 76, v60);
const v60b = V(S(60, 6, 8, T(6, 2)), 60 * (1 + 7 / 30) + 0.1);
chk('0.1 kg short of the line is not Stronger', v60b.kind !== 'stronger', v60b);

// --- decision (a): Stronger vs the estimate BEFORE readiness; readiness only eases the aim ---
const hist = [{ date: '2026-12-01T10:00:00.000Z', exercises: [{ name: 'Bench Press', sets: [S(80, 8, 8)] }] }];
const ready = R.repPlan({ name: 'Bench Press', reps: '6-10' }, hist, 'Ready', { week: 2 }), low = R.repPlan({ name: 'Bench Press', reps: '6-10' }, hist, 'Low energy', { week: 2 });
chk('repPlan exposes the same base estimate on a low-energy day', low.e1rmBase === ready.e1rmBase && Math.abs(low.e1rm - ready.e1rmBase * 0.975) < 1e-9, [low.e1rm, low.e1rmBase]);
chk('low energy eases the aim (fewer target reps at the same weight)', R.targetReps(low, 0, 85).reps <= R.targetReps(ready, 0, 85).reps);
// a set that clears the adjusted line but not the base line must not be purple
const base = ready.e1rmBase, setA = S(82.5, 7, 8, T(6, 2)); // e = 82.5×1.3 = 107.25 ; base 106.67 + 2.75 = 109.4 ; adjusted 104 + 2.75 = 106.75
chk('low-energy day: 82.5 × 7 @2 is NOT Stronger against the base estimate', kind(setA, base) !== 'stronger');
chk('…though it would clear the readiness-adjusted line (proves the choice matters)', R.setE1rm(setA) >= low.e1rm + 82.5 / 30);

// --- decision (b): no verdicts in a deload week ---
chk('deload week: no verdict', V(S(80, 8, 8, T(8, 4)), base, { deload: true }) === null);

// --- decision (c): PR status and verdict are independent ---
const recs = R.strengthRecords(hist), today = [S(82.5, 7, 8, T(6, 2))], live = R.liveRecords(recs, 'Bench Press', today);
chk('82.5 × 7 @8 is an e1RM PR (107.3 > 106.7)…', live[0] && live[0].types.indexOf('e1rm') >= 0, live);
chk('…but its verdict is On plan, not Stronger (needs 109.4)', kind(today[0], base) === 'onplan');
// Stronger without a PR: an older peak of 90 × 8 @8 (120) stays the best; today's 82.5 × 8 @8 (110) beats an estimate of 106.7 by a full rep
const strongerNoPr = S(82.5, 8, 8, T(6, 2));
const histPeak = hist.concat([{ date: '2026-10-01T10:00:00.000Z', exercises: [{ name: 'Bench Press', sets: [S(90, 8, 8)] }] }]);
const livePeak = R.liveRecords(R.strengthRecords(histPeak), 'Bench Press', [strongerNoPr]);
chk('a set can be Stronger without being a PR (below an older peak)', kind(strongerNoPr, 106.7) === 'stronger' && !livePeak[0], livePeak);

// --- decision (e) and priority: Stronger first, then On plan with one-rep tolerance ---
chk('Stronger takes priority when the set also meets the aim', kind(S(52.5, 10, 7, T(10, 3)), est) === 'stronger');
chk('Stronger even when the stored aim was far higher (stale typed-weight aim)', kind(S(57.5, 10, 8, T(14, 3)), est) === 'stronger');

// --- reps left / RPE ---
chk('reps left counts like reps: 9 @3 left = 10 @2 left (both On plan for aim 10 @3)', kind(S(50, 9, 7, T(10, 3)), est) === 'onplan' && kind(S(50, 10, 8, T(10, 3)), est) === 'onplan');
const sk = V(S(50, 9, '', T(10, 3)), est, { rir: null });
chk('reps left skipped: compares reps only (9 ≥ 10 − 1 → On plan), rir null', sk.kind === 'onplan' && sk.rir === null, sk);
chk('reps left skipped: 8 reps vs aim 10 → Under', kind(S(50, 8, '', T(10, 3)), est, { rir: null }) === 'under');
chk('skipped: Stronger still possible via the record e1RM with 0 left (55 × 10 = 73.3)', kind(S(55, 10, '', T(10, 3)), est, { rir: null }) === 'stronger');
const p5 = V(S(50, 10, 5, T(10, 3), { rir: 5 }), est, { rir: 5 });
chk('5+ left: saved as RPE 5, not a record set, never Stronger; counts as 5 for On plan', p5.kind === 'onplan' && p5.eligible === false && p5.rirPlus === true, p5);
chk('5+ left even at a heavy weight is not Stronger (PR rule)', kind(S(60, 10, 5, T(10, 3), { rir: 5 }), est, { rir: 5 }) !== 'stronger');
chk('Failure set: 0 left (10 reps vs aim 9 @2 → 10 ≥ 10 → On plan)', kind(S(80, 10, '', Object.assign(T(9, 2), { type: 'Failure' })), 106.7, { rir: 0 }) === 'onplan');
chk('RPE 8.5 = 1.5 left', V(S(50, 10, 8.5, T(10, 3)), est, { rir: 1.5 }).rir === 1.5);

// --- special cases ---
chk('warm-up: no verdict', V(S(50, 10, 8, Object.assign(T(10, 3), { type: 'Warm-up' })), est) === null);
chk('drop set: no verdict', V(S(40, 12, 8, Object.assign(T(10, 3), { type: 'Drop' })), est) === null);
chk('unticked set: no verdict', V(S(50, 10, 8, Object.assign(T(10, 3), { done: false })), est) === null);
chk('no reps: no verdict', V(S(50, '', 8, T(10, 3)), est) === null);
chk('no stored target (older set): no verdict', V(S(50, 10, 8), est) === null);
chk('first session of an exercise: baseline', kind(S(60, 10, 8, T(10, 3)), null, { hasHistory: false }) === 'baseline');
chk('history but no estimate: On plan / Under only', kind(S(10, 15, 8, T(15, 2)), null, { hasHistory: true }) === 'onplan' && kind(S(10, 10, 8, T(15, 2)), null, { hasHistory: true }) === 'under');
chk('over 10 reps: never Stronger (52.5 × 13 @3)', kind(S(52.5, 13, 7, T(13, 3)), est) === 'onplan');
chk('over 10 reps, even far above the estimate: not Stronger', kind(S(80, 12, 8, T(6, 2)), est) === 'onplan');
chk('bodyweight: On plan / Under only', kind(S(0, 12, 8, T(11, 3)), null) === 'onplan' && kind(S(0, 8, 10, T(11, 2)), null) === 'under');
chk('RPE under 6 typed: not a record set, not Stronger', kind(S(60, 10, 5.5, T(10, 3)), est, { rir: 4.5 }) !== 'stronger');

// --- Under messaging ---
const un = V(S(50, 8, 10, T(10, 3)), est);
chk('Under: "On plan needed 9+ reps with 3 left", below usual (63.3 < 65.0)', un.kind === 'under' && un.onPlanReps === 9 && un.closeToUsual === false, un);
const un2 = V(S(50, 9, 9, T(11, 3)), est);
chk('Under close to usual (65.0 ≥ 66.7 − 1.67)', un2.kind === 'under' && un2.closeToUsual === true, un2);
chk('Under without an e1RM (bodyweight): neutral (closeToUsual null)', V(S(0, 8, 10, T(11, 2)), null).closeToUsual === null);

// --- hints (values from the approved proposal) ---
const H = (set, e, best, step, range, extra) => R.verdictHints({ verdict: V(set, e, extra), best, step, range });
let h = H(S(80, 10, 8, T(9, 3)), 106.7, 106.7, 2.5, [6, 10]);
chk('bench 80 × 10 @2: Stronger hint 82.5 × 7 with 3 left (110), capped by the 10-rep rule', h.stronger.weight === 82.5 && h.stronger.reps === 7 && h.stronger.e1rm === 110 && h.stronger.capByTen && h.stronger.sameMax === 106.7, h);
chk('bench: beat best 106.7 → 82.5 × 6 with 3 left (107.3)', h.best.weight === 82.5 && h.best.reps === 6 && h.best.e1rm === 107.3, h.best);
h = H(S(22.5, 11, 8, T(10, 3)), 30, 30, 2.5, [8, 12]);
chk('dumbbell 22.5 × 11: over 10 reps → heavier weight within range: 25 × 8 @3 (33.3)', h.stronger.overTen && h.stronger.weight === 25 && h.stronger.reps === 8 && h.stronger.e1rm === 33.3, h);
h = H(S(50, 8, 10, T(10, 3)), 66.7, 66.7, 5, [10, 14]);
chk('machine 50 × 8 @0 (10–14 range): 55 × 10 @3 (73.3)', h.stronger.weight === 55 && h.stronger.reps === 10, h);
h = H(S(50, 5, 10, T(8, 2)), 60, 66.7, 2.5, [6, 10]);
chk('same-weight hint when reachable: 50 kg × 6 with 2 left (63.3 ≥ 61.7)', h.stronger.sameWeight === true && h.stronger.weight === 50 && h.stronger.reps === 6 && h.stronger.e1rm === 63.3, h);
h = H(S(57.5, 10, 8, T(1, 3)), 66.7, 76.7, 5, [10, 14]);
chk('Stronger set: no Stronger hint; beat best 76.7 → 62.5 × 10 @3 (83.3)', h.stronger === null && h.best.weight === 62.5 && h.best.reps === 10 && h.best.e1rm === 83.3, h);
chk('beat-best hint obeys the PR rule (> best + 0.05)', h.best.e1rm > 76.7 + 0.05);
h = H(S(10, 15, 8, T(15, 2)), 30, 30, 5, [12, 15]);
chk('range entirely above 10 (12–15): reason "range"', h.stronger && h.stronger.reason === 'range', h);
h = H(S(0, 12, 8, T(11, 3)), null, null, 0, [8, 12]);
chk('bodyweight: reason "bodyweight", no best hint', h.stronger.reason === 'bodyweight' && h.best === null, h);
h = H(S(10, 15, 8, T(15, 2)), null, null, 5, [10, 15], { hasHistory: true });
chk('no estimate: reason "noEstimate"', h.stronger.reason === 'noEstimate', h);
chk('baseline: no hints', JSON.stringify(R.verdictHints({ verdict: { kind: 'baseline' } })) === JSON.stringify({ stronger: null, best: null }));
// every numeric hint really reaches its goal with the shared formula
let hintBad = 0, hintN = 0;
for (const w of [10, 22.5, 50, 57.5, 80, 100]) for (let r = 1; r <= 15; r++) for (const rpe of ['', 6, 7, 8, 9, 10]) for (const range of [[6, 10], [8, 12], [10, 14], [5, 8]]) {
  const set = S(w, r, rpe, T(8, 2)), e0 = w * 1.2, v = V(set, e0); if (!v || v.kind === 'baseline') continue;
  const hh = R.verdictHints({ verdict: v, best: e0 + 3, step: 2.5, range });
  [hh.stronger, hh.best].forEach((x, k) => { if (!x || x.reason) return; hintN++;
    const val = Math.round(R.setE1rm(S(x.weight, x.reps, 10 - x.rir)) * 10) / 10;
    const ok = val === x.e1rm && x.reps >= range[0] && x.reps <= Math.min(10, range[1]) && (k === 0 ? val >= v.need - 1e-9 : val > e0 + 3 + 0.05) && (v.eligible || x.weight > w);
    if (!ok) hintBad++; });
}
chk('every hint (' + hintN + ') reaches its goal with setE1rm, inside the range and the 10-rep limit', hintBad === 0 && hintN > 500, hintBad);

// --- exclusivity and agreement with the written rules over a random grid ---
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let gridN = 0, gridBad = 0;
for (let k = 0; k < 40000; k++) {
  const w = rnd() < 0.1 ? 0 : Math.round(rnd() * 60) * 2.5, r = 1 + Math.floor(rnd() * 16), q = rnd() < 0.15 ? null : Math.floor(rnd() * 6);
  const rpe = q == null ? (rnd() < 0.5 ? '' : String(6 + Math.floor(rnd() * 9) / 2)) : String(10 - q);
  const set = S(w, r, rpe, Object.assign(T(1 + Math.floor(rnd() * 14), Math.floor(rnd() * 4)), { rir: q }));
  const e0 = rnd() < 0.1 ? null : 20 + rnd() * 150, qq = q != null ? q : (rpe !== '' ? Math.min(5, 10 - Number(rpe)) : null);
  const v = R.setVerdict({ set, estimate: e0, hasHistory: true, rir: qq }); gridN++;
  const elig = R.prQualifies(set), e = Math.round(R.setE1rm(set) * 10) / 10, need = e0 != null && w > 0 ? Math.round((e0 + w / 30) * 10) / 10 : null;
  const isS = elig && need != null && e >= need, isO = r + (qq == null ? set.target.rir : qq) >= set.target.reps + set.target.rir - 1;
  const expect = isS ? 'stronger' : isO ? 'onplan' : 'under';
  if (!v || v.kind !== expect || ['stronger', 'onplan', 'under'].indexOf(v.kind) < 0) gridBad++;
}
chk('40,000 random sets: exactly one verdict each, matching the written rules', gridBad === 0, gridBad);

// --- purity ---
const s0 = S(57.5, 10, 8, T(1, 3)), snap = JSON.stringify(s0);
const a1 = JSON.stringify(V(s0, 66.7)), a2 = JSON.stringify(V(s0, 66.7));
R.verdictHints({ verdict: V(s0, 66.7), best: 76.7, step: 5, range: [10, 14] });
chk('deterministic and the set is never modified (nothing stored)', a1 === a2 && JSON.stringify(s0) === snap);
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
