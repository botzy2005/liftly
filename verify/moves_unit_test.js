// Unit test: the man who shows an exercise (liftly-moves.js) and which exercises he is shown for (MAN_SHOWS in liftly-app.js).
// He must never show another movement than the one you opened. No network, no real data.  Run:  node verify/moves_unit_test.js
const fs = require('fs'), path = require('path'), ROOT = process.env.LIFTLY_ROOT || path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const L = read('liftly-app.js').split(/\r?\n/), from = (r, after = -1) => L.findIndex((l, i) => i > after && r.test(l));
const a = from(/^\s*var exercises=\[/), b = from(/^\s*var groups = \[/, a), { exercises, group, groups } = new Function(L.slice(a, b + 1).join('\n') + ';return {exercises,group,groups}')();
const c = from(/^\s*var MAN_SHOWS = \{/), d = from(/^\s*function estimateCard/, c), { MAN_SHOWS, manKey, manMove } = new Function(L.slice(c, d).join('\n') + ';return {MAN_SHOWS,manKey,manMove}')();
const window = {}; new Function('window', 'matchMedia', read('liftly-moves.js'))(window, () => ({ matches: false })); const M = window.LiftlyMoves, ids = Object.keys(M.lifts);
let pass = 0, fail = 0;
const eq = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' — got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want))); };

// the names
const names = ids.flatMap((id) => (MAN_SHOWS[id] || []).flatMap((l) => l.split(', ').map((n) => [n, id]))), lib = new Set(exercises.map(manKey)), TYPED = ['Back Squat', 'Squat', 'Hip Thrust', 'Calf Raise', 'Bench Press', 'Dip', 'Cable Fly', 'Deadlift', 'Bent-Over Row', 'Shrug', 'Overhead Press', 'Lateral Raise', 'Skull Crusher'];
eq('every movement belongs to exercises, and every exercise to a movement he has', [Object.keys(MAN_SHOWS).sort(), ids.length >= 37], [ids.slice().sort(), true]);
eq('no exercise has two movements', names.filter(([n], i) => names.findIndex(([m]) => manKey(m) === manKey(n)) !== i), []);
eq('every name is one of Liftly’s, or a short form people type', names.map(([n]) => n).filter((n) => !lib.has(manKey(n)) && !TYPED.includes(n)), []);
eq('he lights up the muscle the sets count for', names.filter(([n, id]) => group(n) !== M.lifts[id].main).map(([n]) => n), []);
eq('the name of each movement finds that movement', ids.filter((id) => { const m = manMove(names.find(([, x]) => x === id)[0]); return !m || m[0] !== id || m[1] !== 0; }), []);
for (const [n, want] of [['pull ups', 'pullup'], ['BENCH PRESS', 'bench'], ['Push ups', 'pushup'], ['barbell  row', 'row'], ['Skull Crushers', 'skull'], ['Leg Press', 'legpress'], ['hip thrusts', 'thrust']]) eq('"' + n + '" is found', (manMove(n) || [])[0], want);
eq('a near relative is told apart', [manMove('Chin-up'), manMove('Smith Machine Squat')], [['pullup', 1], ['squat', 1]]);
eq('another movement keeps the figure', ['Front Squat', 'Goblet Squat', 'Hack Squat', 'Walking Lunge', 'Seated Leg Curl', 'Seated Calf Raise', 'Leg Press Calf Raise', 'Single-Leg Press', 'Sumo Deadlift', 'Kettlebell Swing', 'Reverse Curl', 'Preacher Curl', 'Close-Grip Bench Press', 'Side Plank', 'Hanging Leg Raise', 'Tyre flip', '', 'constructor'].filter(manMove), []);

// each movement
const len = (v) => Math.hypot(...v), sub = (p, q) => p.map((x, i) => x - q[i]), bad = { steps: [], words: [], muscles: [], reach: [], floor: [], numbers: [], jumps: [] };
for (const id of ids) {
  const m = M.lifts[id], S = m.steps, main = groups.indexOf(m.main) + 1; let prev = null;
  if (S.some((s, i) => s[3] !== S[(i + S.length - 1) % S.length][4] || !(s[2] > 0)) || !S[m.effort][0] || !(m.still >= 0 && m.still <= 1)) bad.steps.push(id);
  if (S.slice(0, 3).some((s) => !s[0] || !/^[A-Z].*\.$/.test(s[1]) || s[1].length > 42) || S.slice(3).some((s) => s[0])) bad.words.push(id);
  if (m.work[main] !== 1 || (Object.keys(m.work).length > 1) !== !!m.help) bad.muscles.push(id);
  for (let i = 0; i <= 40; i++) {
    const p = M.solve(id, i / 40), r = p.r, at = [r.R.p, r.L.p, r.R.foot, r.L.foot, r.R.knee, r.L.knee, r.R.m, r.L.m];
    if (!p.q.flat().concat(p.at, p.parts.flatMap((k) => k.p.concat(k.q))).every(Number.isFinite)) { bad.numbers.push(id); break; }
    if (Math.max(...r.off) > .012) bad.reach.push(id + ' ' + i); // a hand beside the bar or a foot beside its place
    if (Math.min(r.R.foot[1], r.L.foot[1]) < .02) bad.floor.push(id + ' ' + i);
    if (prev && at.some((v, k) => len(sub(v, prev[k])) > .09)) bad.jumps.push(id + ' ' + i); prev = at;
  }
}
eq('each round of steps closes: every step begins where the one before ended', bad.steps, []);
eq('three steps in short whole sentences', bad.words, []);
eq('his main muscle is bright, and the others are named', bad.muscles, []);
eq('hands and feet reach where they should, in 41 moments of every movement', bad.reach, []);
eq('no foot goes through the floor', bad.floor, []);
eq('every position can be drawn', bad.numbers, []);
eq('no knee, elbow, hand or foot jumps', bad.jumps, []);
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
