import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createAuth } from './auth.js';
import { createCore, HttpError, statusOf } from './core.js';
import { createDemoAdapter } from './demo.js';
import { demoHome } from './demo-home.js';
import { createLog, createStore } from './store.js';
import { createZ2mAdapter } from './z2m.js';

const PORT = Number(process.env.PORT ?? 3000);
const DATA_DIR = process.env.DATA_DIR ?? './data';
const DEMO = process.env.DEMO === '1';
const STATIC = resolve(fileURLToPath(new URL('../dist', import.meta.url)));

const store = createStore(DATA_DIR);
const log = createLog(DATA_DIR);
const auth = createAuth({ password: process.env.APP_PASSWORD || '', dir: DATA_DIR, trustProxy: process.env.TRUST_PROXY === '1' });
const adapter = DEMO ? createDemoAdapter() : createZ2mAdapter({ url: process.env.MQTT_URL ?? 'mqtt://localhost' });

// --- Live-Verbindungen ---

const wss = new WebSocketServer({ noServer: true });
function broadcast(message) {
  const text = JSON.stringify(message);
  for (const ws of wss.clients) if (ws.readyState === 1) ws.send(text);
}

const core = createCore({ adapter, store, log, broadcast, demo: DEMO, print: console.log });

// Leere Demo: mit Beispiel-Zuhause füllen (Räume, Szenen, Automationen).
if (DEMO && !store.get().rooms.length && !store.get().automations.length) store.update((d) => Object.assign(d, demoHome()));

// --- HTTP ---

async function readJson(req) {
  if (!String(req.headers['content-type']).startsWith('application/json')) throw new HttpError(415, 'JSON erwartet');
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 256_000) throw new HttpError(413, 'Zu groß');
  }
  try {
    return body ? JSON.parse(body) : {};
  } catch {
    throw new HttpError(400, 'Ungültiges JSON');
  }
}

function send(res, status, data, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(data ?? { ok: true }));
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

function serveStatic(req, res, pathname) {
  let file = normalize(join(STATIC, decodeURIComponent(pathname)));
  if (!file.startsWith(STATIC)) return send(res, 400, { error: 'Ungültiger Pfad' });
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(STATIC, 'index.html'); // App-Routen
  if (!existsSync(file)) return send(res, 503, { error: 'Oberfläche nicht gebaut (pnpm build)' });
  const immutable = file.includes(`${STATIC}/assets/`);
  res.writeHead(200, {
    'content-type': MIME[extname(file)] ?? 'application/octet-stream',
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'same-origin',
  });
  createReadStream(file).pipe(res);
}

/** Schreibende Anfragen nur von der eigenen Seite (Schutz gegen fremde Webseiten). */
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === (req.headers['x-forwarded-host'] ?? req.headers.host);
  } catch {
    return false;
  }
}

const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  try {
    if (pathname === '/api/session' && req.method === 'GET') return send(res, 200, { authenticated: auth.isAuthenticated(req), required: auth.enabled });
    if (pathname === '/api/login' && req.method === 'POST') {
      const body = await readJson(req);
      if (!auth.enabled) return send(res, 200, { ok: true });
      const cookie = auth.login(req, body.password);
      if (!cookie) throw new HttpError(401, 'Falsches Passwort');
      return send(res, 200, { ok: true }, { 'set-cookie': cookie });
    }
    if (pathname === '/api/logout' && req.method === 'POST') return send(res, 200, { ok: true }, { 'set-cookie': auth.logout(req) });
    if (!pathname.startsWith('/api/')) return serveStatic(req, res, pathname);

    if (!auth.isAuthenticated(req)) throw new HttpError(401, 'Bitte anmelden');
    if (req.method !== 'GET' && !sameOrigin(req)) throw new HttpError(403, 'Fremde Herkunft');

    const body = req.method === 'GET' || (req.method === 'DELETE' && !req.headers['content-type']) ? {} : await readJson(req);
    return send(res, 200, await core.request(req.method, pathname, body));
  } catch (error) {
    const status = statusOf(error);
    if (status === 500) console.error(error);
    send(res, status, { error: error.message });
  }
});

server.on('upgrade', (req, socket, head) => {
  if (new URL(req.url, 'http://x').pathname !== '/ws' || !auth.isAuthenticated(req) || !sameOrigin(req)) {
    socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    ws.send(JSON.stringify(core.snapshot()));
    ws.isAlive = true;
    ws.on('pong', () => (ws.isAlive = true));
  });
});
// Tote Verbindungen (Handy im Standby) aufräumen.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) ws.terminate();
    ws.isAlive = false;
    ws.ping();
  }
}, 30_000);

server.listen(PORT, () => {
  console.log(`Zuhause läuft auf Port ${PORT}${DEMO ? ' (Demo)' : ''}${auth.enabled ? ' mit Anmeldung' : ' ohne Anmeldung'}`);
  core.addLog({ type: 'system', text: 'Server gestartet' });
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    log.flush();
    adapter.close();
    core.close();
    server.close();
    process.exit(0);
  });
}
