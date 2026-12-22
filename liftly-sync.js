/* Liftly sync: how this device's copy and the account's copy are combined. Pure functions only: no DOM, storage or network.
   Every merge is three-way: this device (L), the account (R), and the last version both agreed on (B, the "base").

   Records (food, weigh-ins, activity, workouts, readiness, target log)
     New records carry an `id`; an edited record also carries `updatedAt`. Records saved before ids existed are never
     rewritten: they are recognised by their exact content, and get an id only when you edit them yourself. That id is
     derived from the old content, so two devices editing the same old record arrive at the same id.
     Changed on one side: that side wins. Edited on both: the later edit wins. Deleted on one, edited on the other: kept.
     One workout finished on two devices becomes one entry with every completed set.
   Workout document (routines, sets in progress)
     Merged per routine, per exercise and per set, so ticking a set on one device survives a change on another. */
(function () {
  'use strict';
  function js(x) { return JSON.stringify(x); }
  function eq(a, b) { return js(a) === js(b); }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function parse(s, d) { try { var v = JSON.parse(s); return v == null ? d : v; } catch (_) { return d; } }
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function fnv(str) { var h = 0x811c9dc5; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return ('00000000' + h.toString(16)).slice(-8); }
  function keysOf() { var seen = {}; Array.prototype.forEach.call(arguments, function (o) { Object.keys(o || {}).forEach(function (k) { seen[k] = 1; }); }); return Object.keys(seen); }
  // One value, three-way. pref: which side wins when both changed ('l' this device, 'r' the account).
  function pick(l, r, b, pref) { return eq(l, r) || eq(r, b) ? l : eq(l, b) ? r : pref === 'r' ? r : l; }

  /* ---------- Records ---------- */
  function recId(x) { if (x && x.id) return String(x.id); var s = js(x); return 'l-' + fnv(s) + s.length.toString(36); }
  function isList(k) { return /^(meals|weights|acts|hist|ready|tlog)-/.test(k); }
  // Records with an id, by id (and date: a copy made onto another day is a separate record). A repeat inside one list
  // gets its own key, so nothing is ever folded away. Records without an id are counted by content.
  function index(list) {
    var ids = {}, plain = {}, order = [];
    arr(list).forEach(function (x) {
      if (x && typeof x === 'object' && x.id) {
        var base = 'i:' + x.id + '|' + (x.date || ''), k = base, n = 1; while (has(ids, k)) k = base + '#' + (++n);
        ids[k] = x; order.push(k);
      } else { var j = js(x); if (!has(plain, j)) { plain[j] = 0; order.push('p:' + j); } plain[j]++; }
    });
    return { ids: ids, plain: plain, order: order };
  }
  function later(l, r) { return String(r.updatedAt || '') > String(l.updatedAt || '') ? r : l; }
  function mergeRecords(L, R, B) {
    var l = index(L), r = index(R), b = index(B), out = [], done = {};
    l.order.concat(r.order).forEach(function (k) {
      if (done[k]) return; done[k] = 1;
      if (k.slice(0, 2) === 'p:') {
        var j = k.slice(2), nb = b.plain[j] || 0, dl = (l.plain[j] || 0) - nb, dr = (r.plain[j] || 0) - nb;
        // The same old-style record added on both sides is one record seen twice, not two.
        var n = nb + (dl >= 0 && dr >= 0 ? Math.max(dl, dr) : dl <= 0 && dr <= 0 ? Math.min(dl, dr) : dl + dr);
        for (var i = 0; i < n; i++) out.push(JSON.parse(j));
        return;
      }
      var x = l.ids[k], y = r.ids[k], z = b.ids[k];
      if (x && y) { if (eq(x, y) || eq(x, z)) out.push(y); else if (eq(y, z)) out.push(x); else if (traceable(x) && traceable(y)) out.push(x, y); /* combined by foldDocs */ else out.push(later(x, y)); }
      else if (x ? !eq(x, z) : !eq(y, z)) out.push(x || y); // new, or edited here and deleted there
    });
    return out;
  }
  function mergeList(L, R, B) { return js(mergeRecords(parse(L, []), parse(R, []), parse(B, []))); }

  /* ---------- Objects ---------- */
  function mergeFields(l, r, b, pref, special) {
    l = obj(l); r = obj(r); b = obj(b); var out = {};
    keysOf(r, l).forEach(function (k) {
      var v = special && special[k] ? special[k](l[k], r[k], b[k]) : pick(l[k], r[k], b[k], pref);
      if (v !== undefined) out[k] = v;
    });
    return out;
  }
  function mergeObject(L, R, B, pref) {
    var l = parse(L, null), r = parse(R, null);
    if (!l || !r || Array.isArray(l) || Array.isArray(r) || typeof l !== 'object' || typeof r !== 'object') return pref === 'r' ? R : L;
    return js(mergeFields(l, r, parse(B, {}), pref));
  }

  /* ---------- Workout document ---------- */
  function byId(list) { var m = {}; arr(list).forEach(function (x) { if (x && x.id) m[x.id] = x; }); return m; }
  // The order for merged ids (pref 'r': this device is joining an account, whose own items come first). If one side reordered, its order is used; otherwise the shared order stands. Items only one
  // side has go right after the item they followed there; items added at the same place are put in id order, so both
  // devices work out the same order.
  function mergeOrder(L, R, B, keep, pref) {
    var only = function (a, c) { return a.filter(function (k) { return c.indexOf(k) >= 0; }); }, moved = function (a) { return !eq(only(a, B), only(B, a)); };
    var ml = moved(L), mr = moved(R), lead = (ml === mr ? pref === 'r' : mr) ? R : L, other = lead === R ? L : R;
    var out = lead.filter(function (k) { return keep[k]; });
    other.forEach(function (k, i) {
      if (!keep[k] || out.indexOf(k) >= 0) return;
      var at = pref === 'r' ? out.length : 0; for (var j = i - 1; j >= 0; j--) { var p = out.indexOf(other[j]); if (p >= 0) { at = p + 1; break; } }
      while (at < out.length && other.indexOf(out[at]) < 0 && out[at] < k) at++;
      out.splice(at, 0, k);
    });
    return out;
  }
  // logged(id, side): training was logged under this item since the last sync, so a removal elsewhere must not hide it.
  function mergeById(L, R, B, both, pref, logged) {
    L = arr(L); R = arr(R); B = arr(B);
    if (eq(L, R)) return L;
    var l = byId(L), r = byId(R), b = byId(B), ids = function (m, a) { var s = {}; return a.map(function (x) { return x && x.id; }).filter(function (k) { if (!k || s[k]) return false; return s[k] = 1; }); }, keep = {};
    keysOf(l, r).forEach(function (id) {
      var x = l[id], y = r[id], z = b[id];
      if (x && y) keep[id] = eq(x, y) ? x : both(x, y, z); // even if one side is unchanged: training logged under it may matter
      else if ((x ? !eq(x, z) : !eq(y, z)) || (logged && logged(id, x ? 'l' : 'r'))) keep[id] = x || y;
    });
    return mergeOrder(ids(l, L), ids(r, R), ids(b, B), keep, pref).map(function (k) { return keep[k]; });
  }

  function ticked(rows) { return arr(rows).filter(function (x) { return x && x.done; }).length; }

  /* ---------- Sets ----------
     Every set has an id. The sets a workout starts with are named by slot (p1, p2, …), so two devices that open the same
     workout agree on them; a set you add gets an id of its own. Sets from before ids existed are named by position. */
  function nameSets(rows) {
    var used = {}; arr(rows).forEach(function (x) { if (x && x.id) used[x.id] = 1; });
    arr(rows).forEach(function (x, i) { if (!x || typeof x !== 'object' || x.id) return; var id = 'p' + (i + 1); while (used[id]) id += 'x'; used[id] = 1; x.id = id; });
    return rows;
  }
  // Copies with ids; should an id ever repeat inside one list, the repeat gets its own, so nothing is folded away.
  function named(rows) {
    var seen = {}; return nameSets(arr(rows).filter(function (x) { return x && typeof x === 'object'; }).map(function (x) { return Object.assign({}, x); }))
      .map(function (x) { while (seen[x.id]) x.id += 'x'; seen[x.id] = 1; return x; });
  }
  function pending(x) { return !!(x && x.suggestion && x.suggestion.status === 'pending'); }
  // A set without its open suggestion: that is worked out from another set, not something you entered.
  function core(x) { if (!pending(x)) return x; var c = Object.assign({}, x); delete c.suggestion; return c; }
  function same(a, c) { return eq(core(a), core(c)); }
  // Work on this side that the other side had not seen when it removed the exercise or routine: a completed or added set.
  function progressed(rows, base) { var b = byId(named(base)); return named(rows).some(function (x) { return x.done ? !same(x, b[x.id]) : !b[x.id] && !/^p\d+x*$/.test(x.id); }); }
  // Weight, reps, RIR and the rest of a set always stay together. Changed on both: completed beats not completed, then
  // the later change, then a fixed comparison, so the answer is the same on every device.
  function mergeSet(x, y, z) {
    if (same(x, y)) return core(x);
    if (same(x, z)) return y; if (same(y, z)) return x;
    if (!!x.done !== !!y.done) return x.done ? x : y;
    var tx = String(x.editedAt || x.doneAt || ''), ty = String(y.editedAt || y.doneAt || '');
    return tx !== ty ? (tx > ty ? x : y) : js(x) > js(y) ? x : y;
  }
  function mergeRows(L, R, B) {
    if (eq(L, R)) return L;
    L = named(L); R = named(R); B = named(B);
    var l = byId(L), r = byId(R), b = byId(B), keep = {}, ids = function (a) { return a.map(function (x) { return x.id; }); };
    keysOf(l, r).forEach(function (id) {
      var x = l[id], y = r[id], z = b[id], one = x || y;
      if (x && y) keep[id] = mergeSet(x, y, z);
      else if (!z || (one.done && !same(one, z))) keep[id] = one; // added there, or completed after the other device last saw it
    });
    if (!Object.keys(keep).length) B.concat(L, R).some(function (x) { var one = l[x.id] || r[x.id]; if (one) keep[x.id] = one; return !!one; }); // an exercise always has one set
    var order = mergeOrder(ids(L), ids(R), ids(B), keep, 'l');
    // An open suggestion points, by position, at the completed set it was worked out from. Keep it only while that set is
    // still completed with the same values, and point it at that set's new position.
    return order.map(function (id) {
      var x = keep[id], open = null;
      [[L, l[id]], [R, r[id]]].forEach(function (side) {
        var y = side[1]; if (!pending(y) || !same(x, y)) return;
        var from = side[0][y.suggestion.from], src = from && keep[from.id]; if (!src || !src.done || !same(src, from)) return;
        var g = Object.assign({}, y.suggestion, { from: order.indexOf(from.id) }); if (!open || js(g) > js(open)) open = g;
      });
      return open ? Object.assign({}, core(x), { suggestion: open }) : core(x);
    });
  }
  // has(exerciseId): the merged routine still contains that exercise.
  function mergeSession(l, r, b, has) {
    if (eq(l, r) || eq(r, b)) return l; if (eq(l, b)) return r;
    if (!l || !r) { // finished or discarded on one side: the other survives only if training was logged there since
      var kept = l || r, bs = obj(obj(b).sets), ks = obj(kept.sets);
      return b && eq(kept.notes, b.notes) && !Object.keys(ks).some(function (e) { return progressed(ks[e], bs[e]); }) ? undefined : kept;
    }
    b = obj(b);
    var each = function (fn) { return function (x, y, z) { x = obj(x); y = obj(y); z = obj(z); var o = {}; keysOf(x, y).forEach(function (k) { var v = fn(x[k], y[k], z[k], k); if (v !== undefined) o[k] = v; }); return o; }; };
    var out = mergeFields(l, r, b, 'l', {
      sets: each(function (x, y, z, e) { return Array.isArray(x) && Array.isArray(y) ? mergeRows(x, y, z) : !z || has(e) ? x || y : undefined; }),
      notes: each(function (x, y, z) { return eq(x, y) || eq(y, z) ? x : eq(x, z) ? y : x || y; }),
      startedAt: function (x, y, z) { return eq(y, z) ? x : eq(x, z) ? y : x && y ? Math.min(x, y) : x || y; }
    });
    // Finished on one side, sets completed since on the other: those still belong to the workout that was started then.
    if (!out.startedAt && Object.keys(obj(out.sets)).some(function (e) { return ticked(out.sets[e]) > 0; })) out.startedAt = l.startedAt || r.startedAt || null;
    return out;
  }
  // joining: this device already had data when it first met this account, so there is no base.
  function mergeLogger(L, R, B, joining) {
    var l = obj(parse(L, {})), r = obj(parse(R, {})), b = obj(parse(B, {})), pref = joining ? 'r' : 'l';
    var perKey = function (fn) { return function (x, y, z) { x = obj(x); y = obj(y); z = obj(z); var o = {}; keysOf(y, x).forEach(function (k) { var v = fn(x[k], y[k], z[k], k); if (v !== undefined) o[k] = v; }); return o; }; };
    var logged = function (id) { var s = obj(l.sessions)[id]; return !!s && Object.keys(obj(s.sets)).some(function (e) { return ticked(s.sets[e]) > 0; }); };
    var rowsOf = function (d, wid, eid) { return obj(obj(obj(d.sessions)[wid]).sets)[eid]; };
    var worked = function (wid, eid, side) { var d = side === 'l' ? l : r; return progressed(rowsOf(d, wid, eid), rowsOf(b, wid, eid)); };
    var workedAny = function (wid, side) { return Object.keys(obj(obj(obj((side === 'l' ? l : r).sessions)[wid]).sets)).some(function (e) { return worked(wid, e, side); }); };
    var lw = arr(l.workouts);
    // Joining: keep the account's generated split rather than ending up with two, but never drop a routine you wrote or are mid-way through.
    if (joining && arr(r.workouts).length) lw = lw.filter(function (w) { return w && (w.source !== 'build' || logged(w.id)); });
    var out = mergeFields(l, r, b, pref, {
      workouts: function (x, y, z) {
        return mergeById(lw, y, z, function (p, q, o) {
          return mergeFields(p, q, o, pref, { exercises: function (e, f, g) { return mergeById(e, f, g, function (s, t, u) { return mergeFields(s, t, u, pref); }, pref, function (e, side) { return worked(p.id, e, side); }); } });
        }, pref, workedAny);
      },
      steps: perKey(function (x, y, z) { return pick(x, y, z, pref); }),
      loads: perKey(function (x, y, z) { return pick(x, y, z, pref); }),
      customExercises: function (x, y, z) {
        x = arr(x); y = arr(y); z = arr(z); var u = y.concat(x), s = {};
        return u.filter(function (n) { if (s[n]) return false; s[n] = 1; return z.indexOf(n) < 0 || (x.indexOf(n) >= 0 && y.indexOf(n) >= 0); });
      }
    });
    var routines = byId(out.workouts), sess = perKey(function (x, y, z, wid) { return mergeSession(x, y, z, function (e) { return !routines[wid] || !!byId(routines[wid].exercises)[e]; }); })(l.sessions, r.sessions, b.sessions);
    if (l.sessions || r.sessions) out.sessions = sess;
    // Each exercise also stores how many sets it has. When both devices changed that, make it match the merged sets.
    var count = function (d, wid, eid) { var w = byId(d.workouts)[wid], e = w && byId(w.exercises)[eid], rows = rowsOf(d, wid, eid); return !e || !Array.isArray(rows) || e.sets === rows.length; };
    out.workouts = arr(out.workouts).map(function (w) {
      if (!w || !sess[w.id] || !Array.isArray(w.exercises)) return w;
      var fix = false, ex = w.exercises.map(function (e) { var rows = e && obj(sess[w.id].sets)[e.id]; if (!Array.isArray(rows) || e.sets === rows.length || !count(l, w.id, e.id) || !count(r, w.id, e.id)) return e; fix = true; return Object.assign({}, e, { sets: rows.length }); });
      return fix ? Object.assign({}, w, { exercises: ex }) : w;
    });
    if (joining && r.activeId) out.activeId = r.activeId;
    // A blank session for a routine that no longer exists is just left-over state.
    var ids = byId(out.workouts); Object.keys(obj(out.sessions)).forEach(function (id) { if (!ids[id] && joining && !logged(id)) delete out.sessions[id]; });
    return js(out);
  }

  /* ---------- The same workout finished on two devices ----------
     A finished workout remembers when it was started (`run`) and keeps the ids of its exercises and sets. Two entries of
     one routine are the same workout if they were started at the same instant (that time is synced while the workout is
     open) or share a set ticked at the same instant. Name, date or similar numbers are never taken as proof, and entries
     saved without `run` are never touched. */
  var APART = 12 * 36e5;
  function when(s) { return String(s.doneAt || s.editedAt || ''); }
  function sameNum(a, b) { return String(a) === String(b) || Number(a) === Number(b); }
  function given(v) { return v != null && v !== ''; }
  function traceable(h) {
    return !!h && typeof h.run === 'number' && !!h.id && !!h.workoutId && Array.isArray(h.exercises) && h.exercises.every(function (e) {
      var seen = {}; return e && e.id && Array.isArray(e.sets) && e.sets.every(function (s) { if (!s || !s.id || seen[s.id]) return false; return seen[s.id] = 1; });
    });
  }
  function proofs(h) {
    var out = h.run ? [h.workoutId + '|' + h.run] : [];
    h.exercises.forEach(function (e) { e.sets.forEach(function (s) { if (s.done && s.doneAt) out.push([h.workoutId, e.id, s.id, s.doneAt].join('|')); }); });
    return out;
  }
  function doneIn(h) { return h.exercises.reduce(function (n, e) { return n + ticked(e.sets); }, 0); }
  // One set in both entries. null: completed twice with different numbers or far apart, which could be two real efforts.
  function finishedSet(x, y) {
    if (!!x.done !== !!y.done) return x.done ? x : y;
    var a = when(x), b = when(y), ex = String(x.editedAt || ''), ey = String(y.editedAt || '');
    if (x.done && a !== b) {
      var differ = !sameNum(x.weight, y.weight) || !sameNum(x.reps, y.reps) || x.type !== y.type || ['rir', 'rpe'].some(function (k) { return given(x[k]) && given(y[k]) && !sameNum(x[k], y[k]); });
      if (differ || Math.abs(Date.parse(a) - Date.parse(b)) > APART) return null;
      return given(x.rir) !== given(y.rir) ? (given(x.rir) ? x : y) : a < b ? x : y;
    }
    return ex !== ey ? (ex > ey ? x : y) : js(x) > js(y) ? x : y;
  }
  // Notes written on both devices are both kept, in the same order on every device.
  function joinNotes(a, b) { a = String(a || ''); b = String(b || ''); return a.indexOf(b) >= 0 ? a : b.indexOf(a) >= 0 ? b : a < b ? a + '\n' + b : b + '\n' + a; }
  // Both entries as one, holding every completed set of either; null if that could lose or misplace one.
  // stats(exercises) is the app's own count of sets and volume.
  function combineFinished(x, y, stats) {
    var nx = doneIn(x), ny = doneIn(y), lead = nx !== ny ? (nx > ny ? x : y) : x.id !== y.id ? (x.id < y.id ? x : y) : js(x) > js(y) ? x : y, other = lead === x ? y : x;
    var le = byId(lead.exercises), oe = byId(other.exercises), ids = function (a) { return a.map(function (o) { return o.id; }); }, ok = true, keep = {}, last = '';
    // A set only one entry has must belong to the same training day as the other entry.
    var near = function (s, h) { if (s.done && Date.parse(when(s)) - Date.parse(h.date) > APART) ok = false; return s; };
    keysOf(le, oe).forEach(function (id) {
      var a = le[id], b = oe[id], as = byId(a && a.sets), bs = byId(b && b.sets), rows = {};
      keysOf(as, bs).forEach(function (k) {
        var s = as[k] && bs[k] ? finishedSet(as[k], bs[k]) : near(as[k] || bs[k], as[k] ? other : lead);
        if (!s) ok = false; else if (as[k] || s.done) rows[k] = s;
        if (s && s.done && when(s) > last) last = when(s);
      });
      var note = a && b ? joinNotes(a.note, b.note) : (a || b).note;
      if (a || ticked(b.sets)) keep[id] = Object.assign({}, a || b, note ? { note: note } : null, { sets: mergeOrder(ids(a ? a.sets : []), ids(b ? b.sets : []), [], rows, 'l').map(function (k) { return rows[k]; }) });
    });
    if (!ok) return null;
    // It ended at the first Finish pressed after its last set.
    var early = Date.parse(x.date) <= Date.parse(y.date) ? x : y, late = early === x ? y : x, end = Date.parse(early.date) >= Date.parse(last || early.date) ? early : late;
    var exercises = mergeOrder(ids(lead.exercises), ids(other.exercises), [], keep, 'l').map(function (k) { return keep[k]; });
    return { h: Object.assign({}, lead, { id: x.id < y.id ? x.id : y.id, date: end.date, duration: end.duration }, stats(exercises), { exercises: exercises }), end: end };
  }
  // list: [{h: entry, k: the document it is in}] → the same, with entries of one workout combined. Returns the input if there are none.
  function foldEntries(list, stats) {
    var order = function (a, b) { return a.h.id !== b.h.id ? (a.h.id < b.h.id ? -1 : 1) : js(a.h) < js(b.h) ? -1 : 1; };
    var todo = list.filter(function (o) { return traceable(o.h); }).sort(order), kept = [], changed = false;
    while (todo.length) {
      var o = todo.shift(), mine = {}, hit = false; proofs(o.h).forEach(function (p) { mine[p] = 1; });
      for (var i = 0; i < kept.length && !hit; i++) {
        var q = kept[i]; if (q.h.workoutId !== o.h.workoutId || !proofs(q.h).some(function (p) { return mine[p]; })) continue;
        var c = combineFinished(q.h, o.h, stats); if (!c) continue;
        hit = changed = true; kept.splice(i, 1); todo.unshift({ h: c.h, k: c.end === q.h ? q.k : o.k });
      }
      if (!hit) kept.push(o);
    }
    var used = {}; kept.sort(order).forEach(function (o) { if (used[o.h.id]) { changed = true; o.h = Object.assign({}, o.h, { id: o.h.id + '-' + fnv(js(o.h)) }); } used[o.h.id] = 1; });
    return changed ? list.filter(function (o) { return !traceable(o.h); }).concat(kept) : list;
  }
  function newestFirst(a, b) { return String(b.date).localeCompare(String(a.date)); }
  function foldHistory(list, stats) {
    var all = arr(list).map(function (h) { return { h: h }; }), out = foldEntries(all, stats);
    return out === all ? list : out.map(function (o) { return o.h; }).sort(newestFirst);
  }
  // Across the monthly history documents: two finishes can fall either side of midnight on the last of the month.
  function foldDocs(docs, stats) {
    var keys = Object.keys(docs).filter(function (k) { return /^hist-/.test(k) && docs[k].indexOf('"run":') >= 0; }), all = [];
    keys.forEach(function (k) { arr(parse(docs[k], [])).forEach(function (h) { all.push({ h: h, k: k }); }); });
    var out = foldEntries(all, stats); if (out === all) return;
    keys.forEach(function (k) {
      var list = out.filter(function (o) { return o.k === k; }).map(function (o) { return o.h; }).sort(newestFirst), was = arr(parse(docs[k], []));
      if (!list.length) delete docs[k]; else if (js(list.map(js).sort()) !== js(was.map(js).sort())) docs[k] = js(list);
    });
  }

  /* ---------- All documents ---------- */
  // historyStats: the app's own count of sets and volume; without it, finished workouts are not combined.
  function mergeDocs(local, remote, base, mergeRecipes, historyStats) {
    var out = {}, joining = !base; base = base || {};
    keysOf(remote, local).forEach(function (k) {
      var L = local[k], R = remote[k], B = base[k], v;
      if (L === R) v = L;
      else if (!joining && L === B) v = R;
      else if (!joining && R === B) v = L;
      else if (isList(k)) v = mergeList(L, R, B);
      else if (L == null || R == null) v = L == null ? R : L;
      else if (k === 'recipes' && mergeRecipes) v = mergeRecipes(L, R, B);
      else if (k === 'logger') v = mergeLogger(L, R, B, joining);
      else if (!joining) v = mergeObject(L, R, B, 'l');
      else if (k === 'fooddays') v = mergeObject(L, R, '{}', 'r');
      else if (k === 'research') { var l = obj(parse(L, {})), r = obj(parse(R, {})); v = js(Object.assign({}, r, { confirmedFood: Object.assign({}, obj(l.confirmedFood), obj(r.confirmedFood)) })); }
      else v = R; // profile, targets and proposals: the account's
      if (v != null && !(isList(k) && v === '[]')) out[k] = v;
    });
    if (historyStats) foldDocs(out, historyStats);
    return out;
  }

  window.LiftlySync = { foldHistory: foldHistory, nameSets: nameSets, mergeRows: mergeRows, recId: recId, fnv: fnv, isList: isList, mergeRecords: mergeRecords, mergeList: mergeList, mergeObject: mergeObject, mergeLogger: mergeLogger, mergeDocs: mergeDocs };
})();
