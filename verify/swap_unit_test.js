// Unit tests: what can stand in for an exercise (liftly-research.js), and a swap for one day on two devices (liftly-sync.js).
// Pure functions, no network, no real data. Run:  node verify/swap_unit_test.js
const fs = require('fs'), path = require('path'), ROOT = process.env.LIFTLY_ROOT || path.join(__dirname, '..');
const L = fs.readFileSync(path.join(ROOT, 'liftly-app.js'), 'utf8').split(/\r?\n/), a = L.findIndex((l) => /^\s*var exercises=\[/.test(l)), b = L.findIndex((l, i) => i > a && /^\s*var groups = \[/.test(l));
const { exercises, group } = new Function(L.slice(a, b + 1).join('\n') + ';return {exercises,group}')();
const win = {}; new Function('window', fs.readFileSync(path.join(ROOT, 'liftly-research.js'), 'utf8'))(win); new Function('window', fs.readFileSync(path.join(ROOT, 'liftly-sync.js'), 'utf8'))(win);
const R = win.LiftlyResearch, S = win.LiftlySync, names = [...new Set(exercises)], lib = names.map((n) => ({ name: n, group: group(n) }));
let pass = 0, fail = 0; const eq = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' — got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want))); };
const get = (n, o) => R.standIns(n, lib, o), just = (n, o) => get(n, o).map((x) => x.name);

// the list itself
eq('every stand-in is an exercise Liftly knows', R.moves.flat().filter((n) => !names.includes(n)), []);
eq('no movement names an exercise twice', R.moves.filter((l) => new Set(l).size !== l.length).map((l) => l[0]), []);
const lifts = lib.filter((x) => !/Olympic|Mobility|Forearms/.test(x.group));
eq('every lift gets at least three suggestions', lifts.filter((x) => get(x.name).length < 3).map((x) => x.name), []);
eq('never itself, never twice, never more than six', lib.filter((x) => { const l = just(x.name); return l.includes(x.name) || new Set(l).size !== l.length || l.length > 6; }).map((x) => x.name), []);
// someone is standing at it: something else has to be at the top
eq('the first suggestion never needs the same machine when there is another way', lifts.filter((x) => { const g = R.gear(x.name), l = get(x.name); return g && l.length && l[0].gear === g && l.some((y) => y.gear && y.gear !== g); }).map((x) => x.name), []);
for (const [n, want] of [['Barbell Bench Press', 'Flat Dumbbell Press'], ['Lat Pulldown', 'Pull-up'], ['Seated Cable Row', 'Chest-Supported Dumbbell Row'], ['Leg Press', 'Smith Machine Squat'], ['Romanian Deadlift', 'Dumbbell Romanian Deadlift'], ['Triceps Pushdown', 'EZ-Bar Skull Crusher'], ['Dumbbell Lateral Raise', 'Cable Lateral Raise'], ['Face Pull', 'Reverse Pec Deck']]) eq(n + ': first ' + want, just(n)[0], want);
// what you need for it
for (const [n, want] of [['Barbell Row', 'Barbell'], ['Conventional Deadlift', 'Barbell'], ['Front Squat', 'Barbell'], ['Pendlay Row', 'Barbell'], ['Goblet Squat', 'Dumbbells'], ['Hammer Curl', 'Dumbbells'], ['Leg Press', 'Machine'], ['Pec Deck Fly', 'Machine'], ['Assisted Pull-up', 'Machine'], ['Lat Pulldown', 'Pulldown machine'], ['Face Pull', 'Cable'], ['Triceps Pushdown', 'Cable'], ['Push-up', 'Body weight'], ['Smith Machine Row', 'Smith machine'], ['EZ-Bar Curl', 'EZ bar'], ['Band Pull-Apart', 'Band']]) eq(n + ' needs: ' + want, R.gear(n), want);
// yours
eq('one you have done before comes sooner', just('Barbell Bench Press', { done: { 'cable chest press': 1 } }).indexOf('Cable Chest Press') < just('Barbell Bench Press').indexOf('Cable Chest Press'), true);
eq('and is marked as such', get('Barbell Bench Press', { done: { 'push-up': 1 } }).filter((x) => x.done).map((x) => x.name), ['Push-up']);
eq('nothing that is already in the workout', just('Barbell Bench Press', { skip: ['Flat Dumbbell Press', 'PUSH-UP'] }).filter((n) => /Flat Dumbbell|^Push-up/.test(n)), []);
eq('at home: no machines or cables', get('Barbell Bench Press', { only: 'Home gym' }).filter((x) => !/Dumbbells|Body weight|Kettlebell|Band/.test(x.gear)).map((x) => x.name), []);
eq('at home, but you did it before: still there', just('Barbell Bench Press', { only: 'Home gym', done: { 'machine chest press': 1 } }).includes('Machine Chest Press'), true);
eq('with body weight only', get('Barbell Row', { only: 'Bodyweight' }).map((x) => x.gear).every((g) => g === 'Body weight'), true);
// one you named yourself
eq('your own exercise: others for the same muscle, yours first', [just('Zercher hold', { group: 'Back', done: { 'dumbbell row': 1 } })[0], get('Zercher hold', { group: 'Back' }).every((x) => group(x.name) === 'Back')], ['Dumbbell Row', true]);
eq('and with no known muscle: nothing, rather than a guess', just('Zercher hold', { group: 'Full body & other' }), []);

// two devices. The phone swapped Bench for Dumbbell Press, today only.
const J = JSON.stringify, row = (done, x) => ({ weight: '50', reps: '8', rpe: '', type: 'Normal', done, ...x });
const ex = (id, name, x) => ({ id, name, sets: 3, reps: '6-10', weight: '', ...x }), bench = ex('e1', 'Barbell Bench Press'), dips = ex('e2', 'Chest Dip');
const doc = (list, sets, x) => ({ workouts: [{ id: 'w1', name: 'Push', source: 'custom', exercises: list }], sessions: { w1: { startedAt: null, sets, notes: {}, restUntil: null } }, activeId: 'w1', restSeconds: 90, customExercises: [], steps: {}, loads: {}, ...x });
const rows3 = () => [row(false, { id: 'a' }), row(false, { id: 'b' }), row(false, { id: 'c' })], fresh = (p) => ['1', '2', '3'].map((i) => row(false, { id: p + i }));
const base = doc([bench, dips], { e1: rows3(), e2: fresh('d') }), db = ex('n1', 'Flat Dumbbell Press', { just: { at: '2026-12-23T04:30:00.000Z', back: bench, rest: rows3(), note: '' } });
const phone = doc([db, dips], { n1: fresh('n'), e2: fresh('d') }), both = (l, r, o) => JSON.parse(S.mergeLogger(J(l), J(r), J(o))), ids = (d) => d.workouts[0].exercises.map((e) => e.id);
let m = both(base, phone, base); eq('the other device shows the stand-in in its place, and knows what it stands for', [ids(m), m.workouts[0].exercises[0].just.back, Object.keys(m.sessions.w1.sets).sort()], [['n1', 'e2'], bench, ['e2', 'n1']]);
eq('the same from the other side', ids(both(phone, base, base)), ['n1', 'e2']);
const did = doc([bench, dips], { e1: [row(true, { id: 'a', doneAt: '2026-12-23T04:31:00.000Z' }), row(false, { id: 'b' }), row(false, { id: 'c' })], e2: fresh('d') });
m = both(did, phone, base); eq('a set logged on the other device meanwhile is not lost', [ids(m).sort(), m.sessions.w1.sets.e1[0].done], [['e1', 'e2', 'n1'], true]);
const over = doc([bench, dips], {}, { sessions: {} }); m = both(phone, over, phone); eq('finished on one device: the plan is whole on the other', [ids(m), m.workouts[0].exercises.some((e) => e.just)], [['e1', 'e2'], false]);
m = both(over, over, phone); eq('ended on both at once: each exercise once', ids(m), ['e1', 'e2']);
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
