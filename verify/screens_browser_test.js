// Browser test: the screens themselves (Today, Food days, midnight, notes, matching numbers, offline sign-in).
// Made-up data in a throwaway browser; the only "account" is a small stand-in server on this machine.
// Run:  node verify/screens_browser_test.js [scenario,scenario]     (needs Playwright with Chromium)
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = process.env.LIFTLY_ROOT || path.join(__dirname, '..'), only = process.argv[2] && process.argv[2].split(',');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/json', '.png': 'image/png' };
let pass = 0, fail = 0;
const eq = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' — got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want))); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { try { if (await fn()) return true; } catch (_) {} if (Date.now() > end) return false; await sleep(120); } };
const site = (config) => new Promise((ok) => { const s = http.createServer((q, a) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  if (p === '/liftly-config.js') { a.writeHead(200, { 'content-type': 'text/javascript' }); return a.end(config || ''); }
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { a.writeHead(404); return a.end(); }
  a.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'text/plain' }); fs.createReadStream(f).pipe(a); }); s.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() })); });

/* The clock on the page is fixed: Wednesday 23 December 2026, 10:00 in India. */
const NOW = '2026-12-23T10:00:00+05:30', day = (n) => new Date(Date.parse('2026-12-23T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);
const meal = (id, name, kcal, n, x = {}) => ({ id, name, amount: 1, unit: 'serving', kcal, p: 30, c: 40, f: 10, date: day(n), slot: 'lunch', source: 'manual', ...x });
const routine = (id, name, d, ex) => ({ id, name, day: d, type: 'Strength', minutes: 60, source: 'custom', exercises: ex.map((n, i) => ({ id: id + '-e' + i, name: n, sets: 3, reps: '6-10', weight: '50' })) });
const set = (w, r, x = {}) => ({ weight: String(w), reps: String(r), rpe: '8', type: 'Normal', done: true, ...x });
const done = (w, n, x = {}) => ({ id: 'h' + n + w.id, name: w.name, workoutId: w.id, date: day(n) + 'T13:00:00.000Z', duration: 3600, sets: 3 * w.exercises.length, volume: 1200, exercises: w.exercises.map((e) => ({ id: e.id, name: e.name, sets: [set(50, 8), set(50, 8), set(50, 8)] })), ...x });
const PUSH = routine('w1', 'Push', 'Monday', ['Barbell Bench Press', 'Triceps Pushdown']), PULL = routine('w2', 'Pull', 'Wednesday', ['Barbell Row', 'Hammer Curl']), LEGS = routine('w3', 'Legs', 'Friday', ['Barbell Back Squat']);
const build = { sex: 'male', age: 28, height: 176, weight: 78, targetWeight: 74, goal: 'lose', pace: 'balanced', protein: 'high', steps: 8000, days: 3, experience: 'regular', equipment: 'Full gym', savedAt: '2026-10-01T05:00:00.000Z' };
const weights = (n) => Array.from({ length: n }, (_, i) => ({ id: 'b' + i, date: day(n - 1 - i + 1), kg: Math.round((76 - i * 0.05 + (i % 3) * 0.2) * 10) / 10 }));
const seed = (o = {}) => ({
  'liftly-functional-v1': { name: 'Tester', profileCompletedAt: '2026-01-01', goal: 'recomp', days: 3, equipment: 'Full gym', meals: o.meals || [], weights: o.weights || [], activities: o.activities || [], logs: {}, readiness: o.readiness || 'Ready', build, readinessLog: o.readinessLog || [], targetLog: [], yesterdayCheck: day(0), vacation: o.vacation || null },
  'liftly-hevy-v1': { workouts: o.workouts || [PUSH, PULL, LEGS], history: o.history || [], sessions: o.sessions || {}, customExercises: [], restSeconds: 90, steps: {}, loads: {}, activeId: o.activeId || 'w1' },
  'liftly-research-v1': { confirmedFood: o.confirmed || {}, blockStart: '2026-12-07', recipes: {}, foodDays: o.foodDays || {}, proposals: {} } });

async function open(b, url, o = {}) {
  const ctx = await b.newContext({ viewport: { width: o.w || 390, height: o.h || 844 }, isMobile: !!o.touch, hasTouch: !!o.touch, serviceWorkers: 'block', timezoneId: 'Asia/Kolkata', locale: 'en-GB' }), pg = await ctx.newPage(), d = { pg, errs: [] };
  pg.on('pageerror', (e) => d.errs.push(String(e))); await pg.route(/fonts\.g|esm\.run|jsdelivr/, (r) => r.abort());
  if (o.clock !== false) await pg.clock.install({ time: new Date(o.now || NOW) });
  await pg.addInitScript((s) => { window.LIFTLY_CLOUD_TEST = true; if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); for (const k in s) localStorage.setItem(k, JSON.stringify(s[k])); } }, o.seed || seed());
  d.go = async (v) => { if (!pg.url().startsWith('http')) await pg.goto(url + '#/' + v); else await pg.evaluate((x) => LiftlyApp.setView(x), v); await sleep(250); };
  d.st = () => pg.evaluate(() => ({ a: __liftlyTest.app(), l: __liftlyTest.logger(), r: __liftlyTest.research() }));
  d.txt = async (s) => { const l = pg.locator(s); return (await l.count()) ? (await l.first().innerText()).replace(/\s+/g, ' ').trim() : null; };
  await d.go(o.view || 'today'); return d;
}
const solid = (d) => d.pg.$$eval('#view-today .button.lime', (x) => x.map((e) => e.textContent.trim()));
const kicker = (d) => d.pg.$eval('.today-session-card .dash-kicker', (e) => e.textContent), title = (d) => d.pg.$eval('.today-session-card h4', (e) => e.textContent.trim());

