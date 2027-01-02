/* The man shows an exercise: the window that opens with the play button beside it in Training.
   Loaded by liftly-app.js when that window opens for an exercise he knows; the names are matched there (MAN_SHOWS). He is made of the
   same dots as on Progress (liftly-dots-body.js). New is only how he moves: say where hips, hands and feet are, and knees and elbows
   follow (two-bone reach). Plain WebGL 2, no library. He shows a movement and measures nothing: no number in the app comes from here. */
(function () {
  'use strict';
  const TAU = Math.PI * 2, rad = (d) => d * Math.PI / 180;
  /* ================= Small sums ================= */
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.hypot(...a), unit = (a) => mul(a, 1 / (len(a) || 1)), mix = (a, b, k) => Array.isArray(a) ? a.map((x, i) => mix(x, b[i], k)) : a + (b - a) * k;
  const ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  // turns as [x, y, z, w]
  const ONE = [0, 0, 0, 1], axis = (v, a) => { v = unit(v); const s = Math.sin(a / 2); return [v[0] * s, v[1] * s, v[2] * s, Math.cos(a / 2)]; }, inv = (q) => [-q[0], -q[1], -q[2], q[3]];
  const then = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; // first b, then a
  const turn = (q, v) => { const u = [q[0], q[1], q[2]], t = add(cross(u, v), mul(v, q[3])); return add(v, mul(cross(u, t), 2)); };
  const near = (q) => q[3] < 0 ? q.map((x) => -x) : q;
  const frame = (x, y) => { x = unit(x); y = unit(sub(y, mul(x, dot(x, y)))); return [x, y, cross(x, y)]; };
  // the turn that lays frame a on frame b
  const lay = (a, b) => {
    const m = [0, 1, 2].map((r) => [0, 1, 2].map((c) => b[0][r] * a[0][c] + b[1][r] * a[1][c] + b[2][r] * a[2][c])), t = m[0][0] + m[1][1] + m[2][2]; let s;
    if (t > 0) { s = Math.sqrt(t + 1) * 2; return [(m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, s / 4]; }
    if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) { s = Math.sqrt(1 + m[0][0] - m[1][1] - m[2][2]) * 2; return [s / 4, (m[0][1] + m[1][0]) / s, (m[0][2] + m[2][0]) / s, (m[2][1] - m[1][2]) / s]; }
    if (m[1][1] > m[2][2]) { s = Math.sqrt(1 + m[1][1] - m[0][0] - m[2][2]) * 2; return [(m[0][1] + m[1][0]) / s, s / 4, (m[1][2] + m[2][1]) / s, (m[0][2] - m[2][0]) / s]; }
    s = Math.sqrt(1 + m[2][2] - m[0][0] - m[1][1]) * 2; return [(m[0][2] + m[2][0]) / s, (m[1][2] + m[2][1]) / s, s / 4, (m[1][0] - m[0][1]) / s];
  };
  // the part of a turn that only twists about v
  const twist = (q, v) => { const d = q[0] * v[0] + q[1] * v[1] + q[2] * v[2], t = [v[0] * d, v[1] * d, v[2] * d, q[3]], l = Math.hypot(...t); return l < 1e-6 ? ONE : t.map((x) => x / l); };

  /* ---------- his joints, standing still ---------- */
  const J = { pel: [0, .93, 0], spine: [0, 1.06, -.02], neck: [0, 1.5, -.015], girdle: [.05, 1.40, -.015], sh: [.205, 1.425, -.01], el: [.28, 1.135, -.02], wr: [.326, .895, .03], kn: [.346, .795, .052], grip: [.314, .803, .052], hip: [.088, .93, 0], knee: [.116, .515, .002], an: [.13, .1, -.022] };
  const on = (v, sd) => [v[0] * sd, v[1], v[2]];
  // reach: from a to b with two bones; the joint between goes to the side of `pole`
  const reach = (a, b, l1, l2, pole) => {
    let d = sub(b, a), D = len(d); const dir = unit(d); D = Math.min(D, (l1 + l2) * .9995); const k = (l1 * l1 - l2 * l2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)), side = unit(sub(pole, mul(dir, dot(pole, dir)))), mid = add(a, add(mul(dir, k), mul(side, h)));
    return { mid, end: add(a, mul(dir, D)), hinge: unit(cross(side, dir)) };
  };
  const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], L1 = len(sub(J.el, J.sh)), L2 = len(sub(J.wr, J.el)), T1 = len(sub(J.knee, J.hip)), T2 = len(sub(J.an, J.knee)), HAND = sub(J.grip, J.wr);
  /* Where a body point is when he stands like p (without the arms and legs). */
  const trunk = (p) => { const root = axis(X, p.lean || 0), spine = then(axis(X, p.bow || 0), axis(Y, p.yaw || 0)); return { root, spine, at: (v) => add(p.pel, turn(root, sub(v, J.pel))), up: (v) => add(p.pel, turn(root, sub(add(J.spine, turn(spine, sub(v, J.spine))), J.pel))) }; };
  // the same, the other way round: where his hips are when a point of his chest is at `to`
  const hipsFor = (p, v, to) => sub(to, trunk({ ...p, pel: [0, 0, 0] }).up(v));
  /* p: { pel, lean, bow, yaw, look, lift, fwd; for each side (L and R may differ: p.L, p.R):
          feet  foot: [x, y, z] of the ankle with the knee towards `knee`, or thigh and shin as angles (0 down, 90 forward) and `open` (knees apart)
                `out` toes out and `sole` toes down on the ground, or `ankle` against the shin
          arms  hand: where the bar lies in it, elbow: where the elbow goes; or u and f, the directions of upper arm and forearm
                finger: where the hand points, thumb, curl: how closed }
     All of it is written for his left side (x to the outside) and mirrored. Angles in radians.
     -> 23 turns in the order of the shader, where he stands, where his hands are, and how far a hand or foot is from where it should be. */
  const solve = (p) => {
    const Q = new Array(23), { root, spine, at, up } = trunk(p), chest = then(root, spine), hands = [], off = [], bend = [];
    Q[18] = then(axis(X, p.look || 0), axis(Y, p.face || 0)); Q[19] = spine; Q[20] = root;
    for (const s of [0, 1]) {
      const a = { ...p, ...(s ? p.L : p.R) }, sd = s ? 1 : -1, o = s * 9, e = (k) => on(J[k], sd);
      // arm
      const gq = then(axis(Z, sd * rad(34) * (a.lift || 0)), axis(Y, -sd * (a.fwd || 0))), tq = then(chest, gq), S = up(add(e('girdle'), turn(gq, sub(e('sh'), e('girdle'))))), r1 = sub(e('el'), e('sh')), r2 = sub(e('wr'), e('el')), hr = [-1, 0, 0];
      const GH = (f) => lay(frame(sub(e('kn'), e('wr')), Z), frame(on(f, sd), on(a.thumb || [-1, 0, 0], sd))), palm = on(HAND, sd); let m, W, gh, hinge;
      if (a.u) { const u = unit(on(a.u, sd)), f = unit(on(a.f, sd)), h = cross(u, f); m = add(S, mul(u, L1)); W = add(m, mul(f, L2)); hinge = len(h) > .03 ? unit(h) : [-1, 0, 0]; gh = GH(a.finger || a.f); hands[s] = add(W, turn(gh, palm)); off.push(0); }
      else { gh = GH(a.finger); hands[s] = on(a.hand, sd); const w = sub(hands[s], turn(gh, palm)), r = reach(S, w, L1, L2, on(a.elbow, sd)); m = r.mid; W = r.end; hinge = r.hinge; off.push(len(sub(w, W))); }
      const G1 = lay(frame(r1, hr), frame(sub(m, S), hinge)), G2 = lay(frame(r2, hr), frame(sub(W, m), hinge));
      Q[21 + s] = gq; const qs = then(inv(tq), G1), tw = twist(qs, unit(r1)), qw = then(inv(G2), gh), t2 = inv(twist(inv(qw), unit(r2)));
      Q[o] = axis(Z, -sd * (a.curl == null ? 2.1 : a.curl)); Q[o + 1] = then(inv(t2), qw); Q[o + 2] = t2; Q[o + 3] = then(inv(G1), G2); Q[o + 4] = tw; Q[o + 5] = then(qs, inv(tw));
      hands[s] = { p: hands[s], q: then(gh, axis(Y, -Math.PI / 2)), S, m, W };
      // leg
      const H = at(e('hip')), l1 = sub(e('knee'), e('hip')), l2 = sub(e('an'), e('knee')); let k, A, lh;
      if (a.thigh != null) { const fw = [sd * Math.sin(a.open || 0), 0, Math.cos(a.open || 0)], dir = (w) => add(mul(fw, Math.sin(w)), [0, -Math.cos(w), 0]); k = add(H, mul(dir(a.thigh), T1)); A = add(k, mul(dir(a.shin), T2)); lh = unit(cross(fw, [0, -1, 0])); off.push(0); }
      else { const to = on(a.foot, sd), r = reach(H, to, T1, T2, on(a.knee, sd)); k = r.mid; A = r.end; lh = r.hinge; off.push(len(sub(to, A))); }
      const K1 = lay(frame(l1, X), frame(sub(k, H), lh)), K2 = lay(frame(l2, X), frame(sub(A, k), lh));
      Q[o + 6] = a.ankle != null ? axis(X, a.ankle) : then(inv(K2), then(axis(Y, sd * (a.out || 0)), axis(X, a.sole || 0))); Q[o + 7] = then(inv(K1), K2); Q[o + 8] = then(inv(root), K1);
      hands[s].knee = k; hands[s].foot = A; bend.push(Math.round(180 - Math.acos(Math.max(-1, Math.min(1, dot(unit(sub(k, H)), unit(sub(A, k)))))) / Math.PI * 180));
    }
    return { q: Q.map(near), at: sub(p.pel, J.pel), R: hands[0], L: hands[1], off, bend, up, root: at };
  };

  /* what he holds: 0 the bar, 1 and 2 what is in his right and left hand, 3 to 5 parts of a machine; lines are cables */
  const NONE = { p: [0, 0, 0], q: ONE };
  const poseOf = (m, s) => {
    const p = m.pose(s), r = solve(p), mid = mix(r.R.p, r.L.p, .5), x = (m.parts && m.parts(s, r, p)) || {}, parts = [{ p: p.bar || mid, q: p.barq || ONE }, r.R, r.L, x[3] || NONE, x[4] || NONE, x[5] || NONE].map((k) => ({ p: k.p, q: k.q || ONE })), lines = (x.lines || []).slice(0, 3); while (lines.length < 3) lines.push([[0, 0, 0], [0, 0, 0]]);
    return { q: r.q, at: r.at, parts, lines, r, p };
  };

  /* ================= The picture ================= */
  const head = `#version 300 es
  precision highp float;uniform vec4 cam,view;uniform vec2 px;uniform vec2 mid;uniform float t;
  vec3 hash(float i){return fract(sin(i*vec3(12.9898,78.233,37.719))*43758.5453);}
  vec3 spin(vec3 p){p=vec3(p.x*view.x+p.z*view.y,p.y,p.z*view.x-p.x*view.y);return vec3(p.x,p.y*view.z-p.z*view.w,p.z*view.z+p.y*view.w);}
  vec4 put(vec3 q){float w=(5.-q.z)/5.;vec2 s=cam.xy+vec2(q.x,-q.y)*cam.z/w;return vec4((s/px*2.-1.)*vec2(1.,-1.)*w,(-q.z*.3)*w,w);}`;
  const V = head + `
  layout(location=0)in vec3 p0;layout(location=1)in vec3 n0;layout(location=2)in vec3 c;layout(location=3)in vec2 g;
  uniform vec4 q[23],kq[6];uniform vec3 at,kp[6],ca[3],cb[3];uniform float pass,dpr,push,show2;out vec3 C;out vec2 R;
  vec3 P,M;float sd,fold=0.;
  vec3 rot(vec4 k,vec3 v){return v+2.*cross(k.xyz,cross(k.xyz,v)+k.w*v);}
  void go(vec3 o,vec4 k,float w){k=normalize(mix(vec4(0.,0.,0.,1.),k,w));o.x*=sd;P=rot(k,P-o)+o;M=rot(k,M);}
  void pose(){float x=abs(P.x),y=P.y,z=P.z,th=y>1.3?.18:.18+(1.3-y)*.16;sd=P.x<0.?-1.:1.;int o=P.x<0.?0:9;
  float arm=smoothstep(th-.035,th+.035,x)*(1.-smoothstep(1.35,1.50,y)),leg=(1.-smoothstep(.80,.985,y-z*.25))*(1.-arm);
  fold=arm*(1.-arm)*4.*abs(q[o==0?21:22].z)*2.6;if(arm>0.){go(vec3(.346,.795,.052),q[o],(1.-smoothstep(.770,.800,y))*arm);go(vec3(.326,.895,.03),q[o+1],(1.-smoothstep(.870,.915,y))*arm);go(vec3(.326,.895,.03),q[o+2],(1.-smoothstep(.90,1.11,y))*arm);
  go(vec3(.28,1.135,-.02),q[o+3],(1.-smoothstep(1.07,1.20,y))*arm);go(vec3(.28,1.135,-.02),q[o+4],(1.-smoothstep(1.16,1.40,y))*arm);go(vec3(.205,1.425,-.01),q[o+5],arm);}
  go(vec3(.05,1.40,-.015),q[o==0?21:22],max(arm,smoothstep(.05,.19,x)*smoothstep(1.12,1.36,y)*(1.-smoothstep(1.50,1.58,y))));
  if(leg>0.){go(vec3(.13,.1,-.022),q[o+6],(1.-smoothstep(.06,.115,y))*leg);go(vec3(.116,.515,.002),q[o+7],(1.-smoothstep(.43,.60,y))*leg);go(vec3(.088,.93,0.),q[o+8],leg);}
  sd=1.;go(vec3(0.,1.5,-.015),q[18],smoothstep(1.5,1.6,y)*(1.-arm));go(vec3(0.,1.06,-.02),q[19],max(smoothstep(.98,1.22,y),arm)*(1.-leg));go(vec3(0.,.93,0.),q[20],1.);P+=at;}
  void main(){float l=length(n0),solid=smoothstep(.55,.95,l);vec3 h=hash(float(gl_VertexID)+1.);P=p0;M=n0;float fade=1.;
  if(g.y<.5){pose();P+=.0016*sin(t*(.6+h)+h.yzx*40.);}else if(g.y<9.5){fade=show2;if(g.y>6.5){int i=int(g.y-6.5);P=mix(ca[i],cb[i],p0.x);}else if(g.y>1.5){int i=int(g.y-1.5);P=rot(kq[i],P)+kp[i];M=rot(kq[i],M);}}
  vec3 k=spin(P-vec3(0.,mid.x,mid.y)),m=spin(M);float f=dot(m,normalize(vec3(0.,0.,5.)-k))/max(l,.001);
  if(pass<.5){k.z-=.03;gl_Position=put(k);gl_PointSize=cam.z*(g.y<.5?.029:l>1.2?.05:.024)*dpr;C=vec3(0.);R=vec2(1.);if(f<-.1||solid<.5||fade<.5)gl_Position=vec4(2.,2.,2.,1.);return;}
  gl_Position=put(k);float w=gl_Position.w,rim=1.-max(f,0.),lit=mix(1.,smoothstep(-.05,.25,f)*(.46+.80*rim*rim),solid)*fade;lit*=.72+.56*h.z;
  float hot=step(.6,g.x)*step(g.y,.5);lit*=(1.+hot*push*.45)*(1.-hot*abs(q[p0.x<0.?21:22].z)*1.3)*(1.-min(.55,fold));
  float core=clamp(cam.z/270.,.8,1.7)*(.62+.40*g.x+.30*h.y)/w,halo=2.+4.6*g.x;R=vec2(core,halo)*dpr;gl_PointSize=(core+halo)*2.*dpr+2.;C=c*lit;if(lit<.02||c.x+c.y<.004)gl_Position=vec4(2.,2.,2.,1.);}`;
  const F = `#version 300 es
  precision highp float;in vec3 C;in vec2 R;uniform float pass,dpr;out vec4 o;
  void main(){vec2 q=gl_PointCoord-.5;if(pass<.5){if(dot(q,q)>.25)discard;o=vec4(0.);return;}float d=length(q)*((R.x+R.y)*2.+2.),h=d/R.y;o=vec4(C*(smoothstep(R.x+.5*dpr,R.x-.5*dpr,d)+.26*exp(-h*h*3.2)),1.);}`;
  const floor = () => { const out = []; for (let r = .18; r < .95; r += .07) for (let i = 0, n = Math.round(r * 110); i < n; i++) { const a = i / n * TAU + r * 9; out.push([Math.cos(a) * r, 0, .03 + Math.sin(a) * r, 0, 0, 0, ...mul([.96, .94, .9], .20 * (1 - r / 1)), .05, 10]); } return out; };
  const RED = [1, .15, .17], DEEP = [.62, .07, .10], BONE = [.96, .94, .9];

  function makeStage(cv, body) {
    const gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' }); if (!gl) throw new Error('no 3D here');
    const base = floor(), K = 11; let P, at, buf, dots = null, n = 0; const u = (k) => k in at ? at[k] : at[k] = gl.getUniformLocation(P, k);
    const setup = () => {
      P = gl.createProgram(); at = {}; buf = gl.createBuffer();
      for (const [type, src] of [[gl.VERTEX_SHADER, V], [gl.FRAGMENT_SHADER, F]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(P, s); }
      gl.linkProgram(P); gl.bindBuffer(gl.ARRAY_BUFFER, buf); [[3, 0], [3, 3], [3, 6], [2, 9]].forEach(([k, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, k, gl.FLOAT, false, K * 4, o * 4); }); gl.blendFunc(gl.ONE, gl.ONE);
      if (dots) gl.bufferData(gl.ARRAY_BUFFER, dots, gl.STATIC_DRAW);
    };
    const v = { a: 0, tip: .08, mid: .93, midz: 0, t: 0, push: 0, show: 1, tall: 2, wide: 1.5, sharp: 1.75, pose: null };
    setup();
    cv.addEventListener('webglcontextlost', (e) => e.preventDefault()); // the phone took the graphics memory back: it returns by itself
    cv.addEventListener('webglcontextrestored', () => { setup(); v.draw(); });
    // his muscles for this exercise, and what he uses for it
    v.paint = (work, things) => {
      const all = [...base, ...things]; n = body.length + all.length; dots = new Float32Array(n * K);
      body.forEach((b, i) => { const on = work[b[6]] || 0, shade = .10 + 1.02 * Math.pow(b[7], 2.3), c = on === 1 ? mul(RED, .16 + 1.02 * shade) : on ? mul(mix(DEEP, RED, .1), .14 + .82 * shade) : mul(BONE, (b[6] ? .62 : .46) * shade); dots.set([...b.slice(0, 6), ...c, on === 1 ? .62 : on ? .3 : .12, 0], i * K); });
      all.forEach((e, i) => dots.set(e, (body.length + i) * K)); gl.bufferData(gl.ARRAY_BUFFER, dots, gl.STATIC_DRAW);
    };
    v.draw = () => {
      const r = Math.min(devicePixelRatio || 1, v.sharp), W = cv.clientWidth, H = cv.clientHeight, w = Math.round(W * r), h = Math.round(H * r); if (!w || !h || !v.pose) return; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      const scale = Math.min(W * .94 / v.wide, H * .96 / v.tall), p = v.pose; gl.viewport(0, 0, w, h); gl.depthMask(true); gl.clearColor(.0392, .0392, .0431, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(P);
      gl.uniform4f(u('view'), Math.cos(v.a), Math.sin(v.a), Math.cos(v.tip), Math.sin(v.tip)); gl.uniform2f(u('px'), W, H); gl.uniform1f(u('dpr'), r); gl.uniform1f(u('t'), v.t); gl.uniform4f(u('cam'), W / 2, H / 2, scale, 0); gl.uniform2f(u('mid'), v.mid, v.midz); gl.uniform4fv(u('q'), p.q.flat()); gl.uniform3f(u('at'), ...p.at);
      gl.uniform4fv(u('kq'), p.parts.flatMap((k) => k.q)); gl.uniform3fv(u('kp'), p.parts.flatMap((k) => k.p)); gl.uniform3fv(u('ca'), p.lines.flatMap((k) => k[0])); gl.uniform3fv(u('cb'), p.lines.flatMap((k) => k[1])); gl.uniform1f(u('push'), v.push); gl.uniform1f(u('show2'), v.show);
      // first what hides what, then the light
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.colorMask(false, false, false, false); gl.uniform1f(u('pass'), 0); gl.drawArrays(gl.POINTS, 0, n); gl.colorMask(true, true, true, true); gl.depthMask(false); gl.enable(gl.BLEND); gl.uniform1f(u('pass'), 1); gl.drawArrays(gl.POINTS, 0, n);
    };
    return v;
  }

  /* ================= What he trains with, as dots: bars, dumbbells, benches, cables, machines =================
     Each piece belongs to a part: none stands still, 0 moves with the bar, 1 and 2 with his right and left hand, 3 to 5 with a machine. */
  const kit = (draw) => {
    const out = []; let kind = 1;
    const dot = (p, n, v, glow) => { out.push([...p, ...n, ...mul(BONE, v), glow, kind]); };
    const around = (a, b) => { const d = unit(sub(b, a)), x = unit(cross(d, Math.abs(d[1]) < .9 ? [0, 1, 0] : X)); return [d, x, cross(d, x)]; };
    const K = {
      on: (part) => { kind = part == null ? 1 : part + 2; return K; },
      // a thin tube, seen through
      rod: (a, b, r = .014, v = .34, gap = .0075) => { const [, x, y] = around(a, b), n = Math.ceil(len(sub(b, a)) / gap); for (let i = 0; i <= n; i++) { const w = i * 2.4, c = mix(a, b, i / n); dot(add(c, add(mul(x, Math.cos(w) * r), mul(y, Math.sin(w) * r))), [0, 0, 0], v, .14); } return K; },
      // a thick roller that hides what is behind it
      roll: (a, b, r = .05, v = .3) => {
        const [d, x, y] = around(a, b), L = len(sub(b, a)), n = Math.max(2, Math.round(L / .026)), m = Math.round(TAU * r / .024);
        for (let i = 0; i <= n; i++) for (let j = 0; j < m; j++) { const w = (j + (i % 2) / 2) / m * TAU, o = add(mul(x, Math.cos(w)), mul(y, Math.sin(w))); dot(add(mix(a, b, i / n), mul(o, r)), mul(o, 1.3), i === 0 || i === n ? v * 2 : v * .8, .1); }
        for (const [c, q] of [[a, -1], [b, 1]]) for (const k of [.35, .7]) for (let j = 0; j < m * k; j++) { const w = j / (m * k) * TAU; dot(add(c, mul(add(mul(x, Math.cos(w)), mul(y, Math.sin(w))), r * k)), mul(d, q * 1.3), v, .08); } return K;
      },
      // a round plate; `dir` is the way it faces
      disc: (c, r = .205, dir = X, v = 1, half = .016) => {
        const [, x, y] = around([0, 0, 0], dir), d = unit(dir);
        for (const [k, n, w] of [[1, 110, .95], [.9, 90, .30], [.72, 74, .20], [.54, 56, .20], [.36, 38, .24], [.16, 20, .55]]) { const m = Math.max(8, Math.round(n * r / .205)); for (let i = 0; i < m; i++) { const a = i / m * TAU, o = add(mul(x, Math.cos(a)), mul(y, Math.sin(a))); for (const f of k === 1 ? [0] : [-1, 1]) dot(add(c, add(mul(d, f * half), mul(o, r * k))), k === 1 ? o : mul(d, f), w * v, k === 1 ? .3 : .08); } } return K;
      },
      bar: (r = .205, half = .75, grip = .575) => { K.rod([-half, 0, 0], [half, 0, 0], .013, .62, .005); for (const s of [-1, 1]) for (const x of [grip, grip + .042]) K.disc([s * x, 0, 0], r); return K; },
      bell: () => { K.rod([-.07, 0, 0], [.07, 0, 0], .013, .62, .005); for (const s of [-1, 1]) for (const [x, r] of [[.082, .052], [.108, .06], [.134, .052]]) K.disc([s * x, 0, 0], r, X, .8, .008); return K; },
      bells: () => K.on(1).bell().on(2).bell().on(),
      // an upholstered block: middle, size, tilted about x
      pad: (c, [w, h, d], tilt = 0, v = .3) => {
        const q = axis(X, rad(tilt)), g = .034, N = (s) => Math.max(1, Math.round(s / g)), face = (ax, a, b, sg) => { const S = [w, h, d], na = N(S[a]), nb = N(S[b]);
          for (let i = 0; i <= na; i++) for (let j = 0; j <= nb; j++) { const edge = i === 0 || j === 0 || i === na || j === nb, p = [0, 0, 0], n = [0, 0, 0]; p[ax] = sg * S[ax] / 2; p[a] = (i / na - .5) * S[a]; p[b] = (j / nb - .5) * S[b]; n[ax] = sg * 1.5; dot(add(c, turn(q, p)), turn(q, n), edge ? v * 1.9 : v * .55, edge ? .16 : .05); } };
        for (const sg of [-1, 1]) { face(0, 1, 2, sg); face(1, 0, 2, sg); face(2, 0, 1, sg); } return K;
      },
      cable: (i, v = .5) => { const was = kind; kind = 7 + i; for (let k = 0; k <= 110; k++) dot([k / 110, 0, 0], [0, 0, 0], v, .1); kind = was; return K; },
      wheel: (c, r = .05, dir = X) => K.disc(c, r, dir, .6, .01),
      // put together
      bench: (from, to, top, x = 0) => { K.pad([x, top - .035, (from + to) / 2], [.27, .07, to - from]); for (const z of [from + .14, to - .14]) { K.rod([x, .02, z], [x, top - .07, z], .02, .22); K.rod([x - .2, .02, z], [x + .2, .02, z], .016, .22); } return K; },
      tower: (z, top, x = 0) => { K.rod([x - .1, 0, z], [x - .1, top, z], .016, .2); K.rod([x + .1, 0, z], [x + .1, top, z], .016, .2); K.rod([x - .1, top, z], [x + .1, top, z], .016, .2); for (let i = 0; i < 7; i++) K.rod([x - .085, .1 + i * .045, z], [x + .085, .1 + i * .045, z], .012, .3); return K; }
    };
    if (draw) draw(K); return out;
  };

  /* ================= The movements =================
     Each pose is a function of s: 0 at the start, 1 at the far end. Written for his left side (x to the outside) and mirrored; L and R
     only where the sides differ. Lengths in metres, he is 1.80 tall. Positions follow the start and end photos of the public-domain Free
     Exercise DB and published coaching notes; no trainer has checked them.
     steps: [word, what to do, seconds, from s, to s], the last one without words is the pause before the next time; still: the moment that
     shows it best (share of the first step), for people who want less motion. */
  const D = rad, { sin, cos, sqrt, PI } = Math;
  const arc = (d) => [0, -cos(D(d)), sin(D(d))]; // 0 down, 90 forward, 180 up
  const CHEST = [0, 1.425, -.01], FEET = { foot: [.13, .1, -.022], out: D(8), knee: [.1, 0, 1] };
  const hang = (p, S) => { p.pel = hipsFor(p, CHEST, S); return p; }; // hips follow from where the shoulders are
  const rise = (a, b, c) => (s) => mix(a, b, c ? ss(c[0], c[1], s) : s);
  const ball = (x, y, z, pitch) => add([x, y, z], mul(turn(axis(X, pitch), [0, -.085, .115]), -1)); // the ankle, when he stands on the ball of the foot at x, y, z
  // a back pad that touches his back: h up the spine, off = half the thickness plus how soft it is
  const rest = (K, p, size, h, off) => { const c = trunk(p).up([0, h, -.115 - size[2] / 2 + (off || .008)]); return K.pad([0, c[1], c[2]], size, p.lean * 180 / PI); };
  const LIFTS = {
    /* ---------- legs ---------- */
    squat: { name: 'Barbell back squat', main: 'Quads & legs', still: 1, help: 'Glutes', work: { 6: 1, 8: .5 }, turn: 38, tall: 2.0, mid: .93,
      steps: [['Down', 'Hips back, knees over your toes.', 2.1, 0, 1], ['Hold', 'Thighs level, back straight.', .45, 1, 1], ['Up', 'Push through your whole foot.', 1.3, 1, 0], [0, 0, .8, 0, 0]], effort: 2,
      kit: (K) => K.on(0).bar(),
      pose: (s) => { const lean = D(mix(5, 40, ss(0, 1, s * .9 + .05))), p = { pel: [0, mix(.925, .475, s), 0], lean, bow: D(-4), look: -lean * .55, foot: [.185, .1, -.02], out: D(16), knee: [.34, 0, 1] }, b = trunk(p).up([0, 1.492, -.088]);
        p.pel[2] += .03 - b[2]; const bar = [b[0], b[1], .03]; return { ...p, bar, hand: [.335, bar[1], bar[2]], finger: [.15, .92, .38 - .5 * lean], elbow: [.30, -1, -.55 - lean * .5] }; } },
    legpress: { name: 'Leg press', main: 'Quads & legs', still: .5, help: 'Glutes', work: { 6: 1, 8: .5 }, turn: 54, tall: 1.72, mid: .68, midz: .24, wide: 1.98, tip: .12,
      steps: [['Down', 'Bend your knees toward your chest.', 2, 0, 1], ['Hold', 'Lower back stays on the seat.', .4, 1, 1], ['Push', 'Push with your whole foot.', 1.3, 1, 0], [0, 0, .6, 0, 0]], effort: 2,
      kit: (K) => { K.on(3).pad([0, 0, 0], [.52, .045, .44], 45, .34); for (const s of [-1, 1]) for (const x of [.33, .372]) K.disc([s * x, .15, .15], .15); K.on(); for (const s of [-1, 1]) K.rod([s * .29, .30, -.02], [s * .29, 1.32, 1.0], .018, .26).rod([s * .29, 1.32, 1.0], [s * .29, 0, 1.0], .018, .18).rod([s * .29, .02, -.5], [s * .29, .02, 1.0], .018, .18).rod([s * .2, .02, .1], [s * .2, .18, .1], .018, .2).rod([s * .15, .02, -.42], [s * .15, .58, -.42], .018, .2); rest(K, LIFTS.legpress.pose(0), [.36, .70, .07], 1.34); K.pad([0, .20, .08], [.38, .07, .32], -12); },
      pose: (s) => { const k = .37 * s * Math.SQRT1_2; return { pel: [0, .335, .05], lean: D(-52), bow: D(4), look: D(24), foot: [.14, .908 - k, .625 - k], sole: D(-135), out: D(6), knee: [.25, .8, -.6], hand: [.285, .30, .06], finger: [0, -.6, .8], thumb: [-.2, .8, .6], elbow: [.6, -.2, -1] }; },
      parts: (s, r) => ({ 3: { p: [0, r.L.foot[1] + .085, r.L.foot[2] + .085] } }) },
    lunge: { name: 'Reverse lunge', main: 'Quads & legs', still: 1, help: 'Glutes', work: { 6: 1, 8: .5 }, turn: 62, tall: 2.0, mid: .9, midz: -.12,
      steps: [['Back', 'Step back and lower your back knee.', 1.7, 0, 1], ['Hold', 'Knee just above the floor.', .35, 1, 1], ['Up', 'Push through your front foot.', 1.2, 1, 0], [0, 0, .7, 0, 0]], effort: 2,
      kit: (K) => K.bells(),
      pose: (s) => ({ pel: [0, mix(.925, .565, s), mix(.07, -.275, s)], lean: D(mix(1, 9, s)), bow: D(-2), look: D(-3), out: D(3),
        R: { foot: [.105, .1, .09], knee: [.06, 0, 1] }, L: { foot: [.105, .1 + .1 * ss(.55, 1, s) + .09 * sin(PI * s), mix(.09, -.715, s)], sole: D(56) * ss(.1, .9, s), knee: [.04, -.55, 1] },
        u: [.18, -1, .02], f: [.05, -1, .09], thumb: [0, 0, 1] }) },
    bulgarian: { name: 'Bulgarian split squat', main: 'Quads & legs', still: 1, help: 'Glutes', work: { 6: 1, 8: .5 }, turn: 62, tall: 2.0, mid: .9, midz: -.18, wide: 1.6,
      steps: [['Down', 'Straight down, foot on the bench.', 1.9, 0, 1], ['Hold', 'Front thigh level with the floor.', .4, 1, 1], ['Up', 'Push through your front foot.', 1.2, 1, 0], [0, 0, .6, 0, 0]], effort: 2,
      kit: (K) => { K.bells().pad([0, .395, -.72], [.72, .07, .26]); for (const s of [-1, 1]) K.rod([s * .27, .02, -.72], [s * .27, .36, -.72], .02, .22).rod([s * .27, .02, -.86], [s * .27, .02, -.58], .016, .22); },
      pose: (s) => ({ pel: [0, mix(.895, .565, s), mix(.03, -.135, s)], lean: D(mix(5, 20, s)), bow: D(-3), look: D(-8), out: D(3),
        R: { foot: [.1, .1, .13], knee: [.06, 0, 1] }, L: { foot: [.11, .497, -.60], sole: D(146), knee: [.05, -.8, .6] }, u: [.18, -1, .0], f: [.05, -1, .07], thumb: [0, 0, 1] }) },
    legext: { name: 'Leg extension', main: 'Quads & legs', still: 1, work: { 6: 1 }, turn: 58, tall: 1.72, mid: .78, midz: .26, wide: 1.72,
      steps: [['Up', 'Straighten your knees smoothly.', 1.2, 0, 1], ['Hold', 'Squeeze your thighs at the top.', .6, 1, 1], ['Down', 'Lower slowly, don’t drop it.', 2, 1, 0], [0, 0, .4, 0, 0]], effort: 0,
      kit: (K) => { K.on(3).roll([-.2, -.345, .09], [.2, -.345, .09], .05); for (const s of [-1, 1]) K.rod([s * .235, 0, 0], [s * .235, -.345, .09], .016, .34); K.rod([-.235, -.345, .09], [.235, -.345, .09], .012, .3).on(); K.pad([0, .47, .07], [.40, .07, .36]).pad([0, .945, -.235], [.36, .62, .07], -14); for (const s of [-1, 1]) K.rod([s * .235, .60, .416], [s * .235, .43, .1], .018, .24).rod([s * .2, .44, -.06], [s * .2, .02, -.06], .018, .22).rod([s * .2, .44, .2], [s * .2, .02, .2], .018, .22).rod([s * .2, .02, -.3], [s * .2, .02, .3], .018, .22); },
      pose: (s) => ({ pel: [0, .60, 0], lean: D(-14), look: D(10), thigh: D(90), shin: D(mix(-10, 82, s)), ankle: D(mix(0, -6, s)), hand: [.26, .47, .02], finger: [0, -.9, .3], thumb: [-.1, .3, 1], elbow: [.35, 0, -1] }),
      parts: (s) => ({ 3: { p: [0, .60, .416], q: axis(X, -D(mix(-10, 82, s))) } }) },
    deadlift: { name: 'Deadlift', main: 'Back', still: .15, help: 'Hamstrings and glutes', work: { 2: 1, 7: .5, 8: .5 }, turn: 62, tall: 2.02, mid: .88, midz: -.02, wide: 1.6,
      steps: [['Lift', 'Push the floor away, bar close.', 1.5, 0, 1], ['Stand', 'Hips through, shoulders back.', .6, 1, 1], ['Down', 'Hips back first, then bend your knees.', 1.8, 1, 0], [0, 0, .6, 0, 0]], effort: 0,
      kit: (K) => K.on(0).bar(),
      pose: (s) => { const bar = [0, mix(.212, .795, s), mix(.085, .112, ss(.5, 1, s))], lean = D(mix(63, -2, ss(.22, 1, s))), z = mix(.125, -.008, ss(.25, 1, s)) , p = { lean, bow: D(-2), look: -lean * .45, foot: [.125, .1, -.022], out: D(10), knee: [.16, 0, 1] };
        hang(p, [0, bar[1] + sqrt(.632 * .632 - .07 * .07 - (z - bar[2]) ** 2), z]); return { ...p, bar, hand: [.272, bar[1], bar[2]], finger: [0, -1, .02], elbow: [.3, 0, -1] }; } },
    rdl: { name: 'Romanian deadlift', main: 'Hamstrings', still: 1, help: 'Glutes', work: { 7: 1, 8: .5 }, turn: 112, tall: 2.02, mid: .9, midz: -.08, wide: 1.6,
      steps: [['Down', 'Push your hips back, knees soft.', 2.1, 0, 1], ['Hold', 'Back flat, bar at your shins.', .35, 1, 1], ['Up', 'Drive your hips forward.', 1.3, 1, 0], [0, 0, .6, 0, 0]], effort: 2,
      kit: (K) => K.on(0).bar(),
      pose: (s) => { const lean = D(mix(-1, 71, s)), back = D(mix(0, 24, s)), leg = mix(.828, .815, s), p = { pel: [0, .1 + leg * cos(back), -.022 - leg * sin(back) + .018 * (1 - s)], lean, bow: D(-3), look: -lean * .35, foot: [.12, .1, -.022], out: D(6), knee: [.1, 0, 1] }, S = trunk(p).up(CHEST), z = mix(.112, .092, s), bar = [0, S[1] - sqrt(.632 * .632 - .07 * .07 - (S[2] - z) ** 2), z];
        return { ...p, bar, hand: [.272, bar[1], bar[2]], finger: [0, -1, .02], elbow: [.3, 0, -1] }; } },
    legcurl: { name: 'Lying leg curl', main: 'Hamstrings', still: .6, help: 'Calves', work: { 7: 1, 9: .5 }, turn: 62, tall: 1.5, mid: .62, midz: -.03, wide: 1.95, tip: .2,
      steps: [['Curl', 'Pull your heels toward your glutes.', 1.2, 0, 1], ['Hold', 'Hips stay down on the pad.', .5, 1, 1], ['Down', 'Lower slowly until almost straight.', 2, 1, 0], [0, 0, .4, 0, 0]], effort: 0,
      kit: (K) => { K.on(3).roll([-.2, -.335, -.115], [.2, -.335, -.115], .05); for (const s of [-1, 1]) K.rod([s * .235, 0, 0], [s * .235, -.335, -.115], .016, .34); K.on().pad([0, .505, .14], [.42, .07, .94]); for (const s of [-1, 1]) K.rod([s * .235, .645, -.416], [s * .235, .46, -.25], .018, .24).rod([s * .18, .46, -.2], [s * .18, .02, -.2], .018, .22).rod([s * .18, .46, .5], [s * .18, .02, .5], .018, .22).rod([s * .18, .02, -.35], [s * .18, .02, .62], .018, .22).rod([s * .18, .4, .5], [s * .25, .4, .74], .014, .3); },
      pose: (s) => ({ pel: [0, .638, 0], lean: D(90), bow: D(-3), look: D(-22), thigh: D(-90), shin: D(mix(-96, -200, s)), ankle: D(mix(8, -6, s)), hand: [.25, .40, .70], finger: [-.1, -.5, .8], thumb: [-1, 0, 0], elbow: [1, -.6, .1] }),
      parts: (s) => ({ 3: { p: [0, .638, -.416], q: axis(X, -D(mix(-96, -200, s))) } }) },
    thrust: { name: 'Barbell hip thrust', main: 'Glutes & hips', still: 1, help: 'Hamstrings', work: { 8: 1, 7: .5 }, turn: 50, tall: 1.5, mid: .5, midz: .05, wide: 1.8, tip: .16,
      steps: [['Up', 'Drive your hips up, chin tucked.', 1.1, 0, 1], ['Hold', 'One line from knees to shoulders.', .8, 1, 1], ['Down', 'Lower your hips under control.', 1.7, 1, 0], [0, 0, .4, 0, 0]], effort: 0,
      kit: (K) => { K.on(0).bar().roll([-.17, 0, 0], [.17, 0, 0], .042, .3).on().pad([0, .385, -.42], [1.0, .07, .27]); for (const s of [-1, 1]) K.rod([s * .38, .02, -.42], [s * .38, .35, -.42], .02, .22).rod([s * .38, .02, -.56], [s * .38, .02, -.28], .016, .22); },
      pose: (s) => { const lean = D(mix(-40, -88, s)), p = { lean, bow: D(mix(6, 2, s)), look: D(mix(14, 30, s)), foot: [.15, .1, .50], out: D(10), knee: [.16, 1, .2] }; p.pel = hipsFor(p, [0, 1.33, -.118], [0, .42, mix(-.275, -.32, s)]); const bar = trunk(p).at([0, .935, .135]);
        return { ...p, bar, hand: [.36, bar[1], bar[2]], finger: [-.1, -.25, 1], elbow: [1, -.2, -.5] }; } },
    backext: { name: 'Back extension', main: 'Back', still: .5, help: 'Hamstrings and glutes', work: { 2: 1, 8: .5, 7: .5 }, turn: 62, tall: 1.9, mid: .84, midz: 0, wide: 1.6,
      steps: [['Down', 'Bend at your hips, back flat.', 2, 0, 1], ['Hold', 'Feel the stretch in the back of your legs.', .3, 1, 1], ['Up', 'Rise until your body is one line.', 1.3, 1, 0], [0, 0, .7, 0, 0]], effort: 2,
      kit: (K) => { K.pad([0, .655, .0], [.36, .2, .09], 45).pad([0, .135, -.645], [.46, .03, .24], -45); K.roll([-.2, .30, -.685], [.2, .30, -.685], .045); for (const s of [-1, 1]) K.rod([s * .14, .58, .04], [s * .14, .02, .04], .02, .24).rod([s * .2, .1, -.68], [s * .2, .7, .0], .018, .24).rod([s * .2, .02, -.75], [s * .2, .02, .42], .018, .22); },
      pose: (s) => { const p = { pel: [0, .86, 0], lean: D(mix(43, 112, s)), bow: D(mix(-4, 6, s)), look: D(mix(-4, -14, s)), thigh: D(-45), shin: D(-45), ankle: D(2) }, t = trunk(p); return { ...p, hand: on0(t.up([-.07, 1.36, .17])), finger: [-1, .25, .0], thumb: dirUp(t, [0, 1, 0]), elbow: add(t.up([.35, 1.1, .25]), mul(t.up([.2, 1.42, 0]), -1)), curl: .4 }; } },
    calf: { name: 'Standing calf raise', main: 'Calves', still: 1, work: { 9: 1 }, turn: 128, tall: 2.14, mid: 1.0, midz: 0,
      steps: [['Up', 'Rise onto the balls of your feet.', 1, 0, 1], ['Hold', 'Pause at the top.', .7, 1, 1], ['Down', 'Lower your heels below the step.', 1.8, 1, 0], [0, 0, .5, 0, 0]], effort: 0,
      kit: (K) => K.bells().pad([0, .065, .16], [.62, .13, .24], 0, .34),
      pose: (s) => { const t = D(mix(-15, 30, s)), A = ball(.12, .152, .085, t); return { pel: [0, A[1] + .826, A[2] + .03], lean: D(1), look: 0, foot: A, sole: t, out: D(4), knee: [.05, 0, 1], u: [.18, -1, 0], f: [.05, -1, .07], thumb: [0, 0, 1] }; } },
    abduct: { name: 'Hip abduction', main: 'Glutes & hips', still: 1, work: { 8: 1 }, turn: 148, tall: 1.72, mid: .74, midz: .14, tip: .22,
      steps: [['Open', 'Push your knees apart.', 1, 0, 1], ['Hold', 'Squeeze the sides of your hips.', .7, 1, 1], ['Close', 'Bring them back slowly.', 1.7, 1, 0], [0, 0, .4, 0, 0]], effort: 0,
      kit: (K) => { for (const [k, s] of [[3, -1], [4, 1]]) K.on(k).pad([s * .125, .0, -.05], [.06, .17, .24]).rod([s * .16, -.05, -.05], [s * .16, -.3, -.3], .016, .28); K.on().pad([0, .40, .1], [.40, .07, .40]); for (const s of [-1, 1]) K.rod([s * .16, .36, -.02], [s * .16, .02, -.02], .02, .22).rod([s * .16, .02, -.3], [s * .16, .02, .3], .018, .22); },
      pose: (s) => ({ pel: [0, .53, 0], lean: D(9), bow: D(-4), look: D(-4), thigh: D(88), shin: D(2), open: D(mix(4, 42, s)), ankle: 0, hand: [.22, .43, .10], finger: [0, -.9, .3], thumb: [-.1, .3, 1], elbow: [.5, 0, -1] }),
      parts: (s, r) => ({ 3: { p: r.R.knee, q: axis(Y, -D(mix(4, 40, s))) }, 4: { p: r.L.knee, q: axis(Y, D(mix(4, 40, s))) } }) },
    /* ---------- chest ---------- */
    bench: { name: 'Barbell bench press', main: 'Chest', still: .5, help: 'Triceps', work: { 1: 1, 5: .5 }, turn: 40, tall: 1.62, mid: .66, midz: .12, wide: 1.9, tip: .3,
      steps: [['Down', 'Lower the bar to your lower chest.', 1.9, 0, 1], ['Touch', 'Shoulder blades tight, feet planted.', .3, 1, 1], ['Press', 'Push up and slightly back.', 1.2, 1, 0], [0, 0, .6, 0, 0]], effort: 2,
      kit: (K) => K.on(0).bar().on().bench(-.62, .48, .43),
      pose: (s) => { const bar = [0, mix(1.152, .69, s), mix(-.135, .02, ss(.1, 1, s))]; return { pel: [0, .548, .35], lean: D(-86), bow: D(-8), look: D(8), foot: [.28, .1, .62], out: D(24), knee: [.35, 1, .2], lift: .0, bar, hand: [.335, bar[1], bar[2]], finger: [0, 1, -.22], elbow: [1, -.5, .75] }; } },
    incline: { name: 'Incline dumbbell press', main: 'Chest', still: .6, help: 'Shoulders', work: { 1: 1, 3: .5 }, turn: 40, tall: 1.86, mid: .8, midz: .1, wide: 1.6, tip: .14,
      steps: [['Down', 'Lower to the sides of your upper chest.', 1.9, 0, 1], ['Hold', 'Elbows under your wrists.', .3, 1, 1], ['Press', 'Press up until your arms are straight.', 1.2, 1, 0], [0, 0, .6, 0, 0]], effort: 2,
      kit: (K) => { K.bells().pad([0, .385, .36], [.30, .07, .32], -8); rest(K, LIFTS.incline.pose(0), [.28, .80, .07], 1.33); for (const s of [-1, 1]) K.rod([s * .12, .02, -.3], [s * .05, .62, -.14], .018, .22).rod([s * .12, .02, .4], [s * .05, .35, .36], .018, .22); K.rod([0, .02, -.35], [0, .02, .45], .018, .22).rod([-.22, .02, -.35], [.22, .02, -.35], .018, .22); },
      pose: (s) => ({ pel: [0, .535, .30], lean: D(-52), bow: D(-5), look: D(10), foot: [.25, .1, .66], out: D(18), knee: [.3, 1, .4], hand: [mix(.195, .40, ss(0, .9, s)), mix(1.44, .955, s), mix(-.10, .06, s)], finger: [mix(-.05, .0, s), 1, -.1], thumb: [-1, 0, mix(.05, .35, s)], elbow: [1, -1, .45] }) },
    pushup: { name: 'Push-up', main: 'Chest', still: .4, help: 'Triceps', work: { 1: 1, 5: .5 }, turn: 62, tall: 1.3, mid: .36, midz: .0, wide: 1.95, tip: .16,
      steps: [['Down', 'Lower your chest, body in one line.', 1.7, 0, 1], ['Hold', 'Elbows back, not straight out.', .3, 1, 1], ['Push', 'Push the floor away.', 1.1, 1, 0], [0, 0, .5, 0, 0]], effort: 2,
      pose: (s) => { const A = ball(.09, .064, -.80, D(74)), y = mix(.578, .215, s), t = Math.asin((y - A[1]) / 1.32), p = { lean: PI / 2 - t, bow: D(-1), look: D(-16), thigh: -(PI / 2 - t) - D(1), shin: -(PI / 2 - t) - D(1), ankle: null, foot: A, sole: D(74), knee: [0, 0, 1] };
        p.pel = [0, A[1] + .832 * sin(t) + .005, A[2] + .832 * cos(t) - .004]; return { ...p, thigh: undefined, hand: [.25, .028, .50], finger: [-.05, 0, 1], elbow: [.75, .25, -1], curl: .25 }; } },
    dip: { name: 'Dip', main: 'Chest', still: 1, help: 'Triceps', work: { 1: 1, 5: .5 }, turn: 36, tall: 2.3, mid: 1.15, midz: 0, wide: 1.5,
      steps: [['Down', 'Lean forward a little and lower.', 1.9, 0, 1], ['Hold', 'Upper arms level with the floor.', .3, 1, 1], ['Push', 'Press up until your arms are straight.', 1.3, 1, 0], [0, 0, .6, 0, 0]], effort: 2,
      kit: (K) => { for (const s of [-1, 1]) K.rod([s * .285, 1.12, -.42], [s * .285, 1.12, .34], .019, .6, .005).rod([s * .285, 1.12, -.34], [s * .285, 0, -.34], .019, .24).rod([s * .285, 1.12, .26], [s * .285, 0, .26], .019, .24).rod([s * .285, .02, -.5], [s * .285, .02, .42], .019, .22); },
      pose: (s) => { const p = { lean: D(mix(8, 32, s)), bow: D(mix(0, 4, s)), look: D(mix(-4, -18, s)), lift: mix(-.08, .18, s), thigh: D(mix(4, 16, s)), shin: D(mix(-72, -84, s)), ankle: D(30) }; hang(p, [0, mix(1.745, 1.44, s), mix(.02, .12, s)]); return { ...p, hand: [.285, 1.13, 0], finger: [.72, -.62, .1], thumb: [0, .1, 1], elbow: [.25, 0, -1] }; } },
    fly: { name: 'Cable fly', main: 'Chest', still: .2, help: 'Shoulders', work: { 1: 1, 3: .5 }, turn: 26, tall: 2.0, mid: .94, midz: .1,
      steps: [['Together', 'Bring your hands together in a wide arc.', 1.3, 0, 1], ['Hold', 'Squeeze your chest.', .5, 1, 1], ['Open', 'Open until you feel a light stretch.', 1.9, 1, 0], [0, 0, .4, 0, 0]], effort: 0,
      kit: (K) => K.cable(0).cable(1).on(1).rod([-.06, 0, 0], [.06, 0, 0], .014, .6, .004).on(2).rod([-.06, 0, 0], [.06, 0, 0], .014, .6, .004),
      pose: (s) => { const a = D(mix(94, 9, s)), b = a - D(mix(26, 42, s)); return { pel: [0, .905, 0], lean: D(10), bow: D(-4), look: D(-4), fwd: D(mix(-8, 16, s)), lift: .1, R: { foot: [.12, .1, .17], out: D(8), knee: [.1, 0, 1] }, L: { foot: [.12, .142, -.27], out: D(12), sole: D(16), knee: [.1, 0, 1] }, u: [sin(a), -.30, cos(a)], f: [sin(b), -.10, cos(b)], thumb: [0, 1, .1] }; },
      parts: (s, r) => ({ lines: [[r.R.p, [-1.5, 1.62, -.25]], [r.L.p, [1.5, 1.62, -.25]]] }) },
    /* ---------- back ---------- */
    row: { name: 'Barbell row', main: 'Back', still: 1, help: 'Biceps', work: { 2: 1, 4: .5 }, turn: 118, tall: 1.72, mid: .76,
      steps: [['Up', 'Pull to your stomach, elbows close.', 1.1, 0, 1], ['Hold', 'Squeeze your back.', .55, 1, 1], ['Down', 'Lower it slowly, back still.', 1.9, 1, 0], [0, 0, .5, 0, 0]], effort: 0,
      kit: (K) => K.on(0).bar(),
      pose: (s) => { const p = { pel: [0, .845, -.235], lean: D(mix(58, 55, s)), bow: D(-3), look: D(-28), foot: [.15, .1, -.02], out: D(8), knee: [.12, 0, 1] }, top = trunk(p).up([0, 1.155, .135]), bar = mix([0, .500, .135], top, s); return { ...p, bar, hand: [.30, bar[1], bar[2]], finger: [0, -1, -.05 - .45 * s], elbow: [.22 + .1 * s, .55 * s, -1] }; } },
    pulldown: { name: 'Lat pulldown', main: 'Back', still: .4, help: 'Biceps', work: { 2: 1, 4: .5 }, turn: 146, tall: 2.3, mid: 1.08, midz: .08, wide: 1.5,
      steps: [['Pull', 'Elbows down, bar to your upper chest.', 1.2, 0, 1], ['Hold', 'Chest up, shoulders low.', .5, 1, 1], ['Up', 'Let it rise until your arms are straight.', 1.9, 1, 0], [0, 0, .4, 0, 0]], effort: 0,
      kit: (K) => { K.on(0).rod([-.42, 0, 0], [.42, 0, 0], .014, .62, .005); for (const s of [-1, 1]) K.rod([s * .42, 0, 0], [s * .58, -.06, 0], .014, .62, .005); K.cable(0).on().wheel([0, 2.12, .2]).tower(.62, 2.16).rod([0, 2.14, .62], [0, 2.14, .16], .018, .24).pad([0, .395, .02], [.34, .07, .34]).roll([-.24, .655, .30], [.24, .655, .30], .05); K.rod([0, .02, .02], [0, .36, .02], .03, .22).rod([0, .02, -.2], [0, .02, .62], .018, .22).rod([0, .62, .30], [0, .62, .62], .016, .22); },
      pose: (s) => { const p = { pel: [0, .52, .0], lean: D(mix(-4, -17, ss(0, .7, s))), bow: D(mix(0, -6, s)), look: D(mix(-14, 4, s)), lift: mix(.95, 0, ss(0, .6, s)), foot: [.16, .1, .40], out: D(8), knee: [.2, 1, .6] }; const bar = [0, mix(1.63, 1.075, s), mix(.10, .035, s)]; return { ...p, bar, hand: [.40, bar[1], bar[2]], finger: [.12, 1, .05], elbow: [.8, -1, mix(.1, -.25, s)] }; },
      parts: (s, r, p) => ({ lines: [[add(p.bar, [0, .01, 0]), [0, 2.07, .2]]] }) },
    pullup: { name: 'Pull-up', main: 'Back', still: 1, help: 'Biceps', work: { 2: 1, 4: .5 }, turn: 152, tall: 2.72, mid: 1.3, midz: -.05, wide: 1.5,
      steps: [['Pull', 'Drive your elbows down to your ribs.', 1.3, 0, 1], ['Hold', 'Chin over the bar.', .4, 1, 1], ['Down', 'Lower until your arms are straight.', 1.9, 1, 0], [0, 0, .5, 0, 0]], effort: 0,
      kit: (K) => { K.rod([-.78, 2.2, 0], [.78, 2.2, 0], .018, .62, .004); for (const s of [-1, 1]) K.rod([s * .78, 2.2, 0], [s * .78, 0, 0], .022, .24).rod([s * .78, .02, -.3], [s * .78, .02, .3], .02, .22); },
      pose: (s) => { const p = { lean: D(mix(0, -12, s)), bow: D(mix(0, -8, s)), look: D(mix(-6, -10, s)), lift: mix(1, .05, ss(0, .65, s)), thigh: D(mix(6, 10, s)), shin: D(mix(-26, -44, s)), ankle: D(26) }; hang(p, [0, mix(1.545, 1.965, s), mix(-.015, -.13, s)]); return { ...p, bar: [0, 2.2, 0], hand: [.34, 2.2, 0], finger: [.08, 1, .1], elbow: [.8, -1, mix(.25, -.1, s)] }; } },
    cablerow: { name: 'Seated cable row', main: 'Back', still: 1, help: 'Biceps', work: { 2: 1, 4: .5 }, turn: 112, tall: 1.6, mid: .66, midz: .36, wide: 1.72, tip: .14,
      steps: [['Pull', 'Pull the handle to your stomach.', 1.1, 0, 1], ['Hold', 'Shoulder blades together, chest up.', .5, 1, 1], ['Out', 'Reach forward slowly.', 1.8, 1, 0], [0, 0, .4, 0, 0]], effort: 0,
      kit: (K) => { K.on(3); for (const s of [-1, 1]) K.rod([s * .06, -.06, 0], [s * .06, .06, 0], .014, .62, .004).rod([s * .06, -.05, .0], [0, 0, .1], .01, .5).rod([s * .06, .05, .0], [0, 0, .1], .01, .5); K.cable(0).on().wheel([0, .56, 1.12]).tower(1.18, 1.25).pad([0, .345, -.06], [.34, .07, .66]).pad([0, .33, .86], [.46, .34, .035], -12); for (const z of [-.3, .2]) K.rod([0, .02, z], [0, .31, z], .024, .22); K.rod([0, .02, -.36], [0, .02, 1.18], .018, .22); },
      pose: (s) => { const at = mix([0, .80, .745], [0, .69, .19], s); return { pel: [0, .475, 0], lean: D(mix(14, -7, s)), bow: D(mix(4, -5, s)), look: D(-6), fwd: D(mix(20, -12, s)), foot: [.13, .33, .735], sole: D(-78), knee: [.06, 1, .3], bar: at, hand: [.06, at[1], at[2]], finger: [.06, 0, 1], thumb: [0, 1, 0], elbow: [.35, -1, -.35] }; },
      parts: (s, r, p) => ({ 3: { p: p.bar }, lines: [[add(p.bar, [0, 0, .1]), [0, .56, 1.08]]] }) },
    dbrow: { name: 'One-arm dumbbell row', main: 'Back', still: 1, help: 'Biceps', work: { 2: 1, 4: .5 }, turn: 112, tall: 1.55, mid: .66, midz: .14, wide: 1.6,
      steps: [['Up', 'Pull your elbow toward your hip.', 1.1, 0, 1], ['Hold', 'Back flat, shoulders level.', .45, 1, 1], ['Down', 'Let your arm hang long.', 1.8, 1, 0], [0, 0, .4, 0, 0]], effort: 0,
      kit: (K) => K.on(1).bell().on().bench(-.48, .80, .44, .14),
      pose: (s) => { const p = { pel: [0, .912, -.05], lean: D(83), bow: D(-3), yaw: D(mix(-5, 5, s)), look: D(-18) }; return { ...p,
        L: { thigh: D(2), shin: D(-86), ankle: D(62), hand: [.17, .468, .55], finger: [0, -.1, 1], elbow: [.6, 0, -1], curl: .3 },
        R: { foot: [.20, .1, -.08], out: D(10), knee: [.15, 0, 1], hand: mix([.215, .365, .47], [.235, .70, .20], s), finger: mix([0, -1, 0], [0, -1, .12], s), thumb: [0, 0, 1], elbow: [.3, .75 * s, -1], fwd: D(mix(10, -8, s)) } }; } },
    straightarm: { name: 'Straight-arm pulldown', main: 'Back', still: .4, help: 'Triceps', work: { 2: 1, 5: .5 }, turn: 118, tall: 2.3, mid: 1.08, midz: .16, wide: 1.5,
      steps: [['Down', 'Sweep the bar to your thighs.', 1.2, 0, 1], ['Hold', 'Arms long, back tight.', .45, 1, 1], ['Up', 'Let it rise slowly in the same arc.', 1.9, 1, 0], [0, 0, .4, 0, 0]], effort: 0,
      kit: (K) => K.on(0).rod([-.3, 0, 0], [.3, 0, 0], .014, .62, .004).cable(0).on().wheel([0, 2.06, .72]).tower(.86, 2.12),
      pose: (s) => { const a = mix(128, 14, s), b = a + mix(6, 12, s); return { pel: [0, .905, -.07], lean: D(mix(26, 16, s)), bow: D(-4), look: D(-8), lift: mix(.55, 0, s), ...FEET, u: [.04, arc(a)[1], arc(a)[2]], f: [-.02, arc(b)[1], arc(b)[2]], finger: [0, arc(b + 8)[1], arc(b + 8)[2]] }; },
      parts: (s, r) => ({ lines: [[mix(r.R.p, r.L.p, .5), [0, 2.01, .72]]] }) },
    shrug: { name: 'Barbell shrug', main: 'Back', still: 1, work: { 2: 1 }, turn: 150, tall: 2.0, mid: .93,
      steps: [['Up', 'Lift your shoulders to your ears.', .8, 0, 1], ['Hold', 'Pause at the top, arms straight.', .7, 1, 1], ['Down', 'Lower them slowly.', 1.5, 1, 0], [0, 0, .5, 0, 0]], effort: 0,
      kit: (K) => K.on(0).bar(),
      pose: (s) => { const bar = [0, mix(.80, .875, s), .108]; return { pel: [0, .925, 0], lean: D(3), look: D(-2), lift: mix(-.1, .95, s), ...FEET, bar, hand: [.262, bar[1], bar[2]], finger: [0, -1, .03], elbow: [.4, 0, -1] }; } },
    /* ---------- shoulders ---------- */
    press: { name: 'Overhead press', main: 'Shoulders', still: 1, help: 'Triceps', work: { 3: 1, 5: .5 }, turn: 30, tall: 2.6, mid: 1.17, // around the face, then over the shoulders
      steps: [['Up', 'Press up, close to your face.', 1.3, 0, 1], ['Hold', 'Arms straight, bar over shoulders.', .5, 1, 1], ['Down', 'Lower it slowly to your shoulders.', 1.9, 1, 0], [0, 0, .6, 0, 0]], effort: 0,
      kit: (K) => K.on(0).bar(),
      pose: (s) => { const bar = [0, mix(1.475, 2.115, s), mix(.125, .005, ss(.25, .95, s)) + .02 * sin(PI * s)]; return { pel: [0, .928, 0], lean: D(mix(-5, 0, s)), bow: D(mix(-5, -2, s)), look: D(mix(-4, 6, s)), foot: [.16, .1, -.022], out: D(10), knee: [.1, 0, 1], lift: ss(.35, 1, s), bar, hand: [.315, bar[1], bar[2]], finger: [0, 1, -.32 + .2 * s], elbow: [.55 + .2 * s, -1 + .5 * s, .25 - .15 * s] }; } },
    dbpress: { name: 'Seated dumbbell press', main: 'Shoulders', still: .4, help: 'Triceps', work: { 3: 1, 5: .5 }, turn: 30, tall: 2.06, mid: .96, midz: .05, wide: 1.5,
      steps: [['Up', 'Press up and slightly in.', 1.2, 0, 1], ['Hold', 'Arms straight, ribs down.', .4, 1, 1], ['Down', 'Lower to ear height.', 1.8, 1, 0], [0, 0, .5, 0, 0]], effort: 0,
      kit: (K) => { K.bells().pad([0, .395, .05], [.32, .07, .36]).pad([0, .83, -.205], [.28, .74, .07], -8); for (const s of [-1, 1]) K.rod([s * .2, .02, -.2], [0, .36, .0], .018, .22).rod([s * .2, .02, .25], [0, .36, .08], .018, .22); },
      pose: (s) => ({ pel: [0, .525, 0], lean: D(-8), bow: D(-2), look: D(6), lift: ss(.3, 1, s) * .95, foot: [.22, .1, .40], out: D(16), knee: [.3, 1, .6], hand: [mix(.40, .17, ss(.1, 1, s)), mix(1.13, 1.67, s), mix(.045, .0, s) - .075], finger: [mix(.02, -.1, s), 1, -.05], thumb: [-1, 0, .1], elbow: [1, -1, .35] }) },
    lateral: { name: 'Lateral raise', main: 'Shoulders', still: 1, work: { 3: 1 }, turn: 20, tall: 2.0, mid: .93, wide: 2.0,
      steps: [['Up', 'Lift out to the sides, elbows soft.', 1.2, 0, 1], ['Hold', 'Stop at shoulder height.', .4, 1, 1], ['Down', 'Lower slowly.', 1.9, 1, 0], [0, 0, .4, 0, 0]], effort: 0,
      kit: (K) => K.bells(),
      pose: (s) => { const a = D(mix(9, 86, s)), w = D(mix(6, 20, s)), b = a - D(mix(2, 6, s)), v = w + D(mix(26, 14, s)); return { pel: [0, .922, 0], lean: D(5), bow: D(-2), look: D(-3), lift: .32 * ss(.45, 1, s), ...FEET, u: [sin(a) * cos(w), -cos(a), sin(a) * sin(w)], f: [sin(b) * cos(v), -cos(b), sin(b) * sin(v) + .08 * (1 - s)], thumb: [-.12, 0, 1], finger: [sin(b), -cos(b), .1] }; } },
    facepull: { name: 'Face pull', main: 'Back', still: 1, help: 'Shoulders', work: { 2: 1, 3: .5 }, turn: 116, tall: 2.06, mid: 1.0, midz: .24, wide: 1.6,
      steps: [['Pull', 'Rope to your face, elbows high.', 1.1, 0, 1], ['Hold', 'Hands beside your ears.', .6, 1, 1], ['Out', 'Straighten your arms slowly.', 1.7, 1, 0], [0, 0, .4, 0, 0]], effort: 0,
      kit: (K) => K.on(1).rod([-.05, 0, 0], [.05, 0, 0], .018, .6, .003).on(2).rod([-.05, 0, 0], [.05, 0, 0], .018, .6, .003).cable(0).cable(1).cable(2).on().wheel([0, 1.66, 1.02]).tower(1.08, 1.9),
      pose: (s) => { const h = mix([.05, 1.47, .60], [.235, 1.60, .10], s); return { pel: [0, .915, -.05], lean: D(mix(2, -6, s)), bow: D(-2), look: D(2), lift: mix(.15, .3, s), fwd: D(mix(18, -14, s)), R: { foot: [.12, .1, .10] }, L: { foot: [.12, .1, -.17] }, out: D(8), knee: [.1, 0, 1], hand: h, finger: mix([-.05, .1, 1], [-.12, .9, .42], s), thumb: mix([0, 1, -.1], [0, .42, -.9], s), elbow: [1, mix(-.3, -.05, s), mix(-.1, -.5, s)] }; },
      parts: (s, r) => { const k = [0, mix(1.49, 1.60, s), mix(.74, .34, s)]; return { lines: [[r.R.p, k], [r.L.p, k], [k, [0, 1.66, .97]]] }; } },
    rearfly: { name: 'Rear-delt fly', main: 'Shoulders', still: 1, help: 'Back', work: { 3: 1, 2: .5 }, turn: 26, tall: 1.72, mid: .72, midz: .05, wide: 2.0, tip: .42,
      steps: [['Open', 'Lift your arms out to the sides.', 1.2, 0, 1], ['Hold', 'Squeeze behind your shoulders.', .45, 1, 1], ['Down', 'Lower slowly, back still.', 1.8, 1, 0], [0, 0, .4, 0, 0]], effort: 0,
      kit: (K) => K.bells(),
      pose: (s) => { const a = D(mix(4, 84, s)), b = a - D(mix(-4, 14, s)); return { pel: [0, .84, -.24], lean: D(70), bow: D(-3), look: D(-26), fwd: D(mix(14, -14, s)), foot: [.14, .1, -.02], out: D(8), knee: [.12, 0, 1], u: [sin(a), -cos(a), .10], f: [sin(b) - .12 * (1 - s), -cos(b), .12], thumb: [mix(-.1, 0, s), 0, 1] }; } },
    /* ---------- arms ---------- */
    curl: { name: 'Barbell curl', main: 'Biceps', still: .6, help: 'Forearms', work: { 4: 1, 11: .5 }, turn: 34, tall: 2.0, mid: .93,
      steps: [['Up', 'Curl the bar, elbows at your sides.', 1.1, 0, 1], ['Hold', 'Squeeze at the top.', .45, 1, 1], ['Down', 'Lower all the way, slowly.', 2, 1, 0], [0, 0, .4, 0, 0]], effort: 0,
      kit: (K) => K.on(0).bar(.15),
      pose: (s) => { const a = mix(-2, 14, ss(.3, 1, s)), b = mix(12, 142, s); return { pel: [0, .925, -.01], lean: D(mix(1, -3, s)), look: 0, ...FEET, u: [.16, arc(a)[1], arc(a)[2]], f: [mix(.06, .0, s), arc(b)[1], arc(b)[2]], finger: [0, arc(b - 4)[1], arc(b - 4)[2]], thumb: [1, 0, 0] }; } },
    hammer: { name: 'Hammer curl', main: 'Biceps', still: .8, help: 'Forearms', work: { 4: 1, 11: .5 }, turn: 48, tall: 2.0, mid: .93,
      steps: [['Up', 'Curl with your thumbs on top.', 1.1, 0, 1], ['Hold', 'Elbows stay at your sides.', .4, 1, 1], ['Down', 'Lower slowly.', 1.9, 1, 0], [0, 0, .4, 0, 0]], effort: 0,
      kit: (K) => K.bells(),
      pose: (s) => { const a = mix(-2, 10, ss(.3, 1, s)), b = mix(10, 138, s), t = arc(b + 90); return { pel: [0, .925, -.01], lean: D(mix(1, -2, s)), look: 0, ...FEET, u: [.17, arc(a)[1], arc(a)[2]], f: [.05, arc(b)[1], arc(b)[2]], thumb: [0, t[1], t[2]] }; } },
    pushdown: { name: 'Triceps pushdown', main: 'Triceps', still: 0, work: { 5: 1 }, turn: 118, tall: 2.2, mid: 1.05, midz: .12, wide: 1.5,
      steps: [['Down', 'Push down until your arms are straight.', 1, 0, 1], ['Hold', 'Squeeze the back of your arms.', .5, 1, 1], ['Up', 'Let it rise, elbows stay put.', 1.7, 1, 0], [0, 0, .4, 0, 0]], effort: 0,
      kit: (K) => K.on(0).rod([-.22, 0, 0], [.22, 0, 0], .015, .62, .004).cable(0).on().wheel([0, 2.02, .44]).tower(.62, 2.08).rod([0, 2.06, .62], [0, 2.06, .44], .018, .24),
      pose: (s) => { const a = mix(6, 2, s), b = mix(112, 8, s); return { pel: [0, .915, -.05], lean: D(12), bow: D(-2), look: D(-4), ...FEET, u: [.10, arc(a)[1], arc(a)[2]], f: [-.16, arc(b)[1], arc(b)[2]], finger: [0, arc(b - 6)[1], arc(b - 6)[2]] }; },
      parts: (s, r) => ({ lines: [[mix(r.R.p, r.L.p, .5), [0, 1.97, .44]]] }) },
    overhead: { name: 'Overhead triceps extension', main: 'Triceps', still: .3, work: { 5: 1 }, turn: 112, tall: 2.3, mid: 1.1, midz: .02, wide: 1.6,
      steps: [['Up', 'Straighten your arms overhead.', 1.1, 0, 1], ['Hold', 'Elbows point forward.', .45, 1, 1], ['Down', 'Lower it behind your head.', 1.9, 1, 0], [0, 0, .4, 0, 0]], effort: 0,
      kit: (K) => K.on(1).rod([-.05, 0, 0], [.05, 0, 0], .018, .6, .003).on(2).rod([-.05, 0, 0], [.05, 0, 0], .018, .6, .003).cable(0).cable(1).on().wheel([0, 1.0, -.74]).tower(-.82, 1.5),
      pose: (s) => { const a = mix(152, 158, s), b = mix(286, 166, s), t = arc(b - 90); return { pel: [0, .895, .06], lean: D(16), bow: D(-3), look: D(2), lift: .85, R: { foot: [.11, .1, .22], out: D(6) }, L: { foot: [.11, .145, -.24], sole: D(24), out: D(6) }, knee: [.1, 0, 1], u: [.0, arc(a)[1], arc(a)[2]], f: [-.16, arc(b)[1], arc(b)[2]], thumb: [0, -t[1], -t[2]] }; },
      parts: (s, r) => ({ lines: [[r.R.p, [0, 1.04, -.72]], [r.L.p, [0, 1.04, -.72]]] }) },
    skull: { name: 'Skull crusher', main: 'Triceps', still: .6, work: { 5: 1 }, turn: 58, tall: 1.5, mid: .6, midz: .04, wide: 1.7, tip: .2,
      steps: [['Down', 'Bar toward your forehead.', 1.9, 0, 1], ['Hold', 'Upper arms stay still.', .3, 1, 1], ['Up', 'Straighten your arms.', 1.1, 1, 0], [0, 0, .5, 0, 0]], effort: 2,
      kit: (K) => K.on(0).bar(.15, .6, .45).on().bench(-.62, .48, .43),
      pose: (s) => { const b = mix(188, 288, s); return { pel: [0, .545, .35], lean: D(-90), bow: D(-2), look: D(4), foot: [.24, .1, .64], out: D(16), knee: [.3, 1, .2], u: [.02, arc(190)[1], arc(190)[2]], f: [-.04, arc(b)[1], arc(b)[2]] }; } },
    /* ---------- core ---------- */
    plank: { name: 'Plank', main: 'Core', still: 1, work: { 10: 1 }, turn: 62, tall: 1.2, mid: .3, midz: -.02, wide: 1.95, tip: .14,
      steps: [['Brace', 'Elbows under your shoulders.', 2.2, 0, 1], ['Hold', 'One straight line, hips level.', 2.6, 1, 1], ['Breathe', 'Short, calm breaths. Keep the tension.', 2.2, 1, 0]], effort: 1,
      pose: (s) => { const A = ball(.09, .064, -.80, D(78)), y = .375 + .008 * s, t = Math.asin((y - A[1]) / 1.32), p = { lean: PI / 2 - t, bow: D(1), look: D(-10), foot: A, sole: D(78), knee: [0, 0, 1] }; p.pel = [0, A[1] + .832 * sin(t) + .012 * s, A[2] + .832 * cos(t)]; return { ...p, u: [.02, -1, -.02], f: [-.22, .02, 1], thumb: [-.1, 1, 0], curl: 1.6 }; } },
    crunch: { name: 'Cable crunch', main: 'Core', still: .6, work: { 10: 1 }, turn: 66, tall: 1.9, mid: .86, midz: .16, wide: 1.5,
      steps: [['Down', 'Curl your ribs toward your hips.', 1.3, 0, 1], ['Hold', 'Squeeze. Hips stay still.', .5, 1, 1], ['Up', 'Unroll slowly.', 1.8, 1, 0], [0, 0, .4, 0, 0]], effort: 0,
      kit: (K) => K.on(1).rod([-.05, 0, 0], [.05, 0, 0], .018, .6, .003).on(2).rod([-.05, 0, 0], [.05, 0, 0], .018, .6, .003).cable(0).cable(1).on().wheel([0, 1.74, .58]).tower(.72, 1.84).rod([0, 1.78, .72], [0, 1.78, .58], .018, .24),
      pose: (s) => { const p = { pel: [0, .475, -.10], lean: D(mix(16, 30, s)), bow: D(mix(0, 52, s)), look: D(mix(6, 26, s)), thigh: D(mix(10, 6, s)), shin: D(-88), ankle: D(64) }, t = trunk(p); return { ...p, hand: on0(t.up([.12, 1.60, .13])), finger: dirUp(t, [-.1, 1, .1]), thumb: dirUp(t, [0, .1, -1]), elbow: dirUp(t, [.5, -1, .8]) }; },
      parts: (s, r) => ({ lines: [[r.R.p, [0, 1.69, .58]], [r.L.p, [0, 1.69, .58]]] }) },
    kneeraise: { name: 'Hanging knee raise', main: 'Core', still: 1, work: { 10: 1 }, turn: 48, tall: 2.72, mid: 1.3, midz: 0, wide: 1.5,
      steps: [['Up', 'Lift your knees toward your chest.', 1.2, 0, 1], ['Hold', 'Curl your hips up, no swinging.', .4, 1, 1], ['Down', 'Lower your legs slowly.', 1.8, 1, 0], [0, 0, .5, 0, 0]], effort: 0,
      kit: (K) => { K.rod([-.78, 2.2, 0], [.78, 2.2, 0], .018, .62, .004); for (const s of [-1, 1]) K.rod([s * .78, 2.2, 0], [s * .78, 0, 0], .022, .24).rod([s * .78, .02, -.3], [s * .78, .02, .3], .02, .22); },
      pose: (s) => { const p = { lean: D(mix(0, -22, s)), bow: D(mix(-2, 20, s)), look: D(mix(-2, 6, s)), lift: mix(1, .85, s), thigh: D(mix(4, 102, s)), shin: D(mix(-10, 4, s)), ankle: D(mix(30, 18, s)) }; hang(p, [0, 1.545, mix(-.01, -.05, s)]); return { ...p, hand: [.30, 2.2, 0], finger: [.05, 1, .1], elbow: [.8, -1, .3] }; } }
  };
  // directions and places given on his chest
  function on0(v) { return [Math.abs(v[0]) * (v[0] < 0 ? -1 : 1), v[1], v[2]]; }
  function dirUp(t, v) { return sub(t.up(v), t.up([0, 0, 0])); }

  /* ================= In the window ================= */
  const calmMq = matchMedia('(prefers-reduced-motion: reduce)'), ease = (k) => k * k * k * (k * (k * 6 - 15) + 10), nearest = (a, to) => to + Math.round((a - to) / 360) * 360; // the short way round
  const SIDES = ['Front', 'Side', 'Back', 'Other side'], TIMES = 12; // after so many he rests, to save the battery
  let card = null, cv = null, v = null, L = null, frameFor = null, st = null, raf = 0, then0 = 0, slow = false;
  const $ = (s) => card.querySelector(s), el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };

  // how far he and what he holds reach, so that nothing is cut off from any side
  const reachOf = (m) => {
    const dots = kit(m.kit).filter((_, i) => i % 7 === 0), his = [], still = [], z = m.midz || 0, tc = Math.cos(m.tip || .08), ts = Math.sin(m.tip || .08), put = (list, p, r, high = r) => list.push([p[0], p[2] - z, r, p[1] - m.mid, high]);
    for (const s of [0, .5, 1]) { const q = poseOf(m, s), r = q.r; for (const k of [r.R, r.L]) { put(his, k.S, .1); put(his, k.m, .06); put(his, k.p, .07); put(his, k.knee, .08); put(his, k.foot, .15, .1); } put(his, trunk(q.p).up([0, 1.7, 0]), .12); put(his, q.p.pel, .14); for (const d of dots) { const k = d[10] - 2; if (k >= 0 && k < 5) put(his, add(turn(q.parts[k].q, d.slice(0, 3)), q.parts[k].p), .01); } }
    for (const d of dots) if (d[10] === 1) put(still, d, .01);
    return (a) => {
      const c = Math.cos(a), n = Math.sin(a), half = (list) => list.reduce((w, p) => Math.max(w, (Math.abs(p[0] * c + p[1] * n) + p[2]) / (1 - (p[1] * c - p[0] * n) / 5)), 0), h = half(his);
      const high = his.reduce((w, p) => { const k = p[1] * c - p[0] * n; return Math.max(w, (Math.abs(p[3] * tc - k * ts) + p[4]) / (1 - (k * tc + p[3] * ts) / 5)); }, 0);
      return [2 * Math.max(h + .03, Math.min(half(still) + .03, h + .2)), Math.max(m.tall, 2 * high + .02)];
    };
  };
  const where = () => { const S = L.steps; let t = st.t % st.round; for (let i = 0; i < S.length; i++) { if (t < S[i][2]) return { i, s: mix(S[i][3], S[i][4], ease(t / S[i][2])) }; t -= S[i][2]; } return { i: 0, s: S[0][3] }; };

  const say = () => { // the buttons, and which side you see for a screen reader
    const at = ((Math.round(st.to) % 360) + 360) % 360, T = $('.led-turn'); $('.led-play').textContent = st.play ? 'Pause' : 'Play'; $('.led-play').classList.toggle('still', !st.play); $('.led-slow').setAttribute('aria-pressed', slow);
    card.querySelectorAll('[data-side]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.side === at)); T.setAttribute('aria-valuenow', at); T.setAttribute('aria-valuetext', SIDES[Math.floor((at + 45) / 90) % 4]);
  };
  const light = (i) => { if (i === st.step) return; st.step = i; card.querySelectorAll('.led-steps li').forEach((li, k) => li.classList.toggle('on', k === i)); };
  const tick = (now) => {
    raf = 0; if (!st) return; const ms = now - then0; if (ms < 10.5) { wake(); return; } // 60 pictures a second on a screen that could do 120
    const dt = Math.min(.05, ms / 1000), calm = calmMq.matches, k = calm ? 1 : 1 - Math.exp(-dt * 6); then0 = now; let more = st.play || st.drag;
    if (ms < 400) { st.n++; st.sum += ms; if (st.sum > 1500) { if (st.sum / st.n > 42) v.sharp = 1; st.n = st.sum = 0; } } // a weak phone: fewer pixels
    const go = (o, key, to, e) => { const d = to - o[key]; if (Math.abs(d) > e) { o[key] += d * k; more = true; } else o[key] = to; };
    if (st.play) { v.t += dt; st.t += dt * (slow ? .35 : 1); if (st.t > st.round * TIMES) { st.t = 0; st.play = false; say(); } }
    go(st, 'a', st.to, .05); v.a = rad(st.a); const [wide, tall] = frameFor(v.a); go(v, 'wide', wide, .002); go(v, 'tall', tall, .002);
    const w = where(); light(L.steps[w.i][0] ? w.i : -1); go(v, 'push', st.play && w.i === L.effort ? 1 : 0, .01); v.pose = poseOf(L, w.s); v.draw(); if (more) wake();
  };
  const wake = () => { if (st && v && !raf && !document.hidden) raf = requestAnimationFrame(tick); };
  const start = () => { then0 = performance.now() - 16; wake(); };

  const wire = () => { // once: there is one such window
    const T = $('.led-turn'), turnTo = (a) => { st.to = a; say(); start(); };
    $('.led-acts').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || !st) return; if (b.matches('.led-play')) st.play = !st.play; else if (b.matches('.led-slow')) slow = !slow; else st.to = nearest(st.a, +b.dataset.side); say(); start(); });
    T.onpointerdown = (e) => { if (e.button || !st) return; st.drag = [e.clientX, st.to]; try { T.setPointerCapture(e.pointerId); } catch (_) {} };
    T.onpointermove = (e) => { if (st && st.drag) { st.to = st.drag[1] + (e.clientX - st.drag[0]) * .6; say(); wake(); } };
    T.onpointerup = T.onpointercancel = () => { if (st) st.drag = null; };
    T.onkeydown = (e) => { const d = { ArrowLeft: -15, ArrowRight: 15, ArrowDown: -15, ArrowUp: 15 }[e.key]; if (!st || !d && e.key !== 'Home' && e.key !== 'End') return; e.preventDefault(); turnTo(d ? st.to + d : nearest(st.a, e.key === 'Home' ? 0 : 180)); };
    document.addEventListener('visibilitychange', () => { if (st) start(); }); new ResizeObserver(() => { if (st) start(); }).observe($('.led-scene'));
  };

  window.LiftlyMoves = {
    // the words: which muscles, what to do. root: the window; close: his movement is a near relative of this exercise
    words: (root, id, close) => {
      const m = LIFTS[id]; root.querySelector('.led-works').replaceChildren(...[['Trains', m.main], ['Also', m.help]].filter((w) => w[1]).map(([w, x]) => { const li = el('li'); li.append(w + ' ', el('b', x)); return li; }));
      root.querySelector('.led-steps').replaceChildren(...m.steps.filter((s) => s[0]).map(([w, x]) => { const li = el('li'); li.append(el('b', w), ' ', el('span', x)); return li; }));
      root.querySelector('.led-say').textContent = (close ? 'He shows the closest one, ' + m.name + '; yours is almost the same. Not' : 'The usual movement, not') + ' a check of your form. Use a load and range you can control.';
    },
    // the picture, made of the dots of LiftlyDots.body(). Fails when there can be none.
    open: (root, id, body) => {
      if (!card) { card = root; cv = el('canvas', '', 'led-sky'); cv.setAttribute('aria-hidden', 'true'); $('.led-scene').prepend(cv); wire(); }
      if (!v) v = makeStage(cv, body); L = LIFTS[id]; const calm = calmMq.matches; cancelAnimationFrame(raf); raf = 0;
      st = { t: calm ? L.steps[0][2] * L.still : 0, round: L.steps.reduce((a, s) => a + s[2], 0), play: !calm, a: L.turn - (calm ? 0 : 50), to: L.turn, step: -1, drag: null, n: 0, sum: 0 };
      frameFor = reachOf(L); [v.wide, v.tall] = frameFor(rad(L.turn)); Object.assign(v, { mid: L.mid, midz: L.midz || 0, tip: L.tip || .08, push: 0 }); v.paint(L.work, kit(L.kit)); say(); then0 = performance.now() - 16; tick(performance.now());
    },
    close: () => { st = null; cancelAnimationFrame(raf); raf = 0; },
    // for the tests
    state: () => st ? { ...st, slow, running: !!raf, size: [cv.width, cv.height], tall: v.tall, wide: v.wide } : null, lifts: LIFTS, solve: (id, s) => poseOf(LIFTS[id], s), kit: (id) => kit(LIFTS[id].kit), jump: (t) => { st.t = t; st.play = false; say(); start(); }
  };
})();
