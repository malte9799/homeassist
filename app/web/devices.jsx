// Gerätekacheln und die Detailansicht mit allen Bedienelementen.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import {
  enumLabel, feature, featureLabel, formatValue, isAlert, isOn, KIND, lightColor, miredToHex, miredToKelvin, relativeTime, summary, toggleFeature,
} from './labels.js';
import { act, setDevice, setState, toast, useStore } from './store.js';
import { Field, List, Row, Section, Segmented, Sheet, Slider, Stepper, Toggle, useConfirm } from './ui.jsx';

export const openDevice = (id) => setState({ sheet: { type: 'device', id } });

export function deviceIcon(device) {
  return device.icon ?? KIND[device.kind]?.icon ?? 'other';
}

export function DeviceTile({ device }) {
  const toggle = toggleFeature(device);
  const on = isOn(device);
  const alert = isAlert(device);
  const timer = useRef();
  const longPressed = useRef(false);
  const glow = device.kind === 'light' && on ? lightColor(device) : null;

  const press = () => {
    longPressed.current = false;
    timer.current = setTimeout(() => {
      longPressed.current = true;
      navigator.vibrate?.(15);
      openDevice(device.id);
    }, 450);
  };
  const release = () => clearTimeout(timer.current);
  const click = () => {
    if (longPressed.current) return;
    if (!toggle || !device.available) return openDevice(device.id);
    navigator.vibrate?.(8);
    setDevice(device.id, { [toggle.property]: on ? toggle.off : toggle.on });
  };

  return (
    <div
      class={`tile${on ? ' on' : ''}${alert ? ' alert' : ''}${device.available ? '' : ' unavailable'} kind-${device.kind}`}
      style={glow ? { '--glow': glow } : undefined}
    >
      <button class="tile-main" onClick={click} onPointerDown={press} onPointerUp={release} onPointerLeave={release} onContextMenu={(e) => e.preventDefault()}>
        <span class="tile-icon"><Icon name={deviceIcon(device)} size={24} /></span>
        <span class="tile-name">{device.name}</span>
        <span class="tile-state">{device.available ? summary(device) : 'Nicht erreichbar'}</span>
      </button>
      <button class="tile-more" onClick={() => openDevice(device.id)} aria-label={`${device.name} öffnen`}>
        <Icon name="chevron" size={14} />
      </button>
    </div>
  );
}

export function TileGrid({ devices }) {
  return <div class="tiles">{devices.map((d) => <DeviceTile key={d.id} device={d} />)}</div>;
}

// --- Detailansicht ---

export function DeviceSheet({ id, onClose }) {
  const device = useStore((s) => s.devices.find((d) => d.id === id));
  if (!device) return null;
  return (
    <Sheet open title={device.name} onClose={onClose} tall>
      <DeviceDetail device={device} onClose={onClose} />
    </Sheet>
  );
}

const HANDLED = new Set(['state', 'brightness', 'color_temp', 'color', 'occupied_heating_setpoint', 'current_heating_setpoint', 'local_temperature', 'system_mode', 'running_state', 'position', 'linkquality', 'battery']);

function DeviceDetail({ device, onClose }) {
  const main = {
    light: LightControl, switch: SwitchControl, fan: SwitchControl, climate: ClimateControl, cover: CoverControl, lock: SwitchControl,
  }[device.kind];
  const readable = device.features.filter((f) => f.readable && !f.writable && !f.category && !HANDLED.has(f.property) && device.state[f.property] !== undefined);
  // Effekte/Identifizieren sind reine Signale, die viele Lampen ignorieren: nicht in die Hauptansicht.
  const isSignal = (f) => f.property === 'effect' || f.property === 'identify';
  const extra = device.features.filter((f) => f.writable && !f.category && !isSignal(f) && !(main && HANDLED.has(f.property)));
  const config = device.features.filter((f) => f.writable && (f.category === 'config' || isSignal(f)));
  const [showConfig, setShowConfig] = useState(false);

  return (
    <div class="device-detail">
      {!device.available && <div class="banner warn">Das Gerät antwortet gerade nicht.</div>}
      {main && h(main, { device })}
      {!main && <SensorHero device={device} />}
      {readable.length > 0 && (
        <Section title="Messwerte">
          <List>
            {readable.map((f) => <Row title={featureLabel(f)} value={formatValue(f, device.state[f.property])} />)}
          </List>
        </Section>
      )}
      {extra.length > 0 && (
        <Section title="Funktionen">
          <List>{extra.map((f) => <FeatureControl device={device} f={f} />)}</List>
        </Section>
      )}
      {config.length > 0 && (
        <Section title="Geräteeinstellungen" action={<button class="link" onClick={() => setShowConfig(!showConfig)}>{showConfig ? 'Ausblenden' : 'Anzeigen'}</button>}>
          {showConfig && <List>{config.map((f) => <FeatureControl device={device} f={f} />)}</List>}
        </Section>
      )}
      <DeviceSettings device={device} onClose={onClose} />
    </div>
  );
}

