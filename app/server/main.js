import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createAuth } from './auth.js';
import { createDemoAdapter } from './demo.js';
import { createEngine } from './engine.js';
import { InvalidInput, parseAutomation, parseDeviceMeta, parseMode, parseRoom, parseScene, parseSettings } from './model.js';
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

// --- Zustand für die Oberfläche ---

function deviceView(d) {
  const meta = store.get().devices[d.id] ?? {};
  return { ...d, room: meta.room ?? null, favorite: Boolean(meta.favorite), icon: meta.icon ?? null, hidden: Boolean(meta.hidden) };
}
function configView() {
  const { mode, settings, rooms, scenes, automations } = store.get();
  return { mode, settings, rooms, scenes, automations };
}
function bridgeView() {
  const b = adapter.bridge;
  return { online: b.online, connected: b.connected, permitJoinUntil: b.permitJoinUntil, version: b.version, demo: DEMO };
}
const snapshot = () => ({
  type: 'snapshot',
  devices: adapter.devices().map(deviceView),
  config: configView(),
  runs: engine.runs(),
  bridge: bridgeView(),
  log: log.entries().slice(-100),
});

// --- Live-Verbindungen ---

const wss = new WebSocketServer({ noServer: true });
function broadcast(message) {
  const text = JSON.stringify(message);
  for (const ws of wss.clients) if (ws.readyState === 1) ws.send(text);
}
const pushConfig = () => broadcast({ type: 'config', config: configView() });
function addLog(entry) {
  const full = log.add(entry);
  broadcast({ type: 'log', entry: full });
  console.log(new Date(full.ts).toLocaleString('de-DE'), full.text);
}

// --- Automationen ---

function setMode(mode) {
  if (store.get().mode === mode) return;
  store.update((d) => void (d.mode = mode));
  addLog({ type: 'mode', text: `Modus: ${{ home: 'Zuhause', away: 'Abwesend', night: 'Nacht' }[mode]}` });
  pushConfig();
  engine.modeChanged(mode);
}

/**
 * Schickt Werte an ein Gerät. Wird eine ausgeschaltete Lampe mit Helligkeit eingeschaltet,
 * geht zuerst nur die Helligkeit raus (state: null = ohne Einschalten) und das Einschalten
 * kurz danach. Sonst leuchten viele Lampen erst mit der alten Helligkeit auf.
 * Lampen, die im ausgeschalteten Zustand keine Helligkeit annehmen, ignorieren den ersten Befehl.
 */
function sendToDevice(id, payload) {
  const device = adapter.get(id);
  const turnsOn = payload.state === 'ON' && payload.brightness !== undefined;
  if (!turnsOn || !device || device.state.state === 'ON' || !device.features.some((f) => f.property === 'brightness')) {
    adapter.set(id, payload);
    return;
  }
  const preset = { brightness: payload.brightness, state: null, transition: 0 };
  if (payload.color_temp !== undefined) preset.color_temp = payload.color_temp;
  adapter.set(id, preset);
  setTimeout(() => {
    try {
      adapter.set(id, payload);
    } catch (error) {
      console.error('Einschalten fehlgeschlagen:', error.message);
    }
  }, 400);
}

const engine = createEngine({
  config: store.get,
  device: (id) => adapter.get(id),
  setDevice: (id, payload) => {
    // Ein verlorener Befehl soll einen laufenden Wecker nicht abbrechen.
    try {
      sendToDevice(id, payload);
    } catch (error) {
      console.error('Senden fehlgeschlagen:', error.message);
    }
  },
  setMode,
  // Gruppe „Alle Lampen (im Raum X)“: ausgeblendete Geräte zählen nicht mit.
  groupMembers: ({ kind, room }) => adapter.devices().map(deviceView)
    .filter((d) => d.kind === kind && !d.hidden && (!room || d.room === room))
    .map((d) => d.id),
  log: addLog,
  onRunsChanged: () => broadcast({ type: 'runs', runs: engine.runs() }),
});
setInterval(() => engine.tick(), 5000);

