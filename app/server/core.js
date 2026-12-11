// Kern der App ohne Netzwerk: Zustand, Automations-Engine und API-Routen.
// Läuft auf dem Server (main.js, hinter HTTP/WebSocket) und für die Online-Demo im Browser.
import { createEngine } from './engine.js';
import { InvalidInput, parseAutomation, parseDeviceMeta, parseMode, parseRoom, parseScene, parseSettings } from './model.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** HTTP-Status für einen Fehler aus request(). */
export const statusOf = (error) => (error instanceof InvalidInput ? 400 : (error.status ?? 500));

/**
 * @param {object} deps
 * @param {object} deps.adapter   Geräte-Quelle (Zigbee2MQTT oder Demo)
 * @param {{ get(): object, update(fn: (data: object) => void): void }} deps.store
 * @param {{ add(entry: object): object, entries(): object[] }} deps.log
 * @param {(message: object) => void} deps.broadcast  Nachricht an alle offenen Oberflächen
 * @param {boolean} [deps.demo]
 * @param {(text: string) => void} [deps.print]       Protokollzeilen zusätzlich ausgeben
 */
export function createCore({ adapter, store, log, broadcast, demo = false, print = () => {} }) {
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
    return { online: b.online, connected: b.connected, permitJoinUntil: b.permitJoinUntil, version: b.version, demo };
  }
  const snapshot = () => ({
    type: 'snapshot',
    devices: adapter.devices().map(deviceView),
    config: configView(),
    runs: engine.runs(),
    bridge: bridgeView(),
    log: log.entries().slice(-100),
  });

  const pushConfig = () => broadcast({ type: 'config', config: configView() });
  function addLog(entry) {
    const full = log.add(entry);
    broadcast({ type: 'log', entry: full });
    print(`${new Date(full.ts).toLocaleString('de-DE')} ${full.text}`);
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
  const ticker = setInterval(() => engine.tick(), 5000);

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

  // --- API ---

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

  /** Route-Tabelle: "METHODE /pfad/:param" -> Handler(params, body) */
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
      if (!demo) throw new HttpError(404, 'Nur im Demo-Modus');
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

  /** Ein API-Aufruf. Wirft HttpError/InvalidInput; das Ergebnis ist die JSON-Antwort. */
  async function request(method, pathname, body = {}) {
    for (const route of compiled) {
      if (route.method !== method) continue;
      const match = pathname.match(route.pattern);
      if (!match) continue;
      const params = Object.fromEntries(route.names.map((n, i) => [n, decodeURIComponent(match[i + 1])]));
      return (await route.handler(params, body ?? {})) ?? { ok: true };
    }
    throw new HttpError(404, 'Unbekannte Adresse');
  }

  return {
    snapshot,
    request,
    addLog,
    close: () => clearInterval(ticker),
  };
}
