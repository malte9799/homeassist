// Vorführ-Adapter mit erfundenen Geräten: für Entwicklung und Tests ohne Zigbee.
import { EventEmitter } from 'node:events';
import { deviceKind, flattenExposes } from './exposes.js';

const bin = (property, label, access = 1, on = true, off = false) => ({ type: 'binary', property, name: property, label, access, value_on: on, value_off: off });
const num = (property, label, unit, extra = {}) => ({ type: 'numeric', property, name: property, label, access: 1, unit, ...extra });
const light = (color) => ({
  type: 'light',
  features: [
    bin('state', 'State', 7, 'ON', 'OFF'),
    { type: 'numeric', property: 'brightness', name: 'brightness', label: 'Brightness', access: 7, value_min: 0, value_max: 254 },
    { type: 'numeric', property: 'color_temp', name: 'color_temp', label: 'Color temp', access: 7, unit: 'mired', value_min: 153, value_max: 370 },
    ...(color ? [{ type: 'composite', property: 'color', name: 'color_xy', label: 'Color (X/Y)', access: 7, features: [] }] : []),
  ],
});
const battery = num('battery', 'Battery', '%', { category: 'diagnostic' });
const linkquality = num('linkquality', 'Linkquality', 'lqi', { category: 'diagnostic' });

const DEFS = [
  ['0xdemo01', 'Schlafzimmer Decke', 'EGLO-ZMB-TW', 'AwoX', [light(false), linkquality], { state: 'OFF', brightness: 120, color_temp: 300 }],
  ['0xdemo02', 'Wohnzimmer Stehlampe', 'LED1624G9', 'IKEA', [light(true), linkquality], { state: 'ON', brightness: 200, color_temp: 250, color: { x: 0.5, y: 0.4 } }],
  ['0xdemo03', 'Kaffeemaschine', 'E1603', 'IKEA', [{ type: 'switch', features: [bin('state', 'State', 7, 'ON', 'OFF')] }, num('power', 'Power', 'W')], { state: 'OFF', power: 0 }],
  ['0xdemo04', 'Haustür', 'MCCGQ11LM', 'Aqara', [bin('contact', 'Contact'), battery, linkquality], { contact: true, battery: 87 }],
  ['0xdemo05', 'Flur Bewegung', 'RTCGQ11LM', 'Aqara', [bin('occupancy', 'Occupancy'), num('illuminance', 'Illuminance', 'lx'), battery], { occupancy: false, illuminance: 40, battery: 64 }],
  ['0xdemo06', 'Bad Klima', 'WSDCGQ11LM', 'Aqara', [num('temperature', 'Temperature', '°C'), num('humidity', 'Humidity', '%'), battery], { temperature: 21.4, humidity: 58, battery: 91 }],
  ['0xdemo07', 'Heizung Wohnzimmer', 'TRVZB', 'SONOFF', [{
    type: 'climate',
    features: [
      { type: 'numeric', property: 'occupied_heating_setpoint', name: 'occupied_heating_setpoint', label: 'Occupied heating setpoint', access: 7, unit: '°C', value_min: 4, value_max: 35, value_step: 0.5 },
      num('local_temperature', 'Local temperature', '°C'),
      { type: 'enum', property: 'system_mode', name: 'system_mode', label: 'System mode', access: 7, values: ['off', 'auto', 'heat'] },
      { type: 'enum', property: 'running_state', name: 'running_state', label: 'Running state', access: 5, values: ['idle', 'heat'] },
    ],
  }, bin('child_lock', 'Child lock', 7, 'LOCK', 'UNLOCK'), battery], { occupied_heating_setpoint: 20, local_temperature: 19.2, system_mode: 'heat', running_state: 'heat', child_lock: 'UNLOCK', battery: 78 }],
  ['0xdemo08', 'Rollladen Küche', 'TS130F', 'Tuya', [{
    type: 'cover',
    features: [
      { type: 'enum', property: 'state', name: 'state', label: 'State', access: 3, values: ['OPEN', 'CLOSE', 'STOP'] },
      { type: 'numeric', property: 'position', name: 'position', label: 'Position', access: 7, unit: '%', value_min: 0, value_max: 100 },
    ],
  }], { position: 100 }],
];

