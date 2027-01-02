/* The picture on the Training screen: the man of dots (liftly-moves.js) fills it and does your exercise with your weight on the
   bar. When a set is done his dots fly up and write the rest clock, and while you rest he is built again from his feet up.
   After the last set they write how much you lifted. This file only draws; what you log never passes through here.
   No libraries. */
(function () {
  'use strict';
  const calmQ = matchMedia('(prefers-reduced-motion: reduce)'), PI = Math.PI, rad = (d) => d * PI / 180, mix = (a, b, k) => a + (b - a) * k, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const ease = (k) => k * k * k * (k * (k * 6 - 15) + 10), go = (x, to, dt, rate, calm) => calm ? to : x + (to - x) * (1 - Math.exp(-dt * rate));
  const REPS = 5, AWAKE = 45000; // so many repetitions each time; this long after your last touch he stands still, to save the battery
  let cv = null, v = null, root = null, S = null, raf = 0, last = 0, seen = true, touched = 0, slowN = 0, slowMs = 0, eye = null, room = null, late = 0, sec = 0, beat = 0;
  const M = { key: '', move: null, t: 0, reps: 0, change: 1, from: null, cam: null, painted: '', load: null, loadKey: '', fresh: 99, s: 0, flash: 0, a: 0, aTo: 0, spin: 0, down: null, size: [1.5, 2] };

  const LM = () => window.LiftlyMoves, moveOf = (k) => LM().lifts[k] || LM().stands[k], round = (L) => L.steps.reduce((a, q) => a + q[2], 0);
  const along = (L, t) => { for (const q of L.steps) { if (t < q[2]) return mix(q[3], q[4], ease(t / q[2])); t -= q[2]; } return L.steps[L.steps.length - 1][4]; };
  const best = (L) => along(L, L.steps[0][2] * L.still); // the moment that shows the exercise best
  const clock = (ms) => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const left = () => S.rest ? S.rest.held || Math.max(0, S.rest.end - Date.now()) : 0;

  // how wide and tall his body gets while he moves, seen from where you look
  const sizes = {};
  const sizeOf = (key, L) => sizes[key] || (sizes[key] = (() => {
    const a = rad(turnOf(L)), c = Math.cos(a), n = Math.sin(a), z = L.midz || 0, tc = Math.cos(L.tip || .08), ts = Math.sin(L.tip || .08), held = S.load && S.load.plates ? LM().things(L, { plates: [25, 25, 25], fresh: 9 }).filter((e, i) => i % 7 === 0 && e[10] > 1.5 && e[10] < 6.5) : []; let w = 0, h = 0; // a loaded bar stays inside the picture too
    for (const s of [0, .5, 1]) { const q = LM().pose(L, s), put = (p, r) => { const x = p[0], y = p[1] - L.mid, d = p[2] - z, k = d * c - x * n; w = Math.max(w, (Math.abs(x * c + d * n) + r) / (1 - k / 5)); h = Math.max(h, (Math.abs(y * tc - k * ts) + r) / (1 - (k * tc + y * ts) / 5)); }; for (const k of [q.r.R, q.r.L]) { put(k.S, .1); put(k.m, .06); put(k.p, .07); put(k.knee, .08); put(k.foot, .13); } put(LM().head(q.p), .12);
      held.forEach((e) => { const { q: [i, j, l, o], p } = q.parts[Math.floor(e[10] - 1.5)], t = [2 * (j * e[2] - l * e[1]), 2 * (l * e[0] - i * e[2]), 2 * (i * e[1] - j * e[0])]; put([e[0] + o * t[0] + j * t[2] - l * t[1] + p[0], e[1] + o * t[1] + l * t[0] - i * t[2] + p[1], e[2] + o * t[2] + i * t[1] - j * t[0] + p[2]], 0); }); }
    return [2 * w + .06, Math.max(L.tall * .86, 2 * h + .02)];
  })());
  // standing, he turns the side with the trained muscles to you
  const turnOf = (L) => L === LM().stands.wait || L === LM().stands.flex ? S.back ? 180 : L === LM().stands.flex ? 0 : 24 : L.turn;

  const measure = () => {
    if (!root || !cv.isConnected) return; const o = cv.getBoundingClientRect(), r = (q) => { const e = root.querySelector(q), b = e && e.getBoundingClientRect(); return b && b.width ? [b.left - o.left, b.top - o.top, b.width, b.height] : null; };
    room = { man: r('.sg-turn'), word: r('.sg-clock') };
  };
  const take = () => { // what changed since the last time
    const key = S.move + (moveOf(S.move).work && S.work ? JSON.stringify(S.work) : ''), L = moveOf(S.move), calm = calmQ.matches, lk = JSON.stringify(S.load || 0);
    if (key !== M.key) {
      M.from = v.pose; M.cam = v.pose ? { a: v.a, tall: v.tall, wide: v.wide, mid: v.mid, midz: v.midz, tip: v.tip } : null; M.key = key; M.move = L; M.size = sizeOf(key + (S.back ? 'b' : '') + (S.load && S.load.plates ? 'p' : ''), L);
      M.t = 0; M.reps = calm ? 0 : S.move === 'flex' ? 1 : S.move === 'wait' ? 3 : REPS; M.change = M.from && !calm ? 0 : 1; M.a = M.aTo = M.spin = 0; M.painted = ''; M.load = S.load; M.loadKey = lk; M.fresh = 99;
    } else if (lk !== M.loadKey) {
      const a = M.load && M.load.plates || [], b = S.load && S.load.plates || []; let i = 0; while (i < b.length && a[i] === b[i]) i++; M.fresh = i; M.load = S.load; M.loadKey = lk; M.painted = '';
    }
    if (S.again) { M.reps = calm ? 0 : REPS; M.t = 0; } if (S.flash && !calm) M.flash = 1;
  };
  const tick = (now) => {
    raf = 0; if (!v || !S || !root || !root.isConnected) return; if (!(++beat % 20) && covered()) { late = setTimeout(nap, 400); return; }
    const calm = calmQ.matches, gap = now - last, L = M.move, resting = !!S.rest, over = S.move === 'flex', l = left(), word = (resting || over) && !(room && room.word && room.word[3] < 80) ? 1 : 0, // too small for dots: the words of the page stay
       built = resting ? Math.min(.985, .985 * (1 - l / Math.max(1, S.rest.all))) : 1;
    const fast = Math.abs(v.built - built) > .02 || Math.abs(v.word - word) > .004 || M.change < 1 || (M.reps > 0 && !resting) || M.flash > .01 || Math.abs(M.spin) > .01 || M.down, idle = now - touched;
    if (!calm && gap < (fast ? 10.5 : resting && idle > 20000 ? 46 : 30)) { wake(); return; }
    const dt = gap > 250 ? .034 : Math.min(.05, gap / 1000); last = now; if (calm) M.reps = 0; else v.t += dt;
    if (fast && gap < 400) { slowN++; slowMs += gap; if (slowMs > 1500) { if (slowMs / slowN > 42) v.sharp = 1; slowN = slowMs = 0; } } // a weak phone: fewer pixels
    if (M.change < 1) M.change = Math.min(1, M.change + dt / .9); else if (M.reps > 0 && !resting) { M.t += dt; if (M.t >= round(L)) { M.t -= round(L); M.reps--; } if (!M.reps) M.t = 0; }
    M.s = calm ? best(L) : resting ? go(M.s, Math.min(best(L), .2), dt, 4) : M.reps > 0 ? (M.change < 1 ? M.s : go(M.s, along(L, M.t), dt, 22)) : go(M.s, best(L), dt, 4);
    const p = LM().pose(L, M.s), c = M.change, second = c >= .5, cam = { a: rad(turnOf(L)), wide: M.size[0], tall: M.size[1], mid: L.mid, midz: L.midz || 0, tip: L.tip || .08 };
    if (second && M.painted !== M.key) { v.paint(S.work || L.work, LM().things(L, M.load && { ...M.load, fresh: M.fresh })); M.painted = M.key; }
    M.flash = calm ? 0 : Math.max(0, M.flash - dt * 1.6); v.push = go(v.push, (over ? 1 : S.share || 0) * 1.1 + M.flash * 3, dt, 8, calm); // every set leaves the muscle brighter
    v.built = go(v.built, built, dt, resting && built < v.built ? 5 : 3.4, calm); if (Math.abs(v.built - built) < .002) v.built = built; v.word = go(v.word, word, dt, 4.2, calm); if (Math.abs(v.word - word) < .002) v.word = word;
    v.show = Math.min(c < .5 ? 1 - ease(c * 2) : c < 1 ? ease(c * 2 - 1) : 1, clamp((v.built - .9) / .1, 0, 1));
    M.a += M.spin * dt; M.aTo += M.spin * dt; M.spin *= Math.exp(-dt * 2.6); M.a = go(M.a, M.aTo, dt, 14, calm); const sway = calm || M.down ? 0 : Math.sin(v.t * .32) * .10;
    v.pose = c < 1 && M.from ? LM().between(M.from, p, ease(c), second) : p; for (const k in cam) v[k] = c < 1 && M.cam ? mix(M.cam[k], cam[k], ease(c)) : cam[k]; v.a += M.a + sway;
    if (!room) measure(); let moving = false;
    if (room && room.man) { const box = room.man; if (!v.box || calm) v.box = box.slice(); else { moving = v.box.some((q, i) => Math.abs(q - box[i]) > .5); v.box = v.box.map((q, i) => go(q, box[i], dt, 6)); } }
    if (word && room && room.word) { const t = over ? S.text : clock(l), w = room.word; v.write(t, v.word < .02 || calm); v.hurry = go(v.hurry, resting && !S.rest.held && l < 10000 ? 1 : 0, dt, 5, calm); const s = Math.min(w[3] / .92, w[2] / v.long); v.clk = [S.left ? w[0] + v.long * s / 2 : w[0] + w[2] / 2, w[1] + w[3] / 2, s]; }
    const glides = v.glide(calm ? 9 : dt); v.draw(); if (!calm && (fast || glides || moving || resting || idle < AWAKE)) wake(); clearTimeout(sec); if (calm && word && resting && l && !S.rest.held) sec = setTimeout(wake, l % 1000 + 30); // less motion: the clock still tells the time
  };
  // something lies over him (the movement window, the moment after a workout, a list): then he need not move
  const covered = () => { const b = root.querySelector('.sg-turn').getBoundingClientRect(), e = b.width && document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!e && (!root.contains(e) || !S.rest && !!e.closest('.sg-sheet')); };
  const nap = () => { late = 0; if (!S || !root || !root.isConnected) return; if (covered()) late = setTimeout(nap, 400); else wake(); };
  const wake = () => { if (v && S && !raf && !late && seen && !document.hidden) raf = requestAnimationFrame(tick); };
  const touch = () => { touched = performance.now(); wake(); };

  /* turn him with a finger, the mouse or the arrow keys; a tap lets him show the movement again */
  const tell = (T) => { const d = Math.round(((M.aTo * 180 / PI) % 360 + 360) % 360); T.setAttribute('aria-valuenow', d); T.setAttribute('aria-valuetext', d + ' degrees'); };
  const wire = (T) => {
    if (T.wired) return; T.wired = true;
    T.onpointerdown = (e) => { if (e.button) return; M.down = { x: e.clientX, a: M.aTo, px: e.clientX, t: e.timeStamp, v: 0 }; M.spin = 0; try { T.setPointerCapture(e.pointerId); } catch (_) {} touch(); };
    T.onpointermove = (e) => { const d = M.down; if (!d) return; const dt = Math.max(1, e.timeStamp - d.t); d.v = d.v * .6 + (e.clientX - d.px) / dt * .4; d.px = e.clientX; d.t = e.timeStamp; M.aTo = d.a + (e.clientX - d.x) * .011; touch(); };
    T.onpointerup = T.onpointercancel = (e) => { const d = M.down; M.down = null; if (!d) return; if (e.type === 'pointerup' && Math.abs(e.clientX - d.x) < 5) { if (!S.rest && !calmQ.matches) { M.reps = S.move === 'flex' ? 1 : REPS; M.t = 0; } } else if (!calmQ.matches && e.timeStamp - d.t < 60) M.spin = clamp(d.v * 9, -7, 7); tell(T); touch(); };
    T.onkeydown = (e) => { const s = { ArrowLeft: -.35, ArrowDown: -.35, ArrowRight: .35, ArrowUp: .35 }[e.key]; if (!s) return; e.preventDefault(); M.aTo += s; tell(T); touch(); };
  };
  const fit = window.ResizeObserver ? new ResizeObserver(() => { room = null; last = Math.min(last, performance.now() - 34); wake(); }) : null;
  document.addEventListener('visibilitychange', wake); calmQ.addEventListener('change', () => { if (S) { M.key = ''; take(); wake(); } });

  window.LiftlyLive = {
    /* el: the screen, with .sg-sky (the picture goes in), .sg-turn (where he stands) and .sg-clock (where the number goes).
       scene: move (a movement of liftly-moves.js, or 'wait' or 'flex'), work (muscles, when it is no movement), back (show his back),
       load ({ plates: [25, 5] } or { kg: 14 }), share of this exercise that is done, flash (a set was just done), again (show it again),
       rest ({ end: when, all: how long, held: ms when paused }), text (what you lifted), left (the number starts at the left).
       Fails when this device cannot draw it. */
    show: (el, scene, body) => {
      if (!v) {
        cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true'); v = LM().stage(cv, body, window.LiftlyDots.glyph); v.ahead('3:00');
        cv.addEventListener('webglcontextlost', () => root && root.classList.remove('lit')); cv.addEventListener('webglcontextrestored', () => { if (root) root.classList.add('lit'); wake(); });
      }
      const sky = el.querySelector('.sg-sky'); if (cv.parentNode !== sky) { sky.appendChild(cv); if (fit) { fit.disconnect(); fit.observe(sky); fit.observe(el.querySelector('.sg-turn')); } if (eye) eye.disconnect(); if (window.IntersectionObserver) { eye = new IntersectionObserver((l) => { seen = l[l.length - 1].isIntersecting; wake(); }); eye.observe(cv); } touched = performance.now(); }
      const same = root === el; root = el; S = scene; wire(el.querySelector('.sg-turn')); take(); measure(); if (S.touch) touched = performance.now(); if (!same) v.box = null;
      if (!same || calmQ.matches) { last = performance.now() - 34; if (raf) cancelAnimationFrame(raf); tick(performance.now()); } else wake();
    },
    close: () => { if (raf) cancelAnimationFrame(raf); clearTimeout(late); clearTimeout(sec); raf = late = 0; S = null; root = null; M.key = ''; if (v) { v.pose = null; v.word = 0; v.built = 1; } if (cv) cv.remove(); if (fit) fit.disconnect(); if (eye) eye.disconnect(); },
    state: () => v && S ? { move: S.move, reps: M.reps, s: M.s, change: M.change, built: v.built, word: v.word, text: S.rest ? clock(left()) : S.text || '', plates: M.load && M.load.plates || null, kg: M.load && M.load.kg || 0, fresh: M.fresh, turned: M.aTo, running: !!raf, size: [cv.width, cv.height], box: v.box, tick } : null
  };
})();
