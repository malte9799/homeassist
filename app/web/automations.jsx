// Automationen: Übersicht, Vorlagen und Editor (Wenn -> Nur wenn -> Dann).
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { deviceIcon } from './devices.jsx';
import { Icon } from './icons.jsx';
import {
  DAY_SHORT, describeAction, describeCondition, describeTrigger, enumLabel, feature, featureLabel, formatValue, GROUP_LABEL, groupDevices, KIND, MODE, miredToKelvin, sampleDevice, toggleFeature,
} from './labels.js';
import { act, api, toast, useStore } from './store.js';
import { DaysPicker, Empty, Field, List, navigate, Page, Row, Section, Segmented, Sheet, Slider, Stepper, Toggle, useConfirm } from './ui.jsx';

// --- Nächster Start (nur Uhrzeit-Auslöser, Sonne nur als Text) ---

function nextRun(a) {
  if (!a.enabled) return null;
  const now = new Date();
  let best = null;
  for (const t of a.triggers) {
    if (t.type !== 'time') continue;
    const [h, m] = t.at.split(':').map(Number);
    for (let i = 0; i < 8; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() + i);
      d.setHours(h, m, 0, 0);
      const iso = ((d.getDay() + 6) % 7) + 1;
      if (d > now && t.days.includes(iso)) {
        if (!best || d < best) best = d;
        break;
      }
    }
  }
  return best;
}
function nextText(d) {
  if (!d) return null;
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return `heute ${time}`;
  if (d.toDateString() === tomorrow.toDateString()) return `morgen ${time}`;
  return `${DAY_SHORT[(d.getDay() + 6) % 7]} ${time}`;
}

// --- Fortschritt laufender Automationen ---

const stepMs = (a) => (a.type === 'fade' ? a.minutes * 60_000 : a.type === 'delay' ? (a.minutes * 60 + a.seconds) * 1000 : 0);

/** Re-rendert regelmäßig, solange etwas läuft. */
function useTicker(active, ms = 500) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(t);
  }, [active]);
}

function stepProgress(run) {
  if (!run?.stepDuration) return null;
  const elapsed = Math.max(0, Date.now() - run.stepStartedLocal);
  return { frac: Math.min(1, elapsed / run.stepDuration), left: Math.max(0, run.stepDuration - elapsed) };
}

/** Gesamtfortschritt über alle zeitbasierten Schritte. */
function totalProgress(automation, run) {
  const durations = automation.actions.map(stepMs);
  const total = durations.reduce((a, b) => a + b, 0);
  if (!total) return null;
  const before = durations.slice(0, run.step).reduce((a, b) => a + b, 0);
  const current = stepProgress(run);
  const done = before + (current ? current.frac * run.stepDuration : 0);
  return { frac: Math.min(1, done / total), left: Math.max(0, total - done) };
}

