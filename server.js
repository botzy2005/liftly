'use strict';

// Local-network Liftly web server. Food macros are estimated by the offline catalog in the page.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;
// Bind to the local network so a phone on the same Wi-Fi can open Liftly.
const HOST = '0.0.0.0';
const PORT = Number(process.env.PORT) || 4173;

function sendJson(response, status, value) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(JSON.stringify(value));
}

const contentTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const securityHeaders = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
const allowedFiles = new Set(['index.html', 'science.html', 'liftly-ui.css', 'fonts/archivo-latin.woff2', 'fonts/archivo-OFL.txt', 'liftly-app.js', 'liftly-research.js', 'liftly-food.js', 'liftly-dots.js', 'liftly-dots-body.js', 'liftly-dots-heart.js', 'liftly-moves.js', 'liftly-sync.js', 'liftly-config.js', 'liftly-cloud.js', 'liftly-ai-worker.js', 'service-worker.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png']);

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${HOST}:${PORT}`);
  if (request.method === 'GET' && url.pathname === '/api/health') return sendJson(response, 200, { ready: true, foodEstimates: 'offline' });
  if (request.method !== 'GET' && request.method !== 'HEAD') return sendJson(response, 405, { error: 'Method not allowed.' });

  let name;
  try { name = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1)); }
  catch (_) { return sendJson(response, 400, { error: 'Bad request.' }); }
  if (!allowedFiles.has(name)) return sendJson(response, 404, { error: 'Not found.' });
  const file = path.join(ROOT, name);
  try {
    const content = await fs.promises.readFile(file);
    response.writeHead(200, { 'Content-Type': contentTypes[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...securityHeaders });
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch (_) {
    sendJson(response, 404, { error: 'Page not found.' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Liftly is running on this PC at http://127.0.0.1:${PORT}`);
  console.log(`On your phone, use http://<this-PC's-Wi-Fi-IP>:${PORT} while on the same Wi-Fi.`);
  console.log('Use this only on a trusted private Wi-Fi network.');
  console.log('Food macro estimates use the built-in offline catalog; no AI API key is used.');
});
