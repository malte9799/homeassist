// Automationen: Auslöser -> Bedingungen -> Aktionen.
import { sunTimes } from './sun.js';

const MINUTE = 60_000;
/** Ein Zeit-Auslöser feuert, solange "jetzt" weniger als das hinter dem Termin liegt. */
const GRACE = 2 * MINUTE;

export const isoDay = (date) => ((date.getDay() + 6) % 7) + 1;
const dayKey = (date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

function atTime(now, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(now);
  d.setHours(h, m, 0, 0);
  return d;
}

/** Zeitpunkt, an dem ein Zeit- oder Sonnen-Auslöser an diesem Tag fällig ist (oder null). */
export function scheduledAt(trigger, now, settings) {
  if (!trigger.days.includes(isoDay(now))) return null;
  if (trigger.type === 'time') return atTime(now, trigger.at);
  if (settings.lat == null || settings.lon == null) return null;
  const sun = sunTimes(now, settings.lat, settings.lon);
  if (!sun) return null;
  return new Date(sun[trigger.event].getTime() + trigger.offset * MINUTE);
}

export function isDark(now, settings) {
  if (settings.lat == null || settings.lon == null) {
    const h = now.getHours();
    return h < 7 || h >= 19;
  }
  const sun = sunTimes(now, settings.lat, settings.lon);
  if (!sun) return now.getMonth() >= 9 || now.getMonth() <= 2;
  return now < sun.sunrise || now >= sun.sunset;
}

const compare = (actual, op, value) => {
  switch (op) {
    case 'eq': return actual === value;
    case 'ne': return actual !== value;
    case 'gt': return typeof actual === 'number' && actual > value;
    case 'lt': return typeof actual === 'number' && actual < value;
    default: return false;
  }
};

export function checkCondition(c, { now, mode, settings, device }) {
  switch (c.type) {
    case 'time': {
      const minutes = now.getHours() * 60 + now.getMinutes();
      const toMin = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
      const a = toMin(c.after);
      const b = toMin(c.before);
      return a <= b ? minutes >= a && minutes < b : minutes >= a || minutes < b;
    }
    case 'days': return c.days.includes(isoDay(now));
    case 'mode': return mode === c.mode;
    case 'sun': return isDark(now, settings) === (c.is === 'dark');
    case 'device': return compare(device(c.device)?.state?.[c.property], c.op, c.value);
    default: return false;
  }
}

/** Passt eine Zustandsänderung zu einem Geräte-Auslöser? Grenzwerte zählen nur beim Überschreiten. */
export function deviceTriggerMatches(t, previous, next) {
  const before = previous?.[t.property];
  const after = next?.[t.property];
  if (after === undefined || after === before) return false;
  if (t.to !== undefined) return after === t.to;
  if (t.above !== undefined) return typeof after === 'number' && after > t.above && !(typeof before === 'number' && before > t.above);
  if (t.below !== undefined) return typeof after === 'number' && after < t.below && !(typeof before === 'number' && before < t.below);
  return true;
}
const stillMatches = (t, state) => {
  const v = state?.[t.property];
  if (t.to !== undefined) return v === t.to;
  if (t.above !== undefined) return typeof v === 'number' && v > t.above;
  if (t.below !== undefined) return typeof v === 'number' && v < t.below;
  return true;
};

/** Helligkeit in % zum Anteil f (0..1) eines Verlaufs. "soft" wirkt fürs Auge gleichmäßiger. */
export function fadeLevel(action, f) {
  const k = action.curve === 'soft' ? f * f : f;
  return action.from + (action.to - action.from) * k;
}

class Cancelled extends Error {}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Cancelled());
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Cancelled());
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * @param {{
 *   config: () => any, device: (id: string) => any, setDevice: (id: string, payload: object) => void,
 *   setMode: (mode: string) => void, log: (entry: object) => void, onRunsChanged?: () => void,
 *   now?: () => Date,
 * }} deps
 */
