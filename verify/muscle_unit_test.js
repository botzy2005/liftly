// Unit test: which muscle group each exercise counts towards (liftly-app.js, pure function). No network, no real data.
// Progress, Coach and the exercise picker all use this. Run:  node verify/muscle_unit_test.js
const fs = require('fs'), path = require('path');
const L = fs.readFileSync(path.join(process.env.LIFTLY_ROOT || path.join(__dirname, '..'), 'liftly-app.js'), 'utf8').split(/\r?\n/);
const a = L.findIndex((l) => /^\s*var exercises=\[/.test(l)), b = L.findIndex((l, i) => i > a && /^\s*var groups = \[/.test(l));
const { exercises, group, groups } = new Function(L.slice(a, b + 1).join('\n') + ';return {exercises,group,groups}')();
let pass = 0, fail = 0;
const eq = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' — got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want))); };
const all = (g, names) => names.forEach((n) => eq(n + ' counts as ' + g, group(n), g));

// Words that used to win over the movement: "grip", "kickback", and "lat" inside "flat"
all('Chest', ['Barbell Bench Press', 'Wide-Grip Bench Press', 'Reverse-Grip Bench Press', 'Incline Dumbbell Press', 'Flat Dumbbell Press', 'Decline Dumbbell Press', 'Smith Machine Incline Press', 'Dumbbell Floor Press', 'Floor Press', 'Standing Cable Fly', 'Dumbbell Fly', 'Push-up', 'Pec Deck Fly']);
all('Triceps', ['Close-Grip Bench Press', 'Close-Grip Push-up', 'Diamond Push-up', 'Reverse-Grip Pushdown', 'Dumbbell Triceps Kickback', 'Cable Triceps Kickback', 'Rope Overhead Extension', 'Cross-Body Cable Extension']);
all('Shoulders', ['Arnold Press', 'Z Press', 'Wide-Grip Upright Row', 'Dumbbell Rear-Delt Fly', 'Reverse Pec Deck', 'Dumbbell Shoulder Press']);
all('Back', ['Rack Pull', 'Block Pull', 'Snatch-Grip Deadlift', 'Close-Grip Lat Pulldown', 'Wide-Grip Cable Row', 'Neutral-Grip Pull-up', 'Chest-Supported T-Bar Row']);
all('Glutes & hips', ['45-Degree Hip Extension', 'Quadruped Hip Extension', 'Cable Glute Kickback', 'Barbell Hip Thrust']);
all('Forearms & grip', ['Towel Grip Hang', 'Farmer Carry', 'Barbell Wrist Curl', 'Dead Hang', 'Plate Pinch Hold']);
all('Quads & legs', ['Leg Press', 'Pin Squat', 'Barbell Back Squat']);
all('Olympic & conditioning', ['Assault Bike', 'Barbell Snatch', 'Push Jerk']);
// Names people type themselves
all('Triceps', ['Close Grip Bench']); all('Chest', ['Incline DB Press', 'Flat Barbell Press', 'Cable Flyes']); all('Shoulders', ['Reverse Fly', 'Rear Delt Fly', 'Incline Shoulder Press']); all('Biceps', ['Fat Grip Curl']); all('Back', ['Lat Prayer', 'Wide Grip Seated Row']); all('Core', ['Decline Crunch']);

eq('every exercise in the library has a real muscle group', [...new Set(exercises)].filter((n) => group(n) === 'Full body & other' || !groups.includes(group(n))), []);
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
