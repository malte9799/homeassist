import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkCondition, createEngine, deviceTriggerMatches, fadeLevel, scheduledAt } from '../server/engine.js';
import { deviceKind, flattenExposes } from '../server/exposes.js';
import { InvalidInput, parseAutomation } from '../server/model.js';
import { sunTimes } from '../server/sun.js';

const settings = { lat: 52.52, lon: 13.405 };

test('Sonnenzeiten Berlin zur Sommersonnenwende', () => {
  const { sunrise, sunset } = sunTimes(new Date(2026, 5, 21), settings.lat, settings.lon);
  const hm = (d) => d.getHours() * 60 + d.getMinutes();
  assert.ok(Math.abs(hm(sunrise) - (4 * 60 + 43)) <= 4, sunrise.toString());
  assert.ok(Math.abs(hm(sunset) - (21 * 60 + 33)) <= 4, sunset.toString());
});

test('Zeit-Auslöser nur an gewählten Tagen', () => {
  const monday = new Date(2026, 11, 7, 5, 0);
  assert.equal(scheduledAt({ type: 'time', at: '06:00', days: [1] }, monday, settings).getHours(), 6);
  assert.equal(scheduledAt({ type: 'time', at: '06:00', days: [6, 7] }, monday, settings), null);
  assert.equal(scheduledAt({ type: 'sun', event: 'sunset', offset: 0, days: [1] }, monday, {}), null);
});

test('Zeitfenster über Mitternacht', () => {
  const ctx = (h) => ({ now: new Date(2026, 0, 1, h, 0), mode: 'home', settings, device: () => null });
  const night = { type: 'time', after: '22:00', before: '06:00' };
  assert.ok(checkCondition(night, ctx(23)));
  assert.ok(checkCondition(night, ctx(3)));
  assert.ok(!checkCondition(night, ctx(12)));
});

test('Geräte-Auslöser: Wert und Grenzwert überschreiten', () => {
  assert.ok(deviceTriggerMatches({ property: 'contact', to: false }, { contact: true }, { contact: false }));
  assert.ok(!deviceTriggerMatches({ property: 'contact', to: false }, { contact: false }, { contact: false }));
  const hot = { property: 'temperature', above: 25 };
  assert.ok(deviceTriggerMatches(hot, { temperature: 24 }, { temperature: 26 }));
  assert.ok(!deviceTriggerMatches(hot, { temperature: 26 }, { temperature: 27 }));
});

test('Verlauf beginnt und endet an den Grenzen', () => {
  const a = { from: 1, to: 100, curve: 'soft' };
  assert.equal(fadeLevel(a, 0), 1);
  assert.equal(fadeLevel(a, 1), 100);
  assert.ok(fadeLevel(a, 0.5) < 50);
});