/** Für das Protokoll interessante Änderungen (keine Messwerte im Sekundentakt). */
const LOGGED = { state: (v) => (v === 'ON' ? 'an' : v === 'OFF' ? 'aus' : v), contact: (v) => (v ? 'geschlossen' : 'geöffnet'), occupancy: (v) => (v ? 'Bewegung' : null), water_leak: (v) => (v ? 'Wasser erkannt!' : 'trocken'), smoke: (v) => (v ? 'Rauch erkannt!' : null), action: (v) => v };

adapter.events.on('device', (device, previous) => {
  broadcast({ type: 'device', device: deviceView(device) });
  for (const [prop, fmt] of Object.entries(LOGGED)) {
    if (device.state[prop] === undefined || device.state[prop] === previous?.[prop]) continue;
    if (previous?.[prop] === undefined && prop !== 'action') continue; // erster bekannter Wert
    const text = fmt(device.state[prop]);
    if (text) addLog({ type: 'device', text: `${device.name}: ${text}`, device: device.id });
  }
  engine.deviceChanged(device, previous);
});
adapter.events.on('devices', () => broadcast({ type: 'devices', devices: adapter.devices().map(deviceView) }));
adapter.events.on('bridge', () => broadcast({ type: 'bridge', bridge: bridgeView() }));

// --- HTTP ---

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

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

const findIndex = (list, id) => {
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) throw new HttpError(404, 'Nicht gefunden');
  return i;
};

function crud(key, parse, { onChange } = {}) {
  return {
    create(body) {
      const item = parse(body);
      store.update((d) => d[key].push(item));
      onChange?.(item.id);
      pushConfig();
      return item;
    },
    update(id, body) {
      const list = store.get()[key];
      const i = findIndex(list, id);
      const item = parse(body, list[i]);
      store.update((d) => void (d[key][i] = item));
      onChange?.(id);
      pushConfig();
      return item;
    },
    remove(id) {
      const i = findIndex(store.get()[key], id);
      store.update((d) => d[key].splice(i, 1));
      onChange?.(id);
      pushConfig();
    },
  };
}
const rooms = crud('rooms', parseRoom);
const scenes = crud('scenes', parseScene);
const automations = crud('automations', parseAutomation, { onChange: (id) => engine.forget(id) });

function requireDevice(id) {
  const device = adapter.get(id);
  if (!device) throw new HttpError(404, 'Gerät nicht gefunden');
  return device;
}

