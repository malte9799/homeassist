// Startseite, Geräte, Szenen, Räume, Aktivität, Einstellungen.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { deviceIcon, openDevice, TileGrid } from './devices.jsx';
import { Icon, ROOM_ICONS, SCENE_ICONS } from './icons.jsx';
import { describeSet, isAlert, isOn, KIND, MODE, relativeTime, summary, toggleFeature, xyToHex } from './labels.js';
import { act, api, resetDemo, setState, STATIC_DEMO, toast, useStore } from './store.js';
import { Empty, Field, IconPicker, List, navigate, Page, Row, Section, Segmented, Sheet, useConfirm } from './ui.jsx';

const visible = (devices) => devices.filter((d) => !d.hidden);

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Gute Nacht';
  if (h < 11) return 'Guten Morgen';
  if (h < 18) return 'Hallo';
  return 'Guten Abend';
}

export function ModeSwitch() {
  const mode = useStore((s) => s.config.mode);
  return (
    <Segmented
      class="mode-switch"
      value={mode}
      options={Object.entries(MODE).map(([value, m]) => ({ value, label: m.label, icon: m.icon }))}
      onChange={(m) => act('PUT', '/mode', { mode: m })}
    />
  );
}

export function HomePage() {
  const devices = visible(useStore((s) => s.devices));
  const { rooms, scenes, settings } = useStore((s) => s.config);
  const runs = useStore((s) => s.runs);
  const automations = useStore((s) => s.config.automations);
  const lightsOn = devices.filter((d) => d.kind === 'light' && isOn(d));
  const alerts = devices.filter(isAlert).filter((d) => d.kind !== 'motion');
  const favorites = devices.filter((d) => d.favorite);
  const running = automations.filter((a) => runs[a.id]);
  const climate = devices.filter((d) => d.state.temperature !== undefined || d.state.local_temperature !== undefined);
  const temps = climate.map((d) => d.state.temperature ?? d.state.local_temperature);
  const avg = temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : null;

  const allOff = () => {
    for (const d of lightsOn) act('POST', `/devices/${encodeURIComponent(d.id)}/set`, { state: 'OFF' });
    toast(`${lightsOn.length} ${lightsOn.length === 1 ? 'Licht' : 'Lichter'} aus`);
  };

  return (
    <Page title={settings.homeName ?? 'Zuhause'} subtitle={greeting()}>
      <ModeSwitch />

      <div class="status-strip">
        <button class={`status-pill${lightsOn.length ? ' warm' : ''}`} onClick={lightsOn.length ? allOff : undefined} disabled={!lightsOn.length}>
          <Icon name="bulb" size={18} />
          <span>{lightsOn.length ? `${lightsOn.length} an · alle aus` : 'Alle Lichter aus'}</span>
        </button>
        {avg !== null && (
          <span class="status-pill"><Icon name="thermo" size={18} /><span>{avg.toLocaleString('de-DE', { maximumFractionDigits: 1 })} °C</span></span>
        )}
        {alerts.map((d) => (
          <button class="status-pill alert" onClick={() => openDevice(d.id)}><Icon name={deviceIcon(d)} size={18} /><span>{d.name}: {summary(d)}</span></button>
        ))}
        {running.map((a) => (
          <button class="status-pill active" onClick={() => navigate(`/automationen/${a.id}`)}><span class="spinner" /><span>{a.name}</span></button>
        ))}
      </div>

      {scenes.length > 0 && (
        <Section title="Szenen">
          <div class="scene-row">
            {scenes.map((s) => (
              <button class="scene-btn" onClick={() => act('POST', `/scenes/${s.id}/run`).then(() => toast(`„${s.name}“ aktiviert`))}>
                <Icon name={s.icon ?? 'scene'} size={20} /><span>{s.name}</span>
              </button>
            ))}
          </div>
        </Section>
      )}

      {favorites.length > 0 && (
        <Section title="Favoriten"><TileGrid devices={favorites} /></Section>
      )}

      {rooms.map((r) => {
        const list = devices.filter((d) => d.room === r.id);
        if (!list.length) return null;
        return (
          <Section title={<><Icon name={r.icon ?? 'room'} size={18} /> {r.name}</>} action={<RoomSwitch devices={list} />}>
            <TileGrid devices={list} />
          </Section>
        );
      })}

      {devices.some((d) => !d.room) && rooms.length > 0 && (
        <Section title="Ohne Raum"><TileGrid devices={devices.filter((d) => !d.room)} /></Section>
      )}
      {!rooms.length && devices.length > 0 && (
        <>
          <Section title="Alle Geräte"><TileGrid devices={devices} /></Section>
          <div class="hint-card" onClick={() => navigate('/mehr/raeume')}>
            <Icon name="room" /> <span>Tipp: Lege Räume an, um die Geräte zu ordnen.</span><Icon name="chevron" size={16} />
          </div>
        </>
      )}
      {!devices.length && (
        <Empty icon="link" title="Noch keine Geräte" text="Kopple dein erstes Zigbee-Gerät.">
          <button class="btn primary" onClick={() => setState({ sheet: { type: 'pairing' } })}>Gerät hinzufügen</button>
        </Empty>
      )}
    </Page>
  );
}

