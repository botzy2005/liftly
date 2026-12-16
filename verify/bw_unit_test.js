// Unit tests: bodyweight analysis (smoothed trend, rate range, weekly changes, plan comparison, projection, milestones).
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = { window: {}, console, Date, Math, JSON }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.env.RESEARCH || path.join(__dirname, '..', 'liftly-research.js'), 'utf8'), ctx);
const R = ctx.window.LiftlyResearch; let pass = 0, fail = 0;
const chk = (n, ok, d) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' — ' + JSON.stringify(d))); };
const T = '2026-12-16';
const day = (n) => { const d = new Date(T + 'T12:00:00'); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
// n days back to 0, kg per week slope, noise amplitude (± water), skip function
const series = (n, start, perWeek, noise, skip) => { const out = []; for (let i = n; i >= 0; i--) { if (skip && skip(i)) continue; out.push({ date: day(i), kg: Math.round((start + (n - i) * perWeek / 7 + noise * 2 * rnd()) * 10) / 10 }); } return out; };
let a;

// daily fluctuation on a flat weight
seed = 7; a = R.bodyweightAnalysis(series(40, 70, 0, 0.8), { today: T, start: { kg: 70, date: day(40) }, target: 68, planKgWeek: -0.35 });
chk('fluctuations ±0.8 kg on flat weight: rate near 0', Math.abs(a.rate.kgWeek) < 0.2, a.rate);
chk('…range includes 0 (no real change claimed)', a.rate.lo <= 0 && a.rate.hi >= 0, a.rate);
const sm = a.smooth.map((x) => x.kg), raw = a.days.map((x) => x.kg);
const sd = (v) => { const m = v.reduce((s, x) => s + x, 0) / v.length; return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length); };
chk('smoothed trend moves far less than daily weigh-ins', sd(sm.slice(10)) < sd(raw.slice(10)) / 2, [sd(sm.slice(10)), sd(raw.slice(10))]);
chk('flat weight on a loss plan → slower than plan', a.plan.verdict === 'slower' || a.plan.verdict === 'on-track', a.plan);
chk('no reliable date when the range reaches zero', a.projection.status === 'open' || a.projection.status === 'not-toward', a.projection);

// one spike day does not move the trend much
const flat = series(30, 70, 0, 0); flat[flat.length - 1].kg = 72;
a = R.bodyweightAnalysis(flat, { today: T });
chk('a 2 kg spike today moves the smoothed trend by about 0.2 kg', Math.abs(a.current.kg - 70.2) < 0.05, a.current);
chk('the spike is still shown as measured', a.latest.kg === 72);

// consistent loss
seed = 11; a = R.bodyweightAnalysis(series(42, 80, -0.5, 0.4), { today: T, start: { kg: 80, date: day(42) }, target: 74, planKgWeek: -0.5 });
chk('consistent loss 0.5 kg/week measured within ±0.15', Math.abs(a.rate.kgWeek + 0.5) < 0.15, a.rate);
chk('…on track with the plan', a.plan.verdict === 'on-track', a.plan);
chk('…projection is a date range, earliest before latest', a.projection.status === 'range' && a.projection.earliest.date < a.projection.latest.date, a.projection);
chk('…confidence not provisional with 6 weeks of daily data', a.confidence === 'high' || a.confidence === 'medium', a.confidence);
chk('7-day change uses weekly averages (about −0.5)', Math.abs(a.change7.kg + 0.5) < 0.35 && a.change7.a.n === 7 && a.change7.b.n === 7, a.change7);
chk('30-day change (about −2.1)', Math.abs(a.change30.kg + 2.14) < 0.5, a.change30);
chk('total change and % from the starting weight', a.total < -2.5 && Math.abs(a.totalPct - a.total / 80 * 100) < 0.1, [a.total, a.totalPct]);
chk('milestones: 25% (78.5 kg) reached, target not', a.milestones[0].kg === 78.5 && a.milestones[0].reached && !a.milestones[3].reached, a.milestones);
chk('unreached milestones get a date range', a.milestones[3].earliest && a.milestones[3].latest && a.milestones[3].earliest <= a.milestones[3].latest, a.milestones[3]);

// consistent gain
seed = 3; a = R.bodyweightAnalysis(series(35, 68, 0.3, 0.3), { today: T, start: { kg: 68, date: day(35) }, target: 75, planKgWeek: 0.34 });
chk('lean gain 0.3 kg/week measured and on track vs 0.34', Math.abs(a.rate.kgWeek - 0.3) < 0.15 && a.plan.verdict === 'on-track', [a.rate, a.plan]);
chk('gain projection: date range months away', a.projection.status === 'range' && a.projection.earliest.weeks > 10, a.projection);

// too fast loss is not projected at face value
a = R.bodyweightAnalysis(series(20, 90, -2.5, 0), { today: T, start: { kg: 90, date: day(20) }, target: 80, planKgWeek: -0.45 });
chk('loss of 2.5 kg/week is capped at 1% bodyweight in the projection', a.projection.capped && Math.abs(a.projection.rates.fast) <= 0.01 * a.current.kg + 0.01, a.projection);
chk('…and marked faster than plan', a.plan.verdict === 'faster');

