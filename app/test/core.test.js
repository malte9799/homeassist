import assert from 'node:assert/strict';
import test from 'node:test';
import { createCore, statusOf } from '../server/core.js';
import { createDemoAdapter } from '../server/demo.js';
import { demoHome } from '../server/demo-home.js';

function setup() {
  let home = { version: 1, ...demoHome() };
  const entries = [];
  const messages = [];
  const adapter = createDemoAdapter();
  const core = createCore({
    adapter,
    store: { get: () => home, update: (fn) => fn(home) },
    log: { entries: () => entries, add: (e) => (entries.push({ ts: 0, ...e }), entries.at(-1)) },
    broadcast: (m) => messages.push(m),
    demo: true,
  });
  return { core, adapter, messages, close: () => (core.close(), adapter.close()) };
}

test('Kern: Beispiel-Zuhause, Gruppen-Automation und Fehler wie auf dem Server', async () => {
  const { core, adapter, close } = setup();
  try {
    const snap = core.snapshot();
    assert.equal(snap.devices.length, 29);
    assert.equal(snap.config.rooms.length, 7);
    assert.ok(snap.bridge.demo);

    // „Alles aus beim Gehen“ schaltet über die Gruppe alle Lampen aus.
    await core.request('PUT', '/api/mode', { mode: 'away' });
    await new Promise((r) => setTimeout(r, 150));
    const lights = adapter.devices().filter((d) => d.kind === 'light');
    assert.ok(lights.every((d) => d.state.state === 'OFF'));

    await assert.rejects(core.request('POST', '/api/rooms', { name: '' }), (e) => statusOf(e) === 400);
    await assert.rejects(core.request('GET', '/api/gibtsnicht'), (e) => statusOf(e) === 404);
    assert.deepEqual(await core.request('POST', '/api/devices/demo:0xdemo03/set', { state: 'ON' }), { ok: true });
  } finally {
    close();
  }
});
