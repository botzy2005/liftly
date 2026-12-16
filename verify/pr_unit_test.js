// Unit tests: personal records, top sets and all-time bests (pure functions).
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = { window: {}, console, Date, Math, JSON }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.env.RESEARCH || path.join(__dirname, '..', 'liftly-research.js'), 'utf8'), ctx);
const R = ctx.window.LiftlyResearch; let pass = 0, fail = 0;
const chk = (n, ok, d) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' — ' + JSON.stringify(d))); };
const S = (w, r, rpe = '', type = 'Normal', done = true) => ({ weight: String(w), reps: String(r), rpe, type, done });
const H = (day, exs) => ({ name: 'W', date: `2026-11-${String(day).padStart(2, '0')}T10:00:00.000Z`, exercises: Object.entries(exs).map(([name, sets]) => ({ name, sets })) });
const hist = (...s) => s.slice().reverse(); // app stores newest first
let rec, e;

// first-ever set: baseline only
rec = R.strengthRecords(hist(H(1, { 'Bench Press': [S(60, 8)] })));
e = rec.exercises['bench press'];
chk('first-ever session: baseline best, no PR', e.best.e1rm === 76 && rec.prs.length === 0, rec.prs);
chk('first-ever session: top set recorded', e.sessions[0].top.weight === 60 && e.sessions[0].top.reps === 8 && e.sessions[0].top.e1rm === 76);

// new e1RM PR
rec = R.strengthRecords(hist(H(1, { 'Bench Press': [S(60, 8)] }), H(4, { 'Bench Press': [S(60, 8), S(62.5, 8)] })));
let p = rec.prs.find((x) => x.types.includes('e1rm'));
chk('new e1RM PR detected on the right set', p && p.weight === 62.5 && p.setIndex === 1 && p.e1rm === 79.2, rec.prs);
chk('previous PR and date kept', p && p.prev.e1rm.e1rm === 76 && p.prev.e1rm.date.startsWith('2026-11-01'), p);
chk('all-time best updated', rec.exercises['bench press'].best.e1rm === 79.2);

// rep PR: best weight for a rep count (at least that many reps)
rec = R.strengthRecords(hist(H(1, { 'Squat': [S(100, 5), S(90, 8)] }), H(4, { 'Squat': [S(95, 8)] })));
p = rec.prs[0];
chk('rep PR: 95 × 8 beats 90 kg for 8+ reps (and is also an e1RM PR: 120.3 > 116.7)', p && p.types.includes('reps') && p.types.includes('e1rm') && p.prev.reps.weight === 90, rec.prs);

// heavier set that is not an e1RM PR
rec = R.strengthRecords(hist(H(1, { 'Deadlift': [S(100, 10)] }), H(4, { 'Deadlift': [S(110, 5)] })));
p = rec.prs[0];
chk('heavier set (110×5) is not an e1RM PR (128.3 < 133.3)', p && !p.types.includes('e1rm'), rec.prs);
chk('…but it is a rep PR at 5 reps (110 > 100 for 5+ reps)', p && p.types.includes('reps') && p.reps === 5, p);

// lighter set with more reps is an e1RM PR, not a rep PR at its count unless earlier data
rec = R.strengthRecords(hist(H(1, { 'Row': [S(60, 6)] }), H(4, { 'Row': [S(55, 10)] })));
p = rec.prs[0];
chk('55×10 after 60×6: e1RM PR (73.3 > 72), no rep PR (nothing earlier at 10+ reps)', p && p.types.join() === 'e1rm', rec.prs);

// multiple sets in one workout: one e1RM PR per session, rep PRs not dominated within the session
rec = R.strengthRecords(hist(H(1, { 'Bench Press': [S(60, 8)] }), H(4, { 'Bench Press': [S(62.5, 8), S(65, 8), S(62.5, 6)] })));
const e1 = rec.prs.filter((x) => x.types.includes('e1rm'));
chk('one e1RM PR per session, on the top set (65×8)', e1.length === 1 && e1[0].weight === 65, rec.prs);
chk('dominated sets in the same session are not extra rep PRs', rec.prs.every((x) => x.weight === 65), rec.prs.map((x) => x.weight + 'x' + x.reps));

// warm-up and incomplete sets excluded
rec = R.strengthRecords(hist(H(1, { 'Bench Press': [S(60, 8)] }), H(4, { 'Bench Press': [S(100, 5, '', 'Warm-up'), S(100, 5, '', 'Normal', false), S(60, 8)] })));
chk('warm-up and unfinished sets never make PRs', rec.prs.length === 0 && rec.exercises['bench press'].best.e1rm === 76, rec.prs);
chk('top set ignores warm-up and unfinished sets', rec.exercises['bench press'].sessions[1].top.weight === 60);