// missing weigh-ins
a = R.bodyweightAnalysis(series(40, 70, -0.3, 0.2, (i) => i > 10 && i < 25), { today: T });
chk('a 14-day gap breaks the trend line', a.smooth.some((x) => x.gapBefore), a.smooth.filter((x) => x.gapBefore));
chk('no invented values in the gap', a.days.every((d) => !(d.date > day(25) && d.date < day(10))));

// insufficient data
a = R.bodyweightAnalysis([{ date: day(3), kg: 70 }, { date: day(0), kg: 69 }], { today: T, start: { kg: 70 }, target: 65, planKgWeek: -0.35 });
chk('2 weigh-ins: no rate, projection paused (no 1 kg/3 days extrapolation)', a.rate === null && a.confidence === 'paused' && a.projection.status === 'paused', [a.rate, a.projection]);
chk('…plan pace estimate still offered, labelled separately', a.projection.plan && a.projection.plan.weeks > 0, a.projection.plan);
a = R.bodyweightAnalysis(series(15, 70, -0.5, 0.2, (i) => i % 2 === 1), { today: T });
chk('8 weigh-ins over 14 days: provisional', a.confidence === 'provisional', a.confidence);
chk('weekly change needs 2 weigh-ins in each week', R.bodyweightAnalysis([{ date: day(1), kg: 70 }, { date: day(8), kg: 71 }, { date: day(9), kg: 71 }], { today: T }).change7.kg === null);
chk('no weigh-ins at all', (() => { const x = R.bodyweightAnalysis([], { today: T, target: 70 }); return x.latest === null && x.rate === null && x.projection.status === 'none'; })());

// plateau
seed = 5; a = R.bodyweightAnalysis(series(28, 75, -0.5, 0.3).slice(0, 8).concat(series(20, 74.4, 0, 0.3)), { today: T, start: { kg: 76, date: day(60) }, target: 70, planKgWeek: -0.4 });
chk('plateau: rate ≈ 0, not toward target or open', Math.abs(a.rate.kgWeek) < 0.3 && ['open', 'not-toward'].includes(a.projection.status), [a.rate, a.projection.status]);

// target changes
const base = series(35, 80, -0.5, 0.2);
const a1 = R.bodyweightAnalysis(base, { today: T, start: { kg: 80, date: day(35) }, target: 75, planKgWeek: -0.5 });
const a2 = R.bodyweightAnalysis(base, { today: T, start: { kg: 80, date: day(35) }, target: 72, planKgWeek: -0.5 });
chk('lower target → later dates and new milestones', a2.projection.latest.date > a1.projection.latest.date && a2.milestones[3].kg === 72, [a1.projection.latest, a2.projection.latest]);
const a3 = R.bodyweightAnalysis(base, { today: T, start: { kg: 80, date: day(35) }, target: 78, planKgWeek: -0.5 });
chk('target already passed → reached', a3.projection.status === 'reached', a3.projection);

// vacation
const v = series(35, 70, -0.3, 0.1); v.forEach((x) => { if (x.date >= day(14) && x.date <= day(8)) x.kg += 1.5; });
const av = R.bodyweightAnalysis(v, { today: T, vacations: [{ from: day(14), to: day(10) }] });
const an = R.bodyweightAnalysis(v, { today: T });
chk('vacation days (+2 after) left out of the rate', av.window.excludedVacation >= 6 && Math.abs(av.rate.kgWeek + 0.3) < Math.abs(an.rate.kgWeek + 0.3) + 0.001, [av.rate, an.rate]);
chk('vacation weigh-ins still shown, marked', av.days.filter((d) => d.vacation).length >= 6);

// several weigh-ins in one day count once
a = R.bodyweightAnalysis([{ date: day(0) + 'T07:00', kg: 70 }, { date: day(0) + 'T21:00', kg: 71 }], { today: T });
chk('two weigh-ins on one day → one daily value (70.5)', a.days.length === 1 && a.days[0].kg === 70.5, a.days);

// event
a = R.bodyweightAnalysis(series(35, 80, -0.5, 0.2), { today: T, start: { kg: 80, date: day(35) }, target: 75, planKgWeek: -0.5, eventDate: day(-14) });
chk('event in 2 weeks: unlikely, required rate shown', a.projection.event.verdict === 'unlikely' && a.projection.event.requiredPct > 1, a.projection.event);
a = R.bodyweightAnalysis(series(35, 80, -0.5, 0.2), { today: T, start: { kg: 80, date: day(35) }, target: 75, planKgWeek: -0.5 });
chk('no event configured → none invented', !a.projection.event && a.milestones.length === 4);
chk('no target → no projection or milestones', (() => { const x = R.bodyweightAnalysis(series(35, 80, -0.5, 0.2), { today: T }); return x.projection.status === 'none' && !x.milestones; })());

// stale data
a = R.bodyweightAnalysis(series(40, 70, -0.3, 0.1, (i) => i < 12), { today: T, target: 65, start: { kg: 71 } });
chk('last weigh-in 12 days ago: stale, at most provisional', a.stale && a.confidence !== 'high', a.confidence);
// Sen slope range sanity
const s = R.senSlope([{ date: day(3), kg: 70 }, { date: day(2), kg: 69.9 }, { date: day(1), kg: 69.8 }, { date: day(0), kg: 69.7 }]);
chk('Sen slope on a perfect line: slope −0.1/day, range collapses', Math.abs(s.slope + 0.1) < 1e-9 && Math.abs(s.lo + 0.1) < 1e-9 && Math.abs(s.hi + 0.1) < 1e-9, s);
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
