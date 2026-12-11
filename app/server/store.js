// Einstellungen, Räume, Szenen und Automationen als JSON-Datei.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DEFAULTS = () => ({
  version: 1,
  mode: 'home',
  settings: { homeName: 'Zuhause', lat: null, lon: null },
  rooms: [],
  devices: {},
  scenes: [],
  automations: [],
});

export function createStore(dir) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'home.json');
  let data = DEFAULTS();
  try {
    const loaded = JSON.parse(readFileSync(file, 'utf8'));
    data = { ...data, ...loaded, settings: { ...data.settings, ...loaded.settings } };
  } catch (error) {
    // Eine kaputte Datei soll laut scheitern, statt still alles zu überschreiben.
    if (error.code !== 'ENOENT') throw error;
  }

  let timer = null;
  function flush() {
    clearTimeout(timer);
    timer = null;
    writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2));
    renameSync(`${file}.tmp`, file);
  }

  return {
    get: () => data,
    /** Ändert die Daten und speichert sofort. */
    update(fn) {
      fn(data);
      flush();
    },
    flush,
  };
}

/** Kleines Ereignisprotokoll (Ringpuffer), überlebt Neustarts. */
export function createLog(dir, size = 300) {
  const file = join(dir, 'log.json');
  let entries = [];
  try {
    entries = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    entries = [];
  }
  let timer = null;
  const save = () => {
    timer = null;
    writeFileSync(`${file}.tmp`, JSON.stringify(entries));
    renameSync(`${file}.tmp`, file);
  };
  return {
    entries: () => entries,
    add(entry) {
      const full = { ts: Date.now(), ...entry };
      entries.push(full);
      if (entries.length > size) entries = entries.slice(-size);
      timer ??= setTimeout(save, 2000);
      return full;
    },
    flush: () => timer && (clearTimeout(timer), save()),
  };
}
