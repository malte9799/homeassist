// Beispiel-Zuhause für die Demo: Räume, Szenen und Automationen zu den Geräten aus demo.js.
// Alles läuft durch dieselben Prüfungen wie Eingaben aus der App.
import { parseAutomation, parseRoom, parseScene } from './model.js';

const D = (n) => `demo:0xdemo${String(n).padStart(2, '0')}`;
const WORK = [1, 2, 3, 4, 5];
const WEEKEND = [6, 7];
const ALL = [1, 2, 3, 4, 5, 6, 7];

/** Liefert die Daten für store.json (mode, settings, rooms, devices, scenes, automations). */
export function demoHome() {
  const rooms = [
    ['Wohnzimmer', 'sofa', [2, 7, 11, 16, 20, 24, 28]],
    ['Küche', 'kitchen', [3, 8, 9, 10]],
    ['Schlafzimmer', 'bed', [1, 12, 19, 22, 29]],
    ['Bad', 'bath', [6, 13, 17, 21, 23, 26]],
    ['Arbeitszimmer', 'desk', [15, 18]],
    ['Flur', 'stairs', [4, 5, 14, 27]],
    ['Balkon', 'garden', [25]],
  ].map(([name, icon, devices]) => ({ ...parseRoom({ name, icon }), devices }));
  const room = (name) => rooms.find((r) => r.name === name).id;

  const favorites = new Set([1, 2, 3, 7, 11]);
  const devices = {};
  for (const r of rooms) for (const n of r.devices) devices[D(n)] = { room: r.id, favorite: favorites.has(n) };

  const scene = (name, icon, items) => parseScene({ name, icon, items: items.map(([n, set]) => ({ device: D(n), set })) });
  const scenes = [
    scene('Gemütlich', 'sofa', [[2, { state: 'ON', brightness: 120, color_temp: 370 }], [11, { state: 'ON', brightness: 60, color: { hex: '#ff7a2e' } }], [10, { state: 'ON', brightness: 80 }]]),
    scene('Filmabend', 'tv', [[2, { state: 'OFF' }], [11, { state: 'ON', brightness: 40, color: { hex: '#4b3cff' } }], [16, { state: 'ON' }], [28, { position: 0 }]]),
    scene('Kochen', 'kitchen', [[9, { state: 'ON', brightness: 254, color_temp: 200 }], [10, { state: 'ON', brightness: 200 }]]),
    scene('Gute Nacht', 'moon', [[1, { state: 'OFF' }], [12, { state: 'ON', brightness: 20, color_temp: 370 }]]),
  ];
  const sceneId = (name) => scenes.find((s) => s.name === name).id;
  const lights = (r) => ({ kind: 'light', ...(r ? { room: room(r) } : {}) });

  const automations = [
    {
      name: 'Lichtwecker', icon: 'sun',
      triggers: [{ type: 'time', at: '06:30', days: WORK }, { type: 'time', at: '09:00', days: WEEKEND }],
      conditions: [{ type: 'mode', mode: 'home' }],
      actions: [
        { type: 'fade', target: lights('Schlafzimmer'), minutes: 20, from: 1, to: 100, curve: 'soft', fromTemp: 370, toTemp: 250 },
        { type: 'delay', minutes: 45, seconds: 0 },
        { type: 'device', target: lights('Schlafzimmer'), set: { state: 'OFF' } },
      ],
    },
    {
      name: 'Abendlicht', icon: 'moon',
      triggers: [{ type: 'sun', event: 'sunset', offset: -15, days: ALL }],
      conditions: [{ type: 'mode', mode: 'home' }],
      actions: [{ type: 'scene', scene: sceneId('Gemütlich') }],
    },
    {
      name: 'Alles aus beim Gehen', icon: 'away',
      triggers: [{ type: 'mode', mode: 'away' }], conditions: [],
      actions: [
        { type: 'device', target: lights(), set: { state: 'OFF' } },
        { type: 'device', target: { kind: 'climate' }, set: { occupied_heating_setpoint: 17 } },
      ],
    },
    {
      name: 'Nachtlicht Flur', icon: 'motion',
      triggers: [{ type: 'device', device: D(5), property: 'occupancy', to: true }],
      conditions: [{ type: 'time', after: '22:00', before: '06:00' }],
      actions: [
        { type: 'device', device: D(14), set: { state: 'ON', brightness: 25 } },
        { type: 'delay', minutes: 2, seconds: 0 },
        { type: 'device', device: D(14), set: { state: 'OFF' } },
      ],
    },
    {
      name: 'Heizung aus bei offenem Fenster', icon: 'radiator',
      triggers: [{ type: 'device', device: D(19), property: 'contact', to: false, for: 2 }], conditions: [],
      actions: [{ type: 'device', device: D(22), set: { system_mode: 'off' } }],
    },
    {
      name: 'Kaffee am Morgen', icon: 'kitchen', enabled: false,
      triggers: [{ type: 'time', at: '06:20', days: WORK }],
      conditions: [{ type: 'mode', mode: 'home' }],
      actions: [
        { type: 'device', device: D(3), set: { state: 'ON' } },
        { type: 'delay', minutes: 30, seconds: 0 },
        { type: 'device', device: D(3), set: { state: 'OFF' } },
      ],
    },
    {
      name: 'Rollläden bei Sonnenuntergang', icon: 'blinds',
      triggers: [{ type: 'sun', event: 'sunset', offset: 20, days: ALL }], conditions: [],
      actions: [{ type: 'device', target: { kind: 'cover' }, set: { position: 0 } }],
    },
    {
      name: 'Nachtmodus', icon: 'moon',
      triggers: [{ type: 'time', at: '23:30', days: ALL }],
      conditions: [{ type: 'mode', mode: 'home' }],
      actions: [{ type: 'mode', mode: 'night' }, { type: 'scene', scene: sceneId('Gute Nacht') }],
    },
  ].map((a) => parseAutomation({ enabled: true, ...a }));

  return {
    mode: 'home',
    settings: { homeName: 'Zuhause', lat: 52.52, lon: 13.405, locationName: 'Berlin, Deutschland' },
    rooms: rooms.map(({ devices: _d, ...r }) => r),
    devices,
    scenes,
    automations,
  };
}