/** Alle Lichter eines Raums auf einmal an/aus. */
function RoomSwitch({ devices }) {
  const lights = devices.filter((d) => toggleFeature(d) && d.kind === 'light');
  if (lights.length < 2) return null;
  const anyOn = lights.some(isOn);
  return (
    <button class="link" onClick={() => lights.forEach((d) => act('POST', `/devices/${encodeURIComponent(d.id)}/set`, { state: anyOn ? 'OFF' : 'ON' }))}>
      {anyOn ? 'Alle aus' : 'Alle an'}
    </button>
  );
}

export function DevicesPage() {
  const devices = useStore((s) => s.devices);
  const rooms = useStore((s) => s.config.rooms);
  const bridge = useStore((s) => s.bridge);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('room');
  const q = query.trim().toLowerCase();
  const list = devices.filter((d) => !q || `${d.name} ${d.model} ${d.vendor}`.toLowerCase().includes(q));

  const groups = group === 'room'
    ? [...rooms.map((r) => ({ key: r.id, title: r.name, icon: r.icon ?? 'room', items: list.filter((d) => d.room === r.id) })), { key: 'none', title: 'Ohne Raum', icon: 'other', items: list.filter((d) => !d.room) }]
    : Object.entries(KIND).map(([k, v]) => ({ key: k, title: v.label, icon: v.icon, items: list.filter((d) => d.kind === k) }));

  return (
    <Page
      title="Geräte"
      subtitle={`${devices.length} verbunden${bridge.connected === false ? ' · Zigbee getrennt' : ''}`}
      actions={<button class="icon-btn filled" onClick={() => setState({ sheet: { type: 'pairing' } })} aria-label="Gerät hinzufügen"><Icon name="plus" /></button>}
    >
      <div class="search">
        <Icon name="search" size={18} />
        <input type="search" placeholder="Suchen" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
      </div>
      <Segmented value={group} onChange={setGroup} options={[{ value: 'room', label: 'Nach Raum' }, { value: 'kind', label: 'Nach Art' }]} />
      {groups.filter((g) => g.items.length).map((g) => (
        <Section title={<><Icon name={g.icon} size={18} /> {g.title}</>}>
          <List>
            {g.items.map((d) => (
              <Row
                icon={deviceIcon(d)}
                iconColor={isOn(d) ? 'var(--warm)' : isAlert(d) ? 'var(--alert)' : undefined}
                title={<>{d.name}{d.hidden && <span class="badge">ausgeblendet</span>}</>}
                subtitle={d.available ? summary(d) : 'Nicht erreichbar'}
                onClick={() => openDevice(d.id)}
              />
            ))}
          </List>
        </Section>
      ))}
      {!list.length && <Empty icon="search" title={q ? 'Nichts gefunden' : 'Noch keine Geräte'} />}
    </Page>
  );
}

// --- Mehr ---