export function createEngine(deps) {
  const now = deps.now ?? (() => new Date());
  /** automationId -> { controller, startedAt, step, touched:Set } */
  const runs = new Map();
  /** schon gefeuerte Zeit-Auslöser: "autoId#index@Tag" */
  const fired = new Set();
  /** laufende "für X Minuten"-Wartezeiten von Geräte-Auslösern */
  const holds = new Map();
  const changed = () => deps.onRunsChanged?.();

  function conditionsPass(automation) {
    const { mode, settings } = deps.config();
    return automation.conditions.every((c) => checkCondition(c, { now: now(), mode, settings, device: deps.device }));
  }

  /** Startet eine Automation. Läuft sie schon, beginnt sie neu (z. B. erneute Bewegung). */
  function trigger(automation, reason, { force = false } = {}) {
    if (!force && (!automation.enabled || !conditionsPass(automation))) return false;
    stop(automation.id, true);
    const controller = new AbortController();
    const run = { controller, startedAt: Date.now(), step: 0, touched: new Set(), reason };
    runs.set(automation.id, run);
    deps.log({ type: 'automation', text: `„${automation.name}“ gestartet (${reason})`, automation: automation.id });
    changed();
    execute(automation, run)
      .then(() => deps.log({ type: 'automation', text: `„${automation.name}“ fertig`, automation: automation.id }))
      .catch((error) => {
        if (error instanceof Cancelled) return;
        deps.log({ type: 'error', text: `„${automation.name}“ abgebrochen: ${error.message}`, automation: automation.id });
      })
      .finally(() => {
        if (runs.get(automation.id) === run) {
          runs.delete(automation.id);
          changed();
        }
      });
    return true;
  }

  async function execute(automation, run) {
    const { signal } = run.controller;
    for (const [i, action] of automation.actions.entries()) {
      if (signal.aborted) throw new Cancelled();
      run.step = i;
      run.stepStartedAt = Date.now();
      // Dauer zeitbasierter Schritte, damit die Oberfläche einen Fortschritt zeigen kann.
      run.stepDuration = action.type === 'fade' ? action.minutes * MINUTE : action.type === 'delay' ? (action.minutes * 60 + action.seconds) * 1000 : 0;
      changed();
      await perform(action, run, signal);
    }
  }

  function send(id, payload, run) {
    run?.touched.add(id);
    deps.setDevice(id, payload);
  }

  /** Geräte-IDs einer Aktion: das eine Gerät oder alle passenden der Gruppe (erst jetzt ermittelt). */
  function targets(action) {
    if (!action.target) return [action.device];
    return deps.groupMembers?.(action.target) ?? [];
  }

  function brightnessMax(id) {
    return deps.device(id)?.features?.find((f) => f.property === 'brightness')?.max ?? 254;
  }

  async function perform(action, run, signal) {
    switch (action.type) {
      case 'device':
        for (const id of targets(action)) send(id, action.set, run);
        return;
      case 'scene': {
        const scene = deps.config().scenes.find((s) => s.id === action.scene);
        if (!scene) throw new Error('Szene existiert nicht mehr');
        for (const item of scene.items) send(item.device, item.set, run);
        return;
      }
      case 'mode':
        return deps.setMode(action.mode);
      case 'delay':
        return sleep((action.minutes * 60 + action.seconds) * 1000, signal);
      case 'fade': {
        const total = action.minutes * MINUTE;
        const step = Math.min(20_000, Math.max(2_000, total / 150));
        const ids = targets(action);
        if (!ids.length) return;
        const start = Date.now();
        let first = true;
        for (;;) {
          const f = Math.min(1, (Date.now() - start) / total);
          const pct = fadeLevel(action, f);
          if (f >= 1 && action.to === 0) {
            for (const id of ids) send(id, { state: 'OFF' }, run);
            return;
          }
          for (const id of ids) {
            const payload = { brightness: Math.max(1, Math.round((pct / 100) * brightnessMax(id))), transition: first ? 0 : step / 1000 };
            if (first) payload.state = 'ON';
            if (action.fromTemp !== undefined) payload.color_temp = Math.round(action.fromTemp + (action.toTemp - action.fromTemp) * f);
            send(id, payload, run);
          }
          first = false;
          if (f >= 1) return;
          await sleep(Math.min(step, total - (Date.now() - start) || step), signal);
        }
      }
      default:
        throw new Error(`Unbekannte Aktion ${action.type}`);
    }
  }

  function stop(automationId, silent = false) {
    const run = runs.get(automationId);
    if (!run) return false;
    run.controller.abort();
    runs.delete(automationId);
    if (!silent) {
      const a = deps.config().automations.find((x) => x.id === automationId);
      deps.log({ type: 'automation', text: `„${a?.name ?? 'Automation'}“ gestoppt`, automation: automationId });
    }
    changed();
    return true;
  }

  return {
    trigger,
    stop,
    runs: () => {
      const serverNow = Date.now();
      return Object.fromEntries([...runs].map(([id, r]) => [id, {
        startedAt: r.startedAt, step: r.step, reason: r.reason, stepStartedAt: r.stepStartedAt, stepDuration: r.stepDuration ?? 0, serverNow,
      }]));
    },

    /** Wer ein Gerät von Hand bedient, übernimmt: laufende Automationen daran hören auf. */
    manualControl(deviceId) {
      for (const [id, run] of runs) if (run.touched.has(deviceId)) stop(id);
    },

    tick() {
      const t = now();
      const { automations, settings } = deps.config();
      const today = dayKey(t);
      for (const a of automations) {
        a.triggers.forEach((trig, i) => {
          if (trig.type !== 'time' && trig.type !== 'sun') return;
          const at = scheduledAt(trig, t, settings);
          if (!at) return;
          const key = `${a.id}#${i}@${today}`;
          const diff = t.getTime() - at.getTime();
          if (diff < 0 || diff >= GRACE || fired.has(key)) return;
          fired.add(key);
          trigger(a, trig.type === 'time' ? `Uhrzeit ${trig.at}` : trig.event === 'sunrise' ? 'Sonnenaufgang' : 'Sonnenuntergang');
        });
      }
      for (const key of fired) if (!key.endsWith(`@${today}`)) fired.delete(key);
    },

    deviceChanged(device, previous) {
      for (const a of deps.config().automations) {
        a.triggers.forEach((trig, i) => {
          if (trig.type !== 'device' || trig.device !== device.id) return;
          const holdKey = `${a.id}#${i}`;
          if (holds.has(holdKey) && !stillMatches(trig, device.state)) {
            clearTimeout(holds.get(holdKey));
            holds.delete(holdKey);
          }
          if (!deviceTriggerMatches(trig, previous, device.state)) return;
          const reason = `${device.name}`;
          if (!trig.for) return void trigger(a, reason);
          if (holds.has(holdKey)) return;
          holds.set(holdKey, setTimeout(() => {
            holds.delete(holdKey);
            const current = deps.config().automations.find((x) => x.id === a.id);
            if (current && stillMatches(trig, deps.device(device.id)?.state)) trigger(current, `${reason} seit ${trig.for} min`);
          }, trig.for * MINUTE));
        });
      }
    },

    modeChanged(mode) {
      for (const a of deps.config().automations) {
        if (a.triggers.some((t) => t.type === 'mode' && t.mode === mode)) trigger(a, 'Modus');
      }
    },

    /** Nach Ändern/Löschen: alte Läufe und Wartezeiten vergessen. */
    forget(automationId) {
      stop(automationId, true);
      for (const [key, timer] of holds) {
        if (key.startsWith(`${automationId}#`)) {
          clearTimeout(timer);
          holds.delete(key);
        }
      }
      // "fired" bleibt: sonst würde ein gerade bearbeiteter Wecker sofort noch einmal starten.
    },

    /** Für Tests: Zeit-Auslöser des heutigen Tages als bereits gefeuert markieren usw. */
    _fired: fired,
  };
}
