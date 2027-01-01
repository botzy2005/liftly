// Unit test: past foods (liftly-food.js, pure functions). No network, no real data.
// Which food is offered, what typing finds, and what another amount does to an entry. Run:  node verify/pastfoods_unit_test.js
const fs = require('fs'), path = require('path'), win = {};
new Function('window', fs.readFileSync(path.join(process.env.LIFTLY_ROOT || path.join(__dirname, '..'), 'liftly-food.js'), 'utf8'))(win);
const F = win.LiftlyFood; let pass = 0, fail = 0;
const eq = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' — got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want))); };
const m = (name, date, kcal, x = {}) => ({ id: name + date, name, date, kcal, p: 10, c: 20, f: 5, amount: 1, unit: 'serving', slot: 'lunch', source: 'manual', ...x });

const log = [m('Curd rice', '2026-01-02', 310), m('curd  Rice', '2026-06-01', 310), m('Curd rice', '2026-12-20', 620, { amount: 2 }), m('Dal and rice', '2026-12-01', 520, { slot: 'dinner' }), m('Idli, 3 pieces', '2026-12-02', 174, { slot: 'breakfast' }), m('Curd, 200 g', '2026-12-03', 122), m('Aloo curry', '2026-12-04', 180), m('Rice', '2026-12-05', 200), m('Quick total', '2026-12-05', 900, { source: 'quick' }), m('Black coffee', '2026-12-05', 0), { name: 'No date', kcal: 100 }, m('పెరుగు అన్నం', '2026-12-06', 300)];
const before = JSON.stringify(log), all = F.pastFoods(log, 'lunch'), names = (r) => r.found.map((g) => g.name);
eq('each food is there once, whatever the capitals; quick totals, zero calories and undated entries are not', all.map((g) => g.name).sort(), ['Aloo curry', 'Curd rice', 'Curd, 200 g', 'Dal and rice', 'Idli, 3 pieces', 'Rice', 'పెరుగు అన్నం'].sort());
const cr = all.find((g) => g.key === 'curd rice'); eq('counted over the whole log, offered with the usual portion, not the last double one', [cr.n, cr.here, cr.last, cr.m.kcal, cr.m.date], [3, 3, '2026-12-20', 310, '2026-06-01']);
eq('portions eaten equally often: the latest', F.pastFoods([m('Dal', '2026-01-01', 100), m('Dal', '2026-02-01', 150)])[0].m.kcal, 150);
eq('most eaten first, then latest', all.slice().sort(F.mostEaten).map((g) => g.name).slice(0, 2), ['Curd rice', 'పెరుగు అన్నం']);
eq('searching finds every word, at the start of words, in any order', [F.searchPast(all, 'ri cu').map((g) => g.name), F.searchPast(all, 'urd').length, F.searchPast(all, '').length], [['Curd rice'], 0, 7]);

const t = (s) => { const r = F.matchTyped(all, s); return [names(r), r.start]; };
eq('typing: names that start with it come first', t('cur')[0], ['Curd rice', 'Curd, 200 g', 'Aloo curry']);
eq('one letter, nothing, or an unknown food finds nothing', [t('c'), t(''), t('quinoa')], [[[], 0], [[], 0], [[], 0]]);
eq('several foods: only the last one is looked up, and where it begins is known', t('2 cups rice, cur'), [['Curd rice', 'Curd, 200 g', 'Aloo curry'], 12]);
eq('words from two different foods are not taken for one', t('rice and idli'), [['Idli, 3 pieces'], 8]);
eq('"and" inside a name still finds that food', [t('dal and ri'), t('dal and rice')], [[['Dal and rice'], 0], [['Dal and rice'], 0]]);
eq('an amount in front is ignored', [t('2 idli')[0], t('200 g curd rice')[0], t('half a bowl of dal')[0]], [['Idli, 3 pieces'], ['Curd rice'], ['Dal and rice']]);
eq('an amount that is part of the name is fine', t('idli 3 pieces')[0], ['Idli, 3 pieces']);
eq('other alphabets work', t('పెరు')[0], ['పెరుగు అన్నం']);
eq('after a comma: a food just typed in full is still offered, and nothing is guessed after two', [t('curd rice, '), t('idli, curd rice, ')], [[['Curd rice'], 0], [[], 0]]);

const e = m('Pappu', '2026-12-01', 205, { amount: 180, unit: 'g', p: 11.3, c: 27.1, f: 5.5, fib: 6.3, na: 301, est: { basis: 'recipe', portion: '1 bowl', range: { low: 180, high: 230 }, ingredients: [{ name: 'Toor dal', grams: 45 }, { name: 'Oil', grams: 5 }] } }), snap = JSON.stringify(e);
const d = F.timesPortion(e, 2); eq('twice the portion: numbers, sodium, range and ingredients all follow', [d.amount, d.kcal, d.p, d.c, d.f, d.fib, d.na, d.est.range, d.est.ingredients.map((g) => g.grams), d.est.portion], [360, 410, 22.6, 54.2, 11, 12.6, 602, { low: 360, high: 460 }, [90, 10], '2 × 1 bowl']);
eq('half of one serving', [F.timesPortion(m('x', '2026-01-01', 175), 0.5)].map((x) => [x.amount, x.kcal, x.p, 'fib' in x]), [[0.5, 88, 5, false]]);
eq('back to one is exactly what it was', JSON.stringify(F.timesPortion(e, 1)), snap);
eq('id, name, day and meal stay', ['id', 'name', 'date', 'slot', 'source'].every((k) => d[k] === e[k]), true);
eq('nothing here changes the log', [JSON.stringify(log) === before, JSON.stringify(e) === snap], [true, true]);
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