export function MorePage() {
  const { scenes, rooms } = useStore((s) => s.config);
  const bridge = useStore((s) => s.bridge);
  const [session, setSession] = useState(null);
  useEffect(() => void api('GET', '/session').then(setSession).catch(() => {}), []);
  const logout = async () => {
    await api('POST', '/logout', {});
    location.reload();
  };
  return (
    <Page title="Mehr">
      <List>
        <Row icon="scene" iconColor="var(--violet)" title="Szenen" value={scenes.length} onClick={() => navigate('/mehr/szenen')} />
        <Row icon="room" iconColor="var(--teal)" title="Räume" value={rooms.length} onClick={() => navigate('/mehr/raeume')} />
        <Row icon="list" iconColor="var(--blue)" title="Aktivität" onClick={() => navigate('/mehr/aktivitaet')} />
        <Row icon="link" iconColor="var(--green)" title="Gerät hinzufügen" onClick={() => setState({ sheet: { type: 'pairing' } })} />
      </List>
      <Section title="System">
        <List>
          <Row icon="gear" title="Einstellungen" onClick={() => navigate('/mehr/einstellungen')} />
          <Row icon="info" title="Zigbee" value={bridge.demo ? 'Demo' : bridge.connected && bridge.online ? 'verbunden' : 'getrennt'} subtitle={bridge.version ? `Zigbee2MQTT ${bridge.version}` : undefined} />
          {STATIC_DEMO && <Row icon="back" title="Demo zurücksetzen" subtitle="Beispiel-Zuhause wiederherstellen" onClick={resetDemo} />}
          {session?.required && <Row icon="logout" title="Abmelden" onClick={logout} chevron={false} />}
        </List>
      </Section>
    </Page>
  );
}

