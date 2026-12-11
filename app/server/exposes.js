// Übersetzt Zigbee2MQTT-"exposes" in eine flache Liste von Eigenschaften,
// aus der die Oberfläche generisch Bedienelemente baut.

const ACCESS_STATE = 1;
const ACCESS_SET = 2;
const ACCESS_GET = 4;

const GROUPS = new Set(['light', 'switch', 'climate', 'cover', 'lock', 'fan']);

/**
 * @typedef {{
 *   property: string, type: string, label: string, group: string | null,
 *   readable: boolean, writable: boolean, gettable: boolean,
 *   unit?: string, min?: number, max?: number, step?: number,
 *   values?: string[], on?: unknown, off?: unknown, category?: string,
 *   presets?: { name: string, value: number }[], endpoint?: string,
 * }} Feature
 */

/** @returns {Feature[]} */
export function flattenExposes(exposes = [], group = null) {
  const out = [];
  for (const e of exposes) {
    if (Array.isArray(e.features) && e.type !== 'composite') {
      out.push(...flattenExposes(e.features, GROUPS.has(e.type) ? e.type : group));
      continue;
    }
    if (!e.property) continue;
    const access = e.access ?? ACCESS_STATE;
    const f = {
      property: e.property,
      type: e.type === 'composite' && /^color/.test(e.name ?? '') ? 'color' : e.type,
      label: e.label ?? e.name ?? e.property,
      group,
      readable: Boolean(access & ACCESS_STATE),
      writable: Boolean(access & ACCESS_SET),
      gettable: Boolean(access & ACCESS_GET),
    };
    if (e.unit) f.unit = e.unit;
    if (e.value_min !== undefined) f.min = e.value_min;
    if (e.value_max !== undefined) f.max = e.value_max;
    if (e.value_step !== undefined) f.step = e.value_step;
    if (e.values) f.values = e.values;
    if (e.value_on !== undefined) f.on = e.value_on;
    if (e.value_off !== undefined) f.off = e.value_off;
    if (e.category) f.category = e.category;
    if (e.endpoint) f.endpoint = e.endpoint;
    if (e.presets) f.presets = e.presets.map(({ name, value }) => ({ name, value }));
    // Endpunkte (z. B. Doppelschalter) haben eigene Properties wie state_l1.
    if (!out.some((o) => o.property === f.property)) out.push(f);
  }
  return out;
}

/** Grobe Geräteart für Symbol, Kachel und Sortierung. */
export function deviceKind(features) {
  const has = (p) => features.some((f) => f.property === p);
  const group = (g) => features.some((f) => f.group === g);
  if (group('light')) return 'light';
  if (group('climate')) return 'climate';
  if (group('cover')) return 'cover';
  if (group('lock')) return 'lock';
  if (group('fan')) return 'fan';
  if (group('switch')) return 'switch';
  if (has('contact')) return 'contact';
  if (has('occupancy') || has('presence')) return 'motion';
  if (has('water_leak')) return 'leak';
  if (has('smoke')) return 'smoke';
  if (has('action')) return 'button';
  if (has('temperature') || has('humidity')) return 'sensor';
  return 'other';
}

/** Welche Properties man nach dem Verbinden aktiv abfragen sollte. */
export function gettableMainProperties(features) {
  return features.filter((f) => f.gettable && f.group && !f.category).map((f) => f.property);
}
