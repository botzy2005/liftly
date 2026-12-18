// Phase 3 exercise guidance: strict equipment classification (explicit words only), plates per side, and proof that
// nothing changes weight steps. Display-only functions.
const vm = require('vm'), fs = require('fs'), path = require('path');
const ctx = { window: {}, console }; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'liftly-research.js'), 'utf8'), ctx);
const R = ctx.window.LiftlyResearch;
let pass = 0, fail = 0; const chk = (n, ok, info) => { if (ok) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (info !== undefined ? ' — ' + JSON.stringify(info) : '')); } };
const C = n => R.loadClass(n);
// explicit equipment words → labelled automatically
const AUTO = {
  barbell: ['Barbell Bench Press', 'Barbell Back Squat', 'Incline Barbell Bench Press', 'Standing Barbell Overhead Press', 'Barbell Hip Thrust', 'Barbell Row', 'Barbell Shrug', 'Barbell Curl'],
  ezbar: ['EZ-Bar Curl', 'EZ bar skullcrusher'], trapbar: ['Trap Bar Deadlift', 'Hex bar deadlift'],
  dumbbell: ['Dumbbell Lateral Raise', 'Incline Dumbbell Press', 'One-Arm Dumbbell Row', 'Seated Dumbbell Shoulder Press', 'Chest Supported Row (DB)', 'Dumbell hammer curls', 'Lying Bicep Curls (DB)', 'Overhead Shoulder Press (Dumbbell, seated)', 'DB curl'],
  kettlebell: ['Kettlebell Twist', 'Kettlebell Swing'],
  stack: ['Lat Pulldown', 'Lat Pulldown (Neutral)', 'Close Grip Pulldown', 'Seated Cable Row', 'Triceps Pushdown', 'Rope Triceps Pushdown', 'Face Pull', 'Face Pulls', 'Cable Crunches', 'Cable Fly', 'Reverse grip cable', 'Single-Arm Lat Pulldown'],
  bodyweight: ['Pull-up', 'Chin-up', 'Dips', 'Bench Dip', 'Push-up', 'Diamond Push-up', 'Plank', 'Inverted Row', 'Hanging Knee Raise', 'Hanging Leg Raise', 'Pike Push-up', 'Wall Sit', 'Single-Leg Glute Bridge', 'Dead Bug', 'Hollow-Body Hold', 'Weighted Sit-up', 'Reverse Crunch', 'Slider Leg Curl', 'Stability-Ball Leg Curl', 'Bodyweight Squat']
};
Object.entries(AUTO).forEach(([t, names]) => names.forEach(n => chk(`"${n}" → ${t}`, C(n).type === t && C(n).ask === false, C(n))));
// decision (a) strict: no explicit word → ask once, even for Liftly's own Build names
const ASK = ['Romanian Deadlift', 'Conventional Deadlift', 'Front Squat', 'Squats', 'Goblet Squat', 'Bulgarian Split Squat', 'Walking Lunge', 'Hammer Curl', 'Preacher Curls', 'Reverse grip curls', 'Tricep Overhead Extension', 'Iso grip rowing', 'Standing Calf Raise', 'Seated Calf Raises', 'Side hypertension',
  'Leg Press', 'Hack Squat', 'Machine Chest Press', 'Incline Machine Press', 'Machine Shoulder Press', 'Pec Deck Fly', 'Pec Deck Machine Fly', 'Reverse Pec Deck Fly', 'Leg Extension', 'Leg Extensions', 'Lying Leg Curl', 'Seated Leg Curl', 'Rows Machine', 'Preacher curls machine', 'Machine Crunches', 'Adductor', 'Hip Abductors', 'Assisted Pull-up', 'Assisted Dip', 'Prone Y Raise', 'Towel Grip Hang', ''];
ASK.forEach(n => chk(`"${n}" → asks once (no guess)`, C(n).ask === true && C(n).type === null, C(n)));
['Smith machine squats', 'Squat smith machine', 'Smith Machine Bench Press'].forEach(n => chk(`"${n}" → Smith, asks whether kg includes the bar`, C(n).type === 'smith' && C(n).ask === true, C(n)));
// plates per side
const P = (kg, bar) => R.platesPerSide(kg, bar);
chk('62.5 kg on 20 kg bar → 20 + 1.25 per side', JSON.stringify(P(62.5, 20).plates) === '[20,1.25]');
chk('80 kg → 25 + 5', JSON.stringify(P(80, 20).plates) === '[25,5]');
chk('140 kg → 25 + 25 + 10', JSON.stringify(P(140, 20).plates) === '[25,25,10]');
chk('102.5 kg → 25 + 15 + 1.25', JSON.stringify(P(102.5, 20).plates) === '[25,15,1.25]');
chk('101 kg → no exact plate match, 40.5 per side', P(101, 20).kind === 'nomatch' && P(101, 20).perSide === 40.5);
chk('20 kg → empty bar', P(20, 20).kind === 'empty');
chk('15 kg → below the bar', P(15, 20).kind === 'below');
chk('different bar: 35 kg on a 15 kg bar → 10 per side', JSON.stringify(P(35, 15).plates) === '[10]' && P(35, 15).bar === 15);
chk('no weight or no bar → nothing', P(0, 20) === null && P(60, 0) === null && P('', 20) === null);
let pn = 0, pbad = 0;
for (let w = 20; w <= 300; w += 1.25) { const p = P(w, 20); pn++; if (p.kind === 'plates' && Math.abs(20 + 2 * p.plates.reduce((a, b) => a + b, 0) - w) > 1e-9) pbad++; }
chk('every plate breakdown adds back to the exact total (' + pn + ' weights)', pbad === 0, pbad);
// weight steps untouched (same values as before Phase 3)
const STEPS = { 'Barbell Bench Press': 2.5, 'Dumbbell Lateral Raise': 2.5, 'Lat Pulldown': 5, 'Leg Press': 5, 'Pec Deck Fly': 5, 'Romanian Deadlift': 2.5, 'Pull-up': 2.5, 'Seated Cable Row': 5, 'Hack Squat': 5, 'Front Squat': 2.5 };
Object.entries(STEPS).forEach(([n, st]) => chk(`weight step unchanged: ${n} ${st} kg`, R.equipmentStep(n) === st, R.equipmentStep(n)));
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
