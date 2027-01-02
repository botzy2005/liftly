'use strict';
// v3: app files are network-first so updates show up immediately; the cache keeps Liftly working offline.
const SHELL_CACHE = 'liftly-shell-v18';
const AI_RUNTIME_CACHE = 'liftly-ai-runtime-v1';
const APP_SHELL = ['./', './science.html', './liftly-ui.css', './fonts/archivo-latin.woff2', './liftly-app.js', './liftly-research.js', './liftly-food.js', './liftly-dots.js', './liftly-dots-body.js', './liftly-dots-heart.js', './liftly-moves.js', './liftly-live.js', './liftly-sync.js', './liftly-cloud.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png'];
const OPTIONAL = ['./vendor/supabase.js', './liftly-ai-worker.js', './liftly-config.js'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(SHELL_CACHE).then(async cache => {
    await cache.addAll(APP_SHELL);
    await Promise.all(OPTIONAL.map(u => cache.add(u).catch(() => {}))); // not every version ships these
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith('liftly-shell-') && key !== SHELL_CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

function networkFirst(request, fallbackKey) {
  return fetch(request).then(response => {
    if (response.ok && response.type === 'basic') {
      const copy = response.clone();
      caches.open(SHELL_CACHE).then(cache => cache.put(fallbackKey || request, copy));
    }
    return response;
  }).catch(async () => (await caches.match(fallbackKey || request, { ignoreSearch: true })) || (await caches.match(request, { ignoreSearch: true })) || Response.error());
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    // The optional on-device AI runtime is large and versioned, so cache-first is safe for it.
    if (['esm.run', 'cdn.jsdelivr.net', 'esm.sh'].includes(url.hostname)) {
      event.respondWith(caches.open(AI_RUNTIME_CACHE).then(async cache => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok && response.type === 'cors') await cache.put(request, response.clone());
        return response;
      }).catch(() => caches.match(request)));
    }
    return; // Supabase and everything else go straight to the network
  }
  if (/\/api\//.test(url.pathname) || url.pathname.startsWith('/.netlify/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, url.pathname.endsWith('science.html') ? './science.html' : './'));
    return;
  }
  event.respondWith(networkFirst(request));
});
