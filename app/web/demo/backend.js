// Online-Demo (GitHub Pages): derselbe Kern wie auf dem Server, aber im Browser.
// Erfundene Geräte, Daten bleiben nur in diesem Browser (localStorage).
import { createCore, statusOf } from '../../server/core.js';
import { createDemoAdapter } from '../../server/demo.js';
import { demoHome } from '../../server/demo-home.js';

const KEY = 'zuhause-demo-v1';
const LOG_SIZE = 200;

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? null;
  } catch {
    return null;
  }
}

/**
 * Startet die Demo und liefert dieselbe Schnittstelle wie Server + WebSocket.
 * @param {(message: object) => void} onMessage  bekommt Nachrichten wie vom WebSocket
 */
export function startDemo(onMessage) {
  const saved = load();
  let home = saved?.home ?? { version: 1, ...demoHome() };
  let entries = saved?.log ?? [];
  const adapter = createDemoAdapter({ saved: saved?.devices ?? {} });

  let timer = null;
  function persist() {
    timer ??= setTimeout(() => {
      timer = null;
      const devices = Object.fromEntries(adapter.devices().map((d) => [d.id, { name: d.name, state: d.state }]));
      try {
        localStorage.setItem(KEY, JSON.stringify({ home, devices, log: entries }));
      } catch {
        // Speicher voll oder gesperrt (privater Modus): Demo läuft trotzdem weiter.
      }
    }, 300);
  }

  const store = {
    get: () => home,
    update(fn) {
      fn(home);
      persist();
    },
  };
  const log = {
    entries: () => entries,
    add(entry) {
      const full = { ts: Date.now(), ...entry };
      entries = [...entries, full].slice(-LOG_SIZE);
      persist();
      return full;
    },
  };

  // Antworten wie ein Server: asynchron, als Kopie (die Oberfläche darf nichts am Kern verändern).
  const copy = (value) => (value === undefined ? value : JSON.parse(JSON.stringify(value)));
  const core = createCore({ adapter, store, log, demo: true, broadcast: (msg) => queueMicrotask(() => onMessage(copy(msg))) });
  adapter.events.on('device', persist);
  adapter.events.on('devices', persist);
  if (!saved) core.addLog({ type: 'system', text: 'Demo gestartet' });

  return {
    snapshot: () => copy(core.snapshot()),
    async request(method, path, body) {
      try {
        return copy(await core.request(method, `/api${path}`, copy(body) ?? {}));
      } catch (error) {
        const status = statusOf(error);
        if (status === 500) console.error(error);
        throw Object.assign(new Error(error.message), { status });
      }
    },
    /** Alles auf das Beispiel-Zuhause zurücksetzen. */
    reset() {
      localStorage.removeItem(KEY);
      clearTimeout(timer);
      timer = 'gesperrt'; // nichts mehr speichern bis zum Neuladen
      location.reload();
    },
  };
}