// Preact-JSX mit dynamischer Komponente
function h(Component, props) {
  return <Component {...props} />;
}

function PowerButton({ device }) {
  const f = toggleFeature(device) ?? feature(device, 'state');
  const on = isOn(device);
  if (!f?.writable) return null;
  return (
    <button class={`power-btn${on ? ' on' : ''}`} onClick={() => setDevice(device.id, { [f.property]: on ? f.off : f.on })} aria-pressed={on} aria-label="Ein/Aus">
      <Icon name="power" size={26} />
    </button>
  );
}

function LightControl({ device }) {
  const bri = feature(device, 'brightness');
  const ct = feature(device, 'color_temp');
  const color = feature(device, 'color');
  const on = isOn(device);
  const max = bri?.max ?? 254;
  const pct = on ? Math.max(1, Math.round(((device.state.brightness ?? max) / max) * 100)) : 0;
  const send = (p) => setDevice(device.id, p === 0 ? { state: 'OFF' } : { state: 'ON', brightness: Math.max(1, Math.round((p / 100) * max)) });

  return (
    <div class="hero">
      {bri?.writable ? (
        <Slider vertical value={pct} min={0} max={100} onInput={send} onChange={send} class="big-slider" label="Helligkeit" style={{ '--glow': lightColor(device) }}>
          {(v) => <span class="big-slider-value">{v ? `${v} %` : 'Aus'}</span>}
        </Slider>
      ) : null}
      <div class="hero-side">
        <PowerButton device={device} />
        <p class="hero-state">{summary(device)}</p>
      </div>
      {ct?.writable && (
        <div class="hero-wide">
          <div class="label-row"><span>Lichtfarbe</span><span class="muted">{device.state.color_temp ? `${miredToKelvin(device.state.color_temp)} K` : ''}</span></div>
          <Slider
            value={device.state.color_temp ?? ct.min}
            min={ct.min}
            max={ct.max}
            class="ct-slider"
            label="Farbtemperatur"
            style={{ '--from': miredToHex(ct.min), '--to': miredToHex(ct.max) }}
            onChange={(v) => setDevice(device.id, { color_temp: v })}
          />
          <div class="presets">
            {[['Kalt', ct.min], ['Neutral', Math.round((ct.min + ct.max) / 2)], ['Warm', ct.max]].map(([label, v]) => (
              <button class="chip" onClick={() => setDevice(device.id, { state: 'ON', color_temp: v })}>
                <span class="dot" style={{ background: miredToHex(v) }} />{label}
              </button>
            ))}
          </div>
        </div>
      )}
      {color?.writable && (
        <div class="hero-wide">
          <div class="label-row"><span>Farbe</span></div>
          <div class="swatches">
            {['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#007aff', '#5856d6', '#ff2d55'].map((hex) => (
              <button class="swatch" style={{ background: hex }} aria-label={hex} onClick={() => setDevice(device.id, { state: 'ON', color: { hex } })} />
            ))}
            <label class="swatch custom" aria-label="Eigene Farbe">
              <input type="color" onChange={(e) => setDevice(device.id, { state: 'ON', color: { hex: e.currentTarget.value } })} />
              <Icon name="plus" size={16} />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}

function SwitchControl({ device }) {
  return (
    <div class="hero center">
      <div class="hero-side">
        <PowerButton device={device} />
        <p class="hero-state">{summary(device)}</p>
      </div>
    </div>
  );
}

function ClimateControl({ device }) {
  const sp = feature(device, 'occupied_heating_setpoint') ?? feature(device, 'current_heating_setpoint');
  const mode = feature(device, 'system_mode');
  const cur = device.state.local_temperature;
  const [pending, setPending] = useState(null);
  const timer = useRef();
  const value = pending ?? device.state[sp?.property] ?? 20;
  const change = (v) => {
    setPending(v);
    clearTimeout(timer.current);
    // Erst senden, wenn man aufgehört hat zu tippen.
    timer.current = setTimeout(() => {
      setDevice(device.id, { [sp.property]: v }).finally(() => setPending(null));
    }, 800);
  };
  return (
    <div class="hero climate">
      <div class="thermo-ring" style={{ '--f': sp ? (value - sp.min) / (sp.max - sp.min) : 0 }}>
        <span class="muted">Soll</span>
        <strong>{value.toLocaleString('de-DE')}°</strong>
        {cur !== undefined && <span class="muted">Ist {cur.toLocaleString('de-DE')} °C</span>}
        {device.state.running_state === 'heat' && <span class="heating"><Icon name="flame" size={16} /> heizt</span>}
      </div>
      {sp?.writable && <Stepper value={value} min={sp.min} max={sp.max} step={sp.step ?? 0.5} onChange={change} format={(v) => `${v.toLocaleString('de-DE')} °C`} />}
      {mode?.writable && (
        <div class="hero-wide">
          <Segmented value={device.state.system_mode} options={mode.values.map((v) => ({ value: v, label: enumLabel(v) }))} onChange={(v) => setDevice(device.id, { system_mode: v })} />
        </div>
      )}
    </div>
  );
}

function CoverControl({ device }) {
  const pos = feature(device, 'position');
  const st = feature(device, 'state');
  return (
    <div class="hero">
      {pos?.writable && (
        <Slider vertical value={device.state.position ?? 0} min={0} max={100} class="big-slider cover" label="Position" onChange={(v) => setDevice(device.id, { position: v })}>
          {(v) => <span class="big-slider-value">{v} %</span>}
        </Slider>
      )}
      {st?.writable && (
        <div class="hero-side buttons">
          {(st.values ?? ['OPEN', 'STOP', 'CLOSE']).map((v) => (
            <button class="btn" onClick={() => setDevice(device.id, { [st.property]: v })}>
              <Icon name={v === 'OPEN' ? 'up' : v === 'CLOSE' ? 'down' : 'stop'} size={18} /> {enumLabel(v)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SensorHero({ device }) {
  const main = device.features.filter((f) => f.readable && !f.category && device.state[f.property] !== undefined).slice(0, 2);
  return (
    <div class={`hero sensor${isAlert(device) ? ' alert' : ''}`}>
      <span class="sensor-icon"><Icon name={deviceIcon(device)} size={34} /></span>
      <div class="sensor-values">
        {main.map((f) => (
          <div><strong>{formatValue(f, device.state[f.property])}</strong><span class="muted">{featureLabel(f)}</span></div>
        ))}
        {!main.length && <span class="muted">Noch keine Werte empfangen</span>}
      </div>
    </div>
  );
}

/** Generisches Bedienelement für jede schreibbare Eigenschaft. */
function FeatureControl({ device, f }) {
  const v = device.state[f.property];
  const set = (value) => setDevice(device.id, { [f.property]: value });
  if (f.type === 'binary') {
    return <Row title={featureLabel(f)}><Toggle checked={v === f.on} onChange={(c) => set(c ? f.on : f.off)} label={featureLabel(f)} /></Row>;
  }
  if (f.type === 'enum') {
    // Nur-Schreiben (z. B. Effekte): Knöpfe statt Auswahl.
    if (!f.readable) {
      return (
        <div class="row column">
          <span class="row-title">{featureLabel(f)}</span>
          <div class="chips">{f.values.map((x) => <button class="chip" onClick={() => set(x)}>{enumLabel(x)}</button>)}</div>
        </div>
      );
    }
    return (
      <Row title={featureLabel(f)}>
        <select class="select" value={v ?? ''} onChange={(e) => set(e.currentTarget.value)}>
          {v === undefined && <option value="">–</option>}
          {f.values.map((x) => <option value={x}>{enumLabel(x)}</option>)}
        </select>
      </Row>
    );
  }
  if (f.type === 'numeric' && f.min !== undefined && f.max !== undefined) {
    return (
      <div class="row column">
        <div class="label-row"><span class="row-title">{featureLabel(f)}</span><span class="muted">{formatValue(f, v)}</span></div>
        <Slider value={Math.min(f.max, v ?? f.min)} min={f.min} max={f.max} step={f.step ?? 1} onChange={set} label={featureLabel(f)} />
        {f.presets?.length > 0 && (
          <div class="chips">
            {/* gleiche Werte (z. B. neutral = warmest) nur einmal */}
            {f.presets.filter((p, i, all) => all.findIndex((x) => x.value === p.value) === i).map((p) => (
              <button class={`chip${v === p.value ? ' on' : ''}`} onClick={() => set(p.value)}>{enumLabel(p.name)}</button>
            ))}
          </div>
        )}
      </div>
    );
  }
  return <Row title={featureLabel(f)} value={formatValue(f, v)} />;
}

function DeviceSettings({ device, onClose }) {
  const rooms = useStore((s) => s.config.rooms);
  const [name, setName] = useState(device.name);
  const nameRef = useRef();
  const [confirm, dialog] = useConfirm();
  const battery = device.state.battery;
  const lq = device.state.linkquality;
  const patch = (body) => act('PATCH', `/devices/${encodeURIComponent(device.id)}`, body);

  async function rename() {
    if (name.trim() === device.name) return setName(device.name);
    try {
      await act('POST', `/devices/${encodeURIComponent(device.id)}/rename`, { name: name.trim() });
      toast('Umbenannt');
    } catch {
      setName(device.name); // ungültiger Name: alten wieder anzeigen
    }
  }
  async function remove() {
    if (!(await confirm(`„${device.name}“ wirklich entfernen? Danach muss das Gerät neu gekoppelt werden.`))) return;
    await act('DELETE', `/devices/${encodeURIComponent(device.id)}`, {});
    onClose();
  }

  return (
    <>
      <Section title="Einstellungen">
        <List>
          <label class="row name-row">
            <span class="row-title">Name</span>
            <input ref={nameRef} class="input bare" value={name} maxLength={60} onInput={(e) => setName(e.currentTarget.value)} onBlur={rename} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} aria-label="Name" />
            <button type="button" class="icon-btn small" aria-label="Name bearbeiten" onClick={() => {
              nameRef.current.focus();
              nameRef.current.select();
            }}><Icon name="edit" size={16} /></button>
          </label>
          <Row title="Raum">
            <select class="select" value={device.room ?? ''} onChange={(e) => patch({ room: e.currentTarget.value || null })}>
              <option value="">Kein Raum</option>
              {rooms.map((r) => <option value={r.id}>{r.name}</option>)}
            </select>
          </Row>
          <Row title="Favorit auf der Startseite"><Toggle checked={device.favorite} onChange={(c) => patch({ favorite: c })} label="Favorit" /></Row>
          <Row title="Ausblenden"><Toggle checked={device.hidden} onChange={(c) => patch({ hidden: c })} label="Ausblenden" /></Row>
        </List>
      </Section>
      <Section title="Info">
        <List>
          <Row title="Modell" value={`${device.vendor} ${device.model}`.trim()} />
          {battery !== undefined && <Row icon="battery" title="Batterie" value={`${battery} %`} />}
          {lq !== undefined && <Row icon="signal" title="Signal" value={`${lq} / 255`} />}
          <Row title="Zuletzt gemeldet" value={relativeTime(device.lastSeen)} />
          <Row title="Adresse" value={<code>{device.id.split(':')[1]}</code>} />
        </List>
      </Section>
      <Section>
        <List>
          <Row icon="trash" title="Gerät entfernen" danger onClick={remove} chevron={false} />
        </List>
      </Section>
      {dialog}
    </>
  );
}

// --- Gerät hinzufügen ---

export function PairingSheet({ onClose }) {
  const bridge = useStore((s) => s.bridge);
  const devices = useStore((s) => s.devices);
  const [known] = useState(() => new Set(devices.map((d) => d.id)));
  const fresh = devices.filter((d) => !known.has(d.id));
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const active = bridge.permitJoinUntil && bridge.permitJoinUntil > Date.now();
  const left = active ? Math.round((bridge.permitJoinUntil - Date.now()) / 1000) : 0;

  return (
    <Sheet open title="Gerät hinzufügen" onClose={onClose}>
      <div class="pairing">
        <div class={`pulse${active ? ' active' : ''}`}><Icon name="link" size={32} /></div>
        {active ? (
          <>
            <h3>Suche läuft …</h3>
            <p class="muted">Setze das Gerät jetzt zurück bzw. in den Kopplungsmodus (meist Knopf lange drücken oder Lampe 5× ein-/ausschalten). Noch ca. {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} min.</p>
            <button class="btn" onClick={() => act('POST', '/pairing', { enable: false })}>Suche beenden</button>
          </>
        ) : (
          <>
            <h3>Neues Zigbee-Gerät koppeln</h3>
            <p class="muted">Für etwa 4 Minuten dürfen neue Geräte beitreten. Halte das Gerät in die Nähe des Sticks oder einer Lampe.</p>
            <button class="btn primary" onClick={() => act('POST', '/pairing', { enable: true })} disabled={!bridge.connected}>Suche starten</button>
          </>
        )}
        {fresh.length > 0 && (
          <Section title="Neu gefunden">
            <List>{fresh.map((d) => <Row icon={deviceIcon(d)} title={d.name} subtitle={d.interviewing ? 'Wird eingerichtet …' : `${d.vendor} ${d.model}`} onClick={() => openDevice(d.id)} />)}</List>
          </Section>
        )}
      </div>
    </Sheet>
  );
}