const trv = (setpoint, local, mode = 'heat') => [[{
  type: 'climate',
  features: [
    { type: 'numeric', property: 'occupied_heating_setpoint', name: 'occupied_heating_setpoint', label: 'Occupied heating setpoint', access: 7, unit: '°C', value_min: 4, value_max: 35, value_step: 0.5 },
    num('local_temperature', 'Local temperature', '°C'),
    { type: 'enum', property: 'system_mode', name: 'system_mode', label: 'System mode', access: 7, values: ['off', 'auto', 'heat'] },
    { type: 'enum', property: 'running_state', name: 'running_state', label: 'Running state', access: 5, values: ['idle', 'heat'] },
  ],
}, battery], { occupied_heating_setpoint: setpoint, local_temperature: local, system_mode: mode, running_state: local < setpoint ? 'heat' : 'idle', battery: 70 }];
const plug = (state, power) => [[{ type: 'switch', features: [bin('state', 'State', 7, 'ON', 'OFF')] }, num('power', 'Power', 'W'), linkquality], { state, power }];
const contact = (closed, bat) => [[bin('contact', 'Contact'), battery, linkquality], { contact: closed, battery: bat }];

// Weitere Vorführgeräte, damit Räume und Übersichten nach einem echten Zuhause aussehen.
DEFS.push(
  ['0xdemo09', 'Küche Decke', 'LED2003G10', 'IKEA', [light(false), linkquality], { state: 'ON', brightness: 230, color_temp: 220 }],
  ['0xdemo10', 'Esstisch', 'LED1923R5', 'IKEA', [light(false), linkquality], { state: 'ON', brightness: 150, color_temp: 340 }],
  ['0xdemo11', 'LED-Streifen TV', '9290022166', 'Philips', [light(true), linkquality], { state: 'ON', brightness: 90, color_temp: 300, color: { x: 0.17, y: 0.1 } }],
  ['0xdemo12', 'Nachttisch', 'LED1836G9', 'IKEA', [light(false), linkquality], { state: 'OFF', brightness: 60, color_temp: 370 }],
  ['0xdemo13', 'Bad Spiegel', 'LED1925G6', 'IKEA', [light(false), linkquality], { state: 'OFF', brightness: 254, color_temp: 200 }],
  ['0xdemo14', 'Flur Decke', 'LED2101G4', 'IKEA', [light(false), linkquality], { state: 'OFF', brightness: 100, color_temp: 300 }],
  ['0xdemo15', 'Schreibtisch', 'LED1733G7', 'IKEA', [light(false), linkquality], { state: 'ON', brightness: 254, color_temp: 180 }],
  ['0xdemo16', 'Fernseher', 'ZNCZ12LM', 'Aqara', ...plug('ON', 86)],
  ['0xdemo17', 'Waschmaschine', 'SP 120', 'innr', ...plug('ON', 1850)],
  ['0xdemo18', 'Monitor', 'E1603', 'IKEA', ...plug('ON', 34)],
  ['0xdemo19', 'Fenster Schlafzimmer', 'MCCGQ11LM', 'Aqara', ...contact(false, 95)],
  ['0xdemo20', 'Balkontür', 'MCCGQ11LM', 'Aqara', ...contact(true, 72)],
  ['0xdemo21', 'Fenster Bad', 'SNZB-04', 'SONOFF', ...contact(true, 88)],
  ['0xdemo22', 'Heizung Schlafzimmer', 'TRVZB', 'SONOFF', ...trv(18, 18.5, 'auto')],
  ['0xdemo23', 'Heizung Bad', 'TRVZB', 'SONOFF', ...trv(23, 21.8)],
  ['0xdemo24', 'Wohnzimmer Klima', 'WSDCGQ11LM', 'Aqara', [num('temperature', 'Temperature', '°C'), num('humidity', 'Humidity', '%'), battery], { temperature: 21.9, humidity: 46, battery: 82 }],
  ['0xdemo25', 'Balkon', 'WSDCGQ11LM', 'Aqara', [num('temperature', 'Temperature', '°C'), num('humidity', 'Humidity', '%'), battery], { temperature: 4.3, humidity: 81, battery: 55 }],
  ['0xdemo26', 'Wassermelder Waschmaschine', 'SJCGQ11LM', 'Aqara', [bin('water_leak', 'Water leak'), battery], { water_leak: false, battery: 93 }],
  ['0xdemo27', 'Rauchmelder Flur', 'JTYJ-GD-01LM/BW', 'Aqara', [bin('smoke', 'Smoke'), battery], { smoke: false, battery: 100 }],
  ['0xdemo28', 'Rollladen Wohnzimmer', 'TS130F', 'Tuya', [{
    type: 'cover',
    features: [
      { type: 'enum', property: 'state', name: 'state', label: 'State', access: 3, values: ['OPEN', 'CLOSE', 'STOP'] },
      { type: 'numeric', property: 'position', name: 'position', label: 'Position', access: 7, unit: '%', value_min: 0, value_max: 100 },
    ],
  }], { position: 40 }],
  ['0xdemo29', 'Schlafzimmer Bewegung', 'SNZB-03', 'SONOFF', [bin('occupancy', 'Occupancy'), battery], { occupancy: false, battery: 47 }],
);

