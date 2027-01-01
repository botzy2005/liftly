// Unit tests: what the moment after a workout shows (pure function, only saved workouts).
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = { window: {}, console, Date, Math, JSON }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(process.env.LIFTLY_ROOT || path.join(__dirname, '..'), 'liftly-research.js'), 'utf8'), ctx);
const R = ctx.window.LiftlyResearch; let pass = 0, fail = 0;
const eq = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' — got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want))); };
const S = (w, r, x = {}) => ({ weight: String(w), reps: String(r), rpe: '', type: 'Normal', done: true, ...x });
const H = (day, exs, x = {}) => ({ id: 'h' + day, name: 'Push', workoutId: 'w1', date: day + 'T12:00:00.000Z', duration: 3600, sets: Object.values(exs).flat().filter((s) => s.done).length, volume: 1000, exercises: Object.entries(exs).map(([name, sets]) => ({ name, sets })), ...x });
const T = '2026-12-23'; // a Wednesday
const story = (h, older = [], t = T) => { const all = [h, ...older]; return R.finishStory(all, h, t, R.strengthRecords(all).prs); };
const hero = (d) => [d.hero.kind, d.hero.name, d.hero.weight, d.hero.reps, d.hero.row, d.hero.at];

// the set that fills the screen
const bench = { Bench: [S(60, 8), S(62.5, 8)], Row: [S(80, 5)] };
eq('first time: no record to beat, the heaviest set', hero(story(H(T, bench))), ['heaviest', 'Row', 80, 5, 1, 0]);
eq('a new record comes before a heavier set', hero(story(H(T, bench), [H('2026-12-16', { Bench: [S(60, 8)], Row: [S(80, 5)] })])), ['record', 'Bench', 62.5, 8, 0, 1]);
eq('no record: the heaviest set again', hero(story(H(T, bench), [H('2026-12-16', { Bench: [S(70, 8)], Row: [S(90, 5)] })])), ['heaviest', 'Row', 80, 5, 1, 0]);
eq('same weight: the one with more reps', hero(story(H(T, { Bench: [S(60, 8), S(60, 9), S(60, 7)] }))), ['heaviest', 'Bench', 60, 9, 0, 1]);
eq('a warm-up is never the one, but is a block', [hero(story(H(T, { Bench: [S(90, 3, { type: 'Warm-up' }), S(60, 8)] }))), story(H(T, { Bench: [S(90, 3, { type: 'Warm-up' }), S(60, 8)] })).rows], [['heaviest', 'Bench', 60, 8, 0, 1], [{ name: 'Bench', n: 2, top: 60, reps: 8 }]]);
eq('without weight: the most reps', hero(story(H(T, { 'Pull Up': [S('', 12), S('', 15)] }))), ['reps', 'Pull Up', 0, 15, 0, 1]);
eq('nothing typed in: the count of sets', story(H(T, { Plank: [S('', ''), S('', '')] })).hero.kind, 'sets');
eq('sets that were not ticked are not shown, nor exercises without any', story(H(T, { Bench: [S(60, 8), S(100, 8, { done: false })], Row: [S(80, 5, { done: false })] })).rows, [{ name: 'Bench', n: 1, top: 60, reps: 8 }]);
eq('its place counts only ticked sets', hero(story(H(T, { Row: [S(50, 5, { done: false })], Bench: [S(50, 8, { done: false }), S(60, 8)] }))), ['heaviest', 'Bench', 60, 8, 0, 0]);

// against last time
const more = (older, x = {}) => story(H(T, bench, { volume: 1320, ...x }), older).more;
eq('more than the same workout last time', more([H('2026-12-16', bench, { volume: 1000 }), H('2026-12-09', bench, { volume: 5000 })]), 320);
eq('less is counted too (the screen stays quiet about it)', more([H('2026-12-16', bench, { volume: 2000 })]), -680);
eq('another workout is not compared', more([H('2026-12-16', bench, { workoutId: 'w2', name: 'Pull' })]), null);
eq('an imported one holds only top sets and is passed over', more([H('2026-12-20', bench, { workoutId: undefined, topSetOnly: true, volume: 10 }), H('2026-12-16', bench)]), 320);

// the week
const week = story(H(T, bench), [H('2026-12-23', bench, { id: 'x', date: T + 'T05:00:00.000Z', volume: 500 }), H('2026-12-21', bench), H('2026-12-20', bench), H('2026-12-24', bench, { volume: 9999 })]);
eq('Monday to Sunday, two on one day, last Sunday and tomorrow left out', [week.days, week.today, week.weekCount, week.weekVolume], [[1, 0, 2, 0, 0, 0, 0], 2, 3, 2500]);

// the year
const first = story(H(T, bench));
eq('first workout: the first week of 52', [first.weeks.length, first.now, first.total, first.first, first.full, first.weeks.slice(0, 3)], [52, 0, 1, true, false, [1, 0, 0]]);
const young = story(H(T, bench), [H('2026-12-02', bench), H('2026-12-03', bench), H('2026-12-16', bench)]);
eq('a young log fills from the start', [young.now, young.weeks.slice(0, 5), young.total, young.max, young.first, young.full], [3, [2, 0, 1, 1, 0], 4, 2, false, false]);
const old = story(H(T, bench), [H('2026-01-01', bench), H('2025-12-31', bench), H('2025-12-28', bench), H('2024-05-05', bench)]);
eq('an old log: the last 52 weeks, the new year inside one week', [old.now, old.weeks[0], old.weeks[51], old.total, old.full], [51, 2, 1, 3, true]);
const edge = story(H(T, bench), [H('2025-12-29', bench)]);
eq('exactly 52 weeks fit', [edge.now, edge.weeks[0], edge.total], [51, 1, 2]);
eq('a week that crosses the new year stays one week', (({ now, weeks }) => [now, weeks[now]])(story(H('2027-01-01', bench), [H('2026-12-29', bench)], '2027-01-01')), [0, 2]);
const input = [H(T, bench), H('2026-12-16', bench)], copy = JSON.stringify(input); R.finishStory(input, input[0], T, []); eq('nothing saved is changed', JSON.stringify(input), copy);
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