// RPE filtering
rec = R.strengthRecords(hist(H(1, { 'Bench Press': [S(60, 8)] }), H(4, { 'Bench Press': [S(70, 8, '5')] })));
chk('RPE below 6 is not counted for records', rec.prs.length === 0, rec.prs);
rec = R.strengthRecords(hist(H(1, { 'Bench Press': [S(60, 8)] }), H(4, { 'Bench Press': [S(62.5, 8, '8')] })));
chk('RPE 8 counted, with 2 reps in reserve in the e1RM (62.5×(1+10/30)=83.3)', rec.prs[0] && rec.prs[0].e1rm === 83.3, rec.prs);
rec = R.strengthRecords(hist(H(1, { 'Bench Press': [S(60, 8)] }), H(4, { 'Bench Press': [S(50, 12)] })));
chk('more than 10 reps is not counted for records', rec.prs.length === 0);

// variations never mix
rec = R.strengthRecords(hist(H(1, { 'Dumbbell Press': [S(20, 8)] }), H(4, { 'Incline Dumbbell Press': [S(30, 8)] })));
chk('variations keep separate records', rec.prs.length === 0 && Object.keys(rec.exercises).length === 2);
rec = R.strengthRecords(hist(H(1, { 'Bench Press': [S(60, 8)] }), H(4, { '  bench   PRESS ': [S(65, 8)] })));
chk('same exercise with different case or spacing shares records', rec.prs.length === 1);

// bodyweight
rec = R.strengthRecords(hist(H(1, { 'Pull-up': [S('', 8)] }), H(4, { 'Pull-up': [S('', 10)] })));
chk('bodyweight: no load PRs, but a top set by reps', rec.prs.length === 0 && rec.exercises['pull-up'].sessions[1].top.reps === 10);

// imported top-set-only sessions count as history
rec = R.strengthRecords(hist({ name: 'VXS', date: '2026-10-01T12:00:00.000Z', source: 'vxs', exercises: [{ name: 'Bench Press', sets: [S(70, 6, '8')], topSetOnly: true }] }, H(4, { 'Bench Press': [S(65, 8)] })));
chk('imported history is the baseline: 65×8 after imported 70×6 @8 is not a PR', rec.prs.length === 0 && rec.exercises['bench press'].best.e1rm === 88.7, rec.prs);

// undated or broken history entries ignored
rec = R.strengthRecords([{ name: 'x' }, null, { date: 'nonsense', exercises: [] }, H(1, { 'Bench Press': [S(60, 8)] })]);
chk('broken entries ignored', rec.exercises['bench press'].best.e1rm === 76);

// live in-session records
rec = R.strengthRecords(hist(H(1, { 'Bench Press': [S(60, 8), S(57.5, 10)] })));
let live = R.liveRecords(rec, 'Bench Press', [S(40, 10, '', 'Warm-up'), S(62.5, 8), S(65, 8), S(60, 8, '', 'Normal', false)]);
chk('live: each set that beats the running best is flagged (62.5 then 65)', live[1] && live[2] && live[1].types.includes('e1rm') && live[2].types.includes('e1rm') && !live[0] && !live[3], live);
chk('live: previous best shown (57.5×10 = 76.7)', live[1].prev.e1rm.e1rm === 76.7, live[1]);
live = R.liveRecords(R.strengthRecords([]), 'Bench Press', [S(100, 5)]);
chk('live: no history means no PR (baseline)', Object.keys(live).length === 0);
live = R.liveRecords(rec, 'Bench Press', [S(60, 9)]);
chk('live: 60×9 is a rep PR (best for 9+ reps was 57.5) and an e1RM PR', live[0] && live[0].types.includes('reps') && live[0].types.includes('e1rm'), live);

// top set ranking uses e1RM, not just weight
const t = R.topSet([S(80, 3), S(70, 8)]);
chk('top set = strongest by e1RM (70×8 = 88.7 beats 80×3 = 88)', t.weight === 70 && t.e1rm === 88.7, t);
const t2 = R.topSet([S(20, 15), S(22.5, 12)]);
chk('top set over 10 reps: ranked, e1RM not shown', t2.weight === 22.5 && t2.e1rm === null, t2);
chk('prQualifies rules', R.prQualifies(S(60, 10)) && !R.prQualifies(S(60, 11)) && !R.prQualifies(S(0, 5)) && R.prQualifies(S(60, 5, '6')) && !R.prQualifies(S(60, 5, '5.5')));

const t3 = R.topSet([S(65, 8, '9'), S(90, 6, '5')]);
chk('top set prefers sets that meet the record rules (RPE 5 set skipped)', t3.weight === 65, t3);
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