/**
 * @param {object} [options]
 * @param {Record<string, { name?: string, state?: object }>} [options.saved] gespeicherte Namen/Zustände (Online-Demo)
 */
export function createDemoAdapter({ saved = {} } = {}) {
  const events = new EventEmitter();
  const bridge = { online: true, connected: true, permitJoinUntil: null, version: 'demo' };
  const byId = new Map(DEFS.map(([ieee, defaultName, model, vendor, exposes, state]) => {
    const id = `demo:${ieee}`;
    const features = flattenExposes(exposes);
    const name = saved[id]?.name ?? defaultName;
    return [id, { id, name, model, vendor, description: '', kind: deviceKind(features), features, power: null, interviewing: false, state: { ...state, ...saved[id]?.state }, available: true, lastSeen: Date.now() }];
  }));

  function update(id, patch) {
    const device = byId.get(id);
    const previous = device.state;
    device.state = { ...previous, ...patch };
    device.lastSeen = Date.now();
    events.emit('device', device, previous);
  }

  // Ein bisschen Leben in die Sensoren bringen.
  const timer = setInterval(() => {
    const bath = byId.get('demo:0xdemo06');
    update(bath.id, { temperature: Math.round((bath.state.temperature + (Math.random() - 0.5) * 0.4) * 10) / 10 });
    if (Math.random() < 0.15) update('demo:0xdemo05', { occupancy: !byId.get('demo:0xdemo05').state.occupancy });
  }, 15_000);
  timer.unref?.(); // im Browser gibt es kein unref

  return {
    events,
    bridge,
    devices: () => [...byId.values()],
    get: (id) => byId.get(id),
    set(id, payload) {
      if (!byId.has(id)) throw new Error('Unbekanntes Gerät');
      const { transition: _t, ...patch } = payload;
      if (patch.state === null) delete patch.state;
      if (patch.state === 'TOGGLE') patch.state = byId.get(id).state.state === 'ON' ? 'OFF' : 'ON';
      if (patch.color?.hex) patch.color = { hex: patch.color.hex };
      if (id === 'demo:0xdemo03' && patch.state) patch.power = patch.state === 'ON' ? 1200 : 0;
      if (id === 'demo:0xdemo08' && patch.state) patch.position = patch.state === 'OPEN' ? 100 : patch.state === 'CLOSE' ? 0 : byId.get(id).state.position;
      setTimeout(() => update(id, patch), 80);
    },
    /** Nur im Demo: Sensorwerte von Hand setzen, um Automationen zu testen. */
    simulate: update,
    permitJoin(seconds) {
      bridge.permitJoinUntil = seconds ? Date.now() + seconds * 1000 : null;
      events.emit('bridge', bridge);
    },
    rename(id, name) {
      byId.get(id).name = name;
      events.emit('devices');
    },
    remove(id) {
      byId.delete(id);
      events.emit('devices');
    },
    close: () => clearInterval(timer),
  };
}
