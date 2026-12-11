// Prüft alles, was über die API gespeichert wird. Fehler sind für Menschen lesbar.
import { randomUUID } from 'node:crypto';

export class InvalidInput extends Error {}

const fail = (message) => {
  throw new InvalidInput(message);
};
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MODES = ['home', 'away', 'night'];
const SCALAR = (v) => ['string', 'number', 'boolean'].includes(typeof v);

function text(v, what, max = 80) {
  if (typeof v !== 'string' || !v.trim()) fail(`${what} fehlt`);
  if (v.trim().length > max) fail(`${what} ist zu lang (max. ${max} Zeichen)`);
  return v.trim();
}
function int(v, what, min, max) {
  if (!Number.isInteger(v) || v < min || v > max) fail(`${what} muss eine ganze Zahl von ${min} bis ${max} sein`);
  return v;
}
function num(v, what, min = -1e6, max = 1e6) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) fail(`${what} muss eine Zahl von ${min} bis ${max} sein`);
  return v;
}
function time(v, what) {
  if (typeof v !== 'string' || !TIME.test(v)) fail(`${what} muss eine Uhrzeit wie 06:30 sein`);
  return v;
}
function days(v) {
  if (v === undefined) return [1, 2, 3, 4, 5, 6, 7];
  if (!Array.isArray(v) || !v.length || v.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) fail('Mindestens ein Wochentag nötig');
  return [...new Set(v)].sort();
}
function mode(v) {
  if (!MODES.includes(v)) fail('Unbekannter Modus');
  return v;
}
function oneOf(v, list, what) {
  if (!list.includes(v)) fail(`${what} ist ungültig`);
  return v;
}
function id(v, what) {
  return text(v, what, 120);
}
function icon(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !/^[a-z0-9-]{1,30}$/.test(v)) fail('Ungültiges Symbol');
  return v;
}
/** Werte, die an ein Gerät geschickt werden: flach, nur einfache Werte (Farbe als {hex}). */
function payload(v) {
  if (!isObject(v) || !Object.keys(v).length) fail('Mindestens ein Wert zum Setzen nötig');
  const out = {};
  for (const [key, value] of Object.entries(v)) {
    if (!/^[a-z0-9_]{1,40}$/i.test(key)) fail(`Ungültige Eigenschaft ${key}`);
    if (key === 'color') {
      if (!isObject(value) || !/^#[0-9a-f]{6}$/i.test(value.hex ?? '')) fail('Farbe muss #rrggbb sein');
      out.color = { hex: value.hex };
    } else if (SCALAR(value)) out[key] = value;
    else fail(`Wert für ${key} ist ungültig`);
  }
  return out;
}

function trigger(t) {
  if (!isObject(t)) fail('Auslöser ungültig');
  switch (t.type) {
    case 'time':
      return { type: 'time', at: time(t.at, 'Uhrzeit'), days: days(t.days) };
    case 'sun':
      return { type: 'sun', event: oneOf(t.event, ['sunrise', 'sunset'], 'Sonnenereignis'), offset: int(t.offset ?? 0, 'Versatz', -240, 240), days: days(t.days) };
    case 'device': {
      const out = { type: 'device', device: id(t.device, 'Gerät'), property: text(t.property, 'Eigenschaft', 40) };
      if (t.to !== undefined) {
        if (!SCALAR(t.to)) fail('Zielwert ungültig');
        out.to = t.to;
      }
      if (t.above !== undefined) out.above = num(t.above, 'Grenzwert');
      if (t.below !== undefined) out.below = num(t.below, 'Grenzwert');
      if (t.for !== undefined) out.for = int(t.for, 'Dauer', 0, 1440);
      return out;
    }
    case 'mode':
      return { type: 'mode', mode: mode(t.mode) };
    default:
      return fail('Unbekannter Auslöser');
  }
}

function condition(c) {
  if (!isObject(c)) fail('Bedingung ungültig');
  switch (c.type) {
    case 'time':
      return { type: 'time', after: time(c.after, 'Startzeit'), before: time(c.before, 'Endzeit') };
    case 'days':
      return { type: 'days', days: days(c.days) };
    case 'device': {
      if (!SCALAR(c.value)) fail('Vergleichswert ungültig');
      const op = oneOf(c.op ?? 'eq', ['eq', 'ne', 'gt', 'lt'], 'Vergleich');
      if ((op === 'gt' || op === 'lt') && typeof c.value !== 'number') fail('Größer/kleiner geht nur mit Zahlen');
      return { type: 'device', device: id(c.device, 'Gerät'), property: text(c.property, 'Eigenschaft', 40), op, value: c.value };
    }
    case 'mode':
      return { type: 'mode', mode: mode(c.mode) };
    case 'sun':
      return { type: 'sun', is: oneOf(c.is, ['dark', 'light'], 'Helligkeit') };
    default:
      return fail('Unbekannte Bedingung');
  }
}

export const GROUP_KINDS = ['light', 'switch', 'climate', 'cover'];

/** Ziel einer Aktion: ein Gerät (device) oder eine Gruppe (target: Art + optional Raum). */
function actionTarget(a, kinds = GROUP_KINDS) {
  if (a.target !== undefined && a.target !== null) {
    if (!isObject(a.target)) fail('Gruppe ungültig');
    const target = { kind: oneOf(a.target.kind, kinds, 'Geräteart') };
    if (a.target.room) target.room = id(a.target.room, 'Raum');
    return { target };
  }
  return { device: id(a.device, 'Gerät') };
}

function action(a) {
  if (!isObject(a)) fail('Aktion ungültig');
  switch (a.type) {
    case 'device':
      return { type: 'device', ...actionTarget(a), set: payload(a.set) };
    case 'scene':
      return { type: 'scene', scene: id(a.scene, 'Szene') };
    case 'fade': {
      const out = {
        type: 'fade',
        ...actionTarget(a, ['light']),
        minutes: int(a.minutes, 'Dauer', 1, 240),
        from: int(a.from ?? 1, 'Starthelligkeit', 1, 100),
        to: int(a.to, 'Zielhelligkeit', 0, 100),
        curve: oneOf(a.curve ?? 'soft', ['soft', 'linear'], 'Verlauf'),
      };
      if (a.fromTemp !== undefined || a.toTemp !== undefined) {
        out.fromTemp = int(a.fromTemp, 'Startfarbe', 100, 600);
        out.toTemp = int(a.toTemp, 'Zielfarbe', 100, 600);
      }
      return out;
    }
    case 'delay': {
      const minutes = int(a.minutes ?? 0, 'Minuten', 0, 1440);
      const seconds = int(a.seconds ?? 0, 'Sekunden', 0, 59);
      if (!minutes && !seconds) fail('Wartezeit darf nicht 0 sein');
      return { type: 'delay', minutes, seconds };
    }
    case 'mode':
      return { type: 'mode', mode: mode(a.mode) };
    default:
      return fail('Unbekannte Aktion');
  }
}

function list(v, what, fn, min, max) {
  if (!Array.isArray(v) || v.length < min) fail(min ? `Mindestens ein(e) ${what} nötig` : `${what} ungültig`);
  if (v.length > max) fail(`Höchstens ${max} ${what}`);
  return v.map(fn);
}

export function parseAutomation(input, existing) {
  if (!isObject(input)) fail('Ungültige Daten');
  return {
    id: existing?.id ?? randomUUID(),
    name: text(input.name, 'Name'),
    icon: icon(input.icon),
    enabled: input.enabled !== false,
    triggers: list(input.triggers, 'Auslöser', trigger, 1, 10),
    conditions: list(input.conditions ?? [], 'Bedingungen', condition, 0, 10),
    actions: list(input.actions, 'Aktion', action, 1, 30),
    createdAt: existing?.createdAt ?? Date.now(),
    updatedAt: Date.now(),
  };
}

export function parseScene(input, existing) {
  if (!isObject(input)) fail('Ungültige Daten');
  return {
    id: existing?.id ?? randomUUID(),
    name: text(input.name, 'Name', 40),
    icon: icon(input.icon),
    items: list(input.items, 'Gerät', (i) => {
      if (!isObject(i)) fail('Eintrag ungültig');
      return { device: id(i.device, 'Gerät'), set: payload(i.set) };
    }, 1, 50),
  };
}

export function parseRoom(input, existing) {
  if (!isObject(input)) fail('Ungültige Daten');
  return { id: existing?.id ?? randomUUID(), name: text(input.name, 'Name', 40), icon: icon(input.icon) };
}

export function parseDeviceMeta(input) {
  if (!isObject(input)) fail('Ungültige Daten');
  const out = {};
  if ('room' in input) out.room = input.room === null ? null : id(input.room, 'Raum');
  if ('favorite' in input) out.favorite = Boolean(input.favorite);
  if ('icon' in input) out.icon = icon(input.icon);
  if ('hidden' in input) out.hidden = Boolean(input.hidden);
  return out;
}

export function parseSettings(input) {
  if (!isObject(input)) fail('Ungültige Daten');
  const out = {};
  if ('homeName' in input) out.homeName = text(input.homeName, 'Name', 40);
  if ('lat' in input || 'lon' in input) {
    if (input.lat === null && input.lon === null) Object.assign(out, { lat: null, lon: null });
    else Object.assign(out, { lat: num(input.lat, 'Breitengrad', -90, 90), lon: num(input.lon, 'Längengrad', -180, 180) });
  }
  if ('locationName' in input) out.locationName = input.locationName === null ? null : text(input.locationName, 'Ortsname', 120);
  return out;
}

export { mode as parseMode, MODES };
