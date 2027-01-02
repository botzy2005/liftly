/* Liftly research calculations. Pure functions only: no DOM access, no storage access.
   liftly-app.js owns state and rendering and calls these with plain data. */
(function () {
  'use strict';

  var DAY = 86400000;
  var DAY_FIRST = (function () { try { return /^\D*25/.test(new Date(2026, 11, 25).toLocaleDateString()); } catch (_) { return true; } })();

  function localDay(date) {
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
  }
  function today() { return localDay(new Date()); }

  // Normalise a stored date to YYYY-MM-DD. Relative labels from old builds ("Today",
  // "1 week ago") cannot be dated reliably, so they return '' and are left out of trends.
  function dateKey(value) {
    if (value == null || value === '') return '';
    var raw = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) { var iso = new Date(raw); if (!isNaN(iso.getTime())) return localDay(iso); }
    var parts = raw.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);
    if (parts) {
      var a = Number(parts[1]), b = Number(parts[2]), year = Number(parts[3]);
      // Old builds stored toLocaleDateString(); read it back in this browser's own order.
      var day = DAY_FIRST ? a : b, month = DAY_FIRST ? b : a;
      if (month > 12 && day <= 12) { var t = day; day = month; month = t; }
      // A logged date cannot be in the future: if this reading is, the other order was meant.
      var pad = function (v) { return String(v).padStart(2, '0'); };
      if (year + '-' + pad(month) + '-' + pad(day) > today() && day <= 12 && month <= 12 && year + '-' + pad(day) + '-' + pad(month) <= today()) { var u = day; day = month; month = u; }
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
    }
    return '';
  }
  function dayCount(a, b) {
    return Math.round((new Date(a + 'T12:00:00').getTime() - new Date(b + 'T12:00:00').getTime()) / DAY);
  }
  function number(value) {
    var n = Number(String(value == null ? '' : value).replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(n) ? n : 0;
  }
  function median(values) {
    var sorted = values.filter(Number.isFinite).slice().sort(function (a, b) { return a - b; });
    if (!sorted.length) return 0;
    var middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }
  function roundTo(value, step) { return Math.max(0, Math.round(value / step) * step); }

  /* ---------- Bodyweight ---------- */
  function datedWeights(weights) {
    return (Array.isArray(weights) ? weights : []).map(function (entry) {
      return { date: dateKey(entry.date), kg: number(entry.kg) };
    }).filter(function (entry) { return entry.date && entry.kg >= 30 && entry.kg <= 300; })
      .sort(function (a, b) { return a.date.localeCompare(b.date); });
  }
  // Theil–Sen: median of all pairwise slopes, in kg/day.
  function weightTrend(weights) {
    var slopes = [];
    for (var i = 0; i < weights.length; i++) {
      for (var j = i + 1; j < weights.length; j++) {
        var days = dayCount(weights[j].date, weights[i].date);
        if (days > 0) slopes.push((weights[j].kg - weights[i].kg) / days);
      }
    }
    return slopes.length ? median(slopes) : null;
  }

  /* ---------- Bodyweight analysis: overview, smoothed trend, rate with a range, projection, milestones ----------
     Worked out from weigh-ins each time; nothing is stored. Measured values (weigh-ins, weekly averages) are kept apart
     from estimates (smoothed trend, rate, projection), and every estimate says how much data it rests on.
       Daily value      the mean of that day's weigh-ins (several weigh-ins on one day count once).
       Smoothed trend   each day moves 10% of the way to the day's weigh-in, more after a gap (1 − 0.9^days); one salty or
                        watery morning moves it about a tenth. A gap of more than 7 days breaks the line.
       Rate             Theil–Sen slope over the last 28 days, with a 90% range (Sen 1968, normal approximation). Vacation days
                        and the 2 days after are left out: travel water and salt are not real change.
       Confidence       fewer than 6 days or under 14 days covered: paused. Fewer than 10 days or under 21 days: provisional.
                        Otherwise by the width of the range.
       Trend weight     where the rate line sits today (median of weigh-ins carried along the slope): used for projections,
                        because the smoothed line trails a steady trend by about a week.
       Projection       remaining kg ÷ the rate range gives a date range, never one date; capped at 2 years. If the range
                        reaches zero or points away from the target, there is no reliable date. Loss faster than 1% of
                        bodyweight a week or gain faster than 0.5% a week is not used: it is mostly water. */
  var Z90 = 1.645;
  function dailyWeights(weights) {
    var by = {};
    datedWeights(weights).forEach(function (w) { (by[w.date] = by[w.date] || []).push(w.kg); });
    return Object.keys(by).sort().map(function (d) { var a = by[d]; return { date: d, kg: Math.round(a.reduce(function (s, v) { return s + v; }, 0) / a.length * 100) / 100, n: a.length }; });
  }
  function addDays(key, n) { var d = new Date(key + 'T12:00:00'); d.setDate(d.getDate() + n); return localDay(d); }
  function senSlope(points) {
    var slopes = [];
    for (var i = 0; i < points.length; i++) for (var j = i + 1; j < points.length; j++) { var dd = dayCount(points[j].date, points[i].date); if (dd > 0) slopes.push((points[j].kg - points[i].kg) / dd); }
    if (!slopes.length) return null;
    slopes.sort(function (a, b) { return a - b; });
    var n = points.length, N = slopes.length, C = Z90 * Math.sqrt(n * (n - 1) * (2 * n + 5) / 18);
    var lo = Math.max(0, Math.min(N - 1, Math.round((N - C) / 2) - 1)), hi = Math.max(0, Math.min(N - 1, Math.round((N + C) / 2)));
    return { slope: median(slopes), lo: slopes[lo], hi: slopes[hi] };
  }
  function bodyweightAnalysis(weights, o) {
    o = o || {};
    var t = o.today || today(), days = dailyWeights(weights).filter(function (d) { return d.date <= t; });
    var vac = (o.vacations || []).filter(function (v) { return v && v.from; });
    var affected = function (k) { return vac.some(function (v) { return k >= v.from && k <= addDays(v.to || t, 2); }); };
    days.forEach(function (d) { d.vacation = affected(d.date); });
    var res = { days: days, latest: days.length ? days[days.length - 1] : null };
    // smoothed trend
    var s = null, prev = null;
    res.smooth = days.map(function (d) {
      var gap = prev ? dayCount(d.date, prev) : 0;
      s = s == null ? d.kg : s + (1 - Math.pow(0.9, Math.max(1, gap))) * (d.kg - s);
      prev = d.date; return { date: d.date, kg: Math.round(s * 100) / 100, gapBefore: gap > 7 };
    });
    res.current = res.smooth.length ? res.smooth[res.smooth.length - 1] : null;
    var mean = function (from, to, useVac) { var a = days.filter(function (d) { return d.date >= from && d.date <= to && (useVac || !d.vacation); }); return a.length ? { kg: Math.round(a.reduce(function (x, d) { return x + d.kg; }, 0) / a.length * 100) / 100, n: a.length } : { kg: null, n: 0 }; };
    res.avg7 = mean(addDays(t, -6), t, true);
    var w0 = mean(addDays(t, -6), t), w1 = mean(addDays(t, -13), addDays(t, -7)), w4 = mean(addDays(t, -36), addDays(t, -30));
    res.change7 = w0.n >= 2 && w1.n >= 2 ? { kg: Math.round((w0.kg - w1.kg) * 100) / 100, a: w0, b: w1 } : { kg: null, a: w0, b: w1 };
    res.change30 = w0.n >= 2 && w4.n >= 2 ? { kg: Math.round((w0.kg - w4.kg) * 100) / 100, a: w0, b: w4 } : { kg: null, a: w0, b: w4 };
    // rate over 28 days
    var win = days.filter(function (d) { return d.date >= addDays(t, -27) && !d.vacation; });
    var span = win.length > 1 ? dayCount(win[win.length - 1].date, win[0].date) : 0, sen = win.length >= 2 ? senSlope(win) : null;
    res.window = { days: win.length, span: span, excludedVacation: days.filter(function (d) { return d.date >= addDays(t, -27) && d.vacation; }).length, lastDate: win.length ? win[win.length - 1].date : null };
    if (sen && win.length >= 6 && span >= 14) {
      res.rate = { kgWeek: Math.round(sen.slope * 7 * 100) / 100, lo: Math.round(sen.lo * 7 * 100) / 100, hi: Math.round(sen.hi * 7 * 100) / 100 };
      var width = res.rate.hi - res.rate.lo;
      res.confidence = win.length < 10 || span < 21 ? 'provisional' : width > 0.6 ? 'low' : width > 0.3 ? 'medium' : 'high';
      // where the trend line is today: median of each weigh-in carried along the slope (no smoothing lag)
      res.trendNow = Math.round(median(win.map(function (d) { return d.kg + sen.slope * dayCount(t, d.date); })) * 100) / 100;
    } else { res.rate = null; res.confidence = 'paused'; }
    if (res.latest && dayCount(t, res.latest.date) > 10) { res.stale = true; if (res.confidence !== 'paused') res.confidence = 'provisional'; }
    // start and change
    var cur = res.avg7.n ? res.avg7.kg : res.latest ? res.latest.kg : null;
    res.currentMeasured = cur;
    if (o.start && number(o.start.kg) > 0) {
      res.start = { kg: number(o.start.kg), date: o.start.date || null };
      if (cur != null) { res.total = Math.round((cur - res.start.kg) * 100) / 100; res.totalPct = Math.round(res.total / res.start.kg * 1000) / 10; }
    }
    // plan comparison
    var plan = o.planKgWeek == null ? null : number(o.planKgWeek);
    res.plan = { kgWeek: plan, verdict: 'unknown' };
    if (res.rate && plan != null) {
      var r = res.rate.kgWeek;
      if (plan === 0) res.plan.verdict = Math.abs(r) <= 0.15 ? 'stable' : r > 0 ? 'gaining' : 'losing';
      else {
        var tol = Math.max(0.15, Math.abs(plan) / 2); res.plan.tolerance = tol;
        if ((res.rate.lo <= plan && plan <= res.rate.hi) || Math.abs(r - plan) <= tol) res.plan.verdict = 'on-track';
        else if (Math.sign(r) !== Math.sign(plan) && Math.abs(r) > 0.05) res.plan.verdict = 'opposite';
        else res.plan.verdict = Math.abs(r) > Math.abs(plan) ? 'faster' : 'slower';
      }
    }
    // projection
    var target = number(o.target), now = res.trendNow != null ? res.trendNow : res.current ? res.current.kg : cur;
    res.projection = { status: 'none' };
    if (target > 0 && now != null) {
      var startKg = res.start ? res.start.kg : now, dir = target < startKg ? -1 : 1, remaining = target - now;
      var bw = now, capRate = function (v) { return dir < 0 ? Math.max(v, -0.01 * bw) : Math.min(v, 0.005 * bw); };
      var eta = function (rate) { if (!(rate * dir > 0.0001)) return null; var wk = remaining / rate; return wk > 104 ? 'beyond' : { weeks: Math.round(wk * 10) / 10, date: addDays(t, Math.ceil(wk * 7)) }; };
      var p = res.projection;
      if ((dir < 0 && now <= target) || (dir > 0 && now >= target)) p.status = 'reached';
      else if (!res.rate) p.status = 'paused';
      else {
        var fast = capRate(dir < 0 ? res.rate.lo : res.rate.hi), slow = capRate(dir < 0 ? res.rate.hi : res.rate.lo), mid = capRate(res.rate.kgWeek);
        p.capped = (dir < 0 ? res.rate.lo < fast : res.rate.hi > fast) || false;
        p.earliest = eta(fast); p.latest = eta(slow); p.central = eta(mid);
        p.status = p.earliest == null ? 'not-toward' : p.latest == null ? 'open' : 'range';
        p.rates = { fast: Math.round(fast * 100) / 100, slow: Math.round(slow * 100) / 100, mid: Math.round(mid * 100) / 100 };
      }
      p.provisional = res.confidence === 'provisional' || res.confidence === 'low';
      if (plan && plan * dir > 0 && p.status !== 'reached') { var pw = Math.abs(remaining / plan); p.plan = pw > 104 ? 'beyond' : { weeks: Math.round(pw * 10) / 10, date: addDays(t, Math.ceil(pw * 7)) }; }
      if (o.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(o.eventDate) && o.eventDate > t && p.status !== 'reached') {
        var e = o.eventDate, ok = function (x) { return x && x !== 'beyond' && x.date <= e; };
        p.event = { date: e, verdict: p.status === 'paused' ? 'unknown' : ok(p.latest) ? 'likely' : ok(p.earliest) ? 'possible' : 'unlikely', requiredKgWeek: Math.round(remaining / (dayCount(e, t) / 7) * 100) / 100 };
        p.event.requiredPct = Math.round(Math.abs(p.event.requiredKgWeek) / bw * 1000) / 10;
      }
      // milestones: 25 / 50 / 75 / 100% of the way from the starting weight
      if (res.start) {
        var sinceStart = res.smooth.filter(function (x) { return !res.start.date || x.date >= res.start.date; });
        res.milestones = [0.25, 0.5, 0.75, 1].map(function (f) {
          var kg = Math.round((startKg + f * (target - startKg)) * 10) / 10, hit = sinceStart.find(function (x) { return dir < 0 ? x.kg <= kg : x.kg >= kg; });
          var m = { frac: f, kg: kg, reached: hit ? hit.date : null };
          if (!hit && p.rates) { var rem = kg - now, e1 = p.rates.fast * dir > 0.0001 ? rem / p.rates.fast : null, e2 = p.rates.slow * dir > 0.0001 ? rem / p.rates.slow : null; m.earliest = e1 != null && e1 <= 104 ? addDays(t, Math.ceil(e1 * 7)) : null; m.latest = e2 != null && e2 <= 104 ? addDays(t, Math.ceil(e2 * 7)) : null; }
          return m;
        });
      }
    }
    return res;
  }

  /* ---------- Energy ---------- */
  function stepFactor(steps) {
    steps = number(steps);
    if (steps < 5000) return 1.2;
    if (steps < 8000) return 1.35;
    if (steps < 12000) return 1.5;
    return 1.65;
  }
  function mifflin(sex, weight, height, age) {
    return 10 * weight + 6.25 * height - 5 * age + (sex === 'male' ? 5 : -161);
  }

  // Daily confirmed intake totals. A day counts only if its confirmation snapshot still
  // matches the logged entries (so later edits un-confirm it until re-confirmed).
  function confirmedDays(meals, confirmedFood) {
    var result = {};
    (Array.isArray(meals) ? meals : []).forEach(function (meal) {
      var key = dateKey(meal.date);
      if (!key) return;
      result[key] = result[key] || { kcal: 0, count: 0 };
      result[key].kcal += number(meal.kcal);
      result[key].count += 1;
    });
    var out = {};
    Object.keys(confirmedFood || {}).forEach(function (key) {
      var snap = confirmedFood[key], actual = result[key] || { kcal: 0, count: 0 };
      if (Math.abs(number(snap.kcal) - actual.kcal) < 2 && Number(snap.count || 0) === actual.count) out[key] = actual.kcal;
    });
    return out;
  }

  // Maintenance learned from confirmed intake and the weight slope, smoothed with a scalar Kalman filter.
  function maintenanceLearning(weights, confirmed, priorKcal) {
    var days = Object.keys(confirmed).sort();
    var distinct = Array.from(new Set(weights.map(function (w) { return w.date; })));
    var first = weights.length ? weights[0].date : (days[0] || '');
    var last = weights.length ? weights[weights.length - 1].date : (days[days.length - 1] || '');
    var span = first && last ? dayCount(last, first) : 0;
    var status = { ready: false, value: null, observations: [], confirmedCount: days.length, weighIns: distinct.length, span: span };
    if (!(distinct.length >= 14 && days.length >= 14 && span >= 13)) return status;
    for (var offset = Math.max(0, span - 41); offset <= span - 13; offset += 7) {
      var start = new Date(first + 'T12:00:00'); start.setDate(start.getDate() + offset);
      var from = localDay(start), end = new Date(start.getTime()); end.setDate(end.getDate() + 13);
      var to = localDay(end);
      var win = days.filter(function (k) { return k >= from && k <= to; });
      var wk = weights.filter(function (w) { return w.date >= from && w.date <= to; });
      if (win.length < 10 || new Set(wk.map(function (w) { return w.date; })).size < 4) continue;
      var slope = weightTrend(wk);
      if (slope == null) continue;
      var intake = win.reduce(function (s, k) { return s + confirmed[k]; }, 0) / win.length;
      var est = intake - slope * 7700;
      if (est >= 900 && est <= 6000) status.observations.push({ date: to, kcal: est });
    }
    if (!status.observations.length) return status;
    var value = priorKcal || status.observations[0].kcal;
    var variance = priorKcal ? 850 * 850 : 500 * 500;
    status.observations.forEach(function (obs, i) {
      if (i > 0) variance += 65 * 65;
      var gain = variance / (variance + 500 * 500);
      value += gain * (obs.kcal - value);
      variance *= 1 - gain;
    });
    status.ready = true;
    status.value = Math.round(Math.max(900, Math.min(6000, value)));
    return status;
  }

  /* ---------- Build targets ---------- */
  var PROTEIN_RATES = { low: 1.2, moderate: 1.5, high: 1.8, extra: 2.0 };
  var CUT_RATE = { steady: 0.10, balanced: 0.15, aggressive: 0.20 };
  var GAIN_KCAL = { steady: 100, balanced: 200, aggressive: 300 };
  var LOSS_PCT_WEEK = { steady: 0.35, balanced: 0.5, aggressive: 0.75 };
  var GAIN_PCT_WEEK = { steady: 0.1, balanced: 0.18, aggressive: 0.25 };

  function buildValid(b) {
    b = b || {};
    var age = number(b.age), height = number(b.height), weight = number(b.weight);
    return (b.sex === 'male' || b.sex === 'female') && age >= 18 && age <= 80 && height >= 130 && height <= 220 && weight >= 35 && weight <= 250;
  }

  // maintenanceOverride: a learned maintenance value that replaces the formula prior.
  function buildTargets(b, maintenanceOverride) {
    if (!buildValid(b)) return { valid: false };
    var weight = number(b.weight), goal = b.goal || 'recomp', pace = b.pace || 'balanced';
    var rmr = mifflin(b.sex, weight, number(b.height), number(b.age));
    var factor = stepFactor(b.steps == null || b.steps === '' ? 6000 : b.steps);
    var prior = rmr * factor;
    var maintenance = maintenanceOverride || prior;
    var kcal = maintenance;
    if (goal === 'lose') kcal = maintenance * (1 - (CUT_RATE[pace] || 0.15));
    else if (goal === 'gain') kcal = maintenance + (GAIN_KCAL[pace] || 200);
    else if (goal === 'recomp') kcal = maintenance * 0.95;
    kcal = Math.max(b.sex === 'female' ? 1200 : 1500, Math.round(kcal / 25) * 25);
    var protein = Math.round(weight * (PROTEIN_RATES[b.protein] || 1.5));
    var fat = Math.round(Math.max(weight * 0.6, kcal * 0.25 / 9));
    var carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
    var weeklyPct = goal === 'lose' ? (LOSS_PCT_WEEK[pace] || 0.5) : goal === 'gain' ? (GAIN_PCT_WEEK[pace] || 0.18) : 0;
    var weeklyKg = Math.round(weight * weeklyPct / 100 * 100) / 100;
    var bf = number(b.bodyFat);
    return {
      valid: true, rmr: Math.round(rmr), factor: factor, prior: Math.round(prior),
      maintenance: Math.round(maintenance), learned: !!maintenanceOverride,
      calories: kcal, protein: protein, carbs: carbs, fat: fat,
      weeklyPct: weeklyPct, weeklyKg: weeklyKg,
      leanMass: bf >= 3 && bf <= 70 ? Math.round(weight * (1 - bf / 100) * 10) / 10 : null
    };
  }

  // Projection toward an optional target weight and date.
  function timeline(b, t) {
    if (!t || !t.valid) return null;
    var weight = number(b.weight), target = number(b.targetWeight);
    if (!(target >= 35 && target <= 250) || Math.abs(target - weight) < 0.2) return null;
    var direction = target < weight ? 'lose' : 'gain';
    var goalMatches = (direction === 'lose' && b.goal === 'lose') || (direction === 'gain' && b.goal === 'gain');
    var res = { direction: direction, change: Math.round(Math.abs(target - weight) * 10) / 10, goalMatches: goalMatches };
    if (goalMatches && t.weeklyKg > 0) {
      res.weeks = Math.ceil(res.change / t.weeklyKg);
      var d = new Date(); d.setDate(d.getDate() + res.weeks * 7);
      res.eta = localDay(d);
    }
    if (b.eventEnabled && b.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(b.eventDate)) {
      var weeksLeft = dayCount(b.eventDate, today()) / 7;
      if (weeksLeft > 0) {
        res.requiredKgWeek = Math.round(res.change / weeksLeft * 100) / 100;
        res.requiredPct = Math.round(res.requiredKgWeek / weight * 1000) / 10;
        res.weeksLeft = Math.round(weeksLeft * 10) / 10;
      } else res.datePassed = true;
    }
    return res;
  }

  /* ---------- Strength ---------- */
  function setE1rm(set) {
    var reps = number(set.reps), rpe = number(set.rpe), w = number(set.weight);
    if (!set.done || /warm.?up/i.test(String(set.type || '')) || w <= 0) return 0;
    if (!Number.isInteger(reps) || reps < 1 || reps > 10) return 0;
    var rir = rpe >= 6 && rpe <= 10 ? Math.max(0, 10 - rpe) : 0;
    return w * (1 + Math.min(10, reps + rir) / 30);
  }
  function normName(n) { return String(n || '').trim().toLowerCase(); }
  function exerciseObservations(history, name) {
    var wanted = normName(name), rows = [];
    (history || []).forEach(function (session) {
      var ex = (session.exercises || []).find(function (e) { return normName(e.name) === wanted; });
      if (!ex) return;
      var best = Math.max.apply(null, [0].concat((ex.sets || []).map(setE1rm)));
      if (best > 0) rows.push({ date: session.date || '', e1rm: best, sets: ex.sets || [] });
    });
    return rows.sort(function (a, b) { return new Date(a.date).getTime() - new Date(b.date).getTime(); });
  }
  /* ---------- Personal records, top sets, all-time bests ----------
     Calculated from workout history every time (never stored), so they follow history through sync, backup and restore.
     A set counts toward records when it is completed, not a warm-up, has weight, 1–10 reps, and RPE 6+ or no RPE.
     Records are kept per exercise name (case and spacing ignored), so variations such as "Incline Dumbbell Press" and
     "Dumbbell Press" never share records.
       e1RM PR   the session's best estimated 1RM beats every earlier session of that exercise.
       rep PR    the weight beats the heaviest earlier weight lifted for at least that many reps (60 kg × 9 after a best of
                 57.5 kg for 9+ reps), and is not beaten in the same session by a set with as much weight and as many reps.
     The first session of an exercise sets the baseline; it is never a PR. */
  function exKey(n) { return normName(n).replace(/\s+/g, ' '); }
  function prQualifies(set) {
    if (!set || !set.done || /warm.?up/i.test(String(set.type || ''))) return false;
    var w = number(set.weight), reps = number(set.reps), rpe = String(set.rpe == null ? '' : set.rpe).trim();
    if (!(w > 0) || !Number.isInteger(reps) || reps < 1 || reps > 10) return false;
    if (rpe !== '') { var r = Number(rpe); if (!isFinite(r) || r < 6 || r > 10) return false; }
    return true;
  }
  function recSet(set, i) { return { i: i, weight: number(set.weight), reps: number(set.reps), rpe: String(set.rpe == null ? '' : set.rpe).trim(), e1rm: Math.round(setE1rm(set) * 10) / 10 }; }
  // Strongest completed working set. When some sets meet the record rules, the top set is chosen among them by the same
  // e1RM as PRs and Progress (setE1rm, ties to the heavier, then the earlier set), so TOP SET, the PR note and Progress
  // always show the same e1RM for the same set. Otherwise (only sets over 10 reps, RPE under 6 or bodyweight) any rep
  // count is ranked by weight × (1 + reps in reserve-adjusted reps / 30), and e1RM is shown only for sets that have one.
  function topSet(sets) {
    var best = null, anyQ = (sets || []).some(prQualifies);
    (sets || []).forEach(function (s, i) {
      if (!s || !s.done || /warm.?up/i.test(String(s.type || ''))) return;
      if (anyQ && !prQualifies(s)) return;
      var w = number(s.weight), reps = number(s.reps); if (!(reps >= 1)) return;
      var rec = setE1rm(s), shown = rec > 0 ? Math.round(rec * 10) / 10 : null, score;
      if (anyQ) score = shown;
      else { var rpe = number(s.rpe), rir = rpe >= 6 && rpe <= 10 ? 10 - rpe : 0; score = w > 0 ? w * (1 + Math.min(30, reps + rir) / 30) : reps / 1000; }
      if (!best || score > best.score + 1e-9 || (Math.abs(score - best.score) < 1e-9 && w > best.weight)) best = { i: i, weight: w, reps: reps, rpe: String(s.rpe == null ? '' : s.rpe).trim(), score: score, e1rm: w > 0 ? shown : null, bodyweight: !(w > 0) };
    });
    return best;
  }
  function bestAtLeast(byReps, r) { var b = null; Object.keys(byReps).forEach(function (k) { if (Number(k) >= r && (!b || byReps[k].weight > b.weight)) b = byReps[k]; }); return b; }
  function sortedSessions(history) {
    return (history || []).map(function (h, idx) { return { h: h, idx: idx, t: new Date(h && h.date).getTime() }; })
      .filter(function (x) { return x.h && isFinite(x.t); })
      .sort(function (a, b) { return a.t - b.t || b.idx - a.idx; });
  }
  function strengthRecords(history) {
    var ex = {}, prs = [];
    sortedSessions(history).forEach(function (x) {
      var h = x.h, date = h.date;
      (h.exercises || []).forEach(function (e) {
        var key = exKey(e.name); if (!key) return;
        var q = (e.sets || []).map(function (s, i) { return prQualifies(s) ? recSet(s, i) : null; }).filter(Boolean);
        var st = ex[key] || (ex[key] = { key: key, name: e.name, best: null, byReps: {}, prs: [], sessions: [] });
        st.name = e.name;
        var top = topSet(e.sets);
        if (!q.length) { if (top) st.sessions.push({ date: date, top: top, qualifies: false }); return; }
        var qTop = q.reduce(function (a, b) { return b.e1rm > a.e1rm + 1e-9 || (Math.abs(b.e1rm - a.e1rm) < 1e-9 && b.weight > a.weight) ? b : a; });
        var found = {};
        var add = function (s, type, prev) { var k = s.i; if (!found[k]) found[k] = { date: date, exercise: e.name, key: key, setIndex: s.i, weight: s.weight, reps: s.reps, rpe: s.rpe, e1rm: s.e1rm, types: [], prev: {} }; found[k].types.push(type); found[k].prev[type] = prev; };
        if (st.best && qTop.e1rm > st.best.e1rm + 0.05) add(qTop, 'e1rm', { e1rm: st.best.e1rm, weight: st.best.weight, reps: st.best.reps, date: st.best.date });
        if (st.sessions.some(function (s) { return s.qualifies; })) {
          q.forEach(function (s) {
            var dominated = q.some(function (t) { return t !== s && t.weight >= s.weight && t.reps >= s.reps && (t.weight > s.weight || t.reps > s.reps || t.i < s.i); });
            if (dominated) return;
            var prev = bestAtLeast(st.byReps, s.reps);
            if (prev && s.weight > prev.weight + 0.01) add(s, 'reps', { weight: prev.weight, reps: prev.reps, date: prev.date });
          });
        }
        Object.keys(found).forEach(function (k) { st.prs.push(found[k]); prs.push(found[k]); });
        if (!st.best || qTop.e1rm > st.best.e1rm + 0.05) st.best = { e1rm: qTop.e1rm, weight: qTop.weight, reps: qTop.reps, rpe: qTop.rpe, date: date };
        q.forEach(function (s) { var b = st.byReps[s.reps]; if (!b || s.weight > b.weight) st.byReps[s.reps] = { weight: s.weight, reps: s.reps, date: date }; });
        st.sessions.push({ date: date, top: top, qTop: qTop, qualifies: true, pr: Object.keys(found).length > 0 });
      });
    });
    prs.sort(function (a, b) { return new Date(b.date).getTime() - new Date(a.date).getTime(); });
    return { exercises: ex, prs: prs };
  }
  // The workout in progress, set by set in the order you log them, against history and the sets before it today.
  // Returns {index: {types:[...], prev:{...}}} for sets that are records right now. No history for the exercise: none.
  function liveRecords(records, name, sets) {
    var st = records && records.exercises[exKey(name)], out = {};
    if (!st || !st.best) return out;
    var best = { e1rm: st.best.e1rm, weight: st.best.weight, reps: st.best.reps, date: st.best.date }, byReps = {};
    Object.keys(st.byReps).forEach(function (k) { byReps[k] = st.byReps[k]; });
    (sets || []).forEach(function (s, i) {
      if (!prQualifies(s)) return;
      var r = recSet(s, i), types = [], prev = {};
      if (r.e1rm > best.e1rm + 0.05) { types.push('e1rm'); prev.e1rm = { e1rm: best.e1rm, weight: best.weight, reps: best.reps, date: best.date }; best = { e1rm: r.e1rm, weight: r.weight, reps: r.reps, date: 'today' }; }
      var pb = bestAtLeast(byReps, r.reps);
      if (pb && r.weight > pb.weight + 0.01) { types.push('reps'); prev.reps = { weight: pb.weight, reps: pb.reps, date: pb.date }; }
      var b = byReps[r.reps]; if (!b || r.weight > b.weight) byReps[r.reps] = { weight: r.weight, reps: r.reps, date: 'today' };
      if (types.length) out[i] = { types: types, prev: prev, e1rm: r.e1rm };
    });
    return out;
  }
  /* ---------- Set verdicts (the workout in progress only; worked out on screen, never stored) ----------
     Inputs: the set as logged with the target stored when it was ticked {reps, rir}; reps left (your answer, else
     10 − RPE, else 0 for a Failure set, else null = skipped); the strength estimate BEFORE the readiness adjustment
     (repPlan().e1rmBase), so a low-energy day eases the aim but never the bar for Stronger.
     Checked in order, the first match wins, so a set gets exactly one verdict:
       stronger  the set counts for records (prQualifies: 1–10 reps, RPE 6–10 or none) and its e1RM (setE1rm, the one
                 shared formula) ≥ estimate + weight ÷ 30, i.e. at least one full rep better; both rounded to 0.1 kg as
                 PRs are. A PR does not make a set Stronger; PR status and verdict are independent.
       onplan    reps + reps left ≥ target reps + target reps left − 1 (one rep short still counts).
                 Reps left skipped: the target's reps left is assumed, so reps ≥ target reps − 1.
       under     everything else.
     No verdict (null): warm-ups, drop sets, unticked sets, sets without reps or a stored target, deload weeks.
     First session of an exercise (no estimate and no earlier sets): 'baseline'. */
  function setVerdict(o) {
    o = o || {};
    var x = o.set;
    if (!x || !x.done || /warm.?up/i.test(String(x.type || '')) || x.type === 'Drop' || !x.target || o.deload) return null;
    var w = number(x.weight), reps = number(x.reps);
    if (!(reps >= 1)) return null;
    var est = number(o.estimate) > 0 ? number(o.estimate) : null;
    if (est == null && !o.hasHistory) return { kind: 'baseline' };
    var T = Math.max(1, number(x.target.reps)), Tq = Math.max(0, number(x.target.rir));
    var q = o.rir == null || o.rir === '' || !isFinite(Number(o.rir)) ? null : Math.max(0, Math.min(5, Number(o.rir)));
    var qUse = q == null ? Tq : q, r1 = function (v) { return Math.round(v * 10) / 10; };
    var eligible = prQualifies(x), e = eligible ? r1(setE1rm(x)) : null;
    var need = est != null && w > 0 ? r1(est + w / 30) : null;
    var kind = eligible && need != null && e >= need - 1e-9 ? 'stronger' : reps + qUse >= T + Tq - 1 - 1e-9 ? 'onplan' : 'under';
    return {
      kind: kind, weight: w, reps: reps, rir: q, rirPlus: q != null && q >= 5, targetReps: T, targetRir: Tq,
      eligible: eligible, e1rm: e, estimate: est != null ? r1(est) : null, need: need,
      // Under today: still within one rep of your usual strength? (null when the set has no e1RM)
      closeToUsual: e == null || est == null || !(w > 0) ? null : e >= r1(est - w / 30) - 1e-9,
      onPlanReps: Math.max(1, T - 1)
    };
  }
  // Hints for the latest verdict of an exercise. Both search the fewest reps, at this week's target reps left, within the
  // rep range and the 1–10 record limit: at today's weight first (only if today's set itself counts for records), then
  // each heavier weight step (up to 6). Values come from setE1rm on a "what if" set.
  //   stronger  reach estimate + weight ÷ 30 (the Stronger line); not shown on a Stronger set
  //   best      beat the personal best by the PR rule (> best + 0.05 kg); best includes today's sets
  function verdictHints(o) {
    o = o || {};
    var v = o.verdict, out = { stronger: null, best: null };
    if (!v || v.kind === 'baseline' || !(v.weight > 0)) { if (v && v.kind !== 'baseline') out.stronger = { reason: 'bodyweight' }; return out; }
    var range = Array.isArray(o.range) ? o.range : [1, 10], lo = Math.max(1, Math.round(number(range[0])) || 1), hi = Math.min(10, Math.round(number(range[1])) || 10);
    var step = number(o.step), Tq = v.targetRir, r1 = function (x) { return Math.round(x * 10) / 10; };
    var search = function (goal, strict) {
      if (lo > hi) return { reason: 'range' };
      for (var k = v.eligible ? 0 : 1; k <= (step > 0 ? 6 : 0); k++) {
        var W = Math.round((v.weight + k * step) * 100) / 100;
        for (var n = lo; n <= hi; n++) {
          var val = r1(setE1rm({ done: true, type: 'Normal', weight: String(W), reps: String(n), rpe: String(10 - Tq) }));
          if (strict ? val > goal + 0.05 : val >= goal - 1e-9) return { weight: W, reps: n, rir: Tq, e1rm: val, sameWeight: k === 0 };
        }
      }
      return null;
    };
    if (v.kind !== 'stronger') {
      if (v.need == null) out.stronger = { reason: 'noEstimate' };
      else { out.stronger = search(v.need, false); if (out.stronger && !out.stronger.reason) { out.stronger.overTen = !v.eligible && v.reps > 10; out.stronger.sameMax = r1(setE1rm({ done: true, type: 'Normal', weight: String(v.weight), reps: String(hi), rpe: String(10 - Tq) })); out.stronger.capByTen = hi + Tq >= 10; } }
    }
    var best = number(o.best) > 0 ? number(o.best) : null;
    if (best != null) { var b = search(best, true); out.best = b && !b.reason ? Object.assign({ target: best }, b) : null; }
    return out;
  }
  function kalmanStrength(obs) {
    if (!obs.length) return null;
    var mean = obs[0].e1rm, variance = Math.pow(Math.max(4, mean * 0.08), 2);
    obs.slice(1).forEach(function (o) {
      variance += 2.5 * 2.5;
      var noise = Math.pow(Math.max(3, o.e1rm * 0.06), 2);
      var gain = variance / (variance + noise);
      mean += gain * (o.e1rm - mean);
      variance *= 1 - gain;
    });
    return mean;
  }
  function repRange(reps) {
    var m = String(reps || '').match(/(\d+)\s*[-–]\s*(\d+)/);
    if (m) return [Number(m[1]), Number(m[2])];
    var single = number(reps);
    return single ? [single, single] : [8, 10];
  }
  // 4-week block anchored to blockStart (YYYY-MM-DD).
  function blockInfo(goal, blockStart) {
    var elapsed = Math.max(0, dayCount(today(), blockStart || today()));
    var week = Math.floor(elapsed / 7) % 4 + 1;
    var strength = /strength|power|recomp/.test(String(goal || '').toLowerCase());
    return {
      week: week, type: strength ? 'Strength' : 'Hypertrophy', deload: week === 4,
      guidance: week === 4 ? 'Deload week: about 40% fewer working sets, lighter loads, 4+ reps in reserve.' :
        week === 1 ? 'Build a baseline: keep 2–3 reps in reserve and make this week repeatable.' :
        week === 2 ? 'Progress gradually: add reps inside the target range at 1–2 reps in reserve.' :
        'Consolidate: add load only when every set reaches the top of its range at controlled effort.'
    };
  }
  function estimateFor(exercise, history, readiness, block) {
    var obs = exerciseObservations(history, exercise.name);
    var posterior = kalmanStrength(obs), prior = number(exercise.weight || exercise.load);
    var factor = block.deload ? 0.9 : 1;
    if (readiness === 'Low energy') factor *= 0.975;
    if (readiness === 'Feeling great' && !block.deload) factor *= 1.025;
    var range = repRange(exercise.reps), target = Math.max(1, Math.min(10, Math.round((range[0] + range[1]) / 2)));
    if (!posterior) return { load: prior ? roundTo(prior * factor, 0.5) : null, e1rm: null, count: 0, target: target, detail: prior ? 'Plan starting load — not learned from your log yet.' : 'Log completed working sets (1–10 reps) to set a baseline.' };
    var rir = block.deload ? 4 : 2;
    var load = posterior / (1 + Math.min(10, target + rir) / 30) * factor;
    var lastSets = obs[obs.length - 1].sets.filter(function (s) { return s.done && !/warm.?up/i.test(String(s.type || '')); });
    if (!block.deload && lastSets.length) {
      var reps = lastSets.map(function (s) { return number(s.reps); }).filter(function (v) { return v > 0; });
      var rpes = lastSets.map(function (s) { return number(s.rpe); }).filter(function (v) { return v >= 6 && v <= 10; });
      var avg = rpes.length ? rpes.reduce(function (s, v) { return s + v; }, 0) / rpes.length : null;
      if (reps.some(function (v) { return v < range[0]; }) || (avg !== null && avg >= 9.5)) load *= 0.975;
      else if (reps.length >= 2 && reps.every(function (v) { return v >= range[1]; }) && (avg === null || avg <= 8)) load *= 1.025;
    }
    return { load: roundTo(load, 0.5), e1rm: roundTo(posterior, 0.5), count: obs.length, target: target, detail: 'Smoothed from ' + obs.length + ' session' + (obs.length === 1 ? '' : 's') + ' · ' + target + ' reps at ~' + rir + ' RIR' };
  }

  /* ---------- Rep targets (double progression on top of the e1RM model) ----------
     For each set: how many reps to aim for at the weight on the bar, from (a) the readiness-adjusted
     e1RM (Epley inverse: max reps = 30 × (e1RM / weight − 1)), minus the block's reps-in-reserve, and
     (b) what you did on the same set last time at that weight: beat it by one rep when the model says
     there is room, otherwise match it. A deload asks for fewer reps. */
  function repPlan(exercise, history, readiness, block) {
    var obs = exerciseObservations(history, exercise.name);
    // the smoothed estimate lags behind a strong recent session, so use whichever is higher
    var e1rm = obs.length ? Math.max(kalmanStrength(obs), obs[obs.length - 1].e1rm) : null;
    var f = readiness === 'Low energy' ? 0.975 : readiness === 'Feeling great' ? 1.025 : 1;
    var rir = block.deload ? 4 : block.week === 1 ? 3 : 2;
    var range = repRange(exercise.reps);
    var prev = [];
    // last session with this exercise (bodyweight moves included, which e1RM ignores)
    var wanted = normName(exercise.name);
    for (var i = 0; i < (history || []).length; i++) {
      var ex = ((history[i] || {}).exercises || []).find(function (e) { return normName(e.name) === wanted; });
      if (ex) { prev = (ex.sets || []).filter(function (s) { return s.done && !/warm.?up/i.test(String(s.type || '')); }).map(function (s) { return { weight: number(s.weight), reps: number(s.reps), rpe: number(s.rpe) }; }); if (prev.length) break; }
    }
    // e1rmBase: the same estimate before the readiness factor (set verdicts measure Stronger against it)
    var plan = { e1rm: e1rm ? e1rm * f : null, e1rmBase: e1rm || null, rir: rir, range: range, prev: prev, deload: !!block.deload, lowEnergy: readiness === 'Low energy' };
    // Time to add weight? Every working set last time reached the top of the range without grinding.
    if (!block.deload && prev.length) {
      var w0 = prev[0].weight, same = prev.every(function (p) { return Math.abs(p.weight - w0) < 0.25; });
      var topped = prev.every(function (p) { return p.reps >= range[1] && !(p.rpe >= 9.5); });
      if (same && topped && w0 > 0) plan.addWeight = { from: w0, to: roundTo(w0 + (w0 >= 40 ? 2.5 : 1), 0.5) };
    }
    return plan;
  }
  function targetReps(plan, index, weight, type) {
    if (/warm.?up/i.test(String(type || ''))) return null;
    var w = number(weight), r = plan.range, prev = plan.prev.length ? (plan.prev[index] || plan.prev[plan.prev.length - 1]) : null;
    var model = plan.e1rm && w > 0 ? Math.floor(30 * (plan.e1rm / w - 1) - plan.rir + 1e-9) : null;
    var t, basis;
    var sameWeight = prev && prev.reps > 0 && Math.abs(prev.weight - w) < 0.25;
    if (sameWeight) {
      basis = 'last';
      var maxReps = plan.e1rm && w > 0 ? Math.floor(30 * (plan.e1rm / w - 1) + 1e-9) : null; // to failure
      if (plan.deload) t = Math.max(1, prev.reps - 2);
      else if (prev.rpe >= 9.5 || plan.lowEnergy) t = prev.reps;     // all-out last time, or a low day: match it
      else if (prev.reps >= r[1] + 2) t = prev.reps;                 // well past the range: add weight instead
      else if (maxReps != null && prev.rpe >= 6 && prev.reps + 1 > maxReps - 1) t = prev.reps; // logged effort says no room for +1
      else t = prev.reps + 1;                                        // double progression: one more rep
    } else if (model != null) { t = model; basis = 'model'; }
    else { t = Math.round((r[0] + r[1]) / 2); basis = 'plan'; if (plan.deload) t = Math.max(1, r[0] - 1); }
    t = Math.max(1, Math.min(30, t));
    return { reps: t, basis: basis, model: model, prev: prev, range: r };
  }

  // Default weight step by equipment, from the exercise name; you can change it per exercise in Training.
  function equipmentStep(name) {
    var n = String(name || '').toLowerCase();
    if (/barbell|smith|ez.?bar|trap.?bar|deadlift|back squat|front squat|bench press|overhead press|hip thrust|good morning/.test(n) && !/dumbbell|db /.test(n)) return 2.5;
    if (/dumbbell|\bdb\b|kettlebell/.test(n)) return 2.5;
    if (/machine|cable|pulldown|pushdown|leg press|leg extension|leg curl|pec deck|fly machine|lat pull|seated row|hack squat|chest press|face pull/.test(n)) return 5;
    return 2.5;
  }

  /* ---------- Load labels (display only) ----------
     What "kg" means for an exercise. Only an explicit equipment word in the name decides; any other name returns
     ask: true so the person chooses once. Nothing here changes weight steps (equipmentStep), targets or records. */
  var LOAD_RULES = [
    ['ask', /\bassist(ed)?\b/i],
    ['smith', /\bsmith\b/i],
    ['ezbar', /\bez[- ]?bar\b/i],
    ['trapbar', /\b(trap|hex)[- ]?bar\b/i],
    ['barbell', /\bbarbell\b/i],
    ['dumbbell', /\bdumbb?ells?\b|\bdb\b|\(db\)/i],
    ['kettlebell', /\bkettlebells?\b/i],
    ['stack', /\bcables?\b|\bpull[- ]?downs?\b|\bpush[- ]?downs?\b|\bface[- ]?pulls?\b/i],
    ['bodyweight', /\bsliders?\b|\bstability[- ]?ball\b/i],
    ['ask', /\bmachines?\b|\bpec[- ]?deck\b|\bleg (extensions?|curls?|press)\b|\bhack squat\b|\bchest press\b|\b(ab|ad)ductors?\b/i],
    ['bodyweight', /\bbodyweight\b|\bpush[- ]?ups?\b|\bpull[- ]?ups?\b|\bchin[- ]?ups?\b|\bdips?\b|\bplanks?\b|\binverted rows?\b|\bhanging (knee|leg) raises?\b|\bpike\b|\bwall sit\b|\bglute bridge\b|\bdead bug\b|\bhollow\b|\bsit[- ]?ups?\b|\bcrunch(es)?\b/i]
  ];
  // -> { type: 'barbell'|'ezbar'|'trapbar'|'smith'|'dumbbell'|'kettlebell'|'stack'|'bodyweight'|null, ask: bool }
  function loadClass(name) {
    var n = String(name || '');
    for (var i = 0; i < LOAD_RULES.length; i++) if (LOAD_RULES[i][1].test(n)) {
      var t = LOAD_RULES[i][0];
      return t === 'ask' ? { type: null, ask: true } : { type: t, ask: t === 'smith' };   // Smith: does kg include the bar? asked once
    }
    return { type: null, ask: true };
  }
  // Plates per side for a barbell total (kg) on a bar of `bar` kg, from standard 25/20/15/10/5/2.5/1.25 kg plates.
  var PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
  function platesPerSide(kg, bar) {
    var w = number(kg), b = number(bar);
    if (!(w > 0) || !(b > 0)) return null;
    if (w < b - 1e-9) return { kind: 'below', bar: b };
    if (Math.abs(w - b) < 1e-9) return { kind: 'empty', bar: b };
    var side = (w - b) / 2, left = side, used = [];
    PLATES.forEach(function (p) { while (left >= p - 1e-9) { used.push(p); left -= p; } });
    return left > 1e-6 ? { kind: 'nomatch', bar: b, perSide: Math.round(side * 1000) / 1000 } : { kind: 'plates', bar: b, perSide: side, plates: used };
  }

  /* ---------- Next-set recommendation (in-session autoregulation) ----------
     After a working set: headroom f = (reps done + reps left) − (target reps + target reps-in-reserve).
     The reps you could do next at the same weight while leaving the target RIR is r' = reps + RIR − targetRIR.
     1. Bodyweight (no load, or no weight step): change reps only, by at most 2 per set.
     2. r' inside the exercise's rep range: keep the weight, aim for r' reps (reps first).
     3. r' above the range: the smallest weight increase (in whole equipment steps from today's weight) that brings
        the reps back inside the range, at most +15%. Below the range: the smallest decrease, at most −15%.
        Reps at a new weight come from Epley: capacity = 30·(e1RM / weight − 1), rounded, minus the target RIR.
     4. If even one step is more than 15%, or the step limit is reached, the weight stays (or stops at the limit)
        and the reps absorb the rest.
     "5+" reps left is a lower bound: the suggestion is labelled as a minimum and you choose.
     Nothing here applies itself; the caller shows it and you accept, edit or ignore it. */
  function nextSetRecommendation(o) {
    o = o || {};
    var w = number(o.weight), reps = Math.round(number(o.reps)), step = number(o.step);
    if (o.rir == null || o.rir === '' || !isFinite(Number(o.rir))) return null;
    var rir = Math.max(0, Math.min(5, Number(o.rir))), plus = !!o.rirPlus || rir >= 5;
    if (!(reps >= 1)) return null;
    var tReps = Math.round(number(o.targetReps)) || reps;
    var tRir = o.targetRir == null || !isFinite(Number(o.targetRir)) ? 2 : Math.max(0, Math.min(5, Number(o.targetRir)));
    var range = Array.isArray(o.range) && o.range.length === 2 ? [Math.round(number(o.range[0])), Math.round(number(o.range[1]))] : [tReps, tReps];
    if (!(range[0] >= 1)) range[0] = 1;
    if (range[1] < range[0]) range[1] = range[0];
    // a single number ("10") is treated as 8–12 so there is room to adjust reps before weight
    var lo = range[0] === range[1] ? Math.max(1, range[0] - 2) : range[0], hi = range[0] === range[1] ? range[1] + 2 : range[1];
    var f = reps + rir - (tReps + tRir), fr = Math.round(f);
    var rPrime = Math.max(1, Math.round(reps + rir - tRir));
    var out = { weight: w, reps: rPrime, change: 'none', headroom: fr, lowerBound: plus, band: [lo, hi], reason: '' };
    var kg = function (v) { return (Math.round(v * 100) / 100) + ' kg'; };
    // The reason says what decided the suggestion: the reps left you reported, this week's target reps left, the reps
    // that gives at today's weight (rPrime) and where that sits against the range. Target reps only feed "headroom".
    var left = function (v, p) { var n = Math.round(v * 10) / 10; return (p ? '5+' : n) + ' rep' + (n === 1 && !p ? '' : 's') + ' left'; };
    var did = 'You did ' + reps + ' with ' + left(rir, plus);
    var at = did + '. At this week\'s ' + left(tRir) + ', ' + kg(w) + ' is ' + (plus ? 'at least ' : 'about ') + rPrime + ' rep' + (rPrime === 1 ? '' : 's');
    var where = rPrime > hi ? (rPrime === hi + 1 ? 'just above' : 'above') + ' your ' + lo + '–' + hi + ' range' : rPrime < lo ? (rPrime === lo - 1 ? 'just below' : 'below') + ' your ' + lo + '–' + hi + ' range' : 'inside your ' + lo + '–' + hi + ' range';
    // 1. Bodyweight
    if (!(w > 0) || !(step > 0)) {
      var d = Math.max(-2, Math.min(2, Math.round(rir - tRir)));
      out.weight = w > 0 ? w : 0; out.reps = Math.max(1, reps + d);
      out.change = d > 0 ? 'reps-up' : d < 0 ? 'reps-down' : 'none';
      var dRaw = Math.round(rir - tRir);
      out.reason = d === 0 ? 'On target: repeat ' + out.reps + ' reps.' : did + ' and this week aims for ' + left(tRir) + ', so ' + (d > 0 ? 'aim for ' : 'ease to ') + out.reps + ' reps' + (plus && d > 0 ? ' or more' : '') + (Math.abs(dRaw) > 2 ? ' (at most 2 reps of change per set)' : '') + '.' + (out.reps > hi ? ' You are past the top of the ' + lo + '–' + hi + ' range; add load next session if you can.' : '');
      return out;
    }
    // 2. Reps inside the range at the same weight
    if (rPrime >= lo && rPrime <= hi) {
      out.change = rPrime > reps ? 'reps-up' : rPrime < reps ? 'reps-down' : 'none';
      out.reason = rPrime === reps ? 'On target: ' + left(rir, plus) + ' matches this week\'s aim, so keep ' + kg(w) + ' × ' + rPrime + (plus ? ' or more' : '') + '.' : at + ', ' + where + ': keep ' + kg(w) + ' and aim for ' + rPrime + ' reps' + (plus && rPrime > reps ? ' or more' : '') + '.';
      return out;
    }
    // 3. Outside the range: whole steps from today's weight, within ±15%
    var e1 = w * (1 + (reps + rir) / 30), up = rPrime > hi, dir = up ? 1 : -1;
    var maxSteps = Math.floor(w * 0.15 / step + 1e-9);
    var solve = function (load) { return Math.max(1, Math.round(30 * (e1 / load - 1)) - Math.round(tRir)); };
    if (maxSteps < 1) {
      out.reps = rPrime; out.change = up ? 'reps-up' : 'reps-down';
      out.reason = at + ', ' + where + ', but ' + (up ? 'the next weight (' + kg(w + step) + ') is more than 15% heavier' : 'the next lighter weight (' + kg(w - step) + ') is more than 15% lighter') + ', so keep ' + kg(w) + ' and aim for ' + rPrime + ' reps.';
      return out;
    }
    var pick = null, n;
    for (n = 1; n <= maxSteps; n++) {
      var load = w + dir * n * step; if (!(load > 0)) break;
      var r = solve(load); pick = { load: load, reps: r, n: n };
      if (up ? r <= hi : r >= lo) break;
    }
    if (!pick) { out.reps = Math.max(1, Math.min(hi, rPrime)); out.change = out.reps > reps ? 'reps-up' : out.reps < reps ? 'reps-down' : 'none'; out.reason = at + ', ' + where + ', but there is no lighter step above zero, so keep ' + kg(w) + ' and aim for ' + out.reps + ' reps.'; return out; }
    // going up, one step can overshoot below the range: then stay and do the top of the range
    if (up && pick.reps < lo) {
      if (pick.n === 1) { out.reps = hi; out.change = hi > reps ? 'reps-up' : hi < reps ? 'reps-down' : 'none'; out.reason = at + ', ' + where + ', but ' + kg(w + step) + ' would drop you below ' + lo + ' reps, so keep ' + kg(w) + ' and do ' + hi + ' (the top of your range).' + (plus ? ' With 5+ reps left, try the heavier weight if it feels right.' : ''); return out; }
      pick = { load: w + (pick.n - 1) * step, reps: hi, n: pick.n - 1 };
    }
    var capped = up ? pick.reps > hi : pick.reps < lo;
    out.weight = Math.round(pick.load * 100) / 100;
    out.reps = up ? Math.min(hi, pick.reps) : Math.max(1, Math.min(hi, pick.reps));
    out.change = up ? 'weight-up' : 'weight-down';
    out.steps = pick.n;
    out.reason = at + ', ' + where + ', so ' + (up ? 'go up to ' : 'ease to ') + kg(out.weight) + ' × ' + out.reps + (capped ? ' (limited to a 15% change)' : '') + '.' + (plus && up ? ' With 5+ reps left this is a minimum; choose a weight that feels right.' : '');
    return out;
  }

  /* ---------- Treadmill energy (ACSM metabolic equations) ----------
     Walking: VO2 = 3.5 + 0.1·S + 1.8·S·G     Running: VO2 = 3.5 + 0.2·S + 0.9·S·G
     S = speed in m/min, G = incline as a fraction, VO2 in ml/kg/min. ~5 kcal per litre of O2.
     Gross includes resting energy (3.5 ml/kg/min = 1 MET); net is the extra burned by the exercise.
     Walking equation is meant for ~3–6.5 km/h, running for 8 km/h+; in between, the person picks. */
  function treadmill(opts) {
    var kmh = number(opts.kmh), incline = number(opts.incline), minutes = number(opts.minutes), kg = number(opts.kg);
    if (!(kmh >= 1 && kmh <= 25)) return { error: 'Speed should be between 1 and 25 km/h.' };
    if (!(incline >= 0 && incline <= 15)) return { error: 'Incline should be between 0 and 15%.' };
    if (!(minutes >= 1 && minutes <= 300)) return { error: 'Time should be between 1 and 300 minutes.' };
    if (!(kg >= 30 && kg <= 300)) return { error: 'Add your bodyweight to estimate calories.' };
    var mode = opts.mode === 'walk' || opts.mode === 'run' ? opts.mode : (kmh < 6.5 ? 'walk' : kmh >= 8 ? 'run' : 'walk');
    var S = kmh * 1000 / 60, G = incline / 100;
    var vo2 = mode === 'walk' ? 3.5 + 0.1 * S + 1.8 * S * G : 3.5 + 0.2 * S + 0.9 * S * G;
    var perMin = vo2 * kg / 1000 * 5, netPerMin = (vo2 - 3.5) * kg / 1000 * 5;
    return {
      mode: mode, auto: !(opts.mode === 'walk' || opts.mode === 'run'), inBetween: kmh >= 6.5 && kmh < 8,
      vo2: Math.round(vo2 * 10) / 10, mets: Math.round(vo2 / 3.5 * 10) / 10,
      kcal: Math.round(perMin * minutes), netKcal: Math.round(netPerMin * minutes), kcalPerMin: Math.round(perMin * 10) / 10,
      km: Math.round(kmh * minutes / 60 * 100) / 100
    };
  }

  /* ---------- Food: ingredient reference + AI meal parsing helpers ----------
     Typical composition per 100 g as eaten in that state (raw or cooked), rounded, in the style of USDA
     FoodData Central and India's IFCT tables. Used to recompute AI estimates from their ingredient breakdown,
     so homemade dishes are estimated from what is in them instead of one fixed value per dish name. */
  var INGREDIENTS = [
    // [name, kcal, protein, carbs, fat, fibre, aliases...]
    ['rice, cooked', 130, 2.7, 28.2, 0.3, 0.4, 'rice', 'cooked rice', 'white rice', 'annam', 'sadam', 'chawal', 'steamed rice'],
    ['brown rice, cooked', 123, 2.7, 25.6, 1.0, 1.6],
    ['rice, raw', 360, 6.6, 79, 0.6, 1.0, 'raw rice', 'uncooked rice'],
    ['whole wheat flour (atta)', 340, 13.2, 72, 2.5, 10.7, 'atta', 'wheat flour', 'chapati flour'],
    ['refined flour (maida)', 364, 10.3, 76.3, 1.0, 2.7, 'maida', 'all purpose flour'],
    ['semolina (rava)', 360, 12.7, 72.8, 1.1, 3.9, 'rava', 'sooji', 'suji'],
    ['flattened rice (poha), dry', 350, 6.6, 77, 1.2, 2.0, 'poha', 'atukulu', 'aval'],
    ['oats, dry', 389, 16.9, 66.3, 6.9, 10.6, 'oats'],
    ['gram flour (besan)', 387, 22.4, 57.8, 6.7, 10.8, 'besan', 'senaga pindi'],
    ['ragi flour', 328, 7.3, 72, 1.3, 11.5, 'finger millet', 'ragi'],
    ['toor dal, cooked', 121, 6.8, 23.3, 0.4, 6.7, 'toor dal', 'arhar dal', 'kandi pappu', 'pigeon peas cooked', 'tuvar dal'],
    ['moong dal, cooked', 105, 7.0, 19.2, 0.4, 7.6, 'moong dal', 'pesara pappu', 'green gram cooked', 'mung dal'],
    ['masoor dal, cooked', 116, 9.0, 20.1, 0.4, 7.9, 'masoor dal', 'red lentils cooked', 'lentils, cooked'],
    ['chana dal, cooked', 135, 7.9, 22.5, 1.5, 7.0, 'chana dal', 'senaga pappu', 'bengal gram dal cooked'],
    ['urad dal, cooked', 105, 7.6, 18.3, 0.6, 6.4, 'urad dal', 'minapa pappu', 'black gram cooked'],
    ['toor dal, raw', 343, 22.3, 62.8, 1.5, 15.0, 'kandi pappu raw'],
    ['chickpeas, cooked', 164, 8.9, 27.4, 2.6, 7.6, 'chole', 'kabuli chana cooked', 'chickpeas'],
    ['kidney beans, cooked', 127, 8.7, 22.8, 0.5, 6.4, 'rajma', 'rajma cooked'],
    ['ghee', 900, 0, 0, 100, 0, 'neyyi', 'clarified butter'],
    ['vegetable oil', 884, 0, 0, 100, 0, 'oil', 'sunflower oil', 'groundnut oil', 'peanut oil', 'coconut oil', 'mustard oil', 'sesame oil', 'gingelly oil', 'nune'],
    ['butter', 717, 0.9, 0.1, 81, 0],
    ['paneer', 265, 18.3, 1.2, 20.8, 0, 'cottage cheese (paneer)'],
    ['milk, whole', 61, 3.2, 4.8, 3.3, 0, 'milk', 'paalu'],
    ['milk, toned', 50, 3.3, 4.8, 1.8, 0, 'toned milk'],
    ['curd (yogurt), whole milk', 61, 3.5, 4.7, 3.3, 0, 'curd', 'dahi', 'perugu', 'thayir', 'yogurt'],
    ['egg, whole', 143, 12.6, 0.7, 9.5, 0, 'egg', 'eggs', 'whole egg', 'guddu', 'muttai'],
    ['egg white', 52, 10.9, 0.7, 0.2, 0, 'egg whites'],
    ['chicken breast, raw', 120, 22.5, 0, 2.6, 0, 'chicken breast'],
    ['chicken, cooked (skinless)', 165, 31, 0, 3.6, 0, 'cooked chicken', 'chicken'],
    ['mutton (goat), raw', 109, 20.6, 0, 2.3, 0, 'mutton', 'goat meat'],
    ['fish, raw', 97, 17, 0, 3.0, 0, 'fish', 'chepa', 'meen'],
    ['prawns, raw', 85, 20, 0.2, 0.5, 0, 'prawns', 'shrimp', 'royyalu'],
    ['brinjal', 25, 1.0, 5.9, 0.2, 3.0, 'eggplant', 'vankaya', 'kathirikai', 'badanekai', 'baingan', 'aubergine'],
    ['onion', 40, 1.1, 9.3, 0.1, 1.7, 'ullipaya', 'vengayam', 'pyaz'],
    ['tomato', 18, 0.9, 3.9, 0.2, 1.2, 'tamata', 'thakkali'],
    ['potato', 77, 2.0, 17.5, 0.1, 2.2, 'aloo', 'bangaladumpa', 'urulai'],
    ['spinach', 23, 2.9, 3.6, 0.4, 2.2, 'palak', 'palakura', 'keerai'],
    ['okra', 33, 1.9, 7.5, 0.2, 3.2, 'bhindi', 'bendakaya', 'vendakkai', 'ladies finger'],
    ['cabbage', 25, 1.3, 5.8, 0.1, 2.5, 'kosu', 'muttaikose'],
    ['cauliflower', 25, 1.9, 5.0, 0.3, 2.0, 'gobi'],
    ['carrot', 41, 0.9, 9.6, 0.2, 2.8],
    ['green beans', 31, 1.8, 7.0, 0.2, 2.7, 'beans', 'french beans'],
    ['bottle gourd', 14, 0.6, 3.4, 0, 0.5, 'sorakaya', 'lauki', 'suraikai'],
    ['ridge gourd', 20, 1.2, 4.4, 0.2, 1.1, 'beerakaya', 'peerkangai'],
    ['drumstick', 37, 2.1, 8.5, 0.2, 3.2, 'mulakkada', 'murungakkai'],
    ['peas, green', 81, 5.4, 14.5, 0.4, 5.1, 'green peas', 'matar'],
    ['coconut, fresh grated', 354, 3.3, 15.2, 33.5, 9.0, 'coconut', 'kobbari', 'thengai'],
    ['peanuts', 567, 25.8, 16.1, 49.2, 8.5, 'groundnuts', 'palli', 'verusenaga', 'kadalai'],
    ['sesame seeds', 573, 17.7, 23.4, 49.7, 11.8, 'til', 'nuvvulu', 'ellu'],
    ['cashews', 553, 18.2, 30.2, 43.9, 3.3, 'kaju', 'jeedipappu'],
    ['tamarind', 239, 2.8, 62.5, 0.6, 5.1, 'chintapandu', 'imli', 'puli'],
    ['sugar', 387, 0, 100, 0, 0],
    ['soya chunks, dry', 345, 52, 33, 0.5, 13, 'soya chunks', 'soy chunks', 'nutrela', 'meal maker', 'soya nuggets'],
    ['urad dal, raw', 341, 25, 59, 1.6, 18, 'black gram dal raw', 'minapappu raw'],
    ['moong dal, raw', 347, 24, 59.7, 1.2, 16, 'green gram dal raw', 'pesara pappu raw', 'moong raw'],
    ['mixed vegetables', 45, 2.2, 8.5, 0.3, 3, 'mixed veg', 'vegetables', 'veg', 'beans carrot peas'],
    ['buttermilk', 40, 3.3, 4.8, 0.9, 0, 'majjiga', 'chaas', 'mor', 'chaach'],
    ['sorrel leaves (gongura)', 56, 1.7, 10, 1.1, 3, 'gongura', 'roselle leaves', 'pulicha keerai'],

    ['jaggery', 383, 0.4, 98, 0.1, 0, 'bellam', 'gur', 'vellam'],
    ['banana', 89, 1.1, 22.8, 0.3, 2.6, 'arati pandu'],
    ['bread, white', 265, 9.0, 49, 3.2, 2.7, 'white bread', 'bread'],
    ['spices and salt', 0, 0, 0, 0, 0, 'salt', 'spices', 'masala', 'chilli', 'turmeric', 'mustard seeds', 'cumin', 'curry leaves', 'garlic', 'ginger', 'green chilli', 'coriander']
  ];
  function normFood(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  var ING_INDEX = (function () {
    var m = {};
    INGREDIENTS.forEach(function (r) { var row = { name: r[0], kcal: r[1], p: r[2], c: r[3], f: r[4], fib: r[5] }; [r[0]].concat(r.slice(6)).forEach(function (a) { m[normFood(a)] = row; }); });
    return m;
  })();
  function findIngredient(name) {
    var n = normFood(name); if (!n) return null;
    if (ING_INDEX[n]) return ING_INDEX[n];
    var bare = n.replace(/ (raw|cooked|boiled|fresh|chopped|grated|whole)$/, '').trim();
    if (!ING_INDEX[bare] && /^(whole|fresh|boiled|cooked) /.test(n)) bare = n.replace(/^(whole|fresh|boiled|cooked) /, '');
    return ING_INDEX[bare] || null;
  }
  function ingredientNames() { return INGREDIENTS.filter(function (r) { return r[0] !== 'spices and salt'; }).map(function (r) { return r[0]; }); }
  function clampNum(v, lo, hi) { v = Number(v); return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null; }
  function r1(v) { return Math.round(v * 10) / 10; }
  // Recompute one AI item from its ingredients where the reference table covers enough of the weight.
  function itemFromIngredients(it) {
    var ings = Array.isArray(it.ingredients) ? it.ingredients : [], total = 0, known = 0, acc = { kcal: 0, p: 0, c: 0, f: 0, fib: 0 }, gaps = false;
    ings.forEach(function (g) {
      var grams = clampNum(g.grams, 0, 5000) || 0; total += grams;
      var ref = findIngredient(g.name);
      if (ref) { known += grams; acc.kcal += ref.kcal * grams / 100; acc.p += ref.p * grams / 100; acc.c += ref.c * grams / 100; acc.f += ref.f * grams / 100; acc.fib += ref.fib * grams / 100; g.ref = ref.name; }
      else if (isFinite(Number(g.kcal))) { acc.kcal += Number(g.kcal) || 0; acc.p += Number(g.protein) || 0; acc.c += Number(g.carbs) || 0; acc.f += Number(g.fat) || 0; acc.fib += Number(g.fibre) || 0; }
      else gaps = true;
    });
    if (!total || gaps || known / total < 0.7) return null;
    return { kcal: Math.round(acc.kcal), p: r1(acc.p), c: r1(acc.c), f: r1(acc.f), fib: r1(acc.fib), coverage: known / total };
  }
  // Validate and normalise the AI's JSON into items the app can show and save.
  function normalizeMealParse(raw) {
    var out = { items: [], questions: [] };
    var items = raw && Array.isArray(raw.items) ? raw.items.slice(0, 15) : [];
    items.forEach(function (it) {
      if (!it || typeof it !== 'object') return;
      var name = String(it.name || it.input || '').trim().slice(0, 80); if (!name) return;
      var unknown = it.unknown === true;
      var item = {
        name: name, input: String(it.input || '').slice(0, 120), portion: String(it.portion || '').slice(0, 80),
        grams: clampNum(it.grams, 0, 5000) || 0, unknown: unknown,
        confidence: ['high', 'medium', 'low'].indexOf(it.confidence) >= 0 ? it.confidence : 'medium',
        assumptions: (Array.isArray(it.assumptions) ? it.assumptions : []).map(function (a) { return String(a).slice(0, 140); }).slice(0, 4),
        ingredients: (Array.isArray(it.ingredients) ? it.ingredients : []).slice(0, 12).map(function (g) { return { name: String(g && g.name || '').slice(0, 60), grams: clampNum(g && g.grams, 0, 5000) || 0, kcal: g && g.kcal, protein: g && g.protein, carbs: g && g.carbs, fat: g && g.fat, fibre: g && g.fibre }; }).filter(function (g) { return g.name; })
      };
      var ai = { kcal: Math.round(clampNum(it.kcal, 0, 6000) || 0), p: r1(clampNum(it.protein, 0, 400) || 0), c: r1(clampNum(it.carbs, 0, 800) || 0), f: r1(clampNum(it.fat, 0, 400) || 0), fib: it.fibre == null ? null : r1(clampNum(it.fibre, 0, 150) || 0) };
      var calc = unknown ? null : itemFromIngredients(item);
      if (calc) { item.kcal = calc.kcal; item.p = calc.p; item.c = calc.c; item.f = calc.f; item.fib = calc.fib; item.basis = 'ingredients'; item.coverage = Math.round(calc.coverage * 100); item.ai = ai; }
      else { item.kcal = ai.kcal; item.p = ai.p; item.c = ai.c; item.f = ai.f; item.fib = ai.fib; item.basis = unknown ? 'unknown' : 'ai'; }
      // Protein/carbs/fat that disagree a lot with the calorie figure get flagged for a check.
      var fromMacros = item.p * 4 + item.c * 4 + item.f * 9;
      item.mismatch = item.kcal > 40 && Math.abs(fromMacros - item.kcal) / item.kcal > 0.25;
      item.base = { grams: item.grams, kcal: item.kcal, p: item.p, c: item.c, f: item.f, fib: item.fib };
      out.items.push(item);
    });
    out.questions = (raw && Array.isArray(raw.questions) ? raw.questions : []).slice(0, 4).map(function (q) {
      return { item: String(q && q.item || '').slice(0, 80), question: String(q && q.question || '').slice(0, 200), options: (Array.isArray(q && q.options) ? q.options : []).map(function (o) { return String(o).slice(0, 60); }).slice(0, 5) };
    }).filter(function (q) { return q.question; });
    return out;
  }
  function scaleMealItem(item, grams) {
    var b = item.base, g = clampNum(grams, 0, 5000);
    if (!b || !(b.grams > 0) || g == null) return item;
    var k = g / b.grams;
    item.grams = g; item.kcal = Math.round(b.kcal * k); item.p = r1(b.p * k); item.c = r1(b.c * k); item.f = r1(b.f * k); item.fib = b.fib == null ? null : r1(b.fib * k);
    return item;
  }
  function mealPrompt(text, answers) {
    var qa = Object.keys(answers || {}).filter(function (k) { return String(answers[k]).trim(); }).map(function (k) { return '- ' + k + ' → ' + String(answers[k]).trim().slice(0, 200); }).join('\n');
    return 'You estimate nutrition for an Indian fitness app. Parse the food log below into separate food items.\n' +
      'Return ONLY JSON, no prose:\n' +
      '{"items":[{"input":"text it came from","name":"clear dish name","portion":"portion as understood, e.g. 1 bowl (~200 g)","grams":200,' +
      '"ingredients":[{"name":"toor dal, cooked","grams":170},{"name":"ghee","grams":5}],"kcal":0,"protein":0,"carbs":0,"fat":0,"fibre":0,' +
      '"confidence":"high|medium|low","assumptions":["short notes, e.g. 1 tsp ghee tempering"],"unknown":false}],' +
      '"questions":[{"item":"dish name","question":"what you need to know","options":["choice 1","choice 2"]}]}\n' +
      'Rules:\n' +
      '- Understand Indian dishes and regional names, spellings and transliterations (Telugu, Tamil, Kannada, Malayalam, Hindi, etc.): e.g. pappu = dal, kura/koora = curry, perugu/thayir = curd, annam/sadam = rice, pulusu, rasam, sambar, poriyal, kootu, pachadi, chapati/roti/phulka, dosa, idli, upma, pesarattu. Homemade food is the default.\n' +
      '- grams = total edible weight as eaten. Typical home measures: 1 bowl/katori dal or curry ≈ 150–200 g; 1 cup cooked rice ≈ 150–180 g; 1 chapati ≈ 35–40 g; 1 dosa ≈ 80–100 g; 1 idli ≈ 40 g; 1 serving curry ≈ 150 g; 1 egg ≈ 50 g. Use stated grams exactly.\n' +
      '- Break each dish into ingredients with grams in the state they are eaten (cooked dal, cooked rice, raw vegetables in the curry, flour for breads). Always list cooking fat (oil/ghee) separately in grams for a typical home recipe of that region, and say so in assumptions.\n' +
      '- Ingredient names: use these exact names when one fits: ' + ingredientNames().join('; ') + '. Otherwise use a plain name AND add its own "kcal","protein","carbs","fat" for that weight.\n' +
      '- kcal/protein/carbs/fat/fibre are totals for the whole item. fibre may be null if unknown.\n' +
      '- Never invent an exact figure for an ambiguous dish. If the recipe, oil or portion could change calories by more than about 30%, still give a typical home-recipe estimate with your stated assumption, set confidence "low", and add a question that would settle it (oil/ghee amount, portion, main ingredient).\n' +
      '- Prefer ingredient names and grams over your own kcal totals: the app calculates calories from its ingredient table, so a wrong total of yours is not trusted.\n' +
      '- If you do not recognise a dish, do NOT guess: set "unknown":true, kcal/protein/carbs/fat 0, no ingredients, and ask what it is made of and how much.\n' +
      '- Ignore anything that is not food or drink.\n' +
      (qa ? 'The user already answered:\n' + qa + '\n' : '') +
      'Food log: """' + String(text).replace(/"""/g, '"') + '"""';
  }

  /* ---------- Importing history captured from VXS (adds records, never replaces) ----------
     The file holds food items, step days and workout top sets read from the VXS app's own screens. Every record carries a
     stable `vxs` key, so importing the same file twice adds nothing the second time. */
  function vxsChecksum(payload) { var str = JSON.stringify(payload), h = 0x811c9dc5; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return ('00000000' + h.toString(16)).slice(-8); }
  function validateVxsImport(data) {
    if (!data || data.liftlyVxsImport !== 1 || !data.payload || typeof data.payload !== 'object') return { ok: false, error: 'That is not a VXS history file.' };
    var p = data.payload;
    if (!Array.isArray(p.meals) || !Array.isArray(p.steps) || !Array.isArray(p.sessions)) return { ok: false, error: 'The VXS history file is incomplete.' };
    if (data.checksum !== vxsChecksum(p)) return { ok: false, error: 'The VXS history file is damaged (its checksum does not match), so nothing was imported.' };
    var c = data.counts || {};
    if (c.meals !== p.meals.length || c.steps !== p.steps.length || c.sessions !== p.sessions.length) return { ok: false, error: 'The VXS history file is incomplete (its counts do not match), so nothing was imported.' };
    var bad = p.meals.concat(p.steps, p.sessions).find(function (r) { return !r || !r.vxs || !dateKey(r.date); });
    if (bad) return { ok: false, error: 'The VXS history file has a record without a date, so nothing was imported.' };
    return { ok: true, counts: c };
  }
  function mergeVxsImport(state, data) {
    var p = data.payload, out = { meals: (state.meals || []).slice(), activities: (state.activities || []).slice(), history: (state.history || []).slice() }, added = { meals: 0, steps: 0, sessions: 0 }, skipped = { meals: 0, steps: 0, sessions: 0 };
    var have = {}; out.meals.concat(out.activities, out.history).forEach(function (r) { if (r && r.vxs) have[r.vxs] = true; });
    // A day that already has steps in Liftly keeps Liftly's number.
    var stepDays = {}; out.activities.forEach(function (a) { if (a && a.kind === 'steps' && !a.vxs) stepDays[dateKey(a.date)] = true; });
    p.meals.forEach(function (m) {
      if (have[m.vxs]) { skipped.meals++; return; }
      out.meals.push({ name: String(m.name).slice(0, 80), amount: 1, unit: 'serving', kcal: Math.round(number(m.kcal)), p: r1(number(m.p)), c: r1(number(m.c)), f: r1(number(m.f)), date: dateKey(m.date), slot: mealSlotFor(Number(String(m.time || '12').slice(0, 2))), source: 'vxs', vxs: m.vxs, at: data.capturedAt,
        est: { basis: 'vxs', portion: m.portion || '', input: 'Imported from VXS (' + (m.time || '') + ')', assumptions: ['Values as VXS showed them; VXS did not show its ingredient breakdown.'] } });
      have[m.vxs] = true; added.meals++;
    });
    p.steps.forEach(function (st) {
      if (have[st.vxs] || stepDays[dateKey(st.date)]) { skipped.steps++; return; }
      out.activities.push({ kind: 'steps', value: Math.round(number(st.value)), date: dateKey(st.date), vxs: st.vxs, note: 'from VXS' }); have[st.vxs] = true; added.steps++;
    });
    p.sessions.forEach(function (ss) {
      if (have[ss.vxs]) { skipped.sessions++; return; }
      var sets = 0, volume = 0;
      var ex = ss.exercises.map(function (e) { sets++; volume += number(e.kg) * number(e.reps); return { name: e.name, sets: [{ weight: String(e.kg), reps: String(e.reps), rpe: e.rpe != null ? String(e.rpe) : '', type: 'Normal', done: true }], topSetOnly: true }; });
      out.history.push({ name: ss.name || 'Workout (from VXS)', workoutId: 'vxs', date: dateKey(ss.date) + 'T12:00:00.000Z', duration: 0, sets: sets, volume: Math.round(volume), exercises: ex, source: 'vxs', topSetOnly: true, vxs: ss.vxs });
      have[ss.vxs] = true; added.sessions++;
    });
    out.history.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    return { meals: out.meals, activities: out.activities, history: out.history, added: added, skipped: skipped };
  }
  function mealSlotFor(hour) { return hour < 11 ? 'breakfast' : hour < 16 ? 'lunch' : hour < 19 ? 'snacks' : 'dinner'; }

  /* ---------- The moment after a workout: one set, inside its workout, inside its week, inside a year ----------
     Only counts what is saved. history: every finished workout, h among them. prs: strengthRecords(history).prs.
     hero: a new record if there is one (the strongest), else the heaviest working set, else the most reps, else the last set.
     weeks: 52 of them, Monday to Sunday. They end with this week, or start with the first workout when that is less than a
     year ago, so a new log fills up from the beginning instead of looking empty. */
  function finishStory(history, h, todayKey, prs) {
    var monday = function (k) { return addDays(k, -((new Date(k + 'T12:00:00').getDay() + 6) % 7)); };
    var t = todayKey, all = (history || []).map(function (x) { return { h: x, k: dateKey(x.date) }; }).filter(function (x) { return x.k && x.k <= t; });
    var hero = null, rows = [], last = null;
    (h.exercises || []).forEach(function (e) {
      var row = { name: e.name, n: 0, top: 0, reps: 0 };
      (e.sets || []).forEach(function (s, i) {
        if (!s || !s.done) return;
        var w = number(s.weight), r = number(s.reps), warm = /warm.?up/i.test(String(s.type || '')), at = { row: rows.length, at: row.n, name: e.name, weight: w, reps: r };
        row.n++; last = at; if (warm) return;
        row.top = Math.max(row.top, w); row.reps = Math.max(row.reps, r);
        var pr = (prs || []).find(function (p) { return p.date === h.date && p.exercise === e.name && p.setIndex === i; });
        at.kind = pr ? 'record' : w > 0 ? 'heaviest' : 'reps'; at.score = pr ? [3, pr.e1rm, w] : w > 0 ? [2, w, r] : [1, r, 0];
        if (!(r > 0)) return;
        for (var j = 0; j < 3; j++) { var d = at.score[j] - (hero ? hero.score[j] : -1); if (d > 0) { hero = at; break; } if (d < 0) break; }
      });
      if (row.n) rows.push(row);
    });
    if (!hero && last) { hero = last; hero.kind = 'sets'; }
    // the same workout before this one; imported workouts hold only their top sets, so their weight cannot be compared
    var same = all.filter(function (x) { var p = x.h; return p !== h && !p.topSetOnly && String(p.date) < String(h.date) && (p.workoutId && h.workoutId ? p.workoutId === h.workoutId : p.name === h.name); }).sort(function (a, b) { return String(b.h.date).localeCompare(String(a.h.date)); })[0];
    var mon = monday(t), first = all.reduce(function (a, x) { return !a || x.k < a ? x.k : a; }, ''), back = addDays(mon, -51 * 7), start = first && monday(first) > back ? monday(first) : back;
    var weeks = [], days = [0, 0, 0, 0, 0, 0, 0], total = 0, weekVolume = 0, index = {};
    for (var i = 0; i < 52; i++) { weeks.push(0); index[addDays(start, i * 7)] = i; }
    all.forEach(function (x) {
      var i = index[monday(x.k)]; if (i == null) return; weeks[i]++; total++;
      if (monday(x.k) === mon) { days[(new Date(x.k + 'T12:00:00').getDay() + 6) % 7]++; weekVolume += number(x.h.volume); }
    });
    return { hero: hero, rows: rows, sets: number(h.sets), volume: Math.round(number(h.volume)), more: same && number(same.h.volume) > 0 ? Math.round(number(h.volume) - number(same.h.volume)) : null,
      days: days, today: (new Date(t + 'T12:00:00').getDay() + 6) % 7, weekCount: days.reduce(function (a, b) { return a + b; }, 0), weekVolume: Math.round(weekVolume),
      weeks: weeks, now: index[mon], total: total, max: Math.max.apply(null, weeks), first: all.length === 1, full: start === back };
  }

  /* ---------- What can stand in for an exercise ----------
     Each line is one movement, the usual exercises first. Someone stands at your machine: the best stand-in trains the same
     muscle the same way, needs something else than the taken one, and is one you have done before. */
  var MOVES = [
    'Barbell Bench Press; Flat Dumbbell Press; Machine Chest Press; Smith Machine Bench Press; Push-up; Cable Chest Press; Hammer Strength Chest Press; Plate-Loaded Chest Press; Dumbbell Floor Press; Chest Dip; Paused Bench Press; Wide-Grip Bench Press; Floor Press; Wide Push-up',
    'Incline Barbell Bench Press; Incline Dumbbell Press; Smith Machine Incline Press; Machine Chest Press; Landmine Press; Decline Push-up; Low-to-High Cable Fly',
    'Decline Barbell Bench Press; Decline Dumbbell Press; Chest Dip; Weighted Dip; Assisted Dip; Machine Chest Press; Ring Dip; Push-up',
    'Standing Cable Fly; Pec Deck Fly; Dumbbell Fly; Incline Dumbbell Fly; Low-to-High Cable Fly; High-to-Low Cable Fly; Wide Push-up',
    'Standing Barbell Overhead Press; Seated Dumbbell Shoulder Press; Machine Shoulder Press; Smith Machine Shoulder Press; Arnold Press; Dumbbell Shoulder Press; Seated Barbell Overhead Press; Landmine Press; Pike Push-up; Push Press; Z Press',
    'Dumbbell Lateral Raise; Cable Lateral Raise; Machine Lateral Raise; Lean-Away Cable Lateral Raise; Upright Row; Partial Lateral Raise; Scaption Raise',
    'Dumbbell Front Raise; Cable Front Raise; Barbell Front Raise; Scaption Raise; Landmine Press; Arnold Press',
    'Face Pull; Reverse Pec Deck; Dumbbell Rear-Delt Fly; Cable Rear-Delt Fly; Chest-Supported Rear-Delt Raise; Band Pull-Apart; Prone T Raise',
    'Lat Pulldown; Pull-up; Assisted Pull-up; Single-Arm Lat Pulldown; Neutral-Grip Lat Pulldown; Close-Grip Lat Pulldown; Chin-up; Wide-Grip Lat Pulldown; Underhand Lat Pulldown; Straight-Arm Pulldown; Weighted Pull-up; Weighted Chin-up; Neutral-Grip Pull-up; Inverted Row',
    'Straight-Arm Pulldown; Cable Pullover; Dumbbell Pullover; Barbell Pullover; Lat Pulldown',
    'Seated Cable Row; Chest-Supported Dumbbell Row; One-Arm Dumbbell Row; Machine Row; Barbell Row; Chest-Supported Machine Row; Single-Arm Cable Row; T-Bar Row; Chest-Supported T-Bar Row; Wide-Grip Cable Row; Close-Grip Cable Row; Dumbbell Row; Smith Machine Row; Inverted Row',
    'Barbell Row; T-Bar Row; Dumbbell Row; One-Arm Dumbbell Row; Pendlay Row; Seated Cable Row; Landmine Row; Smith Machine Row; Machine Row; Chest-Supported Dumbbell Row; Yates Row; Meadows Row; Seal Row; Inverted Row',
    'Barbell Shrug; Dumbbell Shrug; Behind-the-Back Shrug; Farmer Carry',
    'Conventional Deadlift; Trap Bar Deadlift; Sumo Deadlift; Romanian Deadlift; Rack Pull; Dumbbell Romanian Deadlift; Block Pull; Deficit Deadlift; Paused Deadlift; Snatch-Grip Deadlift',
    'Romanian Deadlift; Dumbbell Romanian Deadlift; Stiff-Leg Deadlift; Single-Leg Romanian Deadlift; 45-Degree Back Extension; Good Morning; Cable Pull-Through; Back Extension',
    'Back Extension; 45-Degree Back Extension; Reverse Hyperextension; Good Morning; Cable Pull-Through',
    'Lying Leg Curl; Seated Leg Curl; Standing Leg Curl; Cable Leg Curl; Single-Leg Curl; Stability-Ball Leg Curl; Slider Leg Curl; Nordic Hamstring Curl; Glute-Ham Raise',
    'Barbell Back Squat; Front Squat; Hack Squat; Smith Machine Squat; Leg Press; Goblet Squat; Safety-Bar Squat; Pendulum Squat; Belt Squat; Dumbbell Squat; High-Bar Back Squat; Low-Bar Back Squat; Box Squat; Bodyweight Squat',
    'Leg Press; Hack Squat; 45-Degree Leg Press; Horizontal Leg Press; Smith Machine Squat; Goblet Squat; Barbell Back Squat; Single-Leg Press; Pendulum Squat; Belt Squat; Dumbbell Squat; Bodyweight Squat',
    'Bulgarian Split Squat; Dumbbell Split Squat; Walking Lunge; Reverse Lunge; Step-up; Dumbbell Lunge; Barbell Lunge; Single-Leg Press; Barbell Split Squat; Forward Lunge; Bodyweight Reverse Lunge',
    'Leg Extension; Single-Leg Extension; Cyclist Squat; Sissy Squat; Spanish Squat; Goblet Squat; Wall Sit',
    'Barbell Hip Thrust; Machine Hip Thrust; Smith Machine Hip Thrust; Dumbbell Hip Thrust; Barbell Glute Bridge; Cable Pull-Through; Weighted Glute Bridge; Single-Leg Glute Bridge',
    'Cable Glute Kickback; Machine Glute Kickback; Quadruped Hip Extension; 45-Degree Hip Extension; Single-Leg Glute Bridge',
    'Hip Abduction Machine; Cable Hip Abduction; Banded Lateral Walk; Monster Walk; Clamshell',
    'Hip Adduction Machine; Cable Hip Adduction; Copenhagen Side Plank; Lateral Lunge',
    'Standing Calf Raise; Smith Machine Calf Raise; Leg Press Calf Raise; Single-Leg Calf Raise; Donkey Calf Raise; Seated Calf Raise',
    'Seated Calf Raise; Leg Press Calf Raise; Standing Calf Raise; Smith Machine Calf Raise; Single-Leg Calf Raise',
    'Dumbbell Curl; EZ-Bar Curl; Cable Curl; Machine Biceps Curl; Barbell Curl; Alternating Dumbbell Curl; Incline Dumbbell Curl; Single-Arm Cable Curl; Concentration Curl; Hammer Curl',
    'Preacher Curl; EZ-Bar Preacher Curl; Dumbbell Preacher Curl; Machine Biceps Curl; Spider Curl; Concentration Curl; Cable Curl',
    'Incline Dumbbell Curl; Bayesian Cable Curl; Dumbbell Curl; Single-Arm Cable Curl; Spider Curl; Drag Curl',
    'Hammer Curl; Cross-Body Hammer Curl; Reverse Curl; Cable Curl; Dumbbell Curl; Zottman Curl',
    'Triceps Pushdown; Rope Triceps Pushdown; Straight-Bar Pushdown; Single-Arm Cable Pushdown; EZ-Bar Skull Crusher; Dumbbell Triceps Kickback; Reverse-Grip Pushdown; Bench Dip; Diamond Push-up; Close-Grip Bench Press',
    'Overhead Cable Triceps Extension; Dumbbell Overhead Triceps Extension; Rope Overhead Extension; EZ-Bar Skull Crusher; Lying Dumbbell Triceps Extension; French Press; Triceps Pushdown; Bench Dip',
    'EZ-Bar Skull Crusher; Lying Dumbbell Triceps Extension; Incline Skull Crusher; Overhead Cable Triceps Extension; Rolling Triceps Extension; Triceps Pushdown',
    'Close-Grip Bench Press; Parallel-Bar Dip; Close-Grip Push-up; JM Press; Triceps Pushdown; Diamond Push-up',
    'Cable Crunch; Machine Crunch; Kneeling Cable Crunch; Weighted Sit-up; Decline Sit-up; Crunch; Sit-up; V-up',
    'Hanging Knee Raise; Hanging Leg Raise; Captain’s Chair Knee Raise; Reverse Crunch; Toes-to-Bar; Dead Bug',
    'Plank; Weighted Plank; RKC Plank; Ab Wheel Rollout; Hollow-Body Hold; Dead Bug; Side Plank; Pallof Press',
    'Cable Woodchop; High-to-Low Woodchop; Low-to-High Woodchop; Pallof Press; Russian Twist; Medicine-Ball Russian Twist'
  ].map(function (l) { return l.split('; '); });
  // What you need for it, as a word; nothing when the name does not say.
  function gear(name) {
    var t = loadClass(name).type, n = String(name || '');
    return { barbell: 'Barbell', ezbar: 'EZ bar', trapbar: 'Trap bar', smith: 'Smith machine', dumbbell: 'Dumbbells', kettlebell: 'Kettlebell', bodyweight: 'Body weight' }[t] ||
      (/goblet|^arnold|hammer curl|zottman|concentration|rear-delt raise|^tate/i.test(n) ? 'Dumbbells' : /^(conventional|sumo|romanian|stiff-leg|paused|deficit|snatch-grip) deadlift$|(front|back|box|pin|zercher|safety-bar) squat|good morning|(bench|spoto|floor|board|pin|guillotine|jm|push|bradford|french|z) press$|^(pendlay|yates) row|^(rack|block) pull|^drag curl/i.test(n) ? 'Barbell' : /\bbands?\b|banded/i.test(n) ? 'Band' : t === 'stack' ? (/face pull/i.test(n) ? 'Cable' : /pulldown/i.test(n) ? 'Pulldown machine' : 'Cable') : /assisted|machine|pec deck|plate-loaded|hammer strength|leg (ext|curl|press)|hack squat|pendulum|hip (ab|ad)duction/i.test(n) ? 'Machine' : '');
  }
  /* library: every name Liftly knows, with its muscle group. o.done: names you have done (lower case), o.skip: names already in the
     workout, o.only: 'Home gym' or 'Bodyweight' leaves out what you do not have, unless you have done it before. */
  function standIns(name, library, o) {
    o = o || {}; var low = function (s) { return String(s).toLowerCase(); }, me = low(name), known = {}, seen = {}, mine = gear(name);
    library.forEach(function (x) { known[low(x.name)] = x; }); (o.skip || []).concat(name).forEach(function (n) { seen[low(n)] = 1; });
    var has = function (n) { return !!(o.done && o.done[low(n)]); };
    var line = MOVES.filter(function (l) { return low(l[0]) === me; })[0] || MOVES.filter(function (l) { return l.some(function (n) { return low(n) === me; }); })[0], self = known[me];
    var group = self ? self.group : o.group, usual = {}; MOVES.forEach(function (l) { l.forEach(function (n) { usual[low(n)] = 1; }); });
    if (!line) line = library.filter(function (x) { return x.group === group && has(x.name); }).map(function (x) { return x.name; }).concat(Object.keys(usual).filter(function (k) { return known[k] && known[k].group === group; }));
    var mayUse = function (n) { var g = gear(n); return has(n) || !o.only || (o.only === 'Bodyweight' ? g === 'Body weight' : o.only === 'Home gym' ? /^(Dumbbells|Body weight|Kettlebell|Band)$/.test(g) : true); };
    return line.filter(function (n) { var k = low(n); if (seen[k] || !known[k] || !mayUse(n)) return false; seen[k] = 1; return true; })
      .map(function (n, i) { var g = gear(n); return { name: known[low(n)].name, gear: g, done: has(n), at: i + (has(n) ? 0 : 3) + (g && g === mine ? 5 : 0) }; }) // done before counts like three places, the taken kind of machine like five
      .sort(function (a, b) { return a.at - b.at; }).slice(0, o.max || 6).map(function (x) { return { name: x.name, gear: x.gear, done: x.done }; });
  }

  window.LiftlyResearch = {
    gear: gear, standIns: standIns, moves: MOVES,
    today: today, localDay: localDay, dateKey: dateKey, dayCount: dayCount, number: number,
    datedWeights: datedWeights, weightTrend: weightTrend, stepFactor: stepFactor,
    confirmedDays: confirmedDays, maintenanceLearning: maintenanceLearning,
    buildValid: buildValid, buildTargets: buildTargets, timeline: timeline,
    setE1rm: setE1rm, exerciseObservations: exerciseObservations, kalmanStrength: kalmanStrength,
    repRange: repRange, blockInfo: blockInfo, estimateFor: estimateFor, repPlan: repPlan, targetReps: targetReps, treadmill: treadmill, normalizeMealParse: normalizeMealParse, scaleMealItem: scaleMealItem, mealPrompt: mealPrompt, vxsChecksum: vxsChecksum, validateVxsImport: validateVxsImport, mergeVxsImport: mergeVxsImport, findIngredient: findIngredient, normFood: normFood, itemFromIngredients: itemFromIngredients, ingredientNames: ingredientNames, mealSlotFor: mealSlotFor, nextSetRecommendation: nextSetRecommendation, equipmentStep: equipmentStep, strengthRecords: strengthRecords, finishStory: finishStory, bodyweightAnalysis: bodyweightAnalysis, dailyWeights: dailyWeights, senSlope: senSlope, liveRecords: liveRecords, topSet: topSet, setVerdict: setVerdict, verdictHints: verdictHints, loadClass: loadClass, platesPerSide: platesPerSide, prQualifies: prQualifies, exerciseKey: exKey
  };
})();
