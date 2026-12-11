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
    var plan = { e1rm: e1rm ? e1rm * f : null, rir: rir, range: range, prev: prev, deload: !!block.deload, lowEnergy: readiness === 'Low energy' };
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

  window.LiftlyResearch = {
    today: today, localDay: localDay, dateKey: dateKey, dayCount: dayCount, number: number,
    datedWeights: datedWeights, weightTrend: weightTrend, stepFactor: stepFactor,
    confirmedDays: confirmedDays, maintenanceLearning: maintenanceLearning,
    buildValid: buildValid, buildTargets: buildTargets, timeline: timeline,
    setE1rm: setE1rm, exerciseObservations: exerciseObservations, kalmanStrength: kalmanStrength,
    repRange: repRange, blockInfo: blockInfo, estimateFor: estimateFor, repPlan: repPlan, targetReps: targetReps, treadmill: treadmill
  };
})();
