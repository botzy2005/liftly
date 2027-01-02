/* Liftly in dots: one cloud of small lights that becomes your body on Progress and two towers of calories on Food.
   Plain WebGL 2, no library. liftly-app.js loads this file when one of the two pictures comes near the screen, writes every
   word and number itself, and works the same without it: an old browser or a contrast theme simply shows no picture.
   Battery: it draws only while something moves and the picture is in view, and it comes to rest 60 seconds after your
   last touch. With reduced motion nothing moves at all. */
(function () {
  'use strict';
  const BODY = 9496, N = BODY + 400, K = 11, LIVE = 60, TAU = Math.PI * 2;
  const calmMq = window.matchMedia('(prefers-reduced-motion: reduce)'), canvas = document.createElement('canvas');
  canvas.className = 'dt-sky'; canvas.setAttribute('aria-hidden', 'true');

  /* ================= The cloud: where the dots are, and how they are drawn ================= */
  // Every dot: place 3, direction 3, colour 3, glow, loose (1 = a star on its own, not part of the shape)
  function makeCloud(cv) {
    const gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' }); if (!gl) throw new Error('no WebGL 2');
    let s = 11; const rnd = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const cur = new Float32Array(N * K), to = new Float32Array(N * K), rate = new Float32Array(N), home = [];
    for (let i = 0; i < N; i++) { rate[i] = 2.2 + rnd() * 3.6; home.push([(rnd() - .5) * 4.6, (rnd() - .25) * 3.6, (rnd() - .5) * 2.6]); }
    const STARS = 520, star = new Float32Array(STARS * 4); for (let i = 0; i < STARS * 4; i++) star[i] = rnd();
  const head=`#version 300 es
  precision highp float;uniform vec4 cam,turn;uniform vec3 touch,wave;uniform vec2 px;uniform float mid,t,burst;
  vec3 hash(float i){return fract(sin(i*vec3(12.9898,78.233,37.719))*43758.5453);}
  vec3 spin(vec3 p){p=vec3(p.x*turn.x+p.z*turn.y,p.y,p.z*turn.x-p.x*turn.y);return vec3(p.x,p.y*turn.z-p.z*turn.w,p.z*turn.z+p.y*turn.w);}
  // on the screen; dots part around a finger and a tap sends a ring through them
  vec4 put(vec3 q){float w=(5.-q.z)/5.;vec2 s=cam.xy+vec2(q.x,-q.y)*cam.z/w,d=s-touch.xy;float l=length(d);s+=d/(l+14.)*touch.z*exp(-l*l/5200.)*46.;
  d=s-wave.xy;l=length(d);float r=(l-wave.z*520.)/34.;s+=d/(l+14.)*26.*exp(-r*r)*max(0.,1.-wave.z);
  return vec4((s/px*2.-1.)*vec2(1.,-1.)*w,(-q.z*.3)*w,w);}`;
  const V1=head+`layout(location=0)in vec3 p0;layout(location=1)in vec3 n0;layout(location=2)in vec3 c;layout(location=3)in vec2 g;uniform float pass,dpr,man;uniform vec2 band;out vec3 C;out vec2 R;
  vec3 P,M;
  void rx(vec3 o,float a){float c=cos(a),s=sin(a);P-=o;P=vec3(P.x,P.y*c-P.z*s,P.y*s+P.z*c)+o;M=vec3(M.x,M.y*c-M.z*s,M.y*s+M.z*c);}
  void rz(vec3 o,float a){float c=cos(a),s=sin(a);P-=o;P=vec3(P.x*c-P.y*s,P.x*s+P.y*c,P.z)+o;M=vec3(M.x*c-M.y*s,M.x*s+M.y*c,M.z);}
  // the floating pose: loose arms, soft knees, toes down; it breathes and sways. The same sums are in pose() below.
  void pose(float w){float sd=P.x<0.?-1.:1.,x=abs(P.x),y=P.y,e=sd*.9,th=y>1.3?.18:.18+(1.3-y)*.16;
  float arm=smoothstep(th-.035,th+.035,x)*(1.-smoothstep(1.35,1.50,y))*w,leg=(1.-smoothstep(.82,.97,y))*w*(1.-arm),R1=step(0.,sd);
  float br=1.+.022*sin(t*1.5)*smoothstep(1.05,1.3,y)*(1.-smoothstep(1.4,1.5,y))*(w-arm);P.z*=br;
  rx(vec3(.326*sd,.895,.03),-(.22+.10*sin(t*1.1+e))*(1.-smoothstep(.87,.91,y))*arm);
  rx(vec3(.28*sd,1.135,-.02),-(.40+.12*R1+.13*sin(t*.9+e))*(1.-smoothstep(1.09,1.18,y))*arm);
  rz(vec3(.215*sd,1.43,-.01),sd*(.10+.05*sin(t*.7+e))*arm);rx(vec3(.215*sd,1.43,-.01),(.07+.06*sin(t*.6+e*2.))*arm);
  rx(vec3(.13*sd,.1,-.022),(.62+.10*sin(t*.8+e))*(1.-smoothstep(.06,.115,y))*leg);
  rx(vec3(.116*sd,.515,.002),(.16+.24*R1+.08*sin(t*.7+e))*(1.-smoothstep(.46,.57,y))*leg);
  rx(vec3(.088*sd,.93,0.),-(.03+.21*R1+.05*sin(t*.7+e+.6))*leg);rz(vec3(.088*sd,.93,0.),sd*(.03+.015*sin(t*.5))*leg);
  rx(vec3(0.,1.5,-.015),(.07+.05*sin(t*.5))*smoothstep(1.5,1.6,y)*(w-arm));}
  void main(){float l=length(n0),solid=smoothstep(.55,.95,l);vec3 h=hash(float(gl_VertexID)+1.);P=p0;M=n0;pose(solid*man);
  P.y+=.024*sin(t*.85)*(1.-g.y);P+=(.0022+.0030*(1.-solid))*sin(t*(.6+h)+h.yzx*40.);
  float off=pow(max(0.,sin(t*(.22+.2*h.y)+h.z*40.)),24.)*step(.86,h.x);P+=(M*.16+vec3(0.,.10,0.))*off*(1.-g.y); // now and then a dot drifts off and comes back
  P+=(h-.5)*vec3(3.4,3.8,2.4)*burst*(.35+h.y);
  vec3 q=spin(P-vec3(0.,mid,0.)),m=spin(M);float f=dot(m,normalize(vec3(0.,0.,5.)-q))/max(l,.001);
  if(pass<.5){q.z-=.03;gl_Position=put(q);gl_PointSize=cam.z*.027*dpr;C=vec3(0.);R=vec2(1.);if(f<-.1||solid<.5||burst>.02||off>.02)gl_Position=vec4(2.,2.,2.,1.);return;}
  gl_Position=put(q);float w=gl_Position.w,y=(1.-gl_Position.y/w)*.5*px.y,rim=1.-max(f,0.);
  float show=mix(1.,max(smoothstep(-.05,.25,f)*(.46+.80*rim*rim),off*.8),solid)*mix(smoothstep(band.x-6.,band.x+26.,y)*(1.-smoothstep(band.y-26.,band.y+6.,y)),1.,max(g.y,min(1.,burst*3.)));
  show*=.72+.56*h.z;float core=clamp(cam.z/270.,.8,1.7)*(.62+.40*g.x+.30*h.y)/w,halo=2.+4.6*g.x;R=vec2(core,halo)*dpr;gl_PointSize=(core+halo)*2.*dpr+2.;C=c*show;if(show<.02||c.x+c.y<.004)gl_Position=vec4(2.,2.,2.,1.);}`;
  const V2=head+`layout(location=0)in vec4 p;uniform float dpr;uniform vec2 band;out vec3 C;out vec2 R;
  void main(){float z=.35+p.z*.9;vec2 s=vec2(fract(p.x+turn.y*.03*z+t*.0045*z),fract(p.y-t*.0060*z));vec2 d=s*px*vec2(1.,1.)-touch.xy;s+=d/(length(d)+14.)*touch.z*exp(-dot(d,d)/5200.)*26.*z/px;gl_Position=vec4((s*2.-1.)*vec2(1.,-1.),0.,1.);float tw=.62+.38*sin(t*(.5+p.w)+p.w*40.);R=vec2(.55+z*.55,1.8+z*3.6)*dpr;gl_PointSize=(R.x+R.y)*2.+2.;C=vec3(.96,.95,.93)*(.16+.84*p.w*p.w)*tw*(1.-.85*smoothstep(band.y-10.,band.y+20.,s.y*px.y));}`;
  const F=`#version 300 es
  precision highp float;in vec3 C;in vec2 R;uniform float pass;uniform float dpr;out vec4 o;
  void main(){vec2 q=gl_PointCoord-.5;if(pass<.5){if(dot(q,q)>.25)discard;o=vec4(0.);return;}float d=length(q)*((R.x+R.y)*2.+2.),h=d/R.y;o=vec4(C*(smoothstep(R.x+.5*dpr,R.x-.5*dpr,d)+.26*exp(-h*h*3.2)),1.);}`;
    let A, B, bufs;
    const program = (v, f) => {
      const P = gl.createProgram(), at = {};
      for (const [t, x] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, x); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(P, h); }
      gl.linkProgram(P); return { P, u: (k) => k in at ? at[k] : at[k] = gl.getUniformLocation(P, k) };
    };
    const setup = () => {
      A = program(V1, F); B = program(V2, F); bufs = [gl.createBuffer(), gl.createBuffer()]; bufs.vao = [gl.createVertexArray(), gl.createVertexArray()];
      gl.bindVertexArray(bufs.vao[0]); gl.bindBuffer(gl.ARRAY_BUFFER, bufs[0]); gl.bufferData(gl.ARRAY_BUFFER, cur.byteLength, gl.DYNAMIC_DRAW);
      [[3, 0], [3, 3], [3, 6], [2, 9]].forEach(([k, at], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, k, gl.FLOAT, false, K * 4, at * 4); });
      gl.bindVertexArray(bufs.vao[1]); gl.bindBuffer(gl.ARRAY_BUFFER, bufs[1]); gl.bufferData(gl.ARRAY_BUFFER, star, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
      gl.blendFunc(gl.ONE, gl.ONE);
    };
    setup();
    const v = { home, cur, to, body: null, sway: 0, touch: [0, 0, 0], wave: [0, 0, 1], burst: 0, man: 1, a: 0, tip: 0, mid: .92, zoom: 1, fit: [.9, 1.9], t: 0, frames: 0, sharp: 1.75, size: [0, 0], band: [0, 0] };
    cv.addEventListener('webglcontextlost', (e) => e.preventDefault()); // the phone took the graphics memory back: it returns by itself
    cv.addEventListener('webglcontextrestored', () => { setup(); v.draw(true); });
    // the picture stands in the middle of `box`, a part of the canvas
    v.place = (box) => { const c = cv.getBoundingClientRect(), b = box.getBoundingClientRect(); v.size = [cv.clientWidth, cv.clientHeight]; v.cx = b.left - c.left + b.width / 2; v.cy = b.top - c.top + b.height / 2; v.band = [b.top - c.top, b.bottom - c.top]; v.w = b.width; v.h = b.height; };
    v.scale = () => Math.min(v.w * .95 / v.fit[0], v.h * .95 / v.fit[1]) * v.zoom;
    // moves every dot a step; says how far the farthest still has to go
    v.step = (dt) => {
      let far = 0;
      for (let i = 0; i < N; i++) { const k = dt < 0 ? 1 : 1 - Math.exp(-rate[i] * dt), j = i * K; for (let q = 0; q < K; q++) { const g = to[j + q] - cur[j + q]; cur[j + q] += g * k; if (q < 3 || q === 6) { const r = Math.abs(g) * (1 - k); if (r > far) far = r; } } }
      v.fresh = true; return far;
    };
    v.draw = (all) => {
      const r = Math.min(devicePixelRatio || 1, v.sharp), w = Math.round(v.size[0] * r), h = Math.round(v.size[1] * r); if (!w || !h || gl.isContextLost()) return;
      v.frames++; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h); gl.depthMask(true); gl.clearColor(.0392, .0392, .0431, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const same = (X) => { gl.useProgram(X.P); gl.uniform4f(X.u('turn'), Math.cos(v.a + v.sway), Math.sin(v.a + v.sway), Math.cos(v.tip), Math.sin(v.tip)); gl.uniform2f(X.u('px'), v.size[0], v.size[1]); gl.uniform1f(X.u('dpr'), r); gl.uniform1f(X.u('t'), v.t); gl.uniform1f(X.u('burst'), v.burst); gl.uniform3f(X.u('touch'), ...v.touch); gl.uniform3f(X.u('wave'), ...v.wave); };
      same(B); gl.bindVertexArray(bufs.vao[1]); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.uniform2f(B.u('band'), v.band[0], v.band[1]); gl.uniform1f(B.u('pass'), 1); gl.drawArrays(gl.POINTS, 0, Math.round(STARS * Math.min(1, v.size[0] * v.size[1] / 520000)));
      same(A); gl.bindVertexArray(bufs.vao[0]); if (v.fresh || all) { gl.bindBuffer(gl.ARRAY_BUFFER, bufs[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, cur); v.fresh = false; }
      gl.uniform4f(A.u('cam'), v.cx, v.cy, v.scale(), 0); gl.uniform1f(A.u('mid'), v.mid); gl.uniform1f(A.u('man'), v.man); gl.uniform2f(A.u('band'), v.band[0], v.band[1]);
      // first the solid shape without colour, so the far side stays hidden; then the lights
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.colorMask(false, false, false, false); gl.uniform1f(A.u('pass'), 0); gl.drawArrays(gl.POINTS, 0, N);
      gl.colorMask(true, true, true, true); gl.depthMask(false); gl.enable(gl.BLEND); gl.uniform1f(A.u('pass'), 1); gl.drawArrays(gl.POINTS, 0, N);
    };
    // where a place in the picture is on the canvas
    v.spot = (x, y, z) => { const c = Math.cos(v.a + v.sway), s = Math.sin(v.a + v.sway), e = Math.cos(v.tip), f = Math.sin(v.tip); y -= v.mid; const X = x * c + z * s, Z = z * c - x * s, Y = y * e - Z * f, D = Z * e + y * f, w = (5 - D) / 5, k = v.scale() / w; return [v.cx + X * k, v.cy - Y * k, D]; };
    // where a dot of the body is right now: the same sums as pose() in the drawing above
  v.pose =b=>{const t=v.t,ss=(a,b,x)=>{x=Math.max(0,Math.min(1,(x-a)/(b-a)));return x*x*(3-2*x)},S=Math.sin,sd=b[0]<0?-1:1,x=Math.abs(b[0]),y=b[1],e=sd*.9,th=y>1.3?.18:.18+(1.3-y)*.16,arm=ss(th-.035,th+.035,x)*(1-ss(1.35,1.50,y)),leg=(1-ss(.82,.97,y))*(1-arm),r=sd>0?1:0;let P=b.slice(0,3),M=b.slice(3,6);
    const rx=(oy,oz,a)=>{const c=Math.cos(a),s=S(a),Y=P[1]-oy,Z=P[2]-oz;P=[P[0],Y*c-Z*s+oy,Y*s+Z*c+oz];M=[M[0],M[1]*c-M[2]*s,M[1]*s+M[2]*c]},rz=(ox,oy,a)=>{const c=Math.cos(a),s=S(a),X=P[0]-ox,Y=P[1]-oy;P=[X*c-Y*s+ox,X*s+Y*c+oy,P[2]];M=[M[0]*c-M[1]*s,M[0]*s+M[1]*c,M[2]]};
    rx(.895,.03,-(.22+.10*S(t*1.1+e))*(1-ss(.87,.91,y))*arm);rx(1.135,-.02,-(.40+.12*r+.13*S(t*.9+e))*(1-ss(1.09,1.18,y))*arm);rz(.215*sd,1.43,sd*(.10+.05*S(t*.7+e))*arm);rx(1.43,-.01,(.07+.06*S(t*.6+e*2))*arm);
    rx(.1,-.022,(.62+.10*S(t*.8+e))*(1-ss(.06,.115,y))*leg);rx(.515,.002,(.16+.24*r+.08*S(t*.7+e))*(1-ss(.46,.57,y))*leg);rx(.93,0,-(.03+.21*r+.05*S(t*.7+e+.6))*leg);rz(.088*sd,.93,sd*(.03+.015*S(t*.5))*leg);
    P[1]+=.024*S(t*.85);return[...P,...M]};
    // what is under a point of the canvas: a muscle, or the tower or meal from a list of dots; -1 for nothing
    v.pick = (x, y, flat) => {
      const a = v.a + v.sway; let best = -9, hit = -1;
      if (flat) { let near = 18; for (const d of flat) { if (d[6] * Math.cos(a) - d[4] * Math.sin(a) < .1) continue; const q = v.spot(d[0], d[1], d[2]), r = Math.hypot(q[0] - x, q[1] - y); if (r < near) { near = r; hit = d[3]; } } return hit; }
      for (const b of v.body || []) { const q = v.pose(b); if (q[5] * Math.cos(a) - q[3] * Math.sin(a) <= .05) continue; const p = v.spot(q[0], q[1], q[2]); if (Math.abs(p[0] - x) < 11 && Math.abs(p[1] - y) < 11 && p[2] > best + .02) { best = p[2]; hit = b[6]; } }
      return hit;
    };
    return v;
  }

  // The body: 9,496 dots in a file of its own, needed for the man only. Each is [x, y, z, direction x 3, muscle, shade].
  let bodyAsked = null;
  function loadBody() {
    return bodyAsked = bodyAsked || new Promise((ok, no) => { const el = document.createElement('script'); el.src = 'liftly-dots-body.js'; el.onload = ok; el.onerror = no; document.head.appendChild(el); }).then(async () => {
      const bin = Uint8Array.from(atob(window.LIFTLY_BODY), (c) => c.charCodeAt(0)); window.LIFTLY_BODY = null;
      const d = new DataView(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), out = Array.from({ length: BODY }, () => [0, 0, 0, 0, 0, 0, 0, 0]); let o = 4;
      for (let q = 0; q < 3; q++) for (let i = 0; i < BODY; i++, o += 2) out[i][q] = d.getUint16(o, true) / 30000 - [.6, .05, .25][q];
      for (let q = 3; q < 6; q++) for (let i = 0; i < BODY; i++, o++) out[i][q] = d.getInt8(o) / 127;
      for (let i = 0; i < BODY; i++, o++) out[i][6] = d.getUint8(o);
      for (let i = 0; i < BODY; i++, o++) out[i][7] = d.getUint8(o) / 255;
      return out;
    }).catch((e) => { bodyAsked = null; throw e; }); // no connection the first time: ask again next time
  }

  /* ================= The two shapes ================= */
  let view = null, scene = null, pane = null, turner = null, look = null, tagBox = null;
  let raf = 0, last = 0, spin = 0, lively = 0, swing = 0, bang = 0, busy = false, inView = false, down = null, tags = [], spots = [], order = null;
  const goal = { a: 0, tip: 0, mid: .92, zoom: 1, man: 1 }, finger = { x: 0, y: 0, on: false };
  const near = (a) => a + Math.round((goal.a - a) / TAU) * TAU, times = (c, f) => c.map((x) => x * f);

  // Muscles: 1 Chest, 2 Back, 3 Shoulders, 4 Biceps, 5 Triceps, 6 Quads & legs, 7 Hamstrings, 8 Glutes & hips, 9 Calves, 10 Core, 11 Forearms & grip; 0 is skin.
  // Bright red from 6 sets, dark red for 1 to 5, white for none. LOOK: how far he turns to show a muscle, and its height.
  const LOOK = [[0, .83], [.25, 1.28], [Math.PI - .25, 1.24], [.7, 1.30], [.45, 1.20], [2.35, 1.20], [.35, .76], [Math.PI - .3, .74], [Math.PI - .45, .90], [Math.PI - .4, .56], [.2, 1.10], [.75, 1.05]];
  function shapeBody() {
    const pick = scene.pick, sets = scene.sets;
    for (let i = 0; i < BODY; i++) {
      const b = view.body[i], id = b[6], n = id ? sets[id - 1] : 0, shade = .10 + 1.02 * Math.pow(b[7], 2.3);
      let c = !id ? [.66, .66, .68] : n >= 6 ? [1, .13, .17] : n ? [.66, .06, .10] : [.86, .85, .83], g = !id ? .15 : n >= 6 ? .72 : n ? .4 : .3;
      if (pick && id !== pick) { c = times(c, .42); g *= .3; } else if (pick) { g = 1; c = n >= 6 ? [1, .16, .20] : n ? [.86, .08, .13] : [1, .99, .96]; }
      view.to.set([b[0], b[1], b[2], b[3], b[4], b[5], c[0] * shade, c[1] * shade, c[2] * shade, g, 0], i * K);
    }
    // a faint pool of light far below his feet
    for (let i = BODY, q = 0; i < N; i++, q++) { const r = q < 80 ? .15 : q < 210 ? .27 : .40, n = q < 80 ? 80 : q < 210 ? 130 : 190, a = q / n * TAU, c = r < .2 ? .34 : r < .3 ? .20 : .11; view.to.set([Math.cos(a) * r, -.20, Math.sin(a) * r, 0, 0, 0, c, c, c, .1, 0], i * K); }
    const l = LOOK[pick]; view.fit = [.98, 2.10]; goal.mid = l[1]; goal.zoom = pick ? 1.55 : 1; goal.tip = .05; goal.man = 1; if (pick) goal.a = near(l[0]);
  }

  // Calories: red is eaten, white is burned. One dot is scene.unit calories and a ring is a hundred dots. What the two have
  // in common stays calm; the difference is lifted off and shines. Meals lie on each other in the order of the day.
  const RED = [1, .13, .17], BONE = [1, .99, .96], SIDE = 4600, RING = .05, FOOT = -.64, R = .19, LIFT = .085;
  function shapeTowers(from) {
    const u = scene.unit, pick = scene.pick, BURN = scene.burnId, e = Math.round(scene.eaten / u), two = scene.burned != null, b = two ? Math.round(scene.burned / u) : 0, out = [], X = two ? .27 : 0;
    const gap = two && e ? Math.abs(e - b) : 0, base = gap ? Math.min(e, b) : Math.max(e, b), top = FOOT + base / 100 * RING, lead = e >= b ? -1 : 1, high = top + (gap ? LIFT + Math.ceil(gap / 100) * RING : 0), goalY = FOOT + scene.target / u / 100 * RING;
    const ends = []; let at = 0; for (const m of scene.meals) { at += m.kcal / u; ends.push([at, m.id]); }
    const mealOf = (i) => { const m = ends.find((x) => i < x[0]); return m ? m[1] : ends.length ? ends[ends.length - 1][1] : 0; };
    const tint = (c, g, id) => !pick ? [c, g] : id === pick ? [id === BURN ? times(BONE, 1.9) : [1.9, .50, .55], 1] : [times(c, .32), g * .3];
    let rest = SIDE * 2; spots = []; tags = [];
    const star = (x, y, z, c, g) => { out[rest++] = [x, y, z, 0, 0, 0, ...(pick ? times(c, .5) : c), g, 0]; }, line = (x0, x1, y, z, n, c) => { for (let i = 0; i < n; i++) star(x0 + (x1 - x0) * (i + .5) / n, y, z, c, .1); }, tag = (x, y, words, big, kind) => tags.push({ x, y, words, big, kind: kind || '' });
    for (const [n, x, slot, c] of [[e, -X, 0, RED], [b, X, SIDE, times(BONE, .8)]]) for (let i = 0; i < n; i++) {
      const more = gap && i >= base, j = more ? i - base : i, q = j % 100, a = (q % 2 ? 1 : -1) * Math.ceil(q / 2) / 100 * TAU, r = more ? R + .012 : R, y = (more ? top + LIFT : FOOT) + Math.floor(j / 100) * RING, id = slot ? BURN : mealOf(i), [k, g] = tint(times(c, more ? 2.3 : 1.35), more ? 1.3 : .15, id), d = [Math.sin(a), 0, Math.cos(a)];
      out[slot + i] = [x + d[0] * r, y, d[2] * r, ...d, ...k, g, 0]; spots.push([x + d[0] * r, y, d[2] * r, id, ...d]);
    }
    if (gap) line(-.50, .50, top + .018, .21, 70, [.5, .5, .5]);
    line(-.54, .54, goalY, 0, 46, [.46, .46, .48]);
    for (const x of two ? [-X, X] : [0]) for (let j = 0; j < 3; j++) for (let i = 0; i < 90; i++) star(x + Math.sin(i / 90 * TAU) * (R + .03 + j * .03), FOOT - .05 - j * .004, Math.cos(i / 90 * TAU) * (R + .03 + j * .03), times([.5, .5, .5], 1 - j * .3), .1);
    tag(-X, FOOT - .20, 'Eaten', scene.eaten); if (two) tag(X, FOOT - .20, 'Burned', scene.burned, 'white');
    tag(two ? -lead * X : .36, goalY + .045, 'Target ' + Math.round(scene.target).toLocaleString(), null, 'dim'); if (gap && goalY < high + .05) tags[tags.length - 1].off = lead * X; if (gap) tag(lead * X, high + .065, '+' + Math.abs(scene.eaten - scene.burned).toLocaleString(), null, b > e ? 'gap white' : 'gap');
    order = order || [...Array(N).keys()].sort((a, b) => (a * 7919) % N - (b * 7919) % N);
    order.forEach((i, q) => {
      const d = out[q], h = view.home[i], f = q % 9 ? 0 : .30, j = i * K; view.to.set(d || [h[0], h[1] - .9, h[2], 0, 0, 0, f, f, f, .1, 1], j);
      const side = q >= SIDE ? 1 : 0, n = q - side * SIDE; // calories you just logged fall onto their tower from above
      if (d && from && q < SIDE * 2 && n >= from[side] && !calmMq.matches) { view.cur.set(d, j); view.cur[j + 1] += .55 + Math.min(1.6, (n - from[side]) / 300 * .5); }
    });
    const lo = FOOT - .28, hi = Math.max(goalY + .09, high + .13); view.fit = [1.10, hi - lo]; goal.mid = (lo + hi) / 2 + (pick ? .07 : 0); goal.tip = .17; goal.zoom = pick ? .93 : 1; goal.man = 0;
    tagBox.textContent = ''; for (const t of tags) { const p = document.createElement('p'); p.className = t.kind; p.textContent = t.words; if (t.big != null) { const n = document.createElement('b'); n.textContent = t.big.toLocaleString(); p.append(' ', n); } tagBox.append(p); t.el = p; }
  }
  // the words in the picture stay with the thing they name
  function label() {
    if (!scene || scene.kind !== 'towers') return;
    const show = Math.max(0, Math.min(1, 1.6 - 1.2 * Math.abs(goal.a - view.a)) - view.burst * 2.5), up = .024 * Math.sin(view.t * .85); tagBox.style.opacity = show; if (!show) return; // they come when the towers stand in front of you
    for (const t of tags) {
      t.w = t.w || t.el.offsetWidth; const q = view.spot(t.x, t.y + up, 0); t.at = q[0]; t.up = q[1];
      if (t.off == null) continue; // the target's words stand beside the taller tower, not on it
      const o = view.spot(t.off, t.y + up, 0), r = Math.abs(o[1] - view.spot(t.off, t.y + up + R, 0)[1]), d = q[0] - o[0], near = r + 8 + t.w / 2 - Math.abs(d); if (near > 0) t.at += Math.sign(d) * near * Math.max(0, Math.min(1, (Math.abs(d) / r - 1) * 2));
    }
    const [a, b] = tags, tight = b.big == null ? 0 : (a.w + b.w) / 2 + 12 - Math.abs(a.at - b.at); // two wide numbers on a small phone make room for each other
    if (tight > 0 && Math.abs(a.up - b.up) < 30) { const s = (a.at < b.at ? 1 : -1) * tight / 2; a.at -= s; b.at += s; }
    for (const t of tags) { const x = Math.max(10, Math.min(view.size[0] - 10 - t.w, t.at - t.w / 2)); t.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + t.up.toFixed(1) + 'px) translateY(-50%)'; }
  }

  /* ================= Time: one step, and only while something moves ================= */
  // A weak phone: first fewer pixels, then no floating by itself. Measured over a second and a half of steady drawing.
  const pace = { n: 0, sum: 0, rests: false };
  function watchPace(ms) {
    if (ms > 400) return; pace.n++; pace.sum += ms; if (pace.sum < 1500) return;
    const each = pace.sum / pace.n; pace.n = pace.sum = 0; if (each < 42) return;
    if (view.sharp > 1) view.sharp = 1; else { pace.rests = true; lively = Math.min(lively, 3); }
  }
  function frame(now) {
    raf = 0; const dt = Math.min(.05, (now - last) / 1000 || .016), calm = calmMq.matches, ease = (r) => calm ? 1 : 1 - Math.exp(-r * dt); let far = 0; watchPace(now - last); last = now;
    if (spin) { goal.a += spin * dt; spin *= Math.exp(-3.5 * dt); if (Math.abs(spin) < .04) spin = 0; far = 1; }
    for (const p of ['a', 'tip', 'mid', 'zoom', 'man']) { const g = goal[p] - view[p], q = ease(5); view[p] += g * q; far = Math.max(far, Math.abs(g) * (1 - q)); }
    if (!calm && lively > 0) { lively -= dt; view.t += dt * Math.min(1, lively / 5); far = 1; }
    swing += ((down ? 0 : scene.pick ? .16 : scene.kind === 'body' ? .42 : .20) - swing) * ease(2); view.sway = calm ? 0 : swing * Math.sin(view.t * .38);
    if (bang > 0) { bang = calm ? 0 : Math.max(0, bang - dt / 1.15); view.burst = Math.pow(Math.sin(Math.PI * bang), 1.5); far = 1; } else view.burst = 0;
    const P = view.touch, push = finger.on && !calm ? 1 : 0; P[2] += (push - P[2]) * ease(7); if (Math.abs(push - P[2]) < .02) P[2] = push; else far = 1;
    if (P[2] < .1) { P[0] = finger.x; P[1] = finger.y; } else { P[0] += (finger.x - P[0]) * ease(14); P[1] += (finger.y - P[1]) * ease(14); if (Math.hypot(finger.x - P[0], finger.y - P[1]) > .5) far = 1; } // a finger or mouse that lies still costs nothing
    if (view.wave[2] < 1) { view.wave[2] = calm ? 1 : Math.min(1, view.wave[2] + dt / 1.1); far = 1; }
    if (busy) { const f = view.step(calm ? -1 : dt); far = Math.max(far, f); if (f < .0008) { view.step(-1); busy = false; } }
    view.draw(); label(); if (far > .0015 && inView) wake(true);
  }
  function wake(on) { if (!on) lively = pace.rests ? 3 : LIVE; if (!raf && view && inView) { if (performance.now() - last > 100) last = performance.now() - 16; raf = requestAnimationFrame(frame); } }

  function say() { // which side you see, for a screen reader, and what the button does
    const d = ((Math.round(goal.a * 180 / Math.PI) % 360) + 360) % 360, side = d < 45 || d > 315 ? 'Front' : d < 135 ? 'Side' : d < 225 ? 'Back' : 'Other side';
    turner.setAttribute('aria-valuenow', d); turner.setAttribute('aria-valuetext', side); look.hidden = scene.kind !== 'body' && !scene.pick; look.textContent = scene.pick ? 'Show all' : side === 'Back' ? 'See front' : 'See back'; look.dataset.side = side;
  }

  /* ================= On the page ================= */
  const seen = new IntersectionObserver((l) => { inView = l[l.length - 1].isIntersecting; if (inView) { place(); wake(); } }, { rootMargin: '-64px 0px' }); // not for the strip behind the bars
  const sized = new ResizeObserver(() => { place(); if (view && scene) { view.draw(); label(); } });
  function place() { if (view && turner) view.place(turner); }

  function attach(el) {
    seen.disconnect(); sized.disconnect(); inView = false; down = null; finger.on = false;
    pane = el; turner = el.querySelector('.dt-turn'); look = el.querySelector('.dt-look'); tagBox = el.querySelector('.dt-tags'); el.prepend(canvas);
    // dots part around a finger or the mouse
    const feel = (e) => { const r = canvas.getBoundingClientRect(); finger.x = e.clientX - r.left; finger.y = e.clientY - r.top; finger.on = true; wake(); };
    el.addEventListener('pointerdown', feel); el.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || finger.on) feel(e); });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(n, (e) => { if (n === 'pointerleave' || e.pointerType !== 'mouse') finger.on = false; });
    const T = turner;
    T.onpointerdown = (e) => { if (e.button) return; down = { x: e.clientX, y: e.clientY, a: goal.a, t: e.timeStamp, px: e.clientX, v: 0, moved: false }; spin = 0; try { T.setPointerCapture(e.pointerId); } catch (_) {} };
    T.onpointermove = (e) => { if (!down) return; const dx = e.clientX - down.x; if (Math.abs(dx) > 6) down.moved = true; if (!down.moved) return; const dt = Math.max(1, e.timeStamp - down.t); down.v = down.v * .6 + (e.clientX - down.px) / dt * .4; down.px = e.clientX; down.t = e.timeStamp; goal.a = down.a + dx * .011; if (!calmMq.matches) view.a += (goal.a - view.a) * .5; wake(); };
    T.onpointerup = (e) => {
      if (!down) return; const d = down; down = null;
      if (d.moved) { if (!calmMq.matches && e.timeStamp - d.t < 60) spin = Math.max(-7, Math.min(7, d.v * 9)); wake(); say(); return; }
      if (Math.abs(e.clientY - d.y) > 10) return; const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, hit = view.pick(x, y, scene.kind === 'body' ? null : spots);
      view.wave = [x, y, 0]; wake(); if (hit > 0) scene.onPick(hit === scene.pick ? 0 : hit); else if (hit < 0 && scene.pick) scene.onPick(0);
    };
    T.onpointercancel = () => { down = null; };
    T.onkeydown = (e) => {
      const s = { ArrowLeft: -.35, ArrowRight: .35 }[e.key];
      if (s) goal.a += s; else if (e.key === 'Home' || e.key === 'End') goal.a = near(e.key === 'Home' ? 0 : Math.PI); else { if (e.key === 'Escape' && scene.pick) { e.stopPropagation(); scene.onPick(0); } return; }
      e.preventDefault(); wake(); say();
    };
    look.onclick = () => { spin = 0; if (scene.pick) scene.onPick(0); else { goal.a = near(look.dataset.side === 'Back' ? 0 : Math.PI); wake(); say(); } };
    place(); seen.observe(el); sized.observe(el); sized.observe(turner);
  }

  /* el: the pane with .dt-turn, .dt-look and .dt-tags inside. next: what it shows,
     { kind: 'body', sets: [11 numbers], pick, onPick } or
     { kind: 'towers', day, meals: [{ id, kcal }], eaten, burned (or null), burnId, target, unit, pick, onPick }.
     Returns a promise that fails when there can be no picture. */
  async function show(el, next) {
    if (!view) { view = makeCloud(canvas); for (let i = 0; i < N; i++) view.cur.set([...view.home[i], 0, 0, 0, .3, .3, .3, .1, 1], i * K); } // it starts as stars and gathers into its shape
    const was = scene, fromPick = was && was.pick; scene = next; if (pane !== el) attach(el);
    if (next.kind === 'body' && !view.body) { const b = await loadBody(); if (!view.body) view.body = b; if (scene !== next) return; }
    const turnBack = was && was.kind !== next.kind, first = !view.shaped; spin = 0;
    if (turnBack) { goal.a = near(0); bang = calmMq.matches ? 0 : 1; }
    if (fromPick && !next.pick && !turnBack) goal.a = near(next.kind === 'towers' || Math.abs(Math.cos(goal.a / 2)) > .7 ? 0 : Math.PI);
    if (next.kind === 'body') shapeBody();
    else { const same = was && was.kind === 'towers' && was.day === next.day && was.unit === next.unit && view.shaped; shapeTowers(same && (next.eaten > was.eaten || next.burned > was.burned) ? [Math.round(was.eaten / was.unit), Math.round((was.burned || 0) / was.unit)] : null); if (next.pick) goal.a = near(0); }
    if (first) { view.shaped = true; Object.assign(view, goal, calmMq.matches ? {} : { a: -1.5 }); view.t = calmMq.matches ? 0 : 2; }
    busy = true; place(); say(); if (calmMq.matches) frame(performance.now()); else { view.draw(); label(); } wake();
  }
  calmMq.addEventListener('change', () => wake());
  if (document.fonts) document.fonts.ready.then(() => { tags.forEach((t) => { t.w = 0; }); wake(true); });
  // state and rest are for the tests: what is going on, and a way to skip the minute until it comes to rest
  window.LiftlyDots = { show, state: () => ({ view, scene, goal, lively, busy, inView, running: !!raf, spots, tags }), rest: () => { lively = Math.min(lively, .2); } };
})();
