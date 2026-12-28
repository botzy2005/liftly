/* Liftly web app layer: accounts (Supabase Auth), synced storage (Supabase table liftly_docs),
   the AI coach (server function /api/claude), and the install prompt.
   It is active only on the deployed website. Inside claude.ai, on the local server (localhost,
   private network addresses) and from file:// it does nothing, so those versions keep working as before.
   It gives liftly-app.js the same small interface claude.ai pages use: claude.use('db' | 'user' | 'sample'). */
(function () {
  'use strict';
  var host = location.hostname;
  var isPrivate = !host || /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$)|\.local$|\.localhost$/i.test(host);
  if (location.protocol !== 'https:' && !(window.LIFTLY_CLOUD_TEST && location.protocol === 'http:')) return;
  if (!window.LIFTLY_CLOUD_TEST && (isPrivate || /(^|\.)claude\.ai$|claudeusercontent\.com$/i.test(host))) return;
  if (window.claude && typeof window.claude.use === 'function') return;

  window.LIFTLY_CLOUD = true;
  var CONFIG_CACHE = 'liftly-cloud-config', OWNER = 'liftly-owner', SKIP = 'liftly-cloud-skip';
  var LIFTLY_KEYS = ['liftly-functional-v1', 'liftly-preview-v1', 'liftly-hevy-v1', 'liftly-research-v1', 'liftly-onboarding-draft'];
  function lsGet(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (_) {} }
  // Never deletes Liftly data outright: the current copy is set aside per account ("stash") so that
  // logs that had not synced yet come back the next time that account signs in on this browser.
  var STASH = 'liftly-stash:';
  function liftlyKeys() { var out = []; try { Object.keys(localStorage).forEach(function (k) { if (LIFTLY_KEYS.indexOf(k) >= 0 || k.indexOf('liftly-sync-base:') === 0) out.push(k); }); } catch (_) {} return out; }
  function clearLocalLiftly(ownerId) {
    var keys = liftlyKeys(), copy = {};
    keys.forEach(function (k) { copy[k] = lsGet(k); });
    if (keys.length) {
      var name = STASH + (ownerId || 'guest-' + Date.now());
      try { localStorage.setItem(name, JSON.stringify({ at: new Date().toISOString(), keys: copy })); }
      catch (_) { return false; } // storage full: keep everything in place rather than lose it
    }
    keys.forEach(lsDel);
    return true;
  }
  function restoreStash(uid) {
    var raw = lsGet(STASH + uid); if (!raw) return false;
    try { var st = JSON.parse(raw); Object.keys(st.keys || {}).forEach(function (k) { if (st.keys[k] != null) lsSet(k, st.keys[k]); }); lsDel(STASH + uid); return true; } catch (_) { return false; }
  }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---------- Boot: config -> library -> session ---------- */
  var client = null, session = null, resolveAuth, authReady = new Promise(function (r) { resolveAuth = r; });
  // GitHub Pages: settings come from liftly-config.js (written at build time). Netlify: from the api/config function.
  var staticConfig = window.LIFTLY_CONFIG && window.LIFTLY_CONFIG.supabaseUrl ? Promise.resolve(window.LIFTLY_CONFIG) : null;
  var configPromise = (staticConfig || fetch('api/config', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('config ' + r.status); return r.json(); }))
    .then(function (c) { lsSet(CONFIG_CACHE, JSON.stringify(c)); return c; })
    .catch(function () { try { return JSON.parse(lsGet(CONFIG_CACHE) || 'null'); } catch (_) { return null; } });
  function loadLibrary() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve(window.supabase);
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script'); s.src = 'vendor/supabase.js'; s.async = true;
      s.onload = function () { window.supabase ? resolve(window.supabase) : reject(new Error('library')); };
      s.onerror = function () { reject(new Error('library')); };
      document.head.appendChild(s);
    });
  }
  var boot = configPromise.then(function (cfg) {
    if (!cfg || !cfg.supabaseUrl || !cfg.supabaseAnonKey) throw new Error('Liftly accounts are not set up on this site yet.');
    window.LIFTLY_CLOUD_CONFIG = { ai: !!cfg.ai, aiDailyLimit: cfg.aiDailyLimit || null, aiEndpoint: cfg.aiEndpoint || 'api/claude', anonKey: cfg.supabaseAnonKey };
    return loadLibrary().then(function (lib) {
      client = lib.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
      client.auth.onAuthStateChange(function (event, s) {
        if (event === 'PASSWORD_RECOVERY') { session = s; showGate('reset'); return; }
        if (event === 'SIGNED_OUT') { session = null; return; }
        if (s) session = s;
        if (s && waiting) { backOnline(s); return; }
        if (event === 'SIGNED_IN' && s && gateOpen()) onSignedIn(s);
      });
      // Checking an expired sign-in without a connection can take half a minute; say "offline" in the meantime.
      if (keptSignIn() && navigator.onLine === false) waitForConnection();
      return client.auth.getSession().then(function (r) { return r && r.data ? r.data.session : null; });
    });
  }).then(function (s) {
    if (s) { if (waiting) backOnline(s); else { session = s; onSignedIn(s); } }
    else if (keptSignIn()) waitForConnection();
    else if (lsGet(SKIP) === '1') resolveAuth(null);
    else whenReady(function () { showGate('signin'); });
  }).catch(function (err) {
    console.warn('Liftly accounts unavailable:', err && err.message);
    resolveAuth(null);
    if (!lsGet(CONFIG_CACHE)) whenReady(function () { notice('Accounts aren’t available right now. Liftly is saving on this device.'); });
  });

  // You are signed in on this device, but the sign-in could not be renewed because there is no connection. Liftly stays
  // open and keeps saving here (no sign-in screen over it), and picks up syncing by itself once the renewal succeeds.
  // Supabase removes the kept sign-in only when the server really refuses it; then the sign-in screen is right.
  var waiting = 0;
  function keptSignIn() {
    if (!lsGet(OWNER)) return false;
    try { for (var i = 0; i < localStorage.length; i++) if (/^sb-.+-auth-token$/.test(localStorage.key(i)) && localStorage.getItem(localStorage.key(i))) return true; } catch (_) {}
    return false;
  }
  function waitForConnection() {
    if (waiting) return;
    waiting = setInterval(renew, 10000); window.addEventListener('online', renew);
    if (window.LiftlyApp) window.LiftlyApp.refreshAccount();
  }
  function stopWaiting() { clearInterval(waiting); waiting = 0; window.removeEventListener('online', renew); }
  function backOnline(s) { if (!waiting) return; stopWaiting(); session = s; onSignedIn(s); }
  var renewing = false;
  function renew() {
    if (!waiting || renewing || navigator.onLine === false) return;
    renewing = true;
    client.auth.getSession().then(function (r) {
      var s = r && r.data ? r.data.session : null;
      if (s) backOnline(s); else if (!keptSignIn()) { stopWaiting(); showGate('signin'); }
    }, function () {}).then(function () { renewing = false; });
  }

  // Supabase reports a password sign-in twice (the SIGNED_IN event, then the signIn promise). If the first call has
  // already set this page's data aside and asked for a reload, the second must do nothing: otherwise it would start
  // syncing the previous account's data, still held in this page's memory, into the new account before the reload lands.
  var leaving = false;
  function reloadNow() { leaving = true; location.reload(); }
  function onSignedIn(s) {
    if (leaving) return;
    var uid = s.user && s.user.id;
    if (!uid) return;
    var owner = lsGet(OWNER);
    // A different person used Liftly in this browser: wipe their copy and restart before anything syncs,
    // because the app has already loaded it into memory. (The new session survives the reload.)
    if (owner && owner !== uid) {
      if (!clearLocalLiftly(owner)) { notice('This browser’s storage is full, so Liftly can’t switch accounts safely. Export a backup from Progress first.'); return; }
      restoreStash(uid); lsSet(OWNER, uid); lsDel(SKIP); closeGate(); reloadNow(); return;
    }
    // Coming back to this account after signing out: bring back its set-aside copy (including anything that had not synced).
    // Any guest logs made meanwhile are set aside too, so nothing is lost.
    if (!owner && lsGet(STASH + uid)) {
      if (liftlyKeys().length && !clearLocalLiftly(null)) { notice('This browser’s storage is full. Export a backup from Progress first.'); return; }
      restoreStash(uid); lsSet(OWNER, uid); lsDel(SKIP); closeGate(); reloadNow(); return;
    }
    lsSet(OWNER, uid); lsDel(SKIP);
    var wasSkipping = authResolvedAsGuest;
    closeGate();
    if (wasSkipping) { reloadNow(); return; }
    resolveAuth(s);
  }
  var authResolvedAsGuest = false;
  authReady.then(function (s) { if (!s) authResolvedAsGuest = true; });

  /* ---------- Storage adapter (the interface liftly-app.js sync expects) ---------- */
  function makeDb(uid) {
    var listeners = [], pending = 0, refetchAfter = false, channel = null, poll = 0;
    // Each row's updated_at is its version. A write only lands on the version this page last read or wrote; if another
    // device got there first nothing is overwritten and the app is told (code 'conflict') so it can merge and retry.
    var versions = {}, epoch = 0, readNo = 0, delivered = 0;
    function conflict() { var e = new Error('Another device saved first.'); e.code = 'conflict'; return e; }
    // Microseconds are random so two devices saving in the same millisecond still get different versions.
    function stamp() { return new Date().toISOString().replace('Z', String(Math.floor(Math.random() * 1000)).padStart(3, '0') + 'Z'); }
    function snapshot(rows) {
      return { metadata: { fromCache: false, hasPendingWrites: pending > 0 }, docs: rows.map(function (r) { return { id: r.key, data: function () { return { key: r.key, json: r.json }; } }; }) };
    }
    function fetchAll() {
      return client.from('liftly_docs').select('key,json,updated_at').eq('user_id', uid).then(function (r) {
        if (r.error) throw r.error;
        return r.data || [];
      });
    }
    function accept(rows) { versions = {}; rows.forEach(function (r) { versions[r.key] = r.updated_at; }); return snapshot(rows); }
    function emitFresh() {
      if (pending > 0) { refetchAfter = true; return; }
      var at = epoch, no = ++readNo;
      fetchAll().then(function (rows) {
        // A read that overlapped one of our own writes may predate it: handing it over would undo that write. Read again.
        if (pending > 0) { refetchAfter = true; return; }
        if (at !== epoch) { emitFresh(); return; }
        if (no < delivered) return; // a newer read has already been handed over
        delivered = no;
        var snap = accept(rows); listeners.forEach(function (l) { l.next(snap); });
      }, function (err) { listeners.forEach(function (l) { l.error && l.error(err); }); });
    }
    function readNow(tries) {
      var at = epoch, no = ++readNo;
      return fetchAll().then(function (rows) {
        if ((at !== epoch || pending > 0 || no < delivered) && tries > 0) return new Promise(function (r) { setTimeout(r, 150); }).then(function () { return readNow(tries - 1); });
        if (at !== epoch || pending > 0 || no < delivered) throw conflict();
        delivered = no; return accept(rows);
      });
    }
    function track(p) {
      pending++; epoch++;
      return Promise.resolve(p).then(function (r) { if (r && r.error) throw r.error.code === '23505' ? conflict() : r.error; return r; }).finally(function () {
        pending--; epoch++;
        if (pending === 0 && refetchAfter) { refetchAfter = false; emitFresh(); }
      });
    }
    function start() {
      if (channel || !listeners.length) return;
      try {
        channel = client.channel('liftly-' + uid)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'liftly_docs', filter: 'user_id=eq.' + uid }, function () { emitFresh(); })
          .subscribe();
      } catch (_) { channel = null; }
      // Also refresh when the app comes back to the screen, and every minute, in case live updates are off.
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') emitFresh(); });
      window.addEventListener('online', emitFresh);
      poll = setInterval(function () { if (document.visibilityState === 'visible') emitFresh(); }, 60000);
    }
    return {
      collection: function (path) {
        if (path !== 'data/users/' + uid) throw new Error('Unknown collection ' + path);
        return {
          doc: function (key) {
            return {
              set: function (v) {
                var json = String(v && v.json || ''), known = versions[key], at = stamp(), t = client.from('liftly_docs');
                var q = known ? t.update({ json: json, updated_at: at }).eq('user_id', uid).eq('key', key).eq('updated_at', known).select('updated_at')
                  : t.insert({ user_id: uid, key: key, json: json, updated_at: at }).select('updated_at');
                return track(q).then(function (r) { if (!r.data || !r.data.length) throw conflict(); versions[key] = r.data[0].updated_at; return r; });
              },
              delete: function () {
                var known = versions[key]; if (!known) return Promise.resolve({ data: [] });
                return track(client.from('liftly_docs').delete().eq('user_id', uid).eq('key', key).eq('updated_at', known).select('key'))
                  .then(function (r) { if (!r.data || !r.data.length) throw conflict(); delete versions[key]; return r; });
              }
            };
          },
          get: function () { return readNow(4); },
          onSnapshot: function (next, error) {
            var l = { next: next, error: error }; listeners.push(l);
            start(); emitFresh();
            return function () { listeners = listeners.filter(function (x) { return x !== l; }); if (!listeners.length) { clearInterval(poll); if (channel) client.removeChannel(channel); channel = null; } };
          }
        };
      }
    };
  }

  /* ---------- AI adapter: calls the site's own server function; the API key never reaches the browser ---------- */
  function blobToBase64(b) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { var s = String(r.result); resolve({ type: (b.type || 'image/jpeg').replace('image/jpg', 'image/jpeg'), data: s.slice(s.indexOf(',') + 1) }); };
      r.onerror = function () { reject(new Error('Could not read the photo.')); };
      r.readAsDataURL(b);
    });
  }
  function callClaude(input, opts, wantJson) {
    opts = opts || {};
    var text = typeof input === 'string' ? input : (Array.isArray(input) ? input.map(function (m) { return (m.role === 'assistant' ? 'Assistant: ' : 'User: ') + m.content; }).join('\n\n') : String(input));
    var imgs = Array.isArray(opts.images) ? opts.images.slice(0, 2) : [];
    return Promise.all(imgs.map(blobToBase64)).then(function (images) {
      return client.auth.getSession().then(function (r) {
        var token = r && r.data && r.data.session && r.data.session.access_token;
        if (!token) { var e = new Error('Please sign in again.'); e.code = 'not_granted'; throw e; }
        var cc = window.LIFTLY_CLOUD_CONFIG || {};
        return fetch(cc.aiEndpoint || 'api/claude', { method: 'POST', signal: opts.signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: cc.anonKey || '' }, body: JSON.stringify({ prompt: text, images: images, json: !!wantJson, kind: ['coach', 'food', 'photo', 'meal'].indexOf(opts.kind) >= 0 ? opts.kind : images.length ? 'photo' : wantJson ? 'food' : 'coach' }) });
      });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (!res.ok) { var e = new Error(body.message || 'The AI request failed.'); e.code = body.code || (res.status === 429 ? 'rate_limited' : 'error'); throw e; }
        if (typeof opts.onText === 'function') opts.onText({ text: body.text, delta: body.text });
        return { text: String(body.text || ''), truncated: !!body.truncated };
      });
    });
  }
  function makeSample() {
    var sample = function (input, opts) { return callClaude(input, opts, false); };
    sample.json = function (input, opts) {
      return callClaude(input, opts, true).then(function (r) {
        var m = r.text.match(/\{[\s\S]*\}/);
        if (!m) throw new Error('The AI did not return an estimate.');
        return JSON.parse(m[0]);
      });
    };
    sample.limits = function () { return Promise.resolve({ images: true }); };
    return sample;
  }

  /* ---------- The interface liftly-app.js reads ---------- */
  var cache = {};
  window.claude = {
    use: function (name) {
      if (cache[name]) return cache[name];
      cache[name] = authReady.then(function (s) {
        if (!s || !client) return null;
        var uid = s.user.id;
        if (name === 'db') return makeDb(uid);
        if (name === 'user') return { id: function () { return Promise.resolve(uid); }, isOwner: function () { return Promise.resolve(true); }, email: s.user.email || '' };
        if (name === 'sample') return window.LIFTLY_CLOUD_CONFIG && window.LIFTLY_CLOUD_CONFIG.ai ? makeSample() : null;
        return null;
      });
      return cache[name];
    }
  };
  window.LiftlyCloud = {
    email: function () { return session && session.user ? session.user.email || '' : ''; },
    signedIn: function () { return !!session; },
    waiting: function () { return !!waiting; },
    signOut: function () {
      if (!client) return Promise.resolve();
      var owner = lsGet(OWNER);
      return client.auth.signOut().catch(function () {}).then(function () { clearLocalLiftly(owner); lsDel(OWNER); lsDel(SKIP); location.reload(); });
    },
    available: function () { return !!client; },
    guest: function () { return !session && lsGet(SKIP) === '1'; },
    openSignIn: function (mode) { if (!client) { if (window.LiftlyToast) window.LiftlyToast('Accounts aren’t available on this site right now.'); return; } showGate(mode === 'signup' ? 'signup' : 'signin', true); }
  };

  /* ---------- Sign-in screen ---------- */
  var gate = null, X_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && gateOpen() && gateDismissible) { var b = gate.querySelector('[data-lg="skip"]'); if (b) b.click(); } });
  function gateOpen() { return !!(gate && gate.isConnected); }
  function whenReady(fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true }); else fn(); }
  function calm() { return document.hidden || !Element.prototype.animate || !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function closeGate() { if (!gate) return; var g = gate; gate = null; document.documentElement.classList.remove('lg-locked'); if (calm()) { g.remove(); return; } g.removeAttribute('id'); g.inert = true; g.classList.add('leaving'); setTimeout(function () { g.remove(); }, 170); }
  var pendingEmail = '';
  // A confirmation or reset link that failed (expired, already used) comes back with the error in the URL.
  var linkError = (function () { try { var h = new URLSearchParams(String(location.hash || '').replace(/^#/, '') + '&' + String(location.search || '').replace(/^\?/, '')); return h.get('error_description') || ''; } catch (_) { return ''; } })();
  if (linkError) { try { history.replaceState(null, '', location.pathname); } catch (_) {} }
  var gateDismissible = false;
  function showGate(mode, dismissible) {
    if (dismissible != null) gateDismissible = !!dismissible;
    whenReady(function () {
      var first = !gate, was = gate ? gate.dataset.mode : '';
      if (first) { gate = document.createElement('div'); gate.id = 'liftly-gate'; gate.className = 'lg-backdrop'; document.body.appendChild(gate); }
      gate.dataset.mode = mode;
      document.documentElement.classList.add('lg-locked');
      var kept = (gate.querySelector('input[name=email]') || {}).value || ''; // going between the screens keeps the email you typed
      var titles = { signin: ['Sign in'], signup: ['Create', 'your', 'account'], forgot: ['Reset your', 'password'], reset: ['Choose', 'a new', 'password'], check: ['Check', 'your email'] };
      var kicker = { signin: 'Welcome back', signup: 'New here', forgot: 'No problem', reset: 'Almost there', check: 'One more step' };
      var email = '<div class="lg-field"><label for="lg-email">Email</label><input id="lg-email" name="email" type="email" autocomplete="email" value="' + esc(kept) + '" required></div>';
      var pass = function (label, auto, min) { return '<div class="lg-field"><label for="lg-pass">' + label + (min > 1 ? ' <small>8 or more characters</small>' : '') + '</label><input id="lg-pass" name="password" type="password" autocomplete="' + auto + '" minlength="' + min + '" required></div>'; };
      var msg = '<p class="lg-msg" id="lg-msg" role="alert"></p>', go = function (t) { return '<button class="lx-b wide" type="submit">' + t + '</button>'; };
      var body = '';
      if (mode === 'check') body = '<p class="lg-lead">We sent a confirmation link to <b>' + esc(pendingEmail || 'your email') + '</b>.</p><p class="lg-sub">Your account is not active until you open it. After that you are signed in, and Liftly asks a few questions to set up your profile.</p><button type="button" class="lx-b wide" data-lg="to-signin">I’ve confirmed, sign in</button>' + msg + '<button type="button" class="lx-a" data-lg="resend">Resend the email</button>';
      else if (mode === 'forgot') body = '<form data-lg-form="forgot"><p>Enter your email and we’ll send a link to set a new password.</p>' + email + msg + go('Send reset link') + '</form><button type="button" class="lx-a" data-lg="to-signin">Back to sign in</button>';
      else if (mode === 'reset') body = '<form data-lg-form="reset">' + pass('New password', 'new-password', 8) + msg + go('Save password') + '</form>';
      else body = '<form data-lg-form="' + mode + '">' + email + (mode === 'signup' ? pass('Password', 'new-password', 8) : pass('Password', 'current-password', 1)) + msg + go(mode === 'signup' ? 'Create account' : 'Sign in') + '</form>' +
        '<div class="lg-row">' + (mode === 'signup' ? '<button type="button" class="lx-a" data-lg="to-signin">I already have an account</button>' : '<button type="button" class="lx-a" data-lg="to-signup">Create an account</button><button type="button" class="lx-a" data-lg="to-forgot">Forgot password?</button>') + '</div>' +
        '<div class="lg-alt"><button type="button" class="lx-b quiet wide" data-lg="skip">' + (gateDismissible ? 'Not now, keep using this device only' : 'Use without an account') + '</button><p class="lg-fine">Without an account, your logs stay on this device only. With one, they sync privately and only you can read them.</p></div>';
      var L = window.LiftlyApp, lit = { signin: 16, signup: 0, forgot: 8, check: 12, reset: 14 }[mode] || 0;
      gate.innerHTML = '<div class="lx-two lg-card" role="dialog" aria-modal="true" aria-labelledby="lg-title"><div class="lx-l"><span class="lx-logo">Liftly</span>' + (L && L.plate ? L.plate(null, lit, 16) : '') + '<p class="lx-k' + (titles[mode].length > 1 ? ' long' : '') + '">' + kicker[mode] + '</p><h2 id="lg-title" class="lx-n' + (titles[mode].length > 1 ? ' long' : '') + '" aria-label="' + titles[mode].join(' ') + '">' + titles[mode].map(function (t) { return '<span>' + t + '</span>'; }).join('') + '</h2></div>' +
        '<div class="lx-f">' + (gateDismissible ? '<button type="button" class="lx-x lg-close" data-lg="skip" aria-label="Close">' + X_ICON + '</button>' : '') + body + '</div></div>';
      var focus = gate.querySelector('input') || gate.querySelector('.lx-f .lx-b'); if (focus) focus.focus({ preventScroll: true });
      gate.scrollTop = 0;
      if (!calm() && was !== mode) { // the plate is the session: it turns to the next one. The form itself never moves.
        var svg = gate.querySelector('.plate svg'), back = !first && (mode === 'signin'), ease = 'cubic-bezier(.2,0,0,1)';
        if (svg) svg.animate([{ transform: 'rotate(' + (back ? 38 : -38) + 'deg)' }, { transform: 'none' }], { duration: 480, easing: ease });
        Array.prototype.forEach.call(gate.querySelectorAll('#lg-title span'), function (s, i) { s.animate([{ transform: 'translateY(32px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, delay: i * 45, easing: ease, fill: 'backwards' }); });
      }
      if (linkError && mode === 'signin') { notice('That link didn’t work (' + linkError.replace(/\+/g, ' ') + '). Sign in, or create the account again to get a new link.'); linkError = ''; }
    });
  }
  function appUrl() { return location.origin + location.pathname.replace(/[^/]*$/, ''); }
  // good: news, not an error. field: the box to correct.
  function notice(msg, good, field) {
    var el = gate && gate.querySelector('.lg-msg'); if (!el) { if (msg && window.LiftlyToast) window.LiftlyToast(msg); return; }
    el.textContent = msg; el.classList.toggle('good', !!good);
    Array.prototype.forEach.call(gate.querySelectorAll('.lg-field input'), function (x) { var bad = !!(msg && field && x.name === field); x.parentNode.classList.toggle('bad', bad); if (bad) { x.setAttribute('aria-invalid', 'true'); x.setAttribute('aria-describedby', 'lg-msg'); } else { x.removeAttribute('aria-invalid'); x.removeAttribute('aria-describedby'); } });
  }
  function fieldOf(err) { var m = String(err && err.message || err || ''); return /invalid login|password/i.test(m) ? 'password' : /already registered|already exists|email not confirmed|invalid.*email|email.*invalid/i.test(m) ? 'email' : ''; }
  function busy(form, on) { Array.prototype.forEach.call(form.querySelectorAll('button,input'), function (x) { x.disabled = on; }); }
  function friendly(err) {
    var m = String(err && err.message || err || '');
    if (/invalid login/i.test(m)) return 'Email or password is wrong.';
    if (/already registered|already exists/i.test(m)) return 'An account with this email already exists. Sign in instead.';
    if (/email not confirmed/i.test(m)) return 'Confirm your email first. Check your inbox for the link.';
    if (/rate limit|too many/i.test(m)) return 'Too many attempts. Wait a few minutes and try again.';
    if (/password/i.test(m) && /least|short|weak/i.test(m)) return 'Choose a longer password (8+ characters).';
    if (/fetch|network/i.test(m)) return 'No connection. Check your internet and try again.';
    return m || 'Something went wrong. Try again.';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-lg]'); if (!b || !gate || !gate.contains(b)) return;
    var a = b.dataset.lg;
    if (a === 'to-signin') showGate('signin'); else if (a === 'to-signup') showGate('signup'); else if (a === 'to-forgot') showGate('forgot');
    else if (a === 'skip') { lsSet(SKIP, '1'); gateDismissible = false; closeGate(); resolveAuth(null); if (window.LiftlyApp && window.LiftlyApp.refreshAccount) window.LiftlyApp.refreshAccount(); }
    else if (a === 'resend' && client && pendingEmail) { b.disabled = true; client.auth.resend({ type: 'signup', email: pendingEmail, options: { emailRedirectTo: appUrl() } }).then(function (r) { if (r && r.error) throw r.error; notice('Sent again. Check your inbox and spam folder.', true); }).catch(function (err) { notice(friendly(err)); }).then(function () { b.disabled = false; }); }
  });
  document.addEventListener('submit', function (e) {
    var form = e.target; if (!form.dataset || !form.dataset.lgForm) return;
    e.preventDefault();
    if (!client) { notice('Accounts aren’t available right now. Try again later.'); return; }
    var kind = form.dataset.lgForm, fd = new FormData(form), email = String(fd.get('email') || '').trim(), pw = String(fd.get('password') || '');
    busy(form, true); notice('');
    var p;
    if (kind === 'signin') p = client.auth.signInWithPassword({ email: email, password: pw }).then(function (r) { if (r.error) throw r.error; if (r.data && r.data.session) onSignedIn(r.data.session); });
    else if (kind === 'signup') p = client.auth.signUp({ email: email, password: pw, options: { emailRedirectTo: appUrl() } }).then(function (r) {
      if (r.error) throw r.error;
      // With "Confirm email" on, Supabase returns no session yet: nothing is saved until the user confirms and signs in.
      if (r.data && r.data.session) onSignedIn(r.data.session); else { pendingEmail = email; showGate('check'); }
    });
    else if (kind === 'forgot') p = client.auth.resetPasswordForEmail(email, { redirectTo: appUrl() }).then(function (r) { if (r.error) throw r.error; notice('If that email has an account, a reset link is on its way.', true); });
    else if (kind === 'reset') p = client.auth.updateUser({ password: pw }).then(function (r) { if (r.error) throw r.error; closeGate(); if (session) onSignedIn(session); if (window.LiftlyToast) window.LiftlyToast('Password updated.'); });
    p.catch(function (err) { notice(friendly(err), false, fieldOf(err)); }).then(function () { if (!form.isConnected) return; busy(form, false); var bad = form.querySelector('[aria-invalid=true]'); if (bad) bad.focus({ preventScroll: true }); });
  });

  /* ---------- Install as an app ---------- */
  var deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; showInstall(); });
  window.addEventListener('appinstalled', function () { deferred = null; var b = document.getElementById('liftly-install'); if (b) b.remove(); });
  function standalone() { return window.matchMedia && window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; }
  function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function showInstall() {
    if (standalone() || lsGet('liftly-install-dismissed') === '1') return;
    whenReady(function () {
      if (document.getElementById('liftly-install')) return;
      var bar = document.createElement('div'); bar.id = 'liftly-install'; bar.className = 'li-bar';
      bar.innerHTML = (deferred
        ? '<p><b>Install Liftly.</b> It opens full screen and works offline.</p><button type="button" class="lx-b dark small" data-li="install">Install</button>'
        : '<p><b>Install Liftly.</b> Tap <b>Share</b>, then <b>Add to Home Screen</b>.</p>') + '<button type="button" class="lx-x" data-li="close" aria-label="Dismiss">' + X_ICON + '</button>';
      document.body.appendChild(bar);
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-li]'); if (!b) return;
    var bar = document.getElementById('liftly-install');
    if (b.dataset.li === 'close') { lsSet('liftly-install-dismissed', '1'); if (bar && !calm()) { bar.removeAttribute('id'); bar.inert = true; bar.classList.add('leaving'); setTimeout(function () { bar.remove(); }, 170); } else if (bar) bar.remove(); }
    if (b.dataset.li === 'install' && deferred) { deferred.prompt(); deferred.userChoice.finally(function () { deferred = null; if (bar) bar.remove(); }); }
  });
  if (isIOS() && !standalone()) setTimeout(showInstall, 4000);
  window.LiftlyInstall = { available: function () { return !!deferred || (isIOS() && !standalone()); }, show: function () { lsDel('liftly-install-dismissed'); showInstall(); } };
})();