/** Route-Tabelle: "METHODE /pfad/:param" -> Handler(params, body, req) */
const routes = {
  'GET /api/state': () => snapshot(),
  'GET /api/log': () => log.entries(),

  'POST /api/devices/:id/set': ({ id }, body) => {
    requireDevice(id);
    const payload = parseScene({ name: 'x', items: [{ device: id, set: body }] }).items[0].set;
    if (payload.transition === undefined && ('brightness' in payload || 'color_temp' in payload)) payload.transition = 0.3;
    engine.manualControl(id);
    sendToDevice(id, payload);
  },
  'PATCH /api/devices/:id': ({ id }, body) => {
    requireDevice(id);
    const meta = parseDeviceMeta(body);
    if (meta.room && !store.get().rooms.some((r) => r.id === meta.room)) throw new HttpError(400, 'Raum existiert nicht');
    store.update((d) => void (d.devices[id] = { ...d.devices[id], ...meta }));
    broadcast({ type: 'device', device: deviceView(adapter.get(id)) });
  },
  'POST /api/devices/:id/rename': ({ id }, body) => {
    requireDevice(id);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 60 || /[/#+]/.test(name)) throw new HttpError(400, 'Name ungültig (keine / # +)');
    adapter.rename(id, name);
  },
  'DELETE /api/devices/:id': ({ id }, body) => {
    requireDevice(id);
    adapter.remove(id, Boolean(body?.force));
    store.update((d) => delete d.devices[id]);
    addLog({ type: 'system', text: 'Gerät entfernt' });
  },
  'POST /api/pairing': (_, body) => {
    const seconds = body.enable === false ? 0 : 254;
    adapter.permitJoin(seconds);
    addLog({ type: 'system', text: seconds ? 'Kopplungsmodus an' : 'Kopplungsmodus aus' });
  },
  'POST /api/demo/:id/simulate': ({ id }, body) => {
    if (!DEMO) throw new HttpError(404, 'Nur im Demo-Modus');
    requireDevice(id);
    adapter.simulate(id, body);
  },

  'POST /api/rooms': (_, body) => rooms.create(body),
  'PUT /api/rooms/:id': ({ id }, body) => rooms.update(id, body),
  'DELETE /api/rooms/:id': ({ id }) => {
    rooms.remove(id);
    store.update((d) => {
      for (const meta of Object.values(d.devices)) if (meta.room === id) meta.room = null;
    });
    broadcast({ type: 'devices', devices: adapter.devices().map(deviceView) });
  },
  'PUT /api/rooms-order': (_, body) => {
    const ids = Array.isArray(body.ids) ? body.ids : [];
    const current = store.get().rooms;
    if (ids.length !== current.length || !current.every((r) => ids.includes(r.id))) throw new HttpError(400, 'Reihenfolge unvollständig');
    store.update((d) => void (d.rooms = ids.map((id) => current.find((r) => r.id === id))));
    pushConfig();
  },

  'POST /api/scenes': (_, body) => scenes.create(body),
  'PUT /api/scenes/:id': ({ id }, body) => scenes.update(id, body),
  'DELETE /api/scenes/:id': ({ id }) => scenes.remove(id),
  'POST /api/scenes/:id/run': ({ id }) => {
    const scene = store.get().scenes[findIndex(store.get().scenes, id)];
    for (const item of scene.items) {
      if (!adapter.get(item.device)) continue;
      engine.manualControl(item.device);
      sendToDevice(item.device, item.set);
    }
    addLog({ type: 'scene', text: `Szene „${scene.name}“` });
  },

  'POST /api/automations': (_, body) => automations.create(body),
  'PUT /api/automations/:id': ({ id }, body) => automations.update(id, body),
  'DELETE /api/automations/:id': ({ id }) => automations.remove(id),
  'PATCH /api/automations/:id': ({ id }, body) => {
    const i = findIndex(store.get().automations, id);
    if (typeof body.enabled !== 'boolean') throw new HttpError(400, 'enabled fehlt');
    store.update((d) => void (d.automations[i].enabled = body.enabled));
    if (!body.enabled) engine.forget(id);
    pushConfig();
  },
  'POST /api/automations/:id/run': ({ id }) => {
    const a = store.get().automations[findIndex(store.get().automations, id)];
    engine.trigger(a, 'von Hand', { force: true });
  },
  'POST /api/automations/:id/stop': ({ id }) => {
    findIndex(store.get().automations, id);
    engine.stop(id);
  },

  'PUT /api/mode': (_, body) => setMode(parseMode(body.mode)),
  'PATCH /api/settings': (_, body) => {
    const patch = parseSettings(body);
    store.update((d) => void Object.assign(d.settings, patch));
    pushConfig();
  },
};

const compiled = Object.entries(routes).map(([key, handler]) => {
  const [method, path] = key.split(' ');
  const names = [];
  const pattern = new RegExp(`^${path.replace(/:(\w+)/g, (_, n) => (names.push(n), '([^/]+)'))}$`);
  return { method, pattern, names, handler };
});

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

    for (const route of compiled) {
      if (route.method !== req.method) continue;
      const match = pathname.match(route.pattern);
      if (!match) continue;
      const params = Object.fromEntries(route.names.map((n, i) => [n, decodeURIComponent(match[i + 1])]));
      const body = req.method === 'GET' || (req.method === 'DELETE' && !req.headers['content-type']) ? {} : await readJson(req);
      return send(res, 200, await route.handler(params, body, req));
    }
    throw new HttpError(404, 'Unbekannte Adresse');
  } catch (error) {
    const status = error instanceof InvalidInput ? 400 : (error.status ?? 500);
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
    ws.send(JSON.stringify(snapshot()));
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
  addLog({ type: 'system', text: 'Server gestartet' });
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    log.flush();
    adapter.close();
    server.close();
    process.exit(0);
  });
}