export function ActivityPage() {
  const log = useStore((s) => s.log);
  const icons = { automation: 'auto', device: 'devices', mode: 'home', scene: 'scene', system: 'gear', error: 'info' };
  const items = [...log].reverse();
  let lastDay = '';
  return (
    <Page title="Aktivität" back="/mehr">
      {!items.length && <Empty icon="list" title="Noch nichts passiert" />}
      <div class="timeline">
        {items.map((e) => {
          const day = new Date(e.ts).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
          const header = day !== lastDay ? ((lastDay = day), <h3 class="timeline-day">{day}</h3>) : null;
          return (
            <>
              {header}
              <div class={`timeline-item ${e.type}`}>
                <span class="timeline-time">{new Date(e.ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span>
                <Icon name={icons[e.type] ?? 'info'} size={16} />
                <span>{e.text}</span>
              </div>
            </>
          );
        })}
      </div>
    </Page>
  );
}

export function SettingsPage() {
  const settings = useStore((s) => s.config.settings);
  const [name, setName] = useState(settings.homeName ?? '');
  const [lat, setLat] = useState(settings.lat ?? '');
  const [lon, setLon] = useState(settings.lon ?? '');
  const [manual, setManual] = useState(false);
  const save = async () => {
    const body = { homeName: name };
    if (manual) {
      if (lat === '' && lon === '') Object.assign(body, { lat: null, lon: null, locationName: null });
      else Object.assign(body, { lat: Number(String(lat).replace(',', '.')), lon: Number(String(lon).replace(',', '.')), locationName: null });
    }
    await act('PATCH', '/settings', body);
    toast('Gespeichert');
  };
  /** Ort aus der Suche oder vom Gerät übernehmen und gleich speichern. */
  const pick = async (place) => {
    await act('PATCH', '/settings', place);
    setLat(place.lat);
    setLon(place.lon);
    toast(`Standort: ${place.locationName ?? 'übernommen'}`);
  };
  const locate = () => {
    navigator.geolocation.getCurrentPosition(
      (p) => pick({ lat: Math.round(p.coords.latitude * 1000) / 1000, lon: Math.round(p.coords.longitude * 1000) / 1000, locationName: null }),
      () => toast('Standort nicht freigegeben', 'error'),
    );
  };
  const current = settings.lat != null
    ? settings.locationName ?? `${settings.lat.toLocaleString('de-DE')}, ${settings.lon.toLocaleString('de-DE')}`
    : 'Nicht festgelegt';

  return (
    <Page title="Einstellungen" back="/mehr">
      <Section title="Allgemein">
        <Field label="Name des Zuhauses"><input class="input" value={name} maxLength={40} onInput={(e) => setName(e.currentTarget.value)} /></Field>
      </Section>
      <Section
        title="Standort"
        // Gerätestandort gibt der Browser nur über HTTPS heraus.
        action={window.isSecureContext && navigator.geolocation ? <button class="link" onClick={locate}>Aktuellen nehmen</button> : null}
      >
        <p class="muted small">Für Sonnenauf- und -untergang. Ungefähr reicht (Stadt).</p>
        <List>
          <Row icon="sun" iconColor="var(--accent)" title={current} subtitle={settings.lat != null ? 'Aktueller Standort' : 'Sonnen-Auslöser sind ohne Standort aus'} />
        </List>
        <PlaceSearch onPick={pick} />
        <button class="link manual-toggle" onClick={() => setManual(!manual)}>{manual ? 'Koordinaten ausblenden' : 'Koordinaten von Hand eingeben'}</button>
        {manual && (
          <div class="field-row">
            <Field label="Breitengrad"><input class="input" inputMode="decimal" placeholder="52.52" value={lat} onInput={(e) => setLat(e.currentTarget.value)} /></Field>
            <Field label="Längengrad"><input class="input" inputMode="decimal" placeholder="13.40" value={lon} onInput={(e) => setLon(e.currentTarget.value)} /></Field>
          </div>
        )}
      </Section>
      <button class="btn primary block" onClick={save}>Speichern</button>
    </Page>
  );
}

/** Ortssuche über Open-Meteo (kostenlos, ohne Schlüssel). Nur der Suchbegriff verlässt das Heimnetz. */
function PlaceSearch({ onPick }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [state, setStatus] = useState('idle'); // idle | loading | empty | error
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setStatus('idle');
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setStatus('loading');
      try {
        const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=de&format=json`;
        const data = await fetch(url, { signal: controller.signal }).then((r) => r.json());
        const list = data.results ?? [];
        setResults(list);
        setStatus(list.length ? 'idle' : 'empty');
      } catch (error) {
        if (error.name !== 'AbortError') setStatus('error');
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const choose = (r) => {
    const label = [r.name, r.admin1, r.country].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ');
    onPick({ lat: Math.round(r.latitude * 1000) / 1000, lon: Math.round(r.longitude * 1000) / 1000, locationName: label });
    setQuery('');
  };

  return (
    <div class="place-search">
      <div class="search">
        <Icon name="search" size={18} />
        <input type="search" placeholder="Ort suchen, z. B. Münster" value={query} onInput={(e) => setQuery(e.currentTarget.value)} enterKeyHint="search" />
        {state === 'loading' && <span class="spinner" />}
      </div>
      {results.length > 0 && (
        <List>
          {results.map((r) => (
            <Row icon="room" title={r.name} subtitle={[r.admin1, r.country].filter(Boolean).join(', ')} onClick={() => choose(r)} />
          ))}
        </List>
      )}
      {state === 'empty' && <p class="muted small">Kein Ort gefunden.</p>}
      {state === 'error' && <p class="muted small">Suche nicht erreichbar – ist das Internet verbunden?</p>}
    </div>
  );
}

// --- Räume ---

export function RoomsPage() {
  const rooms = useStore((s) => s.config.rooms);
  const devices = useStore((s) => s.devices);
  const [edit, setEdit] = useState(null);
  const move = (i, d) => {
    const ids = rooms.map((r) => r.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    act('PUT', '/rooms-order', { ids });
  };
  return (
    <Page title="Räume" back="/mehr" actions={<button class="icon-btn filled" onClick={() => setEdit({})} aria-label="Raum anlegen"><Icon name="plus" /></button>}>
      {!rooms.length && <Empty icon="room" title="Noch keine Räume" text="Räume ordnen die Startseite."><button class="btn primary" onClick={() => setEdit({})}>Raum anlegen</button></Empty>}
      <List>
        {rooms.map((r, i) => (
          <Row icon={r.icon ?? 'room'} title={r.name} subtitle={`${devices.filter((d) => d.room === r.id).length} Geräte`} onClick={() => setEdit(r)} chevron={false}>
            <span class="reorder" onClick={(e) => e.stopPropagation()}>
              <button class="icon-btn small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Nach oben"><Icon name="up" size={16} /></button>
              <button class="icon-btn small" disabled={i === rooms.length - 1} onClick={() => move(i, 1)} aria-label="Nach unten"><Icon name="down" size={16} /></button>
            </span>
          </Row>
        ))}
      </List>
      {edit && <RoomSheet room={edit} onClose={() => setEdit(null)} />}
    </Page>
  );
}

function RoomSheet({ room, onClose }) {
  const devices = useStore((s) => s.devices);
  const [name, setName] = useState(room.name ?? '');
  const [icon, setIcon] = useState(room.icon ?? 'sofa');
  const [members, setMembers] = useState(() => new Set(devices.filter((d) => room.id && d.room === room.id).map((d) => d.id)));
  const [confirm, dialog] = useConfirm();

  const save = async () => {
    const saved = room.id ? await act('PUT', `/rooms/${room.id}`, { name, icon }) : await act('POST', '/rooms', { name, icon });
    for (const d of devices) {
      const want = members.has(d.id);
      if (want && d.room !== saved.id) await act('PATCH', `/devices/${encodeURIComponent(d.id)}`, { room: saved.id });
      if (!want && d.room === saved.id) await act('PATCH', `/devices/${encodeURIComponent(d.id)}`, { room: null });
    }
    onClose();
  };
  const remove = async () => {
    if (!(await confirm(`Raum „${room.name}“ löschen? Die Geräte bleiben erhalten.`))) return;
    await act('DELETE', `/rooms/${room.id}`);
    onClose();
  };
  const toggle = (id) => {
    const next = new Set(members);
    next.has(id) ? next.delete(id) : next.add(id);
    setMembers(next);
  };
  return (
    <Sheet open title={room.id ? 'Raum bearbeiten' : 'Neuer Raum'} onClose={onClose} tall actions={<>
      {room.id && <button class="btn danger" onClick={remove}>Löschen</button>}
      <button class="btn primary" onClick={save} disabled={!name.trim()}>Sichern</button>
    </>}>
      <Field label="Name"><input class="input" value={name} maxLength={40} placeholder="z. B. Schlafzimmer" onInput={(e) => setName(e.currentTarget.value)} /></Field>
      <Field label="Symbol"><IconPicker icons={ROOM_ICONS} value={icon} onChange={setIcon} /></Field>
      <Section title="Geräte in diesem Raum">
        <List>
          {devices.map((d) => (
            <Row icon={deviceIcon(d)} title={d.name} subtitle={d.room && d.room !== room.id ? 'ist in anderem Raum' : undefined} onClick={() => toggle(d.id)} chevron={false}>
              <span class={`check${members.has(d.id) ? ' on' : ''}`}><Icon name="check" size={16} /></span>
            </Row>
          ))}
        </List>
      </Section>
      {dialog}
    </Sheet>
  );
}

// --- Szenen ---

export function ScenesPage() {
  const scenes = useStore((s) => s.config.scenes);
  const devices = useStore((s) => s.devices);
  const [edit, setEdit] = useState(null);
  return (
    <Page title="Szenen" back="/mehr" actions={<button class="icon-btn filled" onClick={() => setEdit({ items: [] })} aria-label="Szene anlegen"><Icon name="plus" /></button>}>
      <p class="muted small intro">Eine Szene setzt mehrere Geräte auf einmal, z. B. „Filmabend“ oder „Alles aus“. Szenen kannst du auch in Automationen nutzen.</p>
      {!scenes.length && <Empty icon="scene" title="Noch keine Szenen"><button class="btn primary" onClick={() => setEdit({ items: [] })}>Szene anlegen</button></Empty>}
      <List>
        {scenes.map((s) => (
          <Row icon={s.icon ?? 'scene'} iconColor="var(--violet)" title={s.name} subtitle={s.items.map((i) => devices.find((d) => d.id === i.device)?.name ?? '?').join(', ')} onClick={() => setEdit(s)} chevron={false}>
            <button class="icon-btn small filled" onClick={(e) => (e.stopPropagation(), act('POST', `/scenes/${s.id}/run`).then(() => toast(`„${s.name}“ aktiviert`)))} aria-label="Ausführen"><Icon name="play" size={16} /></button>
          </Row>
        ))}
      </List>
      {edit && <SceneSheet scene={edit} onClose={() => setEdit(null)} />}
    </Page>
  );
}

/** Momentaufnahme: welche Werte eines Geräts gehören in eine Szene? */
export function captureState(device) {
  const s = device.state;
  const t = toggleFeature(device);
  if (t) {
    if (s[t.property] !== t.on) return { [t.property]: t.off };
    const out = { [t.property]: t.on };
    if (s.brightness !== undefined) out.brightness = s.brightness;
    if (s.color_mode === 'xy' && s.color?.x) out.color = { hex: xyToHex(s.color.x, s.color.y) };
    else if (s.color_temp !== undefined) out.color_temp = s.color_temp;
    return out;
  }
  if (device.kind === 'climate') {
    const p = s.occupied_heating_setpoint !== undefined ? 'occupied_heating_setpoint' : 'current_heating_setpoint';
    return s[p] !== undefined ? { [p]: s[p] } : null;
  }
  if (device.kind === 'cover' && s.position !== undefined) return { position: s.position };
  return null;
}

function SceneSheet({ scene, onClose }) {
  const devices = useStore((s) => s.devices).filter((d) => captureState(d) || scene.items.some((i) => i.device === d.id));
  const [name, setName] = useState(scene.name ?? '');
  const [icon, setIcon] = useState(scene.icon ?? 'scene');
  const [items, setItems] = useState(() => new Map(scene.items.map((i) => [i.device, i.set])));
  const [confirm, dialog] = useConfirm();

  const toggle = (d) => {
    const next = new Map(items);
    next.has(d.id) ? next.delete(d.id) : next.set(d.id, captureState(d));
    setItems(next);
  };
  const recapture = () => {
    const next = new Map();
    for (const id of items.keys()) {
      const d = devices.find((x) => x.id === id);
      next.set(id, (d && captureState(d)) ?? items.get(id));
    }
    setItems(next);
    toast('Aktuelle Zustände übernommen');
  };
  const save = async () => {
    const body = { name, icon, items: [...items].map(([device, set]) => ({ device, set })) };
    if (scene.id) await act('PUT', `/scenes/${scene.id}`, body);
    else await act('POST', '/scenes', body);
    onClose();
  };
  const remove = async () => {
    if (!(await confirm(`Szene „${scene.name}“ löschen?`))) return;
    await act('DELETE', `/scenes/${scene.id}`);
    onClose();
  };
  return (
    <Sheet open title={scene.id ? 'Szene bearbeiten' : 'Neue Szene'} onClose={onClose} tall actions={<>
      {scene.id && <button class="btn danger" onClick={remove}>Löschen</button>}
      <button class="btn primary" onClick={save} disabled={!name.trim() || !items.size}>Sichern</button>
    </>}>
      <Field label="Name"><input class="input" value={name} maxLength={40} placeholder="z. B. Filmabend" onInput={(e) => setName(e.currentTarget.value)} /></Field>
      <Field label="Symbol"><IconPicker icons={SCENE_ICONS} value={icon} onChange={setIcon} /></Field>
      <Section title="Geräte" action={items.size > 0 && <button class="link" onClick={recapture}>Jetzigen Zustand übernehmen</button>}>
        <p class="muted small">Stell die Geräte erst so ein, wie die Szene sein soll, und wähle sie dann aus – der aktuelle Zustand wird gespeichert.</p>
        <List>
          {devices.map((d) => (
            <Row icon={deviceIcon(d)} title={d.name} subtitle={items.has(d.id) ? describeSet(d, items.get(d.id)) : summary(d)} onClick={() => toggle(d)} chevron={false}>
              <span class={`check${items.has(d.id) ? ' on' : ''}`}><Icon name="check" size={16} /></span>
            </Row>
          ))}
        </List>
      </Section>
      {dialog}
    </Sheet>
  );
}

export { relativeTime };
