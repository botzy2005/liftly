/* Liftly sync: how this device's copy and the account's copy are combined. Pure functions only: no DOM, storage or network.
   Every merge is three-way: this device (L), the account (R), and the last version both agreed on (B, the "base").

   Records (food, weigh-ins, activity, workouts, readiness, target log)
     New records carry an `id`; an edited record also carries `updatedAt`. Records saved before ids existed are never
     rewritten: they are recognised by their exact content, and get an id only when you edit them yourself. That id is
     derived from the old content, so two devices editing the same old record arrive at the same id.
     Changed on one side: that side wins. Edited on both: the later edit wins. Deleted on one, edited on the other: kept.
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
      if (x && y) out.push(eq(x, z) ? y : eq(y, z) ? x : later(x, y));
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
  function mergeById(L, R, B, both, pref) {
    L = arr(L); R = arr(R); B = arr(B);
    if (eq(L, B)) return R; if (eq(R, B)) return L;
    var l = byId(L), r = byId(R), b = byId(B), ids = function (a) { return a.map(function (x) { return x && x.id; }); };
    var first = eq(ids(L), ids(B)) || pref === 'r' ? R : L, seen = {}, out = [];
    first.concat(first === R ? L : R).forEach(function (o) {
      var id = o && o.id; if (!id) { if (first.indexOf(o) >= 0) out.push(o); return; }
      if (seen[id]) return; seen[id] = 1;
      var x = l[id], y = r[id], z = b[id];
      if (x && y) out.push(eq(x, y) || eq(y, z) ? x : eq(x, z) ? y : both(x, y, z));
      else if (x ? !eq(x, z) : !eq(y, z)) out.push(x || y);
    });
    return out;
  }
  function ticked(rows) { return arr(rows).filter(function (x) { return x && x.done; }).length; }
  // A set is one record: weight, reps and effort never mix between devices. A ticked set beats an unticked one.
  function mergeSet(x, y, z) {
    if (y === undefined || eq(x, y)) return x; if (x === undefined) return y;
    if (eq(x, z)) return y; if (eq(y, z)) return x;
    if (!!x.done !== !!y.done) return x.done ? x : y;
    return String(y.doneAt || '') > String(x.doneAt || '') ? y : x;
  }
  function mergeRows(L, R, B) {
    if (!Array.isArray(L)) return R; if (!Array.isArray(R)) return L;
    if (eq(L, R) || eq(R, B)) return L; if (eq(L, B)) return R;
    var nb = Array.isArray(B) ? B.length : 0;
    if (L.length < nb || R.length < nb) return ticked(R) > ticked(L) ? R : L; // a set was removed: positions no longer line up
    var out = []; for (var i = 0; i < Math.max(L.length, R.length); i++) out.push(mergeSet(L[i], R[i], B ? B[i] : undefined));
    return out;
  }
  function mergeSession(l, r, b) {
    if (eq(l, r) || eq(r, b)) return l; if (eq(l, b)) return r;
    if (!l || !r) { // finished or discarded on one side: the other survives only if training was logged there since
      var kept = l || r; return b && eq(kept.sets, b.sets) && eq(kept.notes, b.notes) ? undefined : kept;
    }
    b = obj(b);
    var each = function (fn) { return function (x, y, z) { x = obj(x); y = obj(y); z = obj(z); var o = {}; keysOf(x, y).forEach(function (k) { var v = fn(x[k], y[k], z[k]); if (v !== undefined) o[k] = v; }); return o; }; };
    return mergeFields(l, r, b, 'l', {
      sets: each(mergeRows),
      notes: each(function (x, y, z) { return eq(x, y) || eq(y, z) ? x : eq(x, z) ? y : x || y; }),
      startedAt: function (x, y, z) { return eq(y, z) ? x : eq(x, z) ? y : x && y ? Math.min(x, y) : x || y; }
    });
  }
  // joining: this device already had data when it first met this account, so there is no base.
  function mergeLogger(L, R, B, joining) {
    var l = obj(parse(L, {})), r = obj(parse(R, {})), b = obj(parse(B, {})), pref = joining ? 'r' : 'l';
    var perKey = function (fn) { return function (x, y, z) { x = obj(x); y = obj(y); z = obj(z); var o = {}; keysOf(y, x).forEach(function (k) { var v = fn(x[k], y[k], z[k]); if (v !== undefined) o[k] = v; }); return o; }; };
    var logged = function (id) { var s = obj(l.sessions)[id]; return !!s && Object.keys(obj(s.sets)).some(function (e) { return ticked(s.sets[e]) > 0; }); };
    var lw = arr(l.workouts);
    // Joining: keep the account's generated split rather than ending up with two, but never drop a routine you wrote or are mid-way through.
    if (joining && arr(r.workouts).length) lw = lw.filter(function (w) { return w && (w.source !== 'build' || logged(w.id)); });
    var out = mergeFields(l, r, b, pref, {
      workouts: function (x, y, z) {
        return mergeById(lw, y, z, function (p, q, o) {
          return mergeFields(p, q, o, pref, { exercises: function (e, f, g) { return mergeById(e, f, g, function (s, t, u) { return mergeFields(s, t, u, pref); }, pref); } });
        }, pref);
      },
      sessions: perKey(mergeSession),
      steps: perKey(function (x, y, z) { return pick(x, y, z, pref); }),
      loads: perKey(function (x, y, z) { return pick(x, y, z, pref); }),
      customExercises: function (x, y, z) {
        x = arr(x); y = arr(y); z = arr(z); var u = y.concat(x), s = {};
        return u.filter(function (n) { if (s[n]) return false; s[n] = 1; return z.indexOf(n) < 0 || (x.indexOf(n) >= 0 && y.indexOf(n) >= 0); });
      }
    });
    if (joining && r.activeId) out.activeId = r.activeId;
    // A blank session for a routine that no longer exists is just left-over state.
    var ids = byId(out.workouts); Object.keys(obj(out.sessions)).forEach(function (id) { if (!ids[id] && joining && !logged(id)) delete out.sessions[id]; });
    return js(out);
  }

  /* ---------- All documents ---------- */
  function mergeDocs(local, remote, base, mergeRecipes) {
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
    return out;
  }

  window.LiftlySync = { recId: recId, fnv: fnv, isList: isList, mergeRecords: mergeRecords, mergeList: mergeList, mergeObject: mergeObject, mergeLogger: mergeLogger, mergeDocs: mergeDocs };
})();
