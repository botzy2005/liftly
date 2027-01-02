/* Liftly in dots: clouds of small lights that become your body, two towers of calories, the rest clock, your lifts as
   mountains, a heart, the stairs to your goal weight, a city of workouts and the loaded bar.
   Plain WebGL 2, no library. liftly-app.js loads this file when one of the pictures comes near the screen, writes every
   word and number itself, and works the same without it: an old browser or a contrast theme simply shows no picture.
   Battery: a picture draws only while something moves and it is in view. Of several on one screen only the one you look at
   floats, and it comes to rest a while after your last touch (LIVE). With reduced motion nothing moves at all. */
(function () {
  'use strict';
  const BODY = 9496, MAN = BODY + 400, N = 15096, K = 11, TAU = Math.PI * 2, STAGES = 3; // phones allow only a few pictures at a time
  const LIVE = { rest: 4, heart: 20 }, SLOW = { rest: 1, heart: 1 }; // seconds of floating after a touch (others 60); SLOW: 30 pictures a second are enough
  const calmMq = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ================= The cloud: where the dots are, and how they are drawn ================= */
  // Every dot: place 3, direction 3, colour 3, glow, loose (1 = a star on its own, not part of the shape)
  function makeCloud(cv) {
    const gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' }); if (!gl) throw new Error('no WebGL 2');
    let s = 11; const rnd = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const cur = new Float32Array(N * K), to = new Float32Array(N * K), rate = new Float32Array(N), home = [], off = new Uint16Array(N);
    for (let i = 0; i < N; i++) { rate[i] = 2.2 + rnd() * 3.6; home.push([(rnd() - .5) * 4.6, (rnd() - .25) * 3.6, (rnd() - .5) * 2.6]); }
    const STARS = 520, star = new Float32Array(STARS * 4); for (let i = 0; i < STARS * 4; i++) star[i] = rnd();
    const v = { home, cur, to, n: MAN, want: MAN, moving: 0, sway: 0, touch: [0, 0, 0], wave: [0, 0, 1], burst: 0, beat: [0, 0], occ: .027, man: 1, a: 0, tip: 0, mid: .92, pan: 0, zoom: 1, fit: [.9, 1.9], t: 0, frames: 0, sharp: 1.75, size: [0, 0], band: [0, 0], all: true };
  const head=`#version 300 es
  precision highp float;uniform vec4 cam,turn;uniform vec3 touch,wave;uniform vec2 px;uniform float mid,t,burst;
  vec3 hash(float i){return fract(sin(i*vec3(12.9898,78.233,37.719))*43758.5453);}
  vec3 spin(vec3 p){p=vec3(p.x*turn.x+p.z*turn.y,p.y,p.z*turn.x-p.x*turn.y);return vec3(p.x,p.y*turn.z-p.z*turn.w,p.z*turn.z+p.y*turn.w);}
  // on the screen; dots part around a finger and a tap sends a ring through them
  vec4 put(vec3 q){float w=(5.-q.z)/5.;vec2 s=cam.xy+vec2(q.x,-q.y)*cam.z/w,d=s-touch.xy;float l=length(d);s+=d/(l+14.)*touch.z*exp(-l*l/5200.)*46.;
  d=s-wave.xy;l=length(d);float r=(l-wave.z*520.)/34.;s+=d/(l+14.)*26.*exp(-r*r)*max(0.,1.-wave.z);
  return vec4((s/px*2.-1.)*vec2(1.,-1.)*w,(-q.z*.3)*w,w);}`;
  const V1=head+`layout(location=0)in vec3 p0;layout(location=1)in vec3 n0;layout(location=2)in vec3 c;layout(location=3)in vec2 g;uniform float pass,dpr,man,occ;uniform vec2 beat,band;out vec3 C;out vec2 R;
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
  float low=1.-smoothstep(.10,.50,p0.y);P+=M*solid*(.050*beat.x*low+.022*beat.y*(1.-low)); // the heart beats: first below, then the vessels
  vec3 q=spin(P-vec3(0.,mid,0.)),m=spin(M);float f=dot(m,normalize(vec3(0.,0.,5.)-q))/max(l,.001);
  if(pass<.5){q.z-=.03;gl_Position=put(q);gl_PointSize=cam.z*occ*dpr;C=vec3(0.);R=vec2(1.);if(f<-.1||solid<.5||burst>.02||off>.02)gl_Position=vec4(2.,2.,2.,1.);return;}
  gl_Position=put(q);float w=gl_Position.w,y=(1.-gl_Position.y/w)*.5*px.y,rim=1.-max(f,0.);
  float show=mix(1.,max(smoothstep(-.05,.25,f)*(.46+.80*rim*rim),off*.8),solid)*mix(smoothstep(band.x-6.,band.x+26.,y)*(1.-smoothstep(band.y-26.,band.y+6.,y)),1.,max(g.y,min(1.,burst*3.)));
  show*=.72+.56*h.z;float core=clamp(cam.z/270.,.8,1.7)*(.62+.40*g.x+.30*h.y)/w,halo=2.+4.6*g.x;R=vec2(core,halo)*dpr;gl_PointSize=(core+halo)*2.*dpr+2.;C=c*show*(1.+solid*.55*mix(beat.y,beat.x,low));if(show<.02||c.x+c.y<.004)gl_Position=vec4(2.,2.,2.,1.);}`;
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
      v.all = true; gl.blendFunc(gl.ONE, gl.ONE);
    };
    setup();
    cv.addEventListener('webglcontextlost', (e) => e.preventDefault()); // the phone took the graphics memory back: it returns by itself
    cv.addEventListener('webglcontextrestored', () => { setup(); v.draw(); });
    // the picture stands in the middle of `box`, a part of the canvas
    v.place = (box) => { const c = cv.getBoundingClientRect(), b = box.getBoundingClientRect(); v.size = [cv.clientWidth, cv.clientHeight]; v.cx = b.left - c.left + b.width / 2; v.cy = b.top - c.top + b.height / 2; v.band = [b.top - c.top, b.bottom - c.top]; v.w = b.width; v.h = b.height; };
    v.scale = () => Math.min(v.w * .95 / v.fit[0], v.h * .95 / v.fit[1]) * v.zoom;
    // n: how many dots the new shape uses. Those left over go dark and are not drawn any more once the shape stands.
    v.aim = (n) => {
      for (let i = n; i < v.n; i++) { const j = i * K; to.set([home[i][0], home[i][1], home[i][2], 0, 0, 0, 0, 0, 0, 0, 1], j); }
      for (let i = v.n; i < n; i++) cur.set([...home[i], 0, 0, 0, 0, 0, 0, 0, 1], i * K);
      v.want = n; v.n = Math.max(v.n, n); v.moving = 0;
      for (let i = 0; i < v.n; i++) { const j = i * K; for (let q = 0; q < K; q++) if (Math.abs(to[j + q] - cur[j + q]) > 1e-5) { off[v.moving++] = i; break; } }
    };
    // moves every dot that is not there yet a step; says how far the farthest still has to go
    v.step = (dt, fast) => {
      let far = 0, lo = N, hi = -1;
      for (let m = 0; m < v.moving; m++) {
        const i = off[m], k = dt < 0 ? 1 : 1 - Math.exp(-rate[i] * (fast || 1) * dt), j = i * K; if (i < lo) lo = i; if (i > hi) hi = i;
        for (let q = 0; q < K; q++) { const g = to[j + q] - cur[j + q]; cur[j + q] += g * k; if (q < 3 || q === 6) { const r = Math.abs(g) * (1 - k); if (r > far) far = r; } }
      }
      if (hi >= 0) v.fresh = v.fresh ? [Math.min(lo, v.fresh[0]), Math.max(hi, v.fresh[1])] : [lo, hi];
      if (dt < 0) { v.moving = 0; v.n = v.want; } return far;
    };
    v.draw = () => {
      const r = Math.min(devicePixelRatio || 1, v.sharp), w = Math.round(v.size[0] * r), h = Math.round(v.size[1] * r); if (!w || !h || gl.isContextLost()) return;
      v.frames++; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h); gl.depthMask(true); gl.clearColor(.0392, .0392, .0431, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const same = (X) => { gl.useProgram(X.P); gl.uniform4f(X.u('turn'), Math.cos(v.a + v.sway), Math.sin(v.a + v.sway), Math.cos(v.tip), Math.sin(v.tip)); gl.uniform2f(X.u('px'), v.size[0], v.size[1]); gl.uniform1f(X.u('dpr'), r); gl.uniform1f(X.u('t'), v.t); gl.uniform1f(X.u('burst'), v.burst); gl.uniform3f(X.u('touch'), ...v.touch); gl.uniform3f(X.u('wave'), ...v.wave); };
      same(B); gl.bindVertexArray(bufs.vao[1]); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.uniform2f(B.u('band'), v.band[0], v.band[1]); gl.uniform1f(B.u('pass'), 1); gl.drawArrays(gl.POINTS, 0, Math.round(STARS * Math.min(1, v.size[0] * v.size[1] / 520000)));
      same(A); gl.bindVertexArray(bufs.vao[0]);
      if (v.all || v.fresh) { const [lo, hi] = v.all ? [0, N - 1] : v.fresh; gl.bindBuffer(gl.ARRAY_BUFFER, bufs[0]); gl.bufferSubData(gl.ARRAY_BUFFER, lo * K * 4, cur, lo * K, (hi - lo + 1) * K); v.all = false; v.fresh = null; } // only what changed
      gl.uniform4f(A.u('cam'), v.cx - v.pan * v.scale(), v.cy, v.scale(), 0); gl.uniform1f(A.u('mid'), v.mid); gl.uniform1f(A.u('man'), v.man); gl.uniform1f(A.u('occ'), v.occ); gl.uniform2f(A.u('beat'), ...v.beat); gl.uniform2f(A.u('band'), v.band[0], v.band[1]);
      // first the solid shape without colour, so the far side stays hidden; then the lights
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.colorMask(false, false, false, false); gl.uniform1f(A.u('pass'), 0); gl.drawArrays(gl.POINTS, 0, v.n);
      gl.colorMask(true, true, true, true); gl.depthMask(false); gl.enable(gl.BLEND); gl.uniform1f(A.u('pass'), 1); gl.drawArrays(gl.POINTS, 0, v.n);
    };
    // where a place in the picture is on the canvas
    v.spot = (x, y, z) => { const c = Math.cos(v.a + v.sway), s = Math.sin(v.a + v.sway), e = Math.cos(v.tip), f = Math.sin(v.tip); y -= v.mid; const X = x * c + z * s, Z = z * c - x * s, Y = y * e - Z * f, D = Z * e + y * f, w = (5 - D) / 5, k = v.scale() / w; return [v.cx - v.pan * v.scale() + X * k, v.cy - Y * k, D]; };
    // where a dot of the body is right now: the same sums as pose() in the drawing above
  v.pose =b=>{const t=v.t,ss=(a,b,x)=>{x=Math.max(0,Math.min(1,(x-a)/(b-a)));return x*x*(3-2*x)},S=Math.sin,sd=b[0]<0?-1:1,x=Math.abs(b[0]),y=b[1],e=sd*.9,th=y>1.3?.18:.18+(1.3-y)*.16,arm=ss(th-.035,th+.035,x)*(1-ss(1.35,1.50,y)),leg=(1-ss(.82,.97,y))*(1-arm),r=sd>0?1:0;let P=b.slice(0,3),M=b.slice(3,6);
    const rx=(oy,oz,a)=>{const c=Math.cos(a),s=S(a),Y=P[1]-oy,Z=P[2]-oz;P=[P[0],Y*c-Z*s+oy,Y*s+Z*c+oz];M=[M[0],M[1]*c-M[2]*s,M[1]*s+M[2]*c]},rz=(ox,oy,a)=>{const c=Math.cos(a),s=S(a),X=P[0]-ox,Y=P[1]-oy;P=[X*c-Y*s+ox,X*s+Y*c+oy,P[2]];M=[M[0]*c-M[1]*s,M[0]*s+M[1]*c,M[2]]};
    rx(.895,.03,-(.22+.10*S(t*1.1+e))*(1-ss(.87,.91,y))*arm);rx(1.135,-.02,-(.40+.12*r+.13*S(t*.9+e))*(1-ss(1.09,1.18,y))*arm);rz(.215*sd,1.43,sd*(.10+.05*S(t*.7+e))*arm);rx(1.43,-.01,(.07+.06*S(t*.6+e*2))*arm);
    rx(.1,-.022,(.62+.10*S(t*.8+e))*(1-ss(.06,.115,y))*leg);rx(.515,.002,(.16+.24*r+.08*S(t*.7+e))*(1-ss(.46,.57,y))*leg);rx(.93,0,-(.03+.21*r+.05*S(t*.7+e+.6))*leg);rz(.088*sd,.93,sd*(.03+.015*S(t*.5))*leg);
    P[1]+=.024*S(t*.85);return[...P,...M]};
    // what is under a point of the canvas: a muscle, or the thing with that number in a list of dots; -1 for nothing
    v.pick = (x, y, flat) => {
      const a = v.a + v.sway; let best = -9, hit = -1;
      if (flat) { let near = 18; for (const d of flat) { if ((d[4] || d[5] || d[6]) && d[6] * Math.cos(a) - d[4] * Math.sin(a) < .1) continue; const q = v.spot(d[0], d[1], d[2]), r = Math.hypot(q[0] - x, q[1] - y); if (r < near) { near = r; hit = d[3]; } } return hit; }
      for (const b of v.body || []) { const q = v.pose(b); if (q[5] * Math.cos(a) - q[3] * Math.sin(a) <= .05) continue; const p = v.spot(q[0], q[1], q[2]); if (Math.abs(p[0] - x) < 11 && Math.abs(p[1] - y) < 11 && p[2] > best + .02) { best = p[2]; hit = b[6]; } }
      return hit;
    };
    return v;
  }

  /* ================= What is loaded only when a picture needs it ================= */
  const unpack = async (text) => new DataView(await new Response(new Blob([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const script = (src) => new Promise((ok, no) => { const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = () => { el.remove(); no(new Error(src)); }; document.head.appendChild(el); });
  const oncePer = (load) => { let asked = null; return () => asked = asked || load().catch((e) => { asked = null; throw e; }); }; // no connection the first time: ask again next time
  // The body: 9,496 dots in a file of its own, for the man only. Each is [x, y, z, direction x 3, muscle, shade].
  let body = null;
  const loadBody = oncePer(() => script('liftly-dots-body.js').then(() => unpack(window.LIFTLY_BODY)).then((d) => {
    const out = Array.from({ length: BODY }, () => [0, 0, 0, 0, 0, 0, 0, 0]); let o = 4; window.LIFTLY_BODY = null;
    for (let q = 0; q < 3; q++) for (let i = 0; i < BODY; i++, o += 2) out[i][q] = d.getUint16(o, true) / 30000 - [.6, .05, .25][q];
    for (let q = 3; q < 6; q++) for (let i = 0; i < BODY; i++, o++) out[i][q] = d.getInt8(o) / 127;
    for (let i = 0; i < BODY; i++, o++) out[i][6] = d.getUint8(o);
    for (let i = 0; i < BODY; i++, o++) out[i][7] = d.getUint8(o) / 255;
    body = out;
  }));
  // The heart: 7,600 dots, also a file of its own. Each is [x, y, z, direction x 3, shade; over 1.5 it is a vein].
  let heart = null;
  const loadHeart = oncePer(() => script('liftly-dots-heart.js').then(() => unpack(window.LIFTLY_HEART)).then((d) => {
    const n = d.byteLength / 10; window.LIFTLY_HEART = null;
    heart = Array.from({ length: n }, (_, i) => [0, 1, 2].map((q) => d.getInt16((q * n + i) * 2, true) / 15000).concat([0, 1, 2].map((q) => d.getInt8(n * 6 + q * n + i) / 127), d.getUint8(n * 9 + i) / 100));
  }));
  const needs = { body: loadBody, climb: loadBody, heart: loadHeart }, FONT = '800 220px Archivo,"Arial Narrow",Arial,sans-serif';
  const fontReady = oncePer(() => document.fonts ? Promise.race([document.fonts.load(FONT, '0123456789:.×'), new Promise((k) => setTimeout(k, 2500))]) : Promise.resolve());

  /* ================= Numbers and land, worked out once and kept ================= */
  const RED = [1, .13, .17], BONE = [1, .99, .96], times = (c, f) => c.map((x) => x * f), luck = (a, b) => { const q = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return q - Math.floor(q); };
  const orders = {}, orderOf = (n) => orders[n] = orders[n] || [...Array(n).keys()].sort((a, b) => (a * 7919) % n - (b * 7919) % n);
  // One thick number: dots on its face, along its rim and down its sides
  const glyphs = {}, TALL = .92, DEEP = .085;
  function glyph(ch, n) {
    const key = ch + n; if (glyphs[key]) return glyphs[key];
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), Z = 240; c.width = c.height = Z; x.fillStyle = '#fff'; x.textBaseline = 'alphabetic'; x.font = FONT;
    if ('fontStretch' in x) x.fontStretch = 'extra-condensed'; else x.setTransform(.62, 0, 0, 1, 0, 0); x.fillText(ch, 20, 200);
    const px = x.getImageData(0, 0, Z, Z).data, on = (i, j) => i >= 0 && j >= 0 && i < Z && j < Z && px[(j * Z + i) * 4 + 3] > 127, face = [], rim = []; let lo = Z, hi = 0;
    for (let j = 0; j < Z; j++) for (let i = 0; i < Z; i++) if (on(i, j)) {
      lo = Math.min(lo, i); hi = Math.max(hi, i); if (on(i - 1, j) && on(i + 1, j) && on(i, j - 1) && on(i, j + 1)) { face.push([i, j]); continue; }
      let gx = 0, gy = 0; for (let q = -3; q < 4; q++) for (let w = -3; w < 4; w++) if (!on(i + q, j + w)) { gx += q; gy += w; } const l = Math.hypot(gx, gy) || 1; rim.push([i, j, gx / l, -gy / l]);
    }
    const S = TALL / 156, W = Math.max(0, hi - lo) * S;
    const mixed = (list) => list.map((p, i) => [(i * 7919) % 104729, p]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
    const thin = (list, want) => { // as many points as asked for, all about equally far apart: try a distance, count, try again
      let a = .5, b = 14, best = list; list = mixed(list);
      for (let it = 0; it < 9; it++) {
        const r = (a + b) / 2, c = r / Math.SQRT2, G = Math.ceil(Z / c) + 5, cell = new Int16Array(G * G).fill(-1), got = [];
        next: for (const p of list) {
          const u = Math.floor(p[0] / c) + 2, v = Math.floor(p[1] / c) + 2; if (cell[v * G + u] >= 0) continue;
          for (let q = -2; q < 3; q++) for (let w = -2; w < 3; w++) { const o = cell[(v + q) * G + u + w]; if (o >= 0) { const dx = got[o][0] - p[0], dy = got[o][1] - p[1]; if (dx * dx + dy * dy < r * r) continue next; } }
          cell[v * G + u] = got.length; got.push(p);
        }
        if (got.length >= want) { best = got; a = r; } else b = r;
      }
      return best.slice(0, want);
    };
    const at = ([i, j]) => [(i - lo) * S, (200 - j) * S], out = [], rows = (l) => l.sort((p, q) => Math.round(p[1] / 9) - Math.round(q[1] / 9) || p[0] - q[0]);
    for (const p of rows(thin(face, Math.round(n * .46)))) out.push([...at(p), DEEP, 0, 0, 1, 1.05]);
    const e = rows(thin(rim, Math.round(n * .22))); for (const p of e) out.push([...at(p), DEEP, p[2] * .5, p[3] * .5, .707, 1.2]);
    for (let i = 0; e.length && out.length < n; i++) { const p = e[i % e.length], f = Math.floor(i / e.length); out.push(f < 1 ? [...at(p), -DEEP, p[2] * .6, p[3] * .6, -.53, .8] : [...at(p), DEEP - .035 * f - .01 * (i % 3), p[2], p[3], 0, .6]); }
    return glyphs[key] = { w: W, dots: out.slice(0, n) };
  }
  // the other digits are worked out ahead, one at a time, when the phone has nothing else to do
  let ahead = '0123456789'.split(''); const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 1500 }) : (f) => setTimeout(f, 120);
  function readAhead(n) { if (ahead.length) idle(() => { const d = ahead.pop(); if (d == null) return; glyph(d, n); readAhead(n); }); }
  const plateNumbers = {};
  function numberOn(text) { // the number on a plate, as points
    if (plateNumbers[text]) return plateNumbers[text];
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), l = []; c.width = 200; c.height = 80; x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = FONT.replace('220', '74'); x.fillText(text, 100, 42);
    const px = x.getImageData(0, 0, 200, 80).data; for (let j = 0; j < 80; j += 5) for (let i = 0; i < 200; i += 5) if (px[(j * 200 + i) * 4 + 3] > 120) l.push([(i - 100) / 80, (40 - j) / 80]); return plateNumbers[text] = l;
  }
  /* The mountains: one for each lift, as high as your best, drawn like a hiking map. Each contour line is scene.ring kilograms. */
  const PLACE = [[.10, -.44], [-.52, -.24], [.62, -.16], [-.18, .28], [.34, .44], [-.76, .46]], TOP = 1.12;
  let country = null;
  function landOf(lifts, ring, wide) {
    const key = JSON.stringify([lifts.map((l) => l.to), ring, wide]); if (country && country.key === key) return country;
    const most = Math.max(...lifts.map((l) => l.to)), high = (w) => w / most * TOP, rank = lifts.map((l, m) => m).sort((a, b) => lifts[b].to - lifts[a].to || a - b), // the highest at the back, so that none hides another
      M = lifts.map((l, m) => { const p = PLACE[rank.indexOf(m)]; return { H: high(l.to), R: (.30 + l.to / most * .42) * (.8 + .2 * wide), x: p[0] * wide, z: p[1], m }; });
    const grain = (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, e = u * u * (3 - 2 * u), f = v * v * (3 - 2 * v); return (luck(i, j) * (1 - e) + luck(i + 1, j) * e) * (1 - f) + (luck(i, j + 1) * (1 - e) + luck(i + 1, j + 1) * e) * f; };
    const land = (x, z) => { // how high the land is at a place, and whose mountain it is
      let best = 0, whose = 0, part = 0; for (const q of M) { const b = 1 - Math.hypot(x - q.x, z - q.z) / q.R; if (b <= 0) continue; const y = q.H * (.35 * b + .65 * b * b); if (y > best) { best = y; whose = q.m; part = b; } }
      if (!best) return [0, 0]; let n = 0, a = .55, q = 4.2; for (let o = 0; o < 4; o++) { n += a * (1 - Math.abs(2 * grain(x * q + 7.3 * whose + o * 3.1, z * q + 1.7 * o) - 1)); a *= .5; q *= 2.1; }
      return [Math.max(0, best + (n - .60) * part * (1 - part) * (.5 + M[whose].H * .7)), whose];
    };
    const X0 = -1.20 * wide, Z0 = -1.0, D = .0155, W = Math.ceil(2.44 * wide / D), Q = 130, g = new Float32Array((W + 1) * (Q + 1)), own = new Uint8Array(g.length), at = (i, j) => j * (W + 1) + i;
    for (let j = 0; j <= Q; j++) for (let i = 0; i <= W; i++) { const h = land(X0 + i * D, Z0 + j * D), k = at(i, j); g[k] = h[0]; own[k] = h[1]; }
    const segs = []; let total = 0;
    for (let j = 0; j < Q; j++) for (let i = 0; i < W; i++) {
      const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => [a, b, g[at(a, b)]]), lo = Math.min(c[0][2], c[1][2], c[2][2], c[3][2]), hi = Math.max(c[0][2], c[1][2], c[2][2], c[3][2]); if (!hi) continue;
      for (let n = Math.max(0, Math.ceil(lo / high(ring) - .35)); high((n + .35) * ring) < hi; n++) {
        const y = high((n + .35) * ring), cut = []; for (let q = 0; q < 4; q++) { const a = c[q], b = c[(q + 1) % 4]; if ((a[2] < y) !== (b[2] < y)) { const t = (y - a[2]) / (b[2] - a[2]); cut.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }
        for (let q = 0; q + 1 < cut.length; q += 2) { const len = Math.hypot(cut[q][0] - cut[q + 1][0], cut[q][1] - cut[q + 1][1]) * D; segs.push([cut[q], cut[q + 1], y, own[at(i, j)], n * ring, len]); total += len; }
      }
    }
    const from = (u, v) => g[at(Math.max(0, Math.min(W, Math.round(u))), Math.max(0, Math.min(Q, Math.round(v))))];
    const point = (u, v, y, m, kilo) => { const hx = (from(u + 1, v) - from(u - 1, v)) / (2 * D), hz = (from(u, v + 1) - from(u, v - 1)) / (2 * D), q = Math.hypot(hx, 1, hz); return [X0 + u * D, y, Z0 + v * D, -hx / q, 1 / q, -hz / q, m, kilo]; };
    const lit = [], dark = [], want = Math.round(7600 * Math.min(1.35, wide)); let carry = 0; segs.sort((a, b) => a[2] - b[2]);
    for (const s of segs) { carry += s[5] / total * want; while (carry >= 1) { carry--; const t = (lit.length * .618) % 1; lit.push(point(s[0][0] + (s[1][0] - s[0][0]) * t, s[0][1] + (s[1][1] - s[0][1]) * t, s[2], s[3], s[4])); } }
    for (let q = 0; q < 9000 && dark.length < 2200 * wide; q++) { const u = ((q * .7548776662) % 1) * W, v = ((q * .5698402910) % 1) * Q, h = from(u, v); if (h > .03) dark.push(point(u, v, h - .012, own[at(Math.round(u), Math.round(v))], 0)); }
    return country = { key, lit, dark, tops: M, high };
  }
  /* The city: where each building stands. A spiral road, each plot as far from the last; the newest lies in front. */
  const ROAD = .285, GAP = .262;
  function lotsOf(plots) { let t = 2.4; const l = plots.map((p) => { const r = ROAD * t / TAU, q = { ...p, t, r }; t += GAP / r; return q; }), end = l[Math.max(0, l.length - (l.length > 8 ? 2 : 1))].t; l.forEach((q) => { q.a = end - q.t; q.x = Math.sin(q.a) * q.r; q.z = Math.cos(q.a) * q.r; }); return l; }
  const PLATES = { 25: [.225, .050], 20: [.212, .044], 15: [.184, .040], 10: [.156, .034], 5: [.122, .030], 2.5: [.096, .026], 1.25: [.078, .022] }, BIG = 2.15; // real sizes, in metres
  const TURN = 20 * Math.PI / 180;

  /* ================= The shapes ================= */
  // Muscles: 1 Chest, 2 Back, 3 Shoulders, 4 Biceps, 5 Triceps, 6 Quads & legs, 7 Hamstrings, 8 Glutes & hips, 9 Calves, 10 Core, 11 Forearms & grip; 0 is skin.
  // Bright red from 6 sets, dark red for 1 to 5, white for none. LOOK: how far he turns to show a muscle, and its height.
  const LOOK = [[0, .83], [.25, 1.28], [Math.PI - .25, 1.24], [.7, 1.30], [.45, 1.20], [2.35, 1.20], [.35, .76], [Math.PI - .3, .74], [Math.PI - .45, .90], [Math.PI - .4, .56], [.2, 1.10], [.75, 1.05]];
  const stages = [], SWAY = { body: .42, towers: .20, rest: .16, peaks: .22, heart: .24, climb: .16, city: .20, bar: .13 };
  const lead = () => stages.filter((s) => s.share > 0).sort((a, b) => b.share - a.share)[0]; // of several pictures only the one you look at floats

  // One picture: a pane on the page with its own cloud
  function makeStage() {
    const canvas = document.createElement('canvas'), view = makeCloud(canvas), st = { view, share: 0, pane: null, scene: null };
    canvas.className = 'dt-sky'; canvas.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < N; i++) view.cur.set([...view.home[i], 0, 0, 0, .3, .3, .3, .1, 1], i * K); // it starts as stars and gathers into its shape
    let scene = null, pane = null, turner = null, look = null, tagBox = null;
    let raf = 0, last = 0, spin = 0, lively = 0, swing = 0, bang = 0, beat = 0, busy = false, inView = false, down = null, tags = [], spots = [];
    const goal = { a: 0, tip: 0, mid: .92, pan: 0, zoom: 1, man: 1 }, finger = { x: 0, y: 0, on: false };
    const near = (a) => a + Math.round((goal.a - a) / TAU) * TAU;
    // the side it shows by itself
    const face = (s) => s.kind === 'heart' ? .18 : s.kind === 'bar' ? -.86 : s.kind === 'climb' ? -(s.at - 1) * TURN - .12 : 0;

    // fills the cloud from a list of dots; what is left over waits in the dark, a few as stars
    function put(out, fit, occ, straight) {
      const set = (i, q) => { const h = view.home[i], f = q % 30 ? 0 : .30; view.to.set(out[q] || [h[0], h[1] - .6 + goal.mid * .4, h[2], 0, 0, 0, f, f, f, .1, 1], i * K); };
      if (straight) for (let i = 0; i < N; i++) set(i, i); else orderOf(N).forEach(set);
      st.used = out.length; view.fit = fit; view.occ = occ; view.aim(N);
    }
    const ground = (out, list, y, n, c, flat) => list.forEach((r, j) => { for (let i = 0; i < n; i++) { const a = i / n * TAU; out.push([Math.cos(a) * r, y, Math.sin(a) * r * (flat || 1), 0, 0, 0, ...times([c, c, c], 1 - j * .3), .1, 0]); } });

    function shapeBody() {
      const pick = scene.pick, sets = scene.sets; tags = []; spots = [];
      for (let i = 0; i < BODY; i++) {
        const b = body[i], id = b[6], n = id ? sets[id - 1] : 0, shade = .10 + 1.02 * Math.pow(b[7], 2.3);
        let c = !id ? [.66, .66, .68] : n >= 6 ? [1, .13, .17] : n ? [.66, .06, .10] : [.86, .85, .83], g = !id ? .15 : n >= 6 ? .72 : n ? .4 : .3;
        if (pick && id !== pick) { c = times(c, .42); g *= .3; } else if (pick) { g = 1; c = n >= 6 ? [1, .16, .20] : n ? [.86, .08, .13] : [1, .99, .96]; }
        view.to.set([b[0], b[1], b[2], b[3], b[4], b[5], c[0] * shade, c[1] * shade, c[2] * shade, g, 0], i * K);
      }
      // a faint pool of light far below his feet
      for (let i = BODY, q = 0; i < MAN; i++, q++) { const r = q < 80 ? .15 : q < 210 ? .27 : .40, n = q < 80 ? 80 : q < 210 ? 130 : 190, a = q / n * TAU, c = r < .2 ? .34 : r < .3 ? .20 : .11; view.to.set([Math.cos(a) * r, -.20, Math.sin(a) * r, 0, 0, 0, c, c, c, .1, 0], i * K); }
      const l = LOOK[pick]; view.fit = [.98, 2.10]; view.occ = .027; goal.mid = l[1]; goal.zoom = pick ? 1.55 : 1; goal.tip = .05; goal.man = 1; if (pick) goal.a = near(l[0]);
      view.aim(MAN);
    }
    // After a workout: the sets of one exercise fly in from around him and land in the muscle
    function land(id) {
      for (let d = 0; d < BODY; d++) if (body[d][6] === id && (d * 7919) % 100 < 62) { const a = (d * 2.39996) % TAU, r = .5 + (d * 7907 % 1000) / 1000 * .75, b = body[d]; view.cur.set([b[0] + Math.cos(a) * r, b[1] + Math.sin(a) * r * .8, b[2] + .25, 0, 0, 0, 1, .2, .24, .9, 1], d * K); }
      view.wave = [view.cx, view.cy - view.h * .18, 0]; view.aim(MAN);
    }
    // and then into that muscle
    function dive(id) {
      const a = near(LOOK[id][0]), c = Math.cos(a), s = Math.sin(a); let x = 0, y = 0, n = 0;
      for (const b of body) if (b[6] === id && b[0] > 0 && b[5] * c - b[3] * s > .4) { const p = view.pose(b); x += p[0] * c + p[2] * s; y += p[1]; n++; }
      goal.a = a; goal.pan = n ? x / n : 0; goal.mid = n ? y / n : LOOK[id][1]; goal.zoom = 6; goal.tip = 0;
    }

    // Calories: red is eaten, white is burned. One dot is scene.unit calories and a ring is a hundred dots. What the two have
    // in common stays calm; the difference is lifted off and shines. Meals lie on each other in the order of the day.
    const SIDE = 4600, RING = .05, FOOT = -.64, R = .19, LIFT = .085;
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
      orderOf(MAN).forEach((i, q) => {
        const d = out[q], h = view.home[i], f = q % 9 ? 0 : .30, j = i * K; view.to.set(d || [h[0], h[1] - .9, h[2], 0, 0, 0, f, f, f, .1, 1], j);
        const side = q >= SIDE ? 1 : 0, n = q - side * SIDE; // calories you just logged fall onto their tower from above
        if (d && from && q < SIDE * 2 && n >= from[side] && !calmMq.matches) { view.cur.set(d, j); view.cur[j + 1] += .55 + Math.min(1.6, (n - from[side]) / 300 * .5); }
      });
      const lo = FOOT - .28, hi = Math.max(goalY + .09, high + .13); view.fit = [1.10, hi - lo]; goal.mid = (lo + hi) / 2 + (pick ? .07 : 0); goal.tip = .17; goal.zoom = pick ? .93 : 1; goal.man = 0; view.occ = .027; view.aim(MAN);
      tagBox.textContent = ''; for (const t of tags) { const p = document.createElement('p'); p.className = t.kind; p.textContent = t.words; if (t.big != null) { const n = document.createElement('b'); n.textContent = t.big.toLocaleString(); p.append(' ', n); } tagBox.append(p); t.el = p; }
    }
    // the words in the towers stay with the thing they name
    function labelTowers() {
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

    /* Rest: the time itself, in thick numbers. Only the number that changes moves, and a light on the floor goes out. */
    function shapeRest() {
      const hot = scene.hot, digits = (scene.text.match(/\d/g) || []).length, each = digits > 4 ? 1900 : 2620, parts = [...scene.text].map((ch) => glyph(ch, /\d/.test(ch) ? each : 1000)), gap = .075, W = parts.reduce((a, p) => a + p.w, 0) + gap * (parts.length - 1), out = []; tags = []; spots = [];
      const on = Math.round(scene.share * 90);
      for (let i = 0; i < 90; i++) { const a = -Math.PI / 2 - i / 90 * TAU, lit = i < on, c = lit ? hot ? times(RED, 1.1) : [.86, .85, .83] : [.17, .17, .18]; for (let q = 0; q < 9; q++) { const r = .88 + Math.cos(q * 2.4) * .009 * Math.sqrt(q), b = a + Math.sin(q * 2.4) * .009 * Math.sqrt(q); out.push([Math.cos(b) * r, -.27, -Math.sin(b) * r, 0, 0, 0, ...c, lit ? .45 : .05, 0]); } }
      let x = -W / 2; for (const p of parts) { for (const d of p.dots) out.push([d[0] + x, d[1], ...d.slice(2, 6), ...times(hot ? times(RED, 1.25) : [.93, .92, .89], d[6]), hot ? .8 : .22, 0]); x += p.w + gap; }
      goal.mid = .29; goal.tip = .17; goal.zoom = 1; put(out, [Math.max(1.84, W + .34), 1.68], .030, true); if (each === 2620) readAhead(each);
    }
    /* Peaks: the red top of each mountain is what you gained */
    function shapePeaks() {
      const L = scene.lifts, pick = scene.pick, wide = Math.round(Math.max(1, Math.min(1.9, view.w / view.h * .6)) * 10) / 10, { lit, dark, tops, high } = landOf(L, scene.ring, wide), out = []; spots = []; tags = [];
      const ends = L.map((l, m) => Math.min(l.from, lit.reduce((a, d) => d[6] === m ? Math.max(a, d[7]) : a, 0))); // a small gain still colours the last ring
      for (const d of lit) {
        const l = L[d[6]], on = !pick || pick === d[6] + 1, gain = l.from < l.to && d[7] >= ends[d[6]], light = Math.max(0, d[3] * -.62 + d[4] * .50 + d[5] * .60), sh = .30 + 1.05 * light * light + .22 * d[1];
        let c = gain ? times(RED, 1.45) : times([.90, .89, .87], sh), glow = gain ? 1 : .22; if (!on) { c = times(c, .26); glow *= .3; }
        out.push([...d.slice(0, 6), ...c, glow, 0]); spots.push([d[0], d[1], d[2], d[6] + 1, d[3], d[4], d[5]]);
      }
      for (const d of dark) out.push([...d.slice(0, 6), 0, 0, 0, 0, 0]); // without light: you cannot see through the land
      tops.forEach((t, m) => { if (!pick || pick === m + 1) tags.push({ x: t.x, y: high(L[m].to) + .085, z: t.z, big: L[m].label, kind: 'white' }); });
      goal.mid = .50; goal.tip = .36; goal.zoom = pick ? 1.12 : 1; put(out, [2.02 * wide, 1.78], .046);
    }
    /* Heart: how you feel. It fills up, and beats faster the better you feel */
    function shapeHeart() {
      const out = [], level = -.66 + scene.full * 1.68; tags = []; spots = [];
      for (const d of heart) { const vein = d[6] > 1.5, on = d[1] < level + .035 * Math.sin(d[0] * 7 + d[2] * 5), sh = vein ? 1 : .15 + 1.05 * Math.pow(Math.min(1, d[6]), 1.7); out.push([...d.slice(0, 6), ...(vein ? on ? [1.35, .42, .42] : [.92, .90, .88] : times(on ? RED : [.62, .61, .61], sh)), vein ? on ? .8 : .35 : on ? .5 : .12, 0]); }
      ground(out, [.34, .52, .70], -.90, 90, .36); goal.mid = .12; goal.tip = .10; goal.zoom = 1; put(out, [1.42, 2.16], .030);
    }
    function pulse(dt, on) { // two beats and a pause; the vessels follow the chambers
      if (scene.kind !== 'heart' || !on) { view.beat = [0, 0]; return; }
      beat = (beat + dt / scene.every) % 1; const g = (c, w) => Math.exp(-Math.pow((beat - c) / w, 2)), f = Math.min(1, lively / 2) * (.6 + .6 * scene.full); view.beat = [f * (g(.14, .055) + .45 * g(.36, .06)), f * .9 * g(.25, .07)];
    }
    /* Climb: a spiral stair from your first weight to your goal, and the man on the step you are on */
    function shapeClimb() {
      const { steps, at, marks, pick } = scene, rise = Math.min(.105, 1.472 / steps), out = []; spots = []; tags = [];
      const H = TURN * .455, R0 = .12, R1 = .74, tight = steps > 16 ? .040 : .034;
      for (let i = 0; i < steps; i++) {
        const mid = i * TURN, y = (i + 1) * rise, done = i < at, here = i === at - 1, id = (marks.find((m) => i < m.step) || { id: 0 }).id, on = !pick || pick === id, base = done ? times(RED, here ? 1.55 : 1.25) : [.98, .96, .93], dim = on ? 1 : .30, glow = (done ? here ? .9 : .6 : .22) * (on ? 1 : .3);
        const add = (r, a, yy, n, sh) => { const A = mid + a, S = Math.sin(A), C = Math.cos(A); out.push([S * r, yy, C * r, n[0] * S + n[2] * C, n[1], n[0] * C - n[2] * S, ...times(base, sh * dim), glow, 0]); spots.push([S * r, yy, C * r, id, 0, 0, 0]); };
        for (let q = 0; q <= 8; q++) { const r = R0 + .03 + (R1 - R0 - .06) * q / 8, n = Math.max(2, Math.round(r * H * 2 / tight)); for (let w = 0; w <= n; w++) add(r, (w / n * 2 - 1) * H * .88, y, [0, 1, 0], .52); }
        for (const e of [0, -.040]) { for (let w = 0; w <= 20; w++) add(R1, (w / 20 * 2 - 1) * H, y + e, [0, 0, 0], e ? .42 : .88); for (const s of [-1, 1]) for (let w = 0; w <= 30; w++) add(R0 + (R1 - R0) * w / 30, s * H, y + e, [0, 0, 0], e ? .26 : .62); for (let w = 0; w <= 4; w++) add(R0, (w / 4 * 2 - 1) * H, y + e, [-.75, .5, 0], .7); }
      }
      const where = (at - 1) * TURN, px = Math.sin(where) * .50, pz = Math.cos(where) * .50, py = at * rise + .050, Z = .34, turn = where + .62, c = Math.cos(turn), s = Math.sin(turn);
      for (const b of littleMan()) { const sh = .10 + 1.02 * Math.pow(b[7], 2.3); out.push([px + (b[0] * c + b[2] * s) * Z, py + b[1] * Z, pz + (b[2] * c - b[0] * s) * Z, b[3] * c + b[5] * s, b[4], b[5] * c - b[3] * s, ...times(b[6] ? [.86, .85, .83] : [.66, .66, .68], sh * (pick ? .55 : .80)), 0, 0]); }
      for (let y = .02; y < steps * rise; y += .0115) for (const a of [0, 2.1, 4.2]) out.push([Math.cos(a + y * 9) * .028, y, Math.sin(a + y * 9) * .028, 0, 0, 0, .34, .34, .34, .1, 0]);
      ground(out, [.86, 1.0], 0, 110, .34);
      const tag = (i, t, kind, up) => { const a = i * TURN; tags.push({ x: Math.sin(a) * .66, y: (i + 1) * rise + up, z: Math.cos(a) * .66, big: t[0], small: t[1], kind }); }, m = marks.find((q) => q.id === pick);
      if (m) tag(m.step - 1, m.label, 'white', .13); else { tags.push({ x: px, y: py + 1.78 * Z + .10, z: pz, big: scene.now[0], small: scene.now[1], kind: 'white' }); if (at < steps) tag(steps - 1, scene.end, 'white less', .12); if (scene.start) tag(0, scene.start, 'white less', -.21); }
      const more = Math.max(steps * rise + .22, py + 1.78 * Z + .14) - 1.69; // taller than usual when he stands at the top, lower when there are few steps
      goal.mid = .78 + more * .5; goal.tip = .40; goal.zoom = 1; if (m) goal.a = near(-(m.step - 1.5) * TURN); put(out, [1.72, Math.max(1.5, 2.16 + more)], .036);
    }
    const littleMan = () => st.little = st.little || body.filter((_, i) => i % 9 < 4).map((b) => { const t = view.t; view.t = 2; const p = view.pose(b); view.t = t; return [...p, b[6], b[7]]; });
    /* City: one building for each workout, one floor for each set; this week stands in front in red */
    function shapeCity() {
      const WIDE = .080, FLOOR = .0290, lots = lotsOf(scene.plots), pick = scene.pick, per = scene.per || 1, out = []; spots = []; tags = []; let far = .5, tall = 0;
      const floors = lots.reduce((a, L) => a + Math.ceil(L.sets / per), 0), panes = floors * 16 < 11200 ? 4 : floors * 12 < 11200 ? 3 : 2;
      lots.forEach((L, m) => {
        const c = Math.cos(L.a), s = Math.sin(L.a), at = (u, y, v) => [L.x + u * c + v * s, y, L.z - u * s + v * c], turn = (n) => [n[0] * c + n[2] * s, n[1], n[2] * c - n[0] * s]; far = Math.max(far, L.r);
        if (!L.sets) { for (let q = 0; q < 32; q++) { const u = (q % 8) / 4 - 1, e = [[u, -1], [1, u], [-u, 1], [-1, -u]][q / 8 | 0]; out.push([...at(e[0] * WIDE, 0, e[1] * WIDE), 0, 0, 0, .5, .5, .5, .1, 0]); } return; }
        const on = !pick || pick === L.id, dim = on ? 1 : .30, up = Math.ceil(L.sets / per), H = up * FLOOR, add = (u, y, v, n, col, g) => { const q = at(u, y, v); out.push([...q, ...turn(n), ...times(col, dim), g * (on ? 1 : .25), 0]); spots.push([...q, L.id, 0, 0, 0]); }; tall = Math.max(tall, H);
        for (let f = 0; f < up; f++) for (let e = 0; e < 4; e++) for (let q = 0; q < panes; q++) { const u = (q - (panes - 1) / 2) * .154 / panes, lit = luck(m * 7.3 + f, e * 5.1 + q) > .26 ? 1.25 + 1.25 * luck(f + q * 3.7, m + e) : .22, n = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]][e], col = L.hot ? times(RED, lit * 1.05) : times([1, .95, .86], lit * .80); add(e % 2 ? n[0] * WIDE : u, (f + .55) * FLOOR, e % 2 ? u : n[2] * WIDE, n, col, L.hot ? .6 : lit > 2 ? .5 : .14); }
        for (let e = 0; e < 4; e++) for (let q = 0; q < 7; q++) { const u = (q / 7 * 2 - 1) * WIDE, w = [[u, WIDE], [WIDE, -u], [-u, -WIDE], [-WIDE, u]][e]; add(w[0], H + .010, w[1], [0, 0, 0], L.hot ? RED : [.40, .39, .37], L.hot ? .5 : .08); }
        for (let q = 0; q < 9; q++) out.push([...at((q % 3 - 1) * .05, H, ((q / 3 | 0) - 1) * .05), 0, 1, 0, 0, 0, 0, 0, 0]); // a dark roof
        if (pick === L.id) { tags.push({ x: L.x, y: H + .10, z: L.z, big: String(L.sets), small: L.sets === 1 ? 'set' : 'sets', kind: L.hot ? 'hot' : 'white' }); goal.a = near(-L.a); }
      });
      const end = lots[lots.length - 1].t + .2, zero = lots[Math.max(0, lots.length - (lots.length > 8 ? 2 : 1))].t; for (let t = 1.2; t < end && out.length < N - 40; t += .024 / Math.max(.1, ROAD * t / TAU)) { const r = ROAD * (t / TAU + .5), a = zero - t; out.push([Math.sin(a) * r, -.004, Math.cos(a) * r, 0, 0, 0, .40, .385, .36, .08, 0]); } // the road
      far += .16; goal.mid = Math.min(.14, tall / 2); goal.tip = .60; goal.zoom = 1; put(out, [far * 2, far * 1.13 + Math.max(.42, tall * .8)], .050);
    }
    /* Bar: one end of the bar with the plates for your next weight. What is new is red */
    function shapeBar() {
      const plan = scene.plates, out = [], STEEL = [.80, .79, .78], far = (x) => Math.max(0, Math.min(1, 1 + (x + .25) * .42)); spots = []; tags = []; st.fresh = [];
      const add = (x, y, z, n, c, g) => out.push([x - .16, y, z, ...n, ...c, g, 0]);
      const tube = (x0, x1, r, step, c, g) => { for (let x = x0, q = 0; x <= x1; x += step, q++) { const n = Math.max(6, Math.round(r * TAU / step)); for (let i = 0; i < n; i++) { const a = (i + q % 2 * .5) / n * TAU, f = far(x); if (f > .03) add(x, Math.cos(a) * r, Math.sin(a) * r, [0, Math.cos(a), Math.sin(a)], times(c, f * (.35 + .5 * Math.max(0, Math.cos(a - .5)))), g); } } };
      const hoop = (x, r, dir, c, g, step) => { const n = Math.max(6, Math.round(r * TAU / (step || .0205))); for (let i = 0; i < n; i++) { const a = i / n * TAU, y = Math.cos(a), z = Math.sin(a); add(x, y * r, z * r, dir || [0, y, z], c(a), g); } };
      tube(-2.6, -.02, .034, .030, STEEL, .08); for (const r of [.05, .068]) hoop(0, r, [1, 0, 0], () => [.9, .89, .87], .25, .016); for (const x of [-.05, -.025, 0]) hoop(x, .075, null, () => [.7, .69, .68], .15, .018);
      let x = .012; const size = (q) => plan[q] ? PLATES[plan[q].kg][0] * BIG : 0;
      plan.forEach(({ kg, fresh }, q) => {
        const r = size(q), t = PLATES[kg][1] * BIG * .78, c = fresh ? times(RED, 1.35) : [.92, .91, .89], start = out.length, next = size(q + 1), before = size(q - 1);
        for (let k = 0; k < 4; k++) hoop(x + t * (.06 + k * .293), r, null, (a) => times(c, .42 + .40 * Math.max(0, Math.cos(a - .5))), fresh ? .7 : .14); // the edge
        for (const [f, n] of [[x + t, 1], [x, -1]]) {
          const shut = n > 0 ? next : before, inner = Math.max(n > 0 ? .042 : .09, shut >= r ? r * .84 : 0); hoop(f, r * .985, [n * .9, 0, 0], () => times(c, 1.05), fresh ? .9 : .32, .0165);
          for (let R = r - .036, k = 0; R > inner; R -= n > 0 ? .031 : .07, k++) { const lip = R > r * .84, hub = R < .085; hoop(f - (lip || hub ? 0 : n * .012), R, [n, 0, 0], (a) => times(c, (lip ? .62 : hub ? .74 : .30) + .16 * Math.pow(Math.max(0, Math.cos(2 * (a - .7))), 6)), fresh ? .5 : .1, .026); }
        }
        const room = r * .96 - Math.max(next, .07), high = Math.min(.17, room * .74), at = Math.max(next, .07) + room / 2; if (high > .075) for (const s of r > .3 ? [1, -1] : [1]) for (const [u, v] of numberOn(String(kg))) add(x + t + .006, s * at + v * high * s, -u * high * s, [1, 0, 0], times(c, 1.5), fresh ? .9 : .5);
        if (fresh) st.fresh.push([start, out.length]); x += t + .008;
      });
      const end = Math.max(.96, x + .16); tube(x, end, .054, .024, STEEL, .1); hoop(end, .054, [.9, 0, 0], () => [1, .99, .96], .4, .014); for (const R of [.036, .018]) hoop(end, R, [1, 0, 0], () => [.6, .6, .59], .1, .018);
      tags.push({ x: x * .5 - .16, y: Math.max(.1, size(0)) + .13, z: 0, big: scene.label[0], small: scene.label[1], kind: 'white' });
      goal.mid = .04; goal.tip = .17; goal.zoom = 1; put(out, [1.26, 1.34], .046);
    }
    function slide() { // the new plates come in along the bar
      const order = orderOf(N); for (const [a, b] of st.fresh) for (let q = a; q < b && q < N; q++) { const j = order[q] * K; view.cur.set([view.to[j] + .9 + .5 * luck(q, 3), view.to[j + 1], view.to[j + 2], 0, 0, 0, 1, .2, .24, .8, 1], j); } view.aim(N);
    }
    const shapes = { body: shapeBody, rest: shapeRest, peaks: shapePeaks, heart: shapeHeart, climb: shapeClimb, city: shapeCity, bar: shapeBar };

    /* ================= The words in the picture ================= */
    function write() { // liftly-app.js chose them; here they only get their place
      if (!tagBox) return; tagBox.textContent = '';
      for (const t of tags) { const p = document.createElement('p'), b = document.createElement('b'); p.className = t.kind; b.textContent = t.big; if (t.small) { const s = document.createElement('small'); s.textContent = ' ' + t.small; b.append(s); } p.append(b); tagBox.append(p); t.el = p; }
    }
    function label() {
      if (!tags.length) return; if (scene.kind === 'towers') { labelTowers(); return; }
      const up = .024 * Math.sin(view.t * .85), show = Math.max(0, 1 - view.burst * 2.5) * Math.max(0, Math.min(1, 1.9 - 1.6 * Math.abs(goal.a - view.a))); tagBox.style.opacity = show; if (!show) return;
      for (const t of tags) { if (!t.w) { t.w = t.el.offsetWidth; t.h = t.el.offsetHeight; } const q = view.spot(t.x, t.y + up, t.z || 0); t.at = Math.max(10, Math.min(view.size[0] - 10 - t.w, q[0] - t.w / 2)); t.up = Math.max(view.band[0] + t.h / 2, q[1]); t.deep = q[2]; }
      for (const t of tags) { // two that would lie on each other: the one behind steps back
        const under = tags.some((o) => o !== t && o.deep > t.deep && Math.abs(o.up - t.up) < (o.h + t.h) * .42 && o.at < t.at + t.w && t.at < o.at + o.w);
        if (under !== t.under) { t.under = under; t.el.style.visibility = under ? 'hidden' : ''; } t.el.style.transform = 'translate(' + t.at.toFixed(1) + 'px,' + t.up.toFixed(1) + 'px) translateY(-50%)';
      }
    }

    /* ================= Time: one step, and only while something moves ================= */
    // A weak phone: first fewer pixels, then no floating by itself. Measured over a second and a half of steady drawing.
    const pace = { n: 0, sum: 0, rests: false };
    function watchPace(ms, slow) {
      if (ms > 400) return; pace.n++; pace.sum += ms; if (pace.sum < 1500) return;
      const each = pace.sum / pace.n; pace.n = pace.sum = 0; if (each < (slow ? 52 : 42)) return;
      if (view.sharp > 1) view.sharp = 1; else { pace.rests = true; lively = Math.min(lively, 3); }
    }
    function frame(now) {
      raf = 0; const slow = SLOW[scene.kind] && !finger.on && bang <= 0; if (slow && now - last < 30) { raf = requestAnimationFrame(frame); return; }
      const dt = Math.min(.05, (now - last) / 1000 || .016), calm = calmMq.matches, ease = (r) => calm ? 1 : 1 - Math.exp(-r * dt), first = lead() === st; let far = 0; watchPace(now - last, slow); last = now;
      if (spin) { goal.a += spin * dt; spin *= Math.exp(-3.5 * dt); if (Math.abs(spin) < .04) spin = 0; far = 1; }
      for (const p of ['a', 'tip', 'mid', 'pan', 'zoom', 'man']) { const g = goal[p] - view[p], q = ease(5); view[p] += g * q; far = Math.max(far, Math.abs(g) * (1 - q)); }
      const floats = !calm && lively > 0 && first; if (floats) { lively -= dt; view.t += dt * Math.min(1, lively / 5); far = 1; }
      swing += ((down ? 0 : scene.pick ? scene.kind === 'body' || scene.kind === 'towers' ? .16 : .12 : SWAY[scene.kind]) - swing) * ease(2); view.sway = calm ? 0 : swing * Math.sin(view.t * .38); pulse(dt, floats);
      if (bang > 0) { bang = calm ? 0 : Math.max(0, bang - dt / 1.15); view.burst = Math.pow(Math.sin(Math.PI * bang), 1.5); far = 1; } else view.burst = 0;
      const P = view.touch, push = finger.on && !calm ? 1 : 0; P[2] += (push - P[2]) * ease(7); if (Math.abs(push - P[2]) < .02) P[2] = push; else far = 1;
      if (P[2] < .1) { P[0] = finger.x; P[1] = finger.y; } else { P[0] += (finger.x - P[0]) * ease(14); P[1] += (finger.y - P[1]) * ease(14); if (Math.hypot(finger.x - P[0], finger.y - P[1]) > .5) far = 1; } // a finger or mouse that lies still costs nothing
      if (view.wave[2] < 1) { view.wave[2] = calm ? 1 : Math.min(1, view.wave[2] + dt / 1.1); far = 1; }
      if (busy) { const quick = scene.kind === 'rest', f = view.step(calm ? -1 : dt, quick ? 3 : 1); far = Math.max(far, f); if (f < (quick ? .006 : .0008)) { view.step(-1); busy = false; } }
      view.draw(); label(); if (far > .0015 && inView) wake(true);
    }
    function wake(on) { if (!on) lively = pace.rests ? 3 : scene && LIVE[scene.kind] || 60; if (!raf && scene && inView) { if (performance.now() - last > 100) last = performance.now() - 16; raf = requestAnimationFrame(frame); } }

    function say() { // which side you see, for a screen reader, and what the button does
      const d = ((Math.round(goal.a * 180 / Math.PI) % 360) + 360) % 360, side = d < 45 || d > 315 ? 'Front' : d < 135 ? 'Side' : d < 225 ? 'Back' : 'Other side';
      if (turner.hasAttribute('role')) { turner.setAttribute('aria-valuenow', d); turner.setAttribute('aria-valuetext', side); }
      if (look) { look.hidden = scene.kind !== 'body' && !scene.pick; look.textContent = scene.pick ? 'Show all' : side === 'Back' ? 'See front' : 'See back'; look.dataset.side = side; }
    }

    /* ================= On the page ================= */
    const seen = new IntersectionObserver((l) => { // not for the strip behind the bars
      const e = l[l.length - 1], was = lead(); inView = e.isIntersecting; st.share = inView ? e.intersectionRect.width * e.intersectionRect.height + 1 : 0;
      if (inView) { place(); wake(st.share > 1 && st.met); st.met = true; } const now = lead(); if (now && now !== was) now.wake(true); if (!inView) st.met = false;
    }, { rootMargin: '-64px 0px', threshold: [0, .2, .4, .6, .8, 1] });
    const sized = new ResizeObserver(() => { place(); for (const t of tags) t.w = 0; if (scene && view.shaped) { view.draw(); label(); } });
    function place() { if (turner) view.place(turner); }

    function attach(el) {
      seen.disconnect(); sized.disconnect(); inView = false; st.share = 0; st.met = false; down = null; finger.on = false;
      pane = st.pane = el; turner = el.querySelector('.dt-turn'); look = el.querySelector('.dt-look'); tagBox = el.querySelector('.dt-tags'); el.prepend(canvas);
      // dots part around a finger or the mouse
      const mine = () => st.pane === el, feel = (e) => { if (!mine()) return; const r = canvas.getBoundingClientRect(); finger.x = e.clientX - r.left; finger.y = e.clientY - r.top; finger.on = true; wake(); };
      el.addEventListener('pointerdown', feel); el.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || finger.on) feel(e); });
      for (const n of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(n, (e) => { if (mine() && (n === 'pointerleave' || e.pointerType !== 'mouse')) finger.on = false; });
      const T = turner, still = () => scene.kind === 'rest';
      T.onpointerdown = (e) => { if (e.button || still()) return; down = { x: e.clientX, y: e.clientY, a: goal.a, t: e.timeStamp, px: e.clientX, v: 0, moved: false }; spin = 0; try { T.setPointerCapture(e.pointerId); } catch (_) {} };
      T.onpointermove = (e) => { if (!down) return; const dx = e.clientX - down.x; if (Math.abs(dx) > 6) down.moved = true; if (!down.moved) return; const dt = Math.max(1, e.timeStamp - down.t); down.v = down.v * .6 + (e.clientX - down.px) / dt * .4; down.px = e.clientX; down.t = e.timeStamp; goal.a = down.a + dx * .011; if (!calmMq.matches) view.a += (goal.a - view.a) * .5; wake(); };
      T.onpointerup = (e) => {
        if (!down) return; const d = down; down = null;
        if (d.moved) { if (!calmMq.matches && e.timeStamp - d.t < 60) spin = Math.max(-7, Math.min(7, d.v * 9)); wake(); say(); return; }
        if (Math.abs(e.clientY - d.y) > 10) return; const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, hit = !scene.onPick ? 0 : view.pick(x, y, scene.kind === 'body' ? null : spots);
        view.wave = [x, y, 0]; wake(); if (hit > 0) scene.onPick(hit === scene.pick ? 0 : hit); else if (hit < 0 && scene.pick) scene.onPick(0);
      };
      T.onpointercancel = () => { down = null; };
      T.onkeydown = (e) => {
        const s = { ArrowLeft: -.35, ArrowRight: .35 }[e.key];
        if (s) goal.a += s; else if (e.key === 'Home' || e.key === 'End') goal.a = near(face(scene) + (e.key === 'Home' ? 0 : Math.PI)); else { if (e.key === 'Escape' && scene.pick) { e.stopPropagation(); scene.onPick(0); } return; }
        e.preventDefault(); wake(); say();
      };
      if (look) look.onclick = () => { spin = 0; if (scene.pick) scene.onPick(0); else { goal.a = near(look.dataset.side === 'Back' ? 0 : Math.PI); wake(); say(); } };
      place(); seen.observe(el); sized.observe(el); sized.observe(turner);
    }

    async function show(el, next) {
      const was = scene, fromPick = was && was.pick, calm = calmMq.matches; scene = st.scene = next; if (pane !== el) attach(el);
      if (needs[next.kind]) await needs[next.kind](); if (next.kind === 'rest' || next.kind === 'bar') await fontReady(); if (scene !== next) return;
      view.body = body; const other = was && was.kind !== next.kind && view.shaped, first = !view.shaped; spin = 0; goal.pan = 0; goal.man = 0; if (first) place();
      if (other || first) goal.a = near(face(next)); if (other) bang = calm || next.soft ? 0 : 1;
      if (fromPick && !next.pick && !other) goal.a = near(next.kind !== 'body' ? face(next) : Math.abs(Math.cos(goal.a / 2)) > .7 ? 0 : Math.PI);
      if (next.kind === 'towers') { const same = was && was.kind === 'towers' && was.day === next.day && was.unit === next.unit && view.shaped; shapeTowers(same && (next.eaten > was.eaten || next.burned > was.burned) ? [Math.round(was.eaten / was.unit), Math.round((was.burned || 0) / was.unit)] : null); if (next.pick) goal.a = near(0); }
      else { shapes[next.kind](); write(); }
      if (next.kind === 'climb' && was && was.kind === 'climb' && was.at !== next.at && !next.pick) goal.a = near(face(next));
      if (first) { view.shaped = true; Object.assign(view, goal, calm ? {} : { a: goal.a - (next.kind === 'body' || next.kind === 'towers' ? 1.5 : .9) }); view.t = calm ? 0 : 2; }
      if (next.soft && !calm && (other || first)) { for (let j = 0; j < view.want * K; j += K) { view.cur.set(view.to.subarray(j, j + K), j); view.cur.fill(0, j + 6, j + 10); } view.all = true; view.aim(view.want); }
      if (next.land || next.face) goal.a = near(LOOK[next.face || next.land[0]][0]); if (!calm && next.land) next.land.forEach(land); if (!calm && next.into) dive(next.into); if (!calm && next.slide) slide();
      busy = true; place(); say(); if (calm) { if (!raf) frame(performance.now()); } else if (next.kind !== 'rest' || first) { view.draw(); label(); } wake(next.quiet && !first);
    }
    return Object.assign(st, { show, wake, rest: () => { lively = Math.min(lively, .2); }, fonts: () => { tags.forEach((t) => { t.w = 0; }); wake(true); }, state: () => ({ view, scene, goal, lively, busy, inView, running: !!raf, spots, tags, used: st.used }) });
  }

  /* el: the pane with .dt-turn inside, and .dt-look and .dt-tags if it has them. next: what it shows. Every picture can have
     pick (the number of the thing that is chosen, 0 for none) and onPick, and
     body:   sets: [11 numbers]; land: [muscles whose sets fly in now]; face: the muscle he turns to you; into: one the camera flies into;
             soft: he lights up where he stands instead of gathering from the stars
     towers: day, meals: [{ id, kcal }], eaten, burned (or null), burnId, target, unit
     rest:   text ('1:24'), share of the time that is left, hot (red); quiet: only the clock moved on
     peaks:  lifts: [{ from, to, label }], ring (kilograms for one contour line)
     heart:  full (0 to 1), every (seconds for a beat)
     climb:  steps, at (steps done), marks: [{ id, step, label }], now, start (or null), end: [big, small]
     city:   plots: [{ id, sets (0: a planned day you missed), hot }], oldest first; per (sets for one floor)
     bar:    plates: [{ kg, fresh }] for one side, heaviest first; label: [big, small]; slide: the new ones come in
     Returns a promise that fails when there can be no picture. */
  function stageFor(el, kind) {
    const free = (s) => !s.pane || !s.pane.isConnected || !s.pane.getClientRects().length;
    const found = stages.find((s) => s.pane === el) || stages.find((s) => s.scene && s.scene.kind === kind && free(s)) || stages.find(free); if (found) return found;
    if (stages.length < STAGES) { try { const s = makeStage(); stages.push(s); return s; } catch (e) { if (!stages.length) throw e; } }
    return stages.slice().sort((a, b) => a.share - b.share)[0];
  }
  calmMq.addEventListener('change', () => stages.forEach((s) => s.wake()));
  if (document.fonts) document.fonts.ready.then(() => stages.forEach((s) => s.fonts()));
  const of = (kind) => stages.find((s) => s.scene && s.scene.kind === kind && s.pane.isConnected) || (kind ? null : lead() || stages[stages.length - 1]);
  // body gives his dots to liftly-moves.js. warm loads ahead what a picture needs. state, count and rest are for the tests: what is going on, and a way to skip the time until it comes to rest
  window.LiftlyDots = { show: async (el, next) => stageFor(el, next.kind).show(el, next), state: (kind) => { const s = of(kind); return s ? s.state() : {}; }, count: () => stages.length, warm: (kind) => needs[kind] ? needs[kind]() : Promise.resolve(), body: () => loadBody().then(() => body), glyph, ready: (kind) => kind === 'body' ? !!body : true, rest: () => stages.forEach((s) => s.rest()) };
})();