test('Automation wird geprüft', () => {
  assert.throws(() => parseAutomation({ name: 'x', triggers: [], actions: [] }), InvalidInput);
  assert.throws(() => parseAutomation({ name: 'x', triggers: [{ type: 'time', at: '25:00' }], actions: [{ type: 'mode', mode: 'home' }] }), /Uhrzeit/);
  const a = parseAutomation({ name: ' Wecker ', triggers: [{ type: 'time', at: '06:00' }], actions: [{ type: 'fade', device: 'd', minutes: 30, to: 100 }] });
  assert.equal(a.name, 'Wecker');
  assert.deepEqual(a.triggers[0].days, [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(a.actions[0].curve, 'soft');
});

test('Exposes der Eglo-Lampe werden zur Lampe', () => {
  const features = flattenExposes([
    { type: 'light', features: [{ type: 'binary', property: 'state', access: 7, value_on: 'ON', value_off: 'OFF' }, { type: 'numeric', property: 'brightness', access: 7, value_min: 0, value_max: 254 }] },
    { type: 'enum', property: 'effect', access: 2, values: ['blink'] },
  ]);
  assert.equal(deviceKind(features), 'light');
  assert.deepEqual(features.map((f) => [f.property, f.group, f.writable]), [['state', 'light', true], ['brightness', 'light', true], ['effect', null, true]]);
});

function harness(automations, mode = 'home') {
  const sent = [];
  const logs = [];
  let now = new Date(2026, 11, 7, 6, 0, 30); // Montag
  const config = { mode, settings, automations, scenes: [] };
  const lamp = { id: 'lamp', name: 'Lampe', features: [{ property: 'brightness', max: 254 }], state: {} };
  const engine = createEngine({
    config: () => config,
    device: (id) => (id === 'lamp' ? lamp : null),
    setDevice: (id, payload) => sent.push([id, payload]),
    setMode: (m) => (config.mode = m),
    log: (e) => logs.push(e.text),
    now: () => now,
  });
  return { engine, sent, logs, config, setNow: (d) => (now = d) };
}

const wecker = (extra = {}) => parseAutomation({
  name: 'Wecker',
  triggers: [{ type: 'time', at: '06:00', days: [1, 2, 3, 4, 5] }],
  conditions: [{ type: 'mode', mode: 'home' }],
  actions: [{ type: 'device', device: 'lamp', set: { state: 'ON', brightness: 10 } }, { type: 'delay', seconds: 1 }, { type: 'device', device: 'lamp', set: { state: 'OFF' } }],
  ...extra,
});

test('Wecker feuert genau einmal pro Tag', async () => {
  const h = harness([wecker()]);
  h.engine.tick();
  h.engine.tick();
  assert.equal(h.sent.length, 1);
  assert.deepEqual(h.sent[0], ['lamp', { state: 'ON', brightness: 10 }]);
  await new Promise((r) => setTimeout(r, 1100));
  assert.deepEqual(h.sent.at(-1), ['lamp', { state: 'OFF' }]);
  assert.equal(h.sent.length, 2);
});

test('Abwesend-Modus und Abschalten verhindern den Start', () => {
  const away = harness([wecker()], 'away');
  away.engine.tick();
  assert.equal(away.sent.length, 0);
  const off = harness([wecker({ enabled: false })]);
  off.engine.tick();
  assert.equal(off.sent.length, 0);
});

test('Von Hand bedienen stoppt den laufenden Ablauf', async () => {
  const h = harness([wecker()]);
  h.engine.tick();
  h.engine.manualControl('lamp');
  await new Promise((r) => setTimeout(r, 1100));
  assert.equal(h.sent.length, 1, 'das Ausschalten darf nicht mehr kommen');
  assert.ok(h.logs.some((t) => t.includes('gestoppt')));
});

test('Geräte-Auslöser mit Dauer wartet und bricht ab, wenn sich der Wert ändert', () => {
  const a = parseAutomation({ name: 'Tür', triggers: [{ type: 'device', device: 'door', property: 'contact', to: false, for: 1 }], actions: [{ type: 'mode', mode: 'away' }] });
  const h = harness([a]);
  const door = { id: 'door', name: 'Tür', state: { contact: false } };
  h.engine.deviceChanged(door, { contact: true });
  door.state = { contact: true };
  h.engine.deviceChanged(door, { contact: false });
  assert.equal(h.config.mode, 'home');
});

test('Gruppen-Aktion schaltet alle passenden Geräte, erst beim Ausführen ermittelt', async () => {
  const sent = [];
  const members = { light: ['a', 'b'] };
  const config = { mode: 'home', settings, scenes: [], automations: [] };
  const engine = createEngine({
    config: () => config,
    device: (id) => ({ id, features: [{ property: 'brightness', max: 254 }], state: {} }),
    groupMembers: ({ kind }) => members[kind] ?? [],
    setDevice: (id, payload) => sent.push([id, payload]),
    setMode: () => {},
    log: () => {},
  });
  const a = parseAutomation({ name: 'Alles aus', triggers: [{ type: 'mode', mode: 'away' }], actions: [{ type: 'device', target: { kind: 'light' }, set: { state: 'OFF' } }] });
  members.light.push('c'); // nach dem Anlegen dazugekommen
  engine.trigger(a, 'Test');
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(sent.map(([id]) => id), ['a', 'b', 'c']);
  assert.ok(sent.every(([, p]) => p.state === 'OFF'));

  // Von Hand bedienen stoppt auch Gruppen-Abläufe
  sent.length = 0;
  const fade = parseAutomation({ name: 'Dimmen', triggers: [{ type: 'mode', mode: 'home' }], actions: [{ type: 'fade', target: { kind: 'light', room: 'r1' }, minutes: 1, to: 100 }] });
  engine.trigger(fade, 'Test');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(new Set(sent.map(([id]) => id)).size, 3);
  engine.manualControl('b');
  assert.deepEqual(engine.runs(), {});
});

test('Gruppen werden geprüft', () => {
  assert.throws(() => parseAutomation({ name: 'x', triggers: [{ type: 'mode', mode: 'away' }], actions: [{ type: 'device', target: { kind: 'toaster' }, set: { state: 'OFF' } }] }), /Geräteart/);
  assert.throws(() => parseAutomation({ name: 'x', triggers: [{ type: 'mode', mode: 'away' }], actions: [{ type: 'fade', target: { kind: 'switch' }, minutes: 1, to: 50 }] }), /Geräteart/);
  const a = parseAutomation({ name: 'x', triggers: [{ type: 'mode', mode: 'away' }], actions: [{ type: 'device', target: { kind: 'light', room: 'r1' }, set: { state: 'OFF' } }] });
  assert.deepEqual(a.actions[0], { type: 'device', target: { kind: 'light', room: 'r1' }, set: { state: 'OFF' } });
});