export function formatLeft(ms) {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

function ProgressBar({ frac, label }) {
  return (
    <div class="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(frac * 100)}>
      <div class="progress-track"><div class="progress-fill" style={{ width: `${frac * 100}%` }} /></div>
      {label && <span class="progress-label">{label}</span>}
    </div>
  );
}

const TRIGGER_ICON = { time: 'clock', sun: 'sun', device: 'devices', mode: 'home' };
const CONDITION_ICON = { time: 'clock', days: 'list', mode: 'home', sun: 'moon', device: 'devices' };
const ACTION_ICON = { device: 'power', fade: 'fade', scene: 'scene', delay: 'wait', mode: 'home' };

export function AutomationsPage() {
  const automations = useStore((s) => s.config.automations);
  const devices = useStore((s) => s.devices);
  const runs = useStore((s) => s.runs);
  const [templates, setTemplates] = useState(false);
  useTicker(Object.keys(runs).length > 0);

  return (
    <Page title="Automationen" actions={<button class="icon-btn filled" onClick={() => setTemplates(true)} aria-label="Automation anlegen"><Icon name="plus" /></button>}>
      {!automations.length && (
        <Empty icon="auto" title="Noch keine Automationen" text="Zum Beispiel ein Lichtwecker, Licht bei Sonnenuntergang oder Licht bei Bewegung.">
          <button class="btn primary" onClick={() => setTemplates(true)}>Erste Automation</button>
        </Empty>
      )}
      <div class="auto-list">
        {automations.map((a) => {
          const run = runs[a.id];
          const next = nextText(nextRun(a));
          return (
            <div class={`auto-card${a.enabled ? '' : ' disabled'}${run ? ' running' : ''}`} onClick={() => navigate(`/automationen/${a.id}`)}>
              <span class="auto-icon"><Icon name={a.icon ?? TRIGGER_ICON[a.triggers[0]?.type] ?? 'auto'} /></span>
              <div class="auto-main">
                <strong>{a.name}</strong>
                <span class="muted small">{describeTrigger(a.triggers[0], devices)}{a.triggers.length > 1 ? ` (+${a.triggers.length - 1})` : ''}</span>
                {run ? (() => {
                  const total = totalProgress(a, run);
                  return <>
                    <span class="small running-text"><span class="spinner" /> läuft · Schritt {run.step + 1}/{a.actions.length}</span>
                    {total && <ProgressBar frac={total.frac} label={`noch ${formatLeft(total.left)}`} />}
                  </>;
                })() : next && <span class="small accent">Nächster Start {next}</span>}
              </div>
              <div onClick={(e) => e.stopPropagation()} class="auto-side">
                {run ? (
                  <button class="icon-btn small" onClick={() => act('POST', `/automations/${a.id}/stop`)} aria-label="Stoppen"><Icon name="stop" size={16} /></button>
                ) : (
                  <Toggle checked={a.enabled} onChange={(enabled) => act('PATCH', `/automations/${a.id}`, { enabled })} label="Aktiv" />
                )}
              </div>
            </div>
          );
        })}
      </div>
      {templates && <TemplateSheet onClose={() => setTemplates(false)} />}
    </Page>
  );
}

// --- Vorlagen ---

const lights = (devices) => devices.filter((d) => d.kind === 'light');

export const TEMPLATES = [
  {
    key: 'wecker', icon: 'sun', title: 'Lichtwecker', text: 'Licht wird langsam heller, später automatisch aus.',
    make: (devices) => {
      const lamp = lights(devices)[0];
      const ct = lamp && feature(lamp, 'color_temp');
      return {
        name: 'Lichtwecker', icon: 'sun',
        triggers: [{ type: 'time', at: '06:00', days: [1, 2, 3, 4, 5] }, { type: 'time', at: '09:30', days: [6, 7] }],
        conditions: [{ type: 'mode', mode: 'home' }],
        actions: lamp ? [
          { type: 'fade', device: lamp.id, minutes: 30, from: 1, to: 100, curve: 'soft', ...(ct ? { fromTemp: ct.max, toTemp: Math.round((ct.min + ct.max) / 2) } : {}) },
          { type: 'delay', minutes: 60, seconds: 0 },
          { type: 'device', device: lamp.id, set: { state: 'OFF' } },
        ] : [],
      };
    },
  },
  {
    key: 'abend', icon: 'moon', title: 'Licht bei Sonnenuntergang', text: 'Schaltet Lampen ein, wenn es dunkel wird.',
    make: (devices) => ({
      name: 'Abendlicht', icon: 'moon',
      triggers: [{ type: 'sun', event: 'sunset', offset: -15, days: [1, 2, 3, 4, 5, 6, 7] }],
      conditions: [{ type: 'mode', mode: 'home' }],
      actions: lights(devices).slice(0, 1).map((d) => ({ type: 'device', device: d.id, set: { state: 'ON', brightness: 150 } })),
    }),
  },
  {
    key: 'bewegung', icon: 'motion', title: 'Licht bei Bewegung', text: 'Nachts kurz Licht an, wenn sich etwas bewegt.',
    make: (devices) => {
      const sensor = devices.find((d) => d.kind === 'motion');
      const lamp = lights(devices)[0];
      return {
        name: 'Nachtlicht bei Bewegung', icon: 'motion',
        triggers: sensor ? [{ type: 'device', device: sensor.id, property: feature(sensor, 'occupancy') ? 'occupancy' : 'presence', to: true }] : [],
        conditions: [{ type: 'sun', is: 'dark' }],
        actions: lamp ? [
          { type: 'device', device: lamp.id, set: { state: 'ON', brightness: 40 } },
          { type: 'delay', minutes: 3, seconds: 0 },
          { type: 'device', device: lamp.id, set: { state: 'OFF' } },
        ] : [],
      };
    },
  },
  {
    key: 'weg', icon: 'away', title: 'Alles aus beim Gehen', text: 'Wenn du auf „Abwesend“ stellst, gehen alle Lampen aus.',
    make: (devices) => ({
      name: 'Alles aus beim Gehen', icon: 'away',
      triggers: [{ type: 'mode', mode: 'away' }],
      conditions: [],
      // Gruppe statt einzelner Lampen: später gekoppelte Lampen sind automatisch dabei.
      actions: [{ type: 'device', target: { kind: 'light' }, set: { state: 'OFF' } }],
    }),
  },
  {
    key: 'leer', icon: 'plus', title: 'Eigene Automation', text: 'Von Grund auf selbst zusammenstellen.',
    make: () => ({ name: '', triggers: [], conditions: [], actions: [] }),
  },
];

/** Vorlage merken, bis der Editor sie abholt. */
let pendingDraft = null;

function TemplateSheet({ onClose }) {
  const devices = useStore((s) => s.devices);
  return (
    <Sheet open title="Neue Automation" onClose={onClose}>
      <List>
        {TEMPLATES.map((t) => (
          <Row icon={t.icon} iconColor="var(--accent)" title={t.title} subtitle={t.text} onClick={() => {
            pendingDraft = t.make(devices);
            onClose();
            navigate('/automationen/neu');
          }} />
        ))}
      </List>
    </Sheet>
  );
}

// --- Editor ---

/**
 * Speichert jede Änderung im Editor selbst (kein „Sichern“-Knopf).
 * Bestehende Automationen: kurz nach der letzten Änderung (Tippen im Namen wird gebündelt).
 * Neue: werden angelegt, sobald es mindestens einen Auslöser und eine Aktion gibt.
 * @returns {'new'|'incomplete'|'pending'|'saving'|'saved'|'error'}
 */
function useAutoSave(id, existing, draft, automations) {
  const [state, setState] = useState(existing ? 'saved' : 'new');
  const lastSaved = useRef(existing ? JSON.stringify(existing) : null);
  const latest = useRef(draft);
  latest.current = draft;
  const createdId = useRef(null);
  const timer = useRef(null);
  const chain = useRef(Promise.resolve());

  function persist() {
    clearTimeout(timer.current);
    timer.current = null;
    const d = latest.current;
    if (!d.triggers.length || !d.actions.length) return setState('incomplete');
    const text = JSON.stringify(d);
    if (text === lastSaved.current) return setState('saved');
    setState('saving');
    // Nacheinander senden, damit eine ältere Fassung nie eine neuere überschreibt.
    chain.current = chain.current.then(async () => {
      const body = { ...d, name: d.name.trim() || 'Automation' };
      try {
        const target = existing?.id ?? createdId.current;
        if (target) await api('PUT', `/automations/${target}`, body);
        else createdId.current = (await api('POST', '/automations', body)).id;
        lastSaved.current = text;
        setState(JSON.stringify(latest.current) === text ? 'saved' : 'pending');
      } catch (error) {
        setState('error');
        toast(error.message, 'error');
      }
    });
  }

  useEffect(() => {
    if (JSON.stringify(draft) === lastSaved.current) return;
    setState('pending');
    clearTimeout(timer.current);
    timer.current = setTimeout(persist, 600);
  }, [draft]);
  // Beim Verlassen nichts verlieren.
  useEffect(() => () => timer.current && persist(), []);
  // Neu angelegt: auf die richtige Adresse wechseln, sobald der Server die Automation kennt.
  useEffect(() => {
    if (id === 'neu' && createdId.current && automations.some((a) => a.id === createdId.current)) {
      navigate(`/automationen/${createdId.current}`, { replace: true });
    }
  }, [automations, state]);
  return state;
}

const SAVE_TEXT = {
  incomplete: 'Auslöser und Aktion fehlen',
  pending: 'Speichert …',
  saving: 'Speichert …',
  saved: 'Gespeichert',
  error: 'Nicht gespeichert',
};
function SaveState({ state }) {
  if (!SAVE_TEXT[state]) return null;
  return (
    <span class={`save-state ${state}`} role="status">
      {state === 'saved' && <Icon name="check" size={15} />}
      {SAVE_TEXT[state]}
    </span>
  );
}

export function AutomationEditor({ id }) {
  const automations = useStore((s) => s.config.automations);
  const devices = useStore((s) => s.devices);
  const scenes = useStore((s) => s.config.scenes);
  const rooms = useStore((s) => s.config.rooms);
  const run = useStore((s) => s.runs[id]);
  const existing = automations.find((a) => a.id === id);
  const [draft, setDraft] = useState(() => {
    if (existing) return structuredClone(existing);
    const d = pendingDraft ?? TEMPLATES.at(-1).make(devices);
    pendingDraft = null;
    return d;
  });
  /** { list: 'triggers'|'conditions'|'actions', index: number | null (neu), item? } */
  const [editing, setEditing] = useState(null);
  const [picking, setPicking] = useState(null);
  const [confirm, dialog] = useConfirm();
  const save = useAutoSave(id, existing, draft, automations);
  useTicker(Boolean(run));
  // Fortschritt nur zeigen, solange die gespeicherte Version läuft (nicht bei ungesicherten Änderungen).
  const liveRun = run && existing && JSON.stringify(existing.actions) === JSON.stringify(draft.actions) ? run : null;

  if (id !== 'neu' && !existing) return <Page title="Nicht gefunden" back="/automationen" />;

  const set = (patch) => setDraft({ ...draft, ...patch });
  const updateList = (list, fn) => set({ [list]: fn([...draft[list]]) });
  const saveItem = (list, index, item) => {
    updateList(list, (arr) => (index === null ? [...arr, item] : arr.map((x, i) => (i === index ? item : x))));
    setEditing(null);
  };
  const removeItem = (list, index) => {
    updateList(list, (arr) => arr.filter((_, i) => i !== index));
    setEditing(null);
  };
  const move = (index, d) => updateList('actions', (arr) => {
    [arr[index], arr[index + d]] = [arr[index + d], arr[index]];
    return arr;
  });

  async function remove() {
    if (!(await confirm(`„${existing.name}“ löschen?`))) return;
    await act('DELETE', `/automations/${id}`);
    navigate('/automationen', { replace: true });
  }

  const block = (list, title, hint, describe, icons) => (
    <Section title={title}>
      {hint && <p class="muted small">{hint}</p>}
      <div class="steps">
        {draft[list].map((item, i) => {
          const state = list === 'actions' && liveRun ? (i < liveRun.step ? 'done' : i === liveRun.step ? 'active' : 'waiting') : '';
          const progress = state === 'active' ? stepProgress(liveRun) : null;
          return (
          <div class={`step ${state}`} onClick={() => setEditing({ list, index: i, item })}>
            <span class="step-icon"><Icon name={state === 'done' ? 'check' : icons[item.type] ?? 'auto'} size={18} /></span>
            <span class="step-body">
              <span class="step-text">{describe(item)}</span>
              {progress && <ProgressBar frac={progress.frac} label={`${Math.round(progress.frac * 100)} % · noch ${formatLeft(progress.left)}`} />}
            </span>
            {list === 'actions' && draft.actions.length > 1 && (
              <span class="reorder" onClick={(e) => e.stopPropagation()}>
                <button class="icon-btn small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Nach oben"><Icon name="up" size={15} /></button>
                <button class="icon-btn small" disabled={i === draft.actions.length - 1} onClick={() => move(i, 1)} aria-label="Nach unten"><Icon name="down" size={15} /></button>
              </span>
            )}
          </div>
          );
        })}
        <button class="step add" onClick={() => setPicking(list)}>
          <span class="step-icon"><Icon name="plus" size={18} /></span>
          <span class="step-text">Hinzufügen</span>
        </button>
      </div>
    </Section>
  );

  return (
    <Page
      title={existing ? 'Bearbeiten' : 'Neue Automation'}
      back="/automationen"
      actions={<SaveState state={save} />}
    >
      <input class="input title-input" value={draft.name} maxLength={80} placeholder="Name, z. B. Wecker" onInput={(e) => set({ name: e.currentTarget.value })} />
      {existing && (
        <List>
          <Row title="Aktiv"><Toggle checked={draft.enabled} onChange={(enabled) => set({ enabled })} label="Aktiv" /></Row>
        </List>
      )}

      <div class="flow">
        {block('triggers', 'Wenn', 'Einer dieser Auslöser startet die Automation.', (t) => describeTrigger(t, devices), TRIGGER_ICON)}
        {block('conditions', 'Nur wenn', draft.conditions.length ? 'Alle Bedingungen müssen erfüllt sein.' : 'Optional, z. B. nur wenn du zuhause bist.', (c) => describeCondition(c, devices), CONDITION_ICON)}
        {block('actions', 'Dann', 'Diese Schritte laufen nacheinander ab.', (a) => describeAction(a, devices, scenes, rooms), ACTION_ICON)}
      </div>

      {existing && (
        <Section>
          <List>
            {run
              ? <Row icon="stop" title="Laufenden Ablauf stoppen" onClick={() => act('POST', `/automations/${id}/stop`)} chevron={false} />
              : <Row icon="play" title="Jetzt testen" subtitle="Führt die Aktionen sofort aus, ohne Bedingungen" onClick={() => act('POST', `/automations/${id}/run`).then(() => toast('Gestartet'))} chevron={false} />}
            <Row icon="trash" title="Automation löschen" danger onClick={remove} chevron={false} />
          </List>
        </Section>
      )}

      {picking && <TypePicker list={picking} onClose={() => setPicking(null)} onPick={(item) => {
        setPicking(null);
        setEditing({ list: picking, index: null, item });
      }} />}
      {editing && (
        <StepSheet
          {...editing}
          onClose={() => setEditing(null)}
          onSave={(item) => saveItem(editing.list, editing.index, item)}
          onRemove={editing.index !== null ? () => removeItem(editing.list, editing.index) : null}
        />
      )}
      {dialog}
    </Page>
  );
}

// --- Bausteine wählen ---

const TYPES = {
  triggers: [
    ['time', 'clock', 'Uhrzeit', 'Zu einer festen Zeit, an bestimmten Tagen', () => ({ type: 'time', at: '07:00', days: [1, 2, 3, 4, 5, 6, 7] })],
    ['sun', 'sun', 'Sonne', 'Bei Sonnenauf- oder -untergang', () => ({ type: 'sun', event: 'sunset', offset: 0, days: [1, 2, 3, 4, 5, 6, 7] })],
    ['device', 'devices', 'Gerät', 'Wenn sich ein Gerät oder Sensor ändert', () => ({ type: 'device', device: '', property: '' })],
    ['mode', 'home', 'Modus', 'Wenn du Zuhause/Nacht/Abwesend wählst', () => ({ type: 'mode', mode: 'away' })],
  ],
  conditions: [
    ['time', 'clock', 'Zeitfenster', 'Nur zwischen zwei Uhrzeiten', () => ({ type: 'time', after: '22:00', before: '06:00' })],
    ['days', 'list', 'Wochentage', 'Nur an bestimmten Tagen', () => ({ type: 'days', days: [1, 2, 3, 4, 5] })],
    ['mode', 'home', 'Modus', 'Nur wenn ein Modus aktiv ist', () => ({ type: 'mode', mode: 'home' })],
    ['sun', 'moon', 'Hell oder dunkel', 'Nach Sonnenuntergang / vor Sonnenaufgang', () => ({ type: 'sun', is: 'dark' })],
    ['device', 'devices', 'Gerätezustand', 'Nur wenn ein Gerät einen Wert hat', () => ({ type: 'device', device: '', property: '', op: 'eq', value: '' })],
  ],
  actions: [
    ['device', 'power', 'Gerät steuern', 'Ein-/ausschalten, Helligkeit, Temperatur …', () => ({ type: 'device', device: '', set: {} })],
    ['fade', 'fade', 'Langsam dimmen', 'Über Minuten heller oder dunkler (Wecker)', () => ({ type: 'fade', device: '', minutes: 30, from: 1, to: 100, curve: 'soft' })],
    ['scene', 'scene', 'Szene', 'Eine gespeicherte Szene aktivieren', () => ({ type: 'scene', scene: '' })],
    ['delay', 'wait', 'Warten', 'Pause bis zum nächsten Schritt', () => ({ type: 'delay', minutes: 5, seconds: 0 })],
    ['mode', 'home', 'Modus setzen', 'Zuhause, Nacht oder Abwesend', () => ({ type: 'mode', mode: 'night' })],
  ],
};
const LIST_TITLE = { triggers: 'Auslöser', conditions: 'Bedingung', actions: 'Aktion' };

function TypePicker({ list, onClose, onPick }) {
  return (
    <Sheet open title={`${LIST_TITLE[list]} hinzufügen`} onClose={onClose}>
      <List>
        {TYPES[list].map(([, icon, title, text, make]) => <Row icon={icon} title={title} subtitle={text} onClick={() => onPick(make())} />)}
      </List>
    </Sheet>
  );
}

// --- Einzelnen Schritt bearbeiten ---

function StepSheet({ list, item: initial, onClose, onSave, onRemove }) {
  const [item, setItem] = useState(initial);
  const devices = useStore((s) => s.devices);
  const scenes = useStore((s) => s.config.scenes);
  const set = (patch) => setItem({ ...item, ...patch });
  const error = validate(list, item);
  const title = TYPES[list].find(([t]) => t === item.type)?.[2] ?? LIST_TITLE[list];
  const Editor = { triggers: TriggerForm, conditions: ConditionForm, actions: ActionForm }[list];

  return (
    <Sheet open title={title} onClose={onClose} tall actions={<>
      {onRemove && <button class="btn danger" onClick={onRemove}>Entfernen</button>}
      <button class="btn primary" disabled={Boolean(error)} onClick={() => onSave(clean(item))}>Übernehmen</button>
    </>}>
      <Editor item={item} set={set} setItem={setItem} devices={devices} scenes={scenes} />
      {error && <p class="muted small">{error}</p>}
    </Sheet>
  );
}

function clean(item) {
  const out = { ...item };
  for (const k of Object.keys(out)) if (out[k] === undefined || out[k] === '') delete out[k];
  return out;
}

function validate(list, i) {
  if ((i.type === 'device' || i.type === 'fade') && !i.device && !i.target) return 'Bitte ein Gerät oder eine Gruppe wählen.';
  if (i.type === 'device' && list !== 'actions' && !i.property) return 'Bitte eine Eigenschaft wählen.';
  if (i.type === 'device' && list === 'actions' && !Object.keys(i.set).length) return 'Bitte festlegen, was passieren soll.';
  if (i.type === 'device' && list === 'conditions' && (i.value === '' || i.value === undefined)) return 'Bitte einen Wert wählen.';
  if (i.type === 'scene' && !i.scene) return 'Bitte eine Szene wählen.';
  if (i.type === 'delay' && !i.minutes && !i.seconds) return 'Wartezeit darf nicht 0 sein.';
  return null;
}

/** Einzelnes Gerät oder Gruppe („Alle Lampen“, optional nur in einem Raum). */
function TargetPicker({ item, devices, filter, kinds = Object.keys(GROUP_LABEL), onChange }) {
  const rooms = useStore((s) => s.config.rooms);
  const mode = item.target ? 'group' : 'device';
  const available = kinds.filter((k) => devices.some((d) => d.kind === k));
  const members = item.target ? groupDevices(devices, item.target) : [];
  const setGroup = (patch) => {
    const target = { ...item.target, ...patch };
    if (!target.room) delete target.room;
    onChange({ target });
  };
  return <>
    <Segmented
      value={mode}
      onChange={(m) => onChange(m === 'group' ? { target: { kind: available[0] ?? kinds[0] } } : { device: '' })}
      options={[{ value: 'device', label: 'Ein Gerät', icon: 'bulb' }, { value: 'group', label: 'Gruppe', icon: 'devices' }]}
    />
    {mode === 'device' && <DevicePicker devices={devices} filter={filter} value={item.device ?? ''} onChange={(id) => onChange({ device: id })} />}
    {mode === 'group' && <>
      <Field label="Alle …">
        <select class="select block" value={item.target.kind} onChange={(e) => setGroup({ kind: e.currentTarget.value })}>
          {kinds.map((k) => <option value={k}>{GROUP_LABEL[k].replace('Alle ', '')}</option>)}
        </select>
      </Field>
      <Field label="Wo" hint={`Gerade ${members.length} ${members.length === 1 ? 'Gerät' : 'Geräte'}${members.length ? `: ${members.map((d) => d.name).join(', ')}` : ''}. Neue Geräte sind automatisch dabei.`}>
        <select class="select block" value={item.target.room ?? ''} onChange={(e) => setGroup({ room: e.currentTarget.value || undefined })}>
          <option value="">Im ganzen Zuhause</option>
          {rooms.map((r) => <option value={r.id}>Nur {r.name}</option>)}
        </select>
      </Field>
    </>}
  </>;
}

function DevicePicker({ value, onChange, devices, filter = () => true }) {
  const list = devices.filter(filter);
  if (!list.length) return <p class="muted small">Kein passendes Gerät vorhanden.</p>;
  return (
    <Field label="Gerät">
      <select class="select block" value={value} onChange={(e) => onChange(e.currentTarget.value)}>
        <option value="" disabled>Gerät wählen …</option>
        {list.map((d) => <option value={d.id}>{d.name} ({KIND[d.kind]?.label})</option>)}
      </select>
    </Field>
  );
}

const ModePicker = ({ value, onChange }) => (
  <Segmented value={value} onChange={onChange} options={Object.entries(MODE).map(([v, m]) => ({ value: v, label: m.label, icon: m.icon }))} />
);

/** Wahl eines konkreten Werts für eine Eigenschaft (An/Aus, Offen/Geschlossen, Auswahl, Zahl). */
function ValuePicker({ f, value, onChange }) {
  if (!f) return null;
  if (f.type === 'binary') {
    const on = f.on ?? true;
    const off = f.off ?? false;
    return <Segmented value={value} onChange={onChange} options={[{ value: on, label: formatValue(f, on) }, { value: off, label: formatValue(f, off) }]} />;
  }
  if (f.type === 'enum') {
    return (
      <select class="select block" value={value ?? ''} onChange={(e) => onChange(e.currentTarget.value)}>
        <option value="" disabled>Wert wählen …</option>
        {f.values.map((v) => <option value={v}>{enumLabel(v)}</option>)}
      </select>
    );
  }
  return <input class="input" type="number" inputMode="decimal" step="any" value={value ?? ''} onInput={(e) => onChange(e.currentTarget.value === '' ? '' : Number(e.currentTarget.value))} />;
}

const triggerable = (d) => d.features.some((f) => f.readable && !f.category);
const propsOf = (device, onlyWritable = false) => (device?.features ?? []).filter((f) => (onlyWritable ? f.writable : f.readable) && f.category !== 'config' && f.type !== 'color' && f.property !== 'linkquality');

function TriggerForm({ item, set, setItem, devices }) {
  switch (item.type) {
    case 'time':
      return <>
        <Field label="Uhrzeit"><input class="input time" type="time" value={item.at} onInput={(e) => e.currentTarget.value && set({ at: e.currentTarget.value })} /></Field>
        <Field label="Tage"><DaysPicker value={item.days} onChange={(days) => set({ days })} /></Field>
      </>;
    case 'sun':
      return <>
        <Segmented value={item.event} onChange={(event) => set({ event })} options={[{ value: 'sunrise', label: 'Sonnenaufgang', icon: 'sun' }, { value: 'sunset', label: 'Sonnenuntergang', icon: 'moon' }]} />
        <Field label="Versatz" hint="Negativ = vorher, positiv = danach">
          <Stepper value={item.offset} min={-240} max={240} step={5} onChange={(offset) => set({ offset })} format={(v) => (v ? `${v > 0 ? '+' : '−'}${Math.abs(v)} min` : 'genau dann')} />
        </Field>
        <Field label="Tage"><DaysPicker value={item.days} onChange={(days) => set({ days })} /></Field>
        <SunHint />
      </>;
    case 'device': {
      const device = devices.find((d) => d.id === item.device);
      const props = propsOf(device);
      const f = feature(device, item.property);
      const numeric = f?.type === 'numeric';
      const how = item.above !== undefined ? 'above' : item.below !== undefined ? 'below' : item.to !== undefined ? 'to' : 'any';
      return <>
        <DevicePicker devices={devices} filter={triggerable} value={item.device} onChange={(id) => setItem({ type: 'device', device: id, property: '' })} />
        {device && (
          <Field label="Eigenschaft">
            <select class="select block" value={item.property} onChange={(e) => setItem({ type: 'device', device: item.device, property: e.currentTarget.value })}>
              <option value="" disabled>Wählen …</option>
              {props.map((p) => <option value={p.property}>{featureLabel(p)}</option>)}
            </select>
          </Field>
        )}
        {f && numeric && (
          <>
            <Segmented value={how} onChange={(v) => setItem({ type: 'device', device: item.device, property: item.property, for: item.for, ...(v === 'above' ? { above: 0 } : v === 'below' ? { below: 0 } : {}) })}
              options={[{ value: 'any', label: 'Jede Änderung' }, { value: 'above', label: 'Steigt über' }, { value: 'below', label: 'Fällt unter' }]} />
            {how !== 'any' && <Field label={`Grenzwert${f.unit ? ` (${f.unit})` : ''}`}><ValuePicker f={f} value={item[how]} onChange={(v) => set({ [how]: v === '' ? 0 : v })} /></Field>}
          </>
        )}
        {f && !numeric && <Field label="Wird zu"><ValuePicker f={f} value={item.to} onChange={(to) => set({ to })} /></Field>}
        {f && (
          <Field label="Mindestens so lange" hint="z. B. Fenster 10 Minuten offen. 0 = sofort.">
            <Stepper value={item.for ?? 0} min={0} max={240} step={1} onChange={(v) => set({ for: v || undefined })} format={(v) => (v ? `${v} min` : 'sofort')} />
          </Field>
        )}
      </>;
    }
    case 'mode':
      return <Field label="Wenn der Modus wechselt zu"><ModePicker value={item.mode} onChange={(mode) => set({ mode })} /></Field>;
    default:
      return null;
  }
}

function SunHint() {
  const settings = useStore((s) => s.config.settings);
  if (settings.lat != null) return null;
  return <div class="banner warn" onClick={() => navigate('/mehr/einstellungen')}>Für Sonnenzeiten fehlt noch dein Standort. Hier tippen, um ihn einzutragen.</div>;
}

function ConditionForm({ item, set, setItem, devices }) {
  switch (item.type) {
    case 'time':
      return <div class="field-row">
        <Field label="Von"><input class="input time" type="time" value={item.after} onInput={(e) => e.currentTarget.value && set({ after: e.currentTarget.value })} /></Field>
        <Field label="Bis"><input class="input time" type="time" value={item.before} onInput={(e) => e.currentTarget.value && set({ before: e.currentTarget.value })} /></Field>
      </div>;
    case 'days':
      return <Field label="An diesen Tagen"><DaysPicker value={item.days} onChange={(days) => set({ days })} /></Field>;
    case 'mode':
      return <Field label="Modus ist"><ModePicker value={item.mode} onChange={(mode) => set({ mode })} /></Field>;
    case 'sun':
      return <><Segmented value={item.is} onChange={(is) => set({ is })} options={[{ value: 'dark', label: 'Dunkel', icon: 'moon' }, { value: 'light', label: 'Hell', icon: 'sun' }]} /><SunHint /></>;
    case 'device': {
      const device = devices.find((d) => d.id === item.device);
      const f = feature(device, item.property);
      const numeric = f?.type === 'numeric';
      return <>
        <DevicePicker devices={devices} filter={triggerable} value={item.device} onChange={(id) => setItem({ type: 'device', device: id, property: '', op: 'eq', value: '' })} />
        {device && (
          <Field label="Eigenschaft">
            <select class="select block" value={item.property} onChange={(e) => setItem({ ...item, property: e.currentTarget.value, op: 'eq', value: '' })}>
              <option value="" disabled>Wählen …</option>
              {propsOf(device).map((p) => <option value={p.property}>{featureLabel(p)}</option>)}
            </select>
          </Field>
        )}
        {f && numeric && <Segmented value={item.op} onChange={(op) => set({ op })} options={[{ value: 'gt', label: 'über' }, { value: 'lt', label: 'unter' }, { value: 'eq', label: 'gleich' }]} />}
        {f && !numeric && <Segmented value={item.op} onChange={(op) => set({ op })} options={[{ value: 'eq', label: 'ist' }, { value: 'ne', label: 'ist nicht' }]} />}
        {f && <Field label="Wert"><ValuePicker f={f} value={item.value} onChange={(value) => set({ value })} /></Field>}
      </>;
    }
    default:
      return null;
  }
}

function ActionForm({ item, set, setItem, devices, scenes }) {
  switch (item.type) {
    case 'device': {
      const device = sampleDevice(item, devices);
      return <>
        <TargetPicker
          item={item}
          devices={devices}
          filter={(d) => d.features.some((f) => f.writable)}
          onChange={(t) => setItem({ type: 'device', ...t, set: {} })}
        />
        {device && <SetEditor device={device} group={Boolean(item.target)} value={item.set} onChange={(s) => set({ set: s })} />}
      </>;
    }
    case 'fade': {
      const device = sampleDevice(item, devices);
      // Bei Gruppen die Lampe mit Farbtemperatur als Vorlage nehmen
      const ct = item.target ? groupDevices(devices, item.target).map((d) => feature(d, 'color_temp')).find((f) => f?.writable) : feature(device, 'color_temp');
      const withTemp = item.fromTemp !== undefined;
      return <>
        <TargetPicker
          item={item}
          devices={devices}
          kinds={['light']}
          filter={(d) => feature(d, 'brightness')?.writable}
          onChange={(t) => setItem({ ...item, device: undefined, target: undefined, ...t, fromTemp: undefined, toTemp: undefined })}
        />
        <Field label="Dauer"><Stepper value={item.minutes} min={1} max={240} step={item.minutes >= 30 ? 5 : 1} onChange={(minutes) => set({ minutes })} format={(v) => `${v} min`} /></Field>
        <Field label={`Von ${item.from} % auf ${item.to} %`} hint={item.to === 0 ? 'Bei 0 % geht die Lampe am Ende aus.' : undefined}>
          <div class="range-pair">
            <Slider value={item.from} min={1} max={100} onChange={(from) => set({ from })} label="Start" />
            <Slider value={item.to} min={0} max={100} onChange={(to) => set({ to })} label="Ziel" />
          </div>
        </Field>
        <Field label="Verlauf"><Segmented value={item.curve} onChange={(curve) => set({ curve })} options={[{ value: 'soft', label: 'Sanft (natürlich)' }, { value: 'linear', label: 'Gleichmäßig' }]} /></Field>
        {ct?.writable && (
          <>
            <Row title="Lichtfarbe mitverändern" subtitle={withTemp ? `${miredToKelvin(item.fromTemp)} K → ${miredToKelvin(item.toTemp)} K` : 'z. B. warm → kühler wie ein Sonnenaufgang'}>
              <Toggle checked={withTemp} onChange={(c) => set(c ? { fromTemp: ct.max, toTemp: Math.round((ct.min + ct.max) / 2) } : { fromTemp: undefined, toTemp: undefined })} label="Lichtfarbe" />
            </Row>
            {withTemp && (
              <div class="range-pair">
                <Field label="Startfarbe"><Slider class="ct-slider" style={{ '--from': '#cfe2ff', '--to': '#ffb054' }} value={item.fromTemp} min={ct.min} max={ct.max} onChange={(fromTemp) => set({ fromTemp })} /></Field>
                <Field label="Zielfarbe"><Slider class="ct-slider" style={{ '--from': '#cfe2ff', '--to': '#ffb054' }} value={item.toTemp} min={ct.min} max={ct.max} onChange={(toTemp) => set({ toTemp })} /></Field>
              </div>
            )}
          </>
        )}
      </>;
    }
    case 'scene':
      return scenes.length ? (
        <List>
          {scenes.map((s) => (
            <Row icon={s.icon ?? 'scene'} title={s.name} onClick={() => set({ scene: s.id })} chevron={false}>
              <span class={`check${item.scene === s.id ? ' on' : ''}`}><Icon name="check" size={16} /></span>
            </Row>
          ))}
        </List>
      ) : <Empty icon="scene" title="Noch keine Szenen" text="Lege zuerst unter „Mehr → Szenen“ eine an." />;
    case 'delay':
      return <div class="field-row">
        <Field label="Minuten"><Stepper value={item.minutes} min={0} max={1440} step={item.minutes >= 60 ? 15 : item.minutes >= 10 ? 5 : 1} onChange={(minutes) => set({ minutes })} /></Field>
        <Field label="Sekunden"><Stepper value={item.seconds} min={0} max={55} step={5} onChange={(seconds) => set({ seconds })} /></Field>
      </div>;
    case 'mode':
      return <Field label="Modus setzen auf"><ModePicker value={item.mode} onChange={(mode) => set({ mode })} /></Field>;
    default:
      return null;
  }
}

/** Was soll mit dem Gerät passieren? Lampen bekommen Komfort-Regler, sonst generisch. */
function SetEditor({ device, value, onChange, group = false }) {
  const toggle = toggleFeature(device) ?? feature(device, 'state');
  const bri = feature(device, 'brightness');
  const ct = feature(device, 'color_temp');
  // Bei Gruppen nur die Hauptfunktionen der Geräteart (z. B. Solltemperatur), nichts Gerätespezifisches.
  const writable = propsOf(device, true).filter((f) => !['state', 'brightness', 'color_temp'].includes(f.property) && f.readable !== false && (!group || f.group));
  const update = (k, v) => {
    const next = { ...value };
    if (v === undefined) delete next[k];
    else next[k] = v;
    onChange(next);
  };
  const isOff = toggle && value[toggle.property] === toggle.off;

  return <>
    {toggle?.writable && (
      <Field label="Schalten">
        <Segmented
          value={value[toggle.property] ?? null}
          onChange={(v) => onChange(v === toggle.off ? { [toggle.property]: v } : { ...value, [toggle.property]: v })}
          options={[{ value: toggle.on, label: 'Ein' }, { value: toggle.off, label: 'Aus' }, ...(toggle.values || group ? [] : [{ value: 'TOGGLE', label: 'Umschalten' }])]}
        />
      </Field>
    )}
    {bri?.writable && !isOff && (
      <OptionalSlider
        label="Helligkeit"
        value={value.brightness !== undefined ? Math.round((value.brightness / (bri.max ?? 254)) * 100) : undefined}
        min={1} max={100} fallback={60} format={(v) => `${v} %`}
        onChange={(v) => update('brightness', v === undefined ? undefined : Math.max(1, Math.round((v / 100) * (bri.max ?? 254))))}
      />
    )}
    {ct?.writable && !isOff && (
      <OptionalSlider label="Lichtfarbe" value={value.color_temp} min={ct.min} max={ct.max} fallback={Math.round((ct.min + ct.max) / 2)} format={(v) => `${miredToKelvin(v)} K`} onChange={(v) => update('color_temp', v)} sliderClass="ct-slider" style={{ '--from': '#cfe2ff', '--to': '#ffb054' }} />
    )}
    {writable.map((f) => (
      <Row title={featureLabel(f)} subtitle={value[f.property] !== undefined ? formatValue(f, value[f.property]) : 'unverändert'}>
        <Toggle checked={value[f.property] !== undefined} onChange={(c) => update(f.property, c ? (f.type === 'binary' ? f.on : f.type === 'enum' ? f.values[0] : (device.state[f.property] ?? f.min ?? 0)) : undefined)} label={featureLabel(f)} />
        {value[f.property] !== undefined && (
          <div class="row-extra"><ValuePicker f={f} value={value[f.property]} onChange={(v) => update(f.property, v === '' ? undefined : v)} /></div>
        )}
      </Row>
    ))}
  </>;
}

function OptionalSlider({ label, value, min, max, fallback, format, onChange, sliderClass = '', style }) {
  const active = value !== undefined;
  return (
    <div class="optional-slider">
      <Row title={label} subtitle={active ? format(value) : 'unverändert'}>
        <Toggle checked={active} onChange={(c) => onChange(c ? fallback : undefined)} label={label} />
      </Row>
      {active && <Slider value={value} min={min} max={max} onChange={onChange} class={sliderClass} style={style} label={label} />}
    </div>
  );
}
