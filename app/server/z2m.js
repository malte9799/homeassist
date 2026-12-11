// Anbindung an Zigbee2MQTT. Weitere Gerätequellen (WLAN, Medien, ...) können
// später als eigener Adapter mit derselben Schnittstelle dazukommen.
import { EventEmitter } from 'node:events';
import mqtt from 'mqtt';
import { deviceKind, flattenExposes, gettableMainProperties } from './exposes.js';

/**
 * Gemeinsame Adapter-Schnittstelle:
 *   devices(): Device[]     set(id, payload)     on('device'|'devices'|'bridge')
 * Device: { id, name, model, vendor, description, kind, features, state, available, lastSeen }
 */
export function createZ2mAdapter({ url, base = 'zigbee2mqtt' }) {
  const events = new EventEmitter();
  /** @type {Map<string, any>} id -> Gerät */
  const byId = new Map();
  /** friendly_name -> id */
  const byName = new Map();
  const bridge = { online: false, connected: false, permitJoinUntil: null, version: null };

  const client = mqtt.connect(url, { reconnectPeriod: 3000 });

  client.on('connect', () => {
    bridge.connected = true;
    client.subscribe(`${base}/#`);
    events.emit('bridge', bridge);
  });
  client.on('close', () => {
    if (!bridge.connected) return;
    bridge.connected = false;
    events.emit('bridge', bridge);
  });
  client.on('error', (error) => console.error('MQTT:', error.message));

  client.on('message', (topic, buffer) => {
    const rest = topic.slice(base.length + 1);
    let payload;
    try {
      payload = buffer.length ? JSON.parse(buffer.toString()) : null;
    } catch {
      payload = buffer.toString();
    }

    if (rest === 'bridge/devices') return onDevices(payload);
    if (rest === 'bridge/state') {
      bridge.online = (payload?.state ?? payload) === 'online';
      return events.emit('bridge', bridge);
    }
    if (rest === 'bridge/info') {
      bridge.version = payload?.version ?? null;
      bridge.permitJoinUntil = payload?.permit_join ? (payload.permit_join_end ?? Date.now() + 254_000) : null;
      return events.emit('bridge', bridge);
    }
    if (rest.startsWith('bridge/')) return;

    if (rest.endsWith('/availability')) {
      const id = byName.get(rest.slice(0, -'/availability'.length));
      const device = id && byId.get(id);
      if (!device) return;
      device.available = (payload?.state ?? payload) === 'online';
      return events.emit('device', device, device.state);
    }

    const id = byName.get(rest);
    const device = id && byId.get(id);
    if (!device || !payload || typeof payload !== 'object') return;
    const previous = device.state;
    device.state = { ...previous, ...payload };
    device.lastSeen = Date.now();
    events.emit('device', device, previous);
  });

  function onDevices(list) {
    if (!Array.isArray(list)) return;
    const seen = new Set();
    byName.clear();
    for (const d of list) {
      if (d.type === 'Coordinator') continue;
      const id = `z2m:${d.ieee_address}`;
      seen.add(id);
      byName.set(d.friendly_name, id);
      const features = flattenExposes(d.definition?.exposes ?? []);
      const existing = byId.get(id);
      const device = {
        id,
        name: d.friendly_name,
        model: d.definition?.model ?? d.model_id ?? 'Unbekannt',
        vendor: d.definition?.vendor ?? d.manufacturer ?? '',
        description: d.definition?.description ?? '',
        kind: deviceKind(features),
        features,
        power: d.power_source ?? null,
        interviewing: Boolean(d.interviewing),
        state: existing?.state ?? {},
        available: existing?.available ?? true,
        lastSeen: existing?.lastSeen ?? null,
      };
      byId.set(id, device);
      if (!existing && client.connected) requestState(device);
    }
    for (const id of byId.keys()) if (!seen.has(id)) byId.delete(id);
    events.emit('devices');
  }

  function requestState(device) {
    const props = gettableMainProperties(device.features);
    if (!props.length) return;
    client.publish(`${base}/${device.name}/get`, JSON.stringify(Object.fromEntries(props.map((p) => [p, '']))));
  }

  function publish(topic, payload) {
    if (!client.connected) throw Object.assign(new Error('Zigbee-Dienst nicht erreichbar'), { status: 503 });
    client.publish(`${base}/${topic}`, JSON.stringify(payload));
  }

  return {
    events,
    bridge,
    devices: () => [...byId.values()],
    get: (id) => byId.get(id),
    set(id, payload) {
      const device = byId.get(id);
      if (!device) throw new Error('Unbekanntes Gerät');
      publish(`${device.name}/set`, payload);
    },
    permitJoin(seconds) {
      publish('bridge/request/permit_join', { time: seconds });
    },
    rename(id, name) {
      const device = byId.get(id);
      if (!device) throw new Error('Unbekanntes Gerät');
      publish('bridge/request/device/rename', { from: device.name, to: name, homeassistant_rename: false });
    },
    remove(id, force = false) {
      const device = byId.get(id);
      if (!device) throw new Error('Unbekanntes Gerät');
      publish('bridge/request/device/remove', { id: device.name, force });
    },
    close: () => client.end(),
  };
}