const S = {
  async 'today-states'(b, u) { // one clear next step in every situation
    const see = async (o) => { const d = await open(b, u, { seed: seed(o) }), r = [await kicker(d), await title(d), await solid(d)]; if (d.errs.length) r.push(d.errs); await d.pg.context().close(); return r; };
    const going = { w2: { startedAt: Date.parse(NOW) - 6e5, sets: { 'w2-e0': [set(50, 8), set(50, 8, { done: false }), set(50, 8, { done: false })] }, notes: {}, restUntil: null, pausedRest: 0 } };
    const left = { w1: { startedAt: Date.parse(NOW) - 2 * 864e5, sets: { 'w1-e0': [set(50, 8), set(50, 8, { done: false })] }, notes: {}, restUntil: null, pausedRest: 0 } };
    const [a, c, e, f, g, h, i] = await Promise.all([see({}), see({ sessions: going }), see({ history: [done(PULL, 0)] }), see({ workouts: [PUSH, LEGS] }), see({ workouts: [PUSH, LEGS], sessions: left }), see({ workouts: [] }), see({ vacation: { id: 'v', from: day(1), until: '2026-12-30' } })]);
    eq('a planned workout is first', a, ['Today’s workout', 'Pull', ['Start workout']]);
    eq('a workout under way is first', c, ['In progress', 'Pull', ['Continue workout']]);
    eq('after training, food is next', e, ['Done today', 'Pull ✓', ['Log food']]);
    eq('on a rest day it names the next workout, not the last one opened', f, ['Rest day · next Friday', 'Legs', ['Log food']]);
    eq('an unfinished workout from days ago says so', g, ['Unfinished · started 21 Dec', 'Push', ['Continue workout']]);
    eq('with no workouts it offers Build', h, ['Training', 'No workouts yet', ['Set up Build']]);
    eq('vacation pauses training; its calorie question comes first', i, ['Training', 'Paused', ['Accept']]);
  },
  async 'today-fits'(b, u) { // sizes, small text, tap targets
    const o = { meals: [meal('m1', 'Rice', 600, 0), ...Array.from({ length: 10 }, (_, i) => meal('p' + i, 'Dal', 500, i + 1))], weights: weights(24), activities: [{ id: 'a1', kind: 'steps', value: 4000, date: day(0) }], history: [done(PUSH, 2, { exercises: [{ id: 'w1-e0', name: 'Barbell Bench Press', sets: [set(60, 8)] }] }), done(PUSH, 9)], readiness: 'Low energy', readinessLog: [{ date: day(2), value: 'Low energy' }] };
    await Promise.all([[360, 740, true], [390, 844, true], [820, 1180, true], [1366, 768, false]].map(async ([w, h, touch]) => {
      const d = await open(b, u, { w, h, touch, seed: seed(o) }); await d.pg.$$eval('#view-today details', (x) => x.forEach((e) => { e.open = true; }));
      const m = await d.pg.evaluate((vw) => { const root = document.querySelector('#view-today'), vis = (e) => e.getClientRects().length, tiny = [], t = document.createTreeWalker(root, 4); let n;
        while ((n = t.nextNode())) { const e = n.parentElement; if (n.nodeValue.trim() && vis(e) && !e.closest('.sr-only,svg') && parseFloat(getComputedStyle(e).fontSize) < 12) tiny.push(n.nodeValue.trim()); }
        return { over: Math.max(0, document.documentElement.scrollWidth - vw), tiny, small: [...root.querySelectorAll('button,summary,input,select')].filter((e) => vis(e) && e.getBoundingClientRect().height < 44).map((e) => (e.textContent || e.name).trim()) }; }, w);
      eq(w + ' px: nothing runs off the side, no text under 12px, everything tappable is 44px', m, { over: 0, tiny: [], small: [] });
      if (w === 390) { const y = await d.pg.$eval('#view-today .button.lime', (e) => e.getBoundingClientRect().bottom); eq('the next step is on the first phone screen', y < 780, true); }
      for (const v of ['training', 'fuel', 'progress', 'build', 'coach']) { await d.go(v); eq(w + ' px: ' + v + ' fits', Math.max(0, await d.pg.evaluate((vw) => document.documentElement.scrollWidth - vw, w)), 0); }
      eq(w + ' px: no page errors', d.errs, []);
    }));
  },
  async 'food-days'(b, u) { // correcting an earlier day changes that day and nothing else
    const meals = [meal('old', 'Upma', 300, 45), { name: 'No id', kcal: 111, p: 1, c: 1, f: 1, date: day(1) }, meal('y1', 'Dal', 500, 1), meal('y2', 'Dal', 500, 2), meal('t1', 'Rice', 600, 0)], snap = { [day(1)]: { state: 'complete', kcal: 611, count: 2, at: '2026-12-22T20:00:00.000Z' } };
    const d = await open(b, u, { seed: seed({ meals, foodDays: snap }), view: 'fuel' }), all = async () => (await d.st()).a.meals, click = async (s) => { await d.pg.click(s); await sleep(250); };
    eq('Food opens on today', [await d.txt('.day-nav label span'), await d.txt('.todays-log h4'), await d.pg.locator('.past-day').count()], ['Today', 'TODAY’S LOG', 0]);
    await click('.day-nav [data-step="-1"]'); eq('one tap back is yesterday, with its own entries', [await d.txt('.day-nav label span'), await d.pg.locator('.todays-log .meal-row').count(), await d.txt('.liftly-food-remaining')], ['Yesterday', 2, '611 KCAL']);
    eq('the day still counts as complete', (await d.txt('.day-mark')).startsWith('Marked complete.'), true);
    await click('.todays-log [data-action="edit-meal"][data-key="y1"]'); await d.pg.fill('#fix-custom-food [name="kcal"]', '450'); await click('#confirm-food-meal');
    const m1 = await all(); eq('editing yesterday changes only that entry and keeps its date and id', [m1.find((m) => m.id === 'y1').kcal, m1.find((m) => m.id === 'y1').date, m1.filter((m) => m.id !== 'y1')], [450, day(1), meals.filter((m) => m.id !== 'y1')]);
    eq('a changed day has to be confirmed again', [(await d.txt('.day-mark')).startsWith('Changed since you marked it complete.'), (await d.st()).r.foodDays], [true, snap]);
    await d.pg.$eval('[data-manual-food]', (e) => { e.open = true; }); await d.pg.fill('#fix-custom-food [name="name"]', 'Homemade laddu'); await d.pg.press('#fix-custom-food [name="name"]', 'Tab'); await d.pg.fill('#fix-custom-food [name="kcal"]', '200'); eq('the button names the day', /ADD TO YESTERDAY/i.test(await d.txt('#confirm-food-meal')), true); await click('#confirm-food-meal');
    eq('a new entry is saved to the day shown', (await all()).filter((m) => m.name === 'Homemade laddu').map((m) => [m.kcal, m.date]), [[200, day(1)]]);
    await click('.log-again [data-key]'); const again = (await all()).slice(-1)[0]; eq('Log again adds a copy to that day with its own id', [again.name, again.date, again.id !== 'y1' && again.id !== 'y2'], ['Dal', day(1), true]);
    const n = (await all()).length; await click('.todays-log [data-action="remove-meal"][data-key="y1"]'); eq('removing from an earlier day asks first', (await all()).length, n); await click('[data-lc="yes"]'); eq('then removes just that one', [(await all()).length, (await all()).some((m) => m.id === 'y1')], [n - 1, false]);
    await d.pg.evaluate((k) => { const e = document.querySelector('[data-food-day]'); e.value = k; e.dispatchEvent(new Event('change', { bubbles: true })); }, day(45)); await sleep(250); eq('the date picker reaches any day', [await d.pg.locator('.todays-log .meal-row').count(), await d.txt('.todays-log .meal-row span')], [1, 'Upma 1 serving · 30P · 40C · 10F']);
    await click('.past-day button'); eq('back to today, untouched', [await d.txt('.day-nav label span'), (await all()).filter((m) => m.date === day(0))], ['Today', [meals[4]]]);
    await click('.day-nav [data-step="-1"]'); await d.go('today'); await d.go('fuel'); eq('coming back to Food starts on today', await d.txt('.day-nav label span'), 'Today'); eq('no page errors', d.errs, []);
  },
  async 'midnight'(b, u) { // left open overnight
    const late = '2026-12-23T23:58:00+05:30', d = await open(b, u, { now: late, seed: seed({ meals: [meal('t1', 'Rice', 600, 0)] }), view: 'progress' });
    await d.pg.fill('#view-progress .quick-weight-form [name="weight"]', '75.5'); await d.pg.clock.fastForward(5 * 60000); await sleep(300); eq('typing is not interrupted at midnight', await d.pg.inputValue('#view-progress .quick-weight-form [name="weight"]'), '75.5');
    await d.pg.click('#view-progress .quick-weight-form button'); await sleep(300); eq('a weigh-in after midnight is saved to the new day', (await d.st()).a.weights.map((w) => w.date), ['2026-12-24']);
    const e = await open(b, u, { now: late, seed: seed({ meals: [meal('t1', 'Rice', 600, 0)] }), view: 'fuel' }); eq('before midnight', await e.pg.locator('.todays-log .meal-row').count(), 1); await e.pg.clock.fastForward(5 * 60000); await sleep(400);
    eq('Food moves on to the new day by itself', [await e.txt('.day-nav label span'), await e.pg.locator('.todays-log .meal-row').count()], ['Today', 0]);
    await e.go('today'); await e.pg.clock.fastForward(24 * 36e5); await sleep(400); eq('so does Today', await e.txt('.today-heading p'), 'Friday 25 December'); 
    // A redraw that arrives while you fill in a form waits, even after you leave the field or while the mouse button is down
    const f = await open(b, u, { view: 'progress' }), kg = '#view-progress .quick-weight-form [name="weight"]', other = () => f.pg.evaluate(() => { const v = JSON.parse(localStorage.getItem('liftly-functional-v1')); v.name = 'Changed'; dispatchEvent(new StorageEvent('storage', { key: 'liftly-functional-v1', newValue: JSON.stringify(v) })); });
    await f.pg.fill(kg, '74.2'); await other(); await f.pg.evaluate(() => document.activeElement.blur()); await f.pg.clock.runFor(500); eq('a part-filled form survives an update from elsewhere', await f.pg.inputValue(kg), '74.2');
    await f.pg.focus(kg); const at = await (await f.pg.$('#view-progress .quick-weight-form button')).boundingBox(); await f.pg.mouse.move(at.x + 20, at.y + 10); await f.pg.mouse.down(); await f.pg.clock.runFor(300); await f.pg.mouse.up(); await sleep(200);
    eq('and a slow click on its button still saves it', (await f.st()).a.weights.map((w) => w.kg), [74.2]); await f.pg.clock.runFor(21000); await f.go('today'); eq('the update is shown afterwards', /Changed/i.test(await f.txt('.today-heading h3')), true); eq('no page errors', [d.errs, e.errs, f.errs], [[], [], []]);
  },
  async 'notes'(b, u) { // exercise notes are part of the finished workout
    const skipped = done(PUSH, 2); skipped.exercises[1].sets.forEach((x) => { x.done = false; });
    const d = await open(b, u, { w: 1200, seed: seed({ history: [skipped, done(PUSH, 9)] }), view: 'training' });
    eq('Previous looks past a workout where the exercise was skipped', /50/.test(await d.pg.$eval('[data-ex="w1-e1"] tbody tr td:nth-child(2)', (e) => e.textContent)), true);
    await d.pg.fill('[data-note="w1-e0"]', '  Elbows in, felt strong '); await d.pg.click('[data-ex="w1-e0"] [data-action="toggle-set"]'); await sleep(200); await d.pg.click('[data-action="finish"]'); await sleep(300);
    const h = (await d.st()).l.history; eq('the note is kept with the exercise, others get none', h[0].exercises.map((e) => e.note), ['Elbows in, felt strong', null].map((x) => x === null ? undefined : x)); eq('older workouts are untouched', h.slice(1), [skipped, done(PUSH, 9)]);
    await d.pg.setViewportSize({ width: 360, height: 740 }); await d.pg.click('[data-action="view-mode"][data-mode="focus"]'); await sleep(300);
    eq('Focus shows it on the first set, and still fits a small phone', [/Elbows in, felt strong/.test(await d.txt('.fx-note')), await d.pg.evaluate(() => document.documentElement.scrollWidth <= 360 && document.querySelector('.fx-bar').getBoundingClientRect().bottom <= innerHeight + 1 && document.querySelector('.fx-card').getBoundingClientRect().bottom <= document.querySelector('.fx-bar').getBoundingClientRect().top + 1)], [true, true]); await d.pg.click('[data-action="view-mode"][data-mode="table"]'); await d.pg.setViewportSize({ width: 1200, height: 844 }); await sleep(200);
    eq('it is shown next time', /Elbows in, felt strong/.test(await d.txt('[data-ex="w1-e0"] .hl-lastnote')), true); eq('and in the history', /Elbows in/.test(await d.pg.$eval('.hl-history', (e) => e.textContent)), true); eq('no page errors', d.errs, []);
  },
  async 'same-numbers'(b, u) { // one figure, one value, on every screen
    const meals = Array.from({ length: 20 }, (_, i) => meal('m' + i, 'Dal', 1800 + i * 20, i, { p: 100 })), hist = [done(PUSH, 2), done(PUSH, 1, { id: 'x1' }), done(PULL, 1)];
    const w = weights(26); w.push({ id: 'dup', date: w[25].date, kg: 78 });
    const d = await open(b, u, { w: 1366, seed: seed({ meals, weights: w, history: hist, foodDays: { [day(3)]: { state: 'incomplete', kcal: 1860, count: 1 } } }) }), num = (s, re) => { const m = (s || '').match(re); return m && m[1].replace('−', '-'); };
    const T = await d.txt('.today-weight-card .td-sub'), week = await d.txt('.today-week .text-link'); await d.go('fuel'); const F = await d.txt('.liftly-adaptive-fuel .liftly-research-stats'), FH = await d.txt('.food-history .fuel-glance');
    await d.go('progress'); const O = await d.txt('.bw-glance'), C = await d.txt('.bw-panel + .panel .fuel-glance'), G = await d.txt('.panel:has(.consistency) .fuel-glance'); await d.go('training'); const W = await d.txt('.hl-week-main');
    const avg = num(T, /average ([\d.]+) kg/); eq('7-day average: Today, overview and chart', [num(O, /([\d.]+) ?kg ?7-DAY/i), num(C, /^([\d.]+) ?kg/i)], [avg, avg]);
    const rate = num(T, /([+−][\d.]+) kg a week/); eq('weight trend: Today, Food and Progress', [num(F, /([+−][\d.]+) ?kg\/wk/i), num(O, /([+−][\d.]+) ?kg\/wk/i)], [rate, rate]);
    const days = meals.slice(1).filter((m) => m.date !== day(3)), want = Math.round(days.reduce((n, m) => n + m.kcal, 0) / days.length).toLocaleString('en-GB'); eq('average calories leave out today and incomplete days, on Food and Progress', [num(FH, /^([\d,]+)/), num(C, /([\d,]+) AVG KCAL/i)], [want, want]);
    eq('workouts this week: Today, Training and Progress', [num(week, /^(\d+ of \d+)/i).toLowerCase(), num(W, /(\d+ \/ \d+)/), num(G, /^(\d+ ?\/ ?\d+)/).replace(/ /g, '')], ['3 of 3', '3 / 3', '3/3']); eq('no page errors', d.errs, []);
  },
  async 'readiness'(b, u) { // never silently carried over, never silently changed
    const d = await open(b, u, { seed: seed({ readiness: 'Low energy', readinessLog: [{ date: day(2), value: 'Low energy' }] }) }), log = async () => { const s = (await d.st()).a; return [s.readiness, s.readinessLog.map((r) => r.date + ' ' + r.value)]; };
    eq('an older check-in is labelled as old', [await d.pg.locator('.liftly-readiness.stale').count(), /Still using “Low energy” from 21 Dec/.test(await d.txt('.liftly-readiness p'))], [1, true]); eq('looking at it changes nothing', await log(), ['Low energy', [day(2) + ' Low energy']]);
    eq('the page header marks it as old too', /low energy \(from 21 Dec\)/i.test(await d.txt('#app-sub')), true); await d.go('training'); eq('and so does Training', /readiness: low energy \(from 21 Dec\)/i.test(await d.pg.$eval('[data-estimate] summary', (e) => e.textContent)), true); await d.go('today');
    const n = await open(b, u, { now: day(-1) + 'T10:00:00+05:30', seed: seed({ readiness: 'Low energy', readinessLog: [{ date: day(0), value: 'Low energy' }] }) }), s = (await n.st()).a; eq('the next morning it is kept and marked, never reset to Ready', [s.readiness, s.readinessLog.length, await n.pg.locator('.liftly-readiness.stale').count(), /low energy \(from 23 Dec\)/i.test(await n.txt('#app-sub'))], ['Low energy', 1, 1, true]);
    await d.pg.click('[data-action="readiness"][data-value="Low energy"]'); await sleep(200); eq('tapping it again confirms it for today', [await d.pg.locator('#view-today .liftly-readiness.stale').count(), await log()], [0, ['Low energy', [day(2) + ' Low energy', day(0) + ' Low energy']]]); await d.go('training'); eq('and the mark is gone everywhere', [await d.pg.locator('.liftly-readiness.stale').count(), /\(from/.test(await d.txt('#app-sub'))], [0, false]); eq('no page errors', d.errs, []);
  },
  async 'steps'(b, u) { // a steps entry is the day's total so far, not an addition
    const old = [{ id: 'o1', kind: 'steps', value: 3000, date: day(1) }, { id: 'o2', kind: 'steps', value: 2000, date: day(1) }, { id: 'o3', kind: 'steps', value: 1000, date: day(0) }, { id: 'o4', kind: 'steps', value: 1500, date: day(0) }, { id: 'c1', kind: 'cardio', value: 20, date: day(0) }];
    const d = await open(b, u, { seed: seed({ activities: old }) }), acts = async () => (await d.st()).a.activities, now = async () => (await acts()).filter((a) => a.date === day(0) && a.kind === 'steps').map((a) => a.value), shown = () => d.txt('.today-activity-card .weight-current strong');
    const put = async (v, kind = 'steps') => { await d.pg.selectOption('.quick-activity-form [name="kind"]', kind); await d.pg.fill('.quick-activity-form [name="value"]', String(v)); await d.pg.click('.quick-activity-form button'); await sleep(250); };
    eq('entries made before this still add up', await shown(), '2,500'); await put(6000); eq('a new total replaces the day', [await now(), await shown()], [[6000], '6,000']); await put(9000); eq('and again', [await now(), await shown()], [[9000], '9,000']);
    eq('earlier days and cardio are untouched', (await acts()).filter((a) => a.kind === 'cardio' || a.date === day(1)), [old[0], old[1], old[4]]);
    await put(500); eq('a lower number asks first', [await now(), await d.pg.locator('[data-lc="yes"]').count()], [[9000], 1]); await d.pg.click('[data-lc="no"]'); await sleep(200); eq('saying no keeps the total', await now(), [9000]);
    await put(8500); await d.pg.click('[data-lc="yes"]'); await sleep(250); eq('saying yes corrects it', await now(), [8500]); await put(15, 'cardio'); eq('cardio minutes still add up', (await acts()).filter((a) => a.kind === 'cardio').map((a) => a.value), [20, 15]); eq('no page errors', d.errs, []);
  },
  async 'offline-sign-in'(b) { // the real Supabase library, an expired sign-in and no connection
    const user = { id: '11111111-1111-1111-1111-111111111111', email: 't@example.com', aud: 'authenticated', role: 'authenticated' }, b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const sess = (s) => { const exp = Math.floor(Date.now() / 1000) + s; return { access_token: b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: user.id, exp, role: 'authenticated' }) + '.x', refresh_token: 'r1', expires_in: 3600, expires_at: exp, token_type: 'bearer', user }; };
    const run = async (mode, fn) => { const rows = {}, net = { mode }, api = http.createServer((q, a) => { const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': q.headers['access-control-request-headers'] || '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' }; if (q.method === 'OPTIONS') { a.writeHead(200, h); return a.end(); } if (net.mode === 'down') return q.socket.destroy();
      let body = ''; q.on('data', (x) => { body += x; }).on('end', () => { const send = (c, o) => { a.writeHead(c, h); a.end(JSON.stringify(o)); };
        if (/\/token/.test(q.url)) return net.mode === 'refused' ? send(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' }) : send(200, sess(3600));
        if (/liftly_docs/.test(q.url)) { if (q.method === 'GET') return send(200, Object.values(rows)); const v = [].concat(JSON.parse(body || '[]')); v.forEach((x) => { rows[x.key] = x; }); return send(201, v); } send(200, {}); }); }); await new Promise((r) => api.listen(0, '127.0.0.1', r));
      const w = await site('window.LIFTLY_CONFIG=' + JSON.stringify({ supabaseUrl: 'http://127.0.0.1:' + api.address().port, supabaseAnonKey: 'k', ai: false }));
      const s = seed(), d = { errs: [] }, ctx = await b.newContext({ serviceWorkers: 'block' }), pg = d.pg = await ctx.newPage(); pg.on('pageerror', (e) => d.errs.push(String(e))); await pg.route(/fonts\.g|esm\.run|jsdelivr/, (r) => r.abort());
      await pg.addInitScript(([data, token, id]) => { window.LIFTLY_CLOUD_TEST = true; if (localStorage.getItem('__seeded')) return; localStorage.setItem('__seeded', '1'); for (const k in data) localStorage.setItem(k, JSON.stringify(data[k])); localStorage.setItem('sb-127-auth-token', JSON.stringify(token)); localStorage.setItem('liftly-owner', id); }, [s, sess(-100), user.id]);
      await pg.goto(w.url + '#/today'); await fn(pg, net, rows, () => pg.locator('#liftly-gate').count(), () => pg.$eval('#sync-status', (e) => e.textContent)); eq(mode + ': no page errors', d.errs, []); await ctx.close(); api.close(); w.close(); };
    await Promise.all([
      run('down', async (pg, net, rows, gate, label) => { await until(async () => /^Offline/.test(await label()) || await gate(), 40000); eq('offline: no sign-in screen over the app', await gate(), 0); eq('offline: it says so', /^Offline · saved on this device/.test(await label()), true);
        await pg.fill('.today-weight-card [name="weight"]', '74.5'); await pg.click('.today-weight-card button[type="submit"]'); net.mode = 'up'; await pg.evaluate(() => { const real = Date.now; Date.now = () => real() + 61000; dispatchEvent(new Event('online')); }); // the library waits a minute after a failed renewal
        await until(async () => /^Synced/.test(await label()), 20000); eq('back online: syncs by itself, with what was logged meanwhile', [/^Synced/.test(await label()), JSON.stringify(rows).includes('74.5')], [true, true]); }),
      run('refused', async (pg, net, rows, gate) => { await until(gate); eq('a sign-in the server refuses does ask you to sign in', await gate(), 1); }),
      run('up', async (pg, net, rows, gate, label) => { await until(async () => /^Synced/.test(await label())); eq('online: an expired sign-in renews and syncs', [/^Synced/.test(await label()), await gate()], [true, 0]); })]);
  }
};
(async () => {
  const s = await site(), b = await chromium.launch(), names = Object.keys(S).filter((n) => !only || only.includes(n));
  await Promise.all(names.map((n) => S[n](b, s.url).catch((e) => { fail++; console.log('FAIL ' + n + ' stopped: ' + String(e && e.message).split('\n')[0]); })));
  await b.close(); s.close(); console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
