// Unit tests for LiftlyResearch.nextSetRecommendation and equipmentStep (pure functions).
const fs = require('fs'), vm = require('vm');
const ctx = { window: {}, console, Date, Math, JSON };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(require('path').join(__dirname, '..', 'liftly-research.js'), 'utf8'), ctx);
const R = ctx.window.LiftlyResearch;
let pass = 0, fail = 0;
function chk(name, ok, detail) { if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' — ' + JSON.stringify(detail))); }
const N = o => R.nextSetRecommendation(Object.assign({ step: 2.5, targetRir: 2, range: [8, 10] }, o));

// matches target
let r = N({ weight: 60, reps: 8, rir: 2, targetReps: 8 });
chk('on target: same weight and reps', r.weight === 60 && r.reps === 8 && r.change === 'none' && /On target/.test(r.reason), r);
r = N({ weight: 60, reps: 10, rir: 0, targetReps: 8 });
chk('went to failure for 10 (same capacity): back to 8 at target RIR', r.weight === 60 && r.reps === 8 && r.headroom === 0, r);

// easier than expected, within range: reps first
r = N({ weight: 60, reps: 8, rir: 3, targetReps: 8 });
chk('1 more rep left than planned → 9 reps, same weight', r.weight === 60 && r.reps === 9 && r.change === 'reps-up' && /You did 8 with 3 reps left\. At this week's 2 reps left, 60 kg is about 9 reps, inside your 8–10 range/.test(r.reason), r);
r = N({ weight: 60, reps: 8, rir: 4, targetReps: 8 });
chk('2 reps headroom → 10 reps (top of range), same weight', r.weight === 60 && r.reps === 10, r);

// Phase 1 regression: the reason describes what decided the suggestion (reported: "8 reps of headroom" + "drop")
r = N({ weight: 57.5, reps: 10, rir: 2, targetReps: 1, targetRir: 3, range: [10, 14], step: 5 });
chk('reported case: numbers unchanged (52.5 kg × 13, weight-down, headroom field 8)', r.weight === 52.5 && r.reps === 13 && r.change === 'weight-down' && r.headroom === 8, r);
chk('reported case: reason explains it (about 9 reps at 3 left, just below 10–14, ease to 52.5 × 13)', r.reason === "You did 10 with 2 reps left. At this week's 3 reps left, 57.5 kg is about 9 reps, just below your 10–14 range, so ease to 52.5 kg × 13.", r.reason);
['headroom', 'Harder than planned'].forEach(function (w) { chk('no reason says "' + w + '" any more', [[57.5,10,2,1,3],[60,8,3,8,2],[60,9,1,9,2],[60,9,4,8,2],[0,10,5,10,2]].every(function (a) { var q = N({ weight: a[0], reps: a[1], rir: a[2], rirPlus: a[2] >= 5, targetReps: a[3], targetRir: a[4], range: [8, 12], step: a[0] > 0 ? 2.5 : 0 }); return q && q.reason.indexOf(w) < 0; })); });
r = N({ weight: 60, reps: 9, rir: 4, targetReps: 8 });
chk('going up says why: about 11 reps, just above the range', /60 kg is about 11 reps, just above your 8–10 range, so go up to 62\.5 kg × 9/.test(r.reason), r.reason);

// harder than expected, within range
r = N({ weight: 60, reps: 9, rir: 1, targetReps: 9 });
chk('1 fewer rep left than planned → 8 reps, same weight', r.weight === 60 && r.reps === 8 && r.change === 'reps-down' && /You did 9 with 1 rep left\. At this week's 2 reps left, 60 kg is about 8 reps/.test(r.reason), r);

// top of the range → weight up
r = N({ weight: 60, reps: 10, rir: 4, targetReps: 10 });
chk('above range → weight up by whole steps', r.change === 'weight-up' && r.weight > 60 && (r.weight - 60) % 2.5 === 0 && r.reps >= 8 && r.reps <= 10, r);
chk('weight up stays within +15%', r.weight <= 60 * 1.15, r);
r = N({ weight: 60, reps: 10, rir: 3, targetReps: 10 });
chk('just above range: one step (62.5) and reps re-solved in range', r.weight === 62.5 && r.reps >= 8 && r.reps <= 10, r);

// bottom of the range → weight down
r = N({ weight: 60, reps: 6, rir: 0, targetReps: 8 });
chk('below range → weight down', r.change === 'weight-down' && r.weight < 60 && r.reps >= 8 && r.reps <= 10 && r.weight >= 60 * 0.85, r);
chk('reason mentions the range', /below your 8–10 range/.test(r.reason), r.reason);

// large differences are capped at 15%
r = N({ weight: 100, reps: 10, rir: 5, targetReps: 5, range: [4, 6] });
chk('huge headroom capped at +15% (≤115 kg)', r.weight <= 115 && r.weight > 100 && /limited to a 15% change/.test(r.reason), r);
r = N({ weight: 100, reps: 2, rir: 0, targetReps: 8, range: [8, 10] });
chk('huge miss capped at −15% (≥85 kg)', r.weight >= 85 && r.weight < 100, r);

// 5+ RIR is a lower bound
r = N({ weight: 40, reps: 10, rir: 5, targetReps: 10 });
chk('5+ marks a minimum and says choose', r.lowerBound === true && /minimum/.test(r.reason), r);
r = N({ weight: 40, reps: 8, rir: 5, targetReps: 8, range: [8, 12] });
chk('5+ inside range says "or more"', r.lowerBound && /or more/.test(r.reason) && r.weight === 40, r);

// equipment steps
r = N({ weight: 20, reps: 12, rir: 4, targetReps: 12, range: [10, 12], step: 2 });
chk('dumbbell step 2 kg: 22 kg', r.weight === 22 && r.change === 'weight-up', r);
r = N({ weight: 50, reps: 12, rir: 4, targetReps: 12, range: [10, 12], step: 5 });
chk('machine step 5 kg: 55 kg', r.weight === 55, r);
r = N({ weight: 12.5, reps: 12, rir: 4, targetReps: 12, range: [10, 12], step: 2.5 });
chk('one step >15% (12.5→15 is +20%): weight stays, reps absorb', r.weight === 12.5 && /more than 15% heavier/.test(r.reason) && r.reps === 14, r);
r = N({ weight: 22.5, reps: 12, rir: 4, targetReps: 12, range: [10, 12], step: 5 });
chk('steps count from today\'s weight even off-grid (22.5→ stays; 27.5 is +22%)', r.weight === 22.5, r);
r = N({ weight: 60, reps: 12, rir: 4, targetReps: 12, range: [10, 12], step: 5 });
chk('machine 60 → 65 kg', r.weight === 65, r);

// overshoot: one step drops below the range
r = N({ weight: 40, reps: 11, rir: 2, targetReps: 10, range: [10, 11], step: 5, targetRir: 1 });
chk('step overshoots below range → keep weight, top of range', r.weight === 40 && r.reps === 11 && /would drop you below 10 reps/.test(r.reason), r);

// bodyweight
r = N({ weight: 0, reps: 8, rir: 4, targetReps: 8, step: 2.5 });
chk('bodyweight: +2 reps max, no weight', r.weight === 0 && r.reps === 10 && r.change === 'reps-up', r);
r = N({ weight: '', reps: 8, rir: 5, targetReps: 8 });
chk('bodyweight 5+ capped at +2', r.reps === 10 && /or more/.test(r.reason), r);
r = N({ weight: 0, reps: 6, rir: 0, targetReps: 8 });
chk('bodyweight hard → −2 reps', r.reps === 4 && r.change === 'reps-down', r);
r = N({ weight: 0, reps: 12, rir: 3, targetReps: 10, range: [8, 10] });
chk('bodyweight past top of range: suggests adding load next session', r.reps === 13 && /add load next session/.test(r.reason), r);
r = N({ weight: 10, reps: 8, rir: 4, targetReps: 8, step: 0 });
chk('step 0 = reps only', r.weight === 10 && r.reps === 10, r);

// single-number rep target
r = N({ weight: 50, reps: 10, rir: 3, targetReps: 10, range: [10, 10] });
chk('single rep target "10" gives room 8–12', r.weight === 50 && r.reps === 11 && r.band[0] === 8 && r.band[1] === 12, r);

// fractional RIR from RPE 8.5
r = N({ weight: 60, reps: 8, rir: 1.5, targetReps: 8 });
chk('RPE 8.5 (1.5 RIR): half a rep is not a reason to change weight', r.weight === 60 && r.reps === 8, r);

// missing input
chk('no RIR → null', N({ weight: 60, reps: 8, targetReps: 8 }) === null);
chk('no reps → null', N({ weight: 60, reps: 0, rir: 2, targetReps: 8 }) === null);
r = R.nextSetRecommendation({ weight: 60, reps: 8, rir: 2 });
chk('defaults (target RIR 2, step 0 → reps only)', r && r.reps === 8, r);

// never below zero weight
r = N({ weight: 2.5, reps: 2, rir: 0, targetReps: 10, range: [10, 12] });
chk('cannot step below zero weight', r.weight > 0, r);

// equipment step defaults
chk('barbell 2.5', R.equipmentStep('Barbell Bench Press') === 2.5);
chk('dumbbell 2.5', R.equipmentStep('Incline Dumbbell Press') === 2.5);
chk('machine 5', R.equipmentStep('Leg Press') === 5 && R.equipmentStep('Lat Pulldown') === 5 && R.equipmentStep('Triceps Pushdown') === 5);
chk('dumbbell bench is dumbbell', R.equipmentStep('Dumbbell Bench Press') === 2.5);

// purity: same input same output, input not mutated
const inp = { weight: 60, reps: 10, rir: 4, targetReps: 10, range: [8, 10], step: 2.5, targetRir: 2 }, copy = JSON.stringify(inp);
const a = JSON.stringify(R.nextSetRecommendation(inp)), b = JSON.stringify(R.nextSetRecommendation(inp));
chk('pure: deterministic and input unchanged', a === b && JSON.stringify(inp) === copy);

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
