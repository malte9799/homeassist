// Deutsche Bezeichnungen und Formatierung für Geräteeigenschaften und Automationen.

const LABELS = {
  state: 'Ein/Aus', brightness: 'Helligkeit', color_temp: 'Farbtemperatur', color: 'Farbe', color_temp_startup: 'Farbtemperatur beim Einschalten',
  temperature: 'Temperatur', humidity: 'Luftfeuchte', pressure: 'Luftdruck', contact: 'Kontakt', occupancy: 'Bewegung', presence: 'Anwesenheit',
  battery: 'Batterie', battery_low: 'Batterie schwach', linkquality: 'Signal', voltage: 'Spannung', current: 'Strom', power: 'Leistung', energy: 'Verbrauch',
  illuminance: 'Helligkeit', illuminance_lux: 'Helligkeit', position: 'Position', tilt: 'Neigung', occupied_heating_setpoint: 'Solltemperatur',
  current_heating_setpoint: 'Solltemperatur', local_temperature: 'Raumtemperatur', system_mode: 'Betriebsart', running_state: 'Status',
  child_lock: 'Kindersicherung', power_on_behavior: 'Nach Stromausfall', effect: 'Effekt', identify: 'Identifizieren', water_leak: 'Wasser',
  smoke: 'Rauch', co2: 'CO₂', voc: 'VOC', pm25: 'Feinstaub', action: 'Letzte Aktion', window_detection: 'Fenster-offen-Erkennung',
  valve_position: 'Ventil', tamper: 'Manipulation', vibration: 'Vibration', lock_state: 'Schloss', open_window: 'Fenster offen', update: 'Update',
};

export const featureLabel = (f) => LABELS[f.property] ?? LABELS[f.property.replace(/_l\d+$/, '')] ?? f.label;

const ENUM_LABELS = {
  off: 'Aus', heat: 'Heizen', auto: 'Automatik', cool: 'Kühlen', idle: 'Ruht', on: 'An', toggle: 'Umschalten', previous: 'Wie vorher', coolest: 'Am kältesten', cool: 'Kalt', neutral: 'Neutral', warmest: 'Am wärmsten', warm: 'Warm',
  OPEN: 'Öffnen', CLOSE: 'Schließen', STOP: 'Stopp', LOCK: 'Gesperrt', UNLOCK: 'Offen', blink: 'Blinken', breathe: 'Atmen', okay: 'Okay',
  channel_change: 'Kanalwechsel', finish_effect: 'Effekt beenden', stop_effect: 'Effekt stoppen', identify: 'Jetzt', single: 'Einmal gedrückt',
  double: 'Doppelt gedrückt', hold: 'Gehalten', release: 'Losgelassen',
};
export const enumLabel = (v) => ENUM_LABELS[v] ?? String(v);

/** Ein Wert lesbar, z. B. contact:false -> "Offen". */
export function formatValue(f, v) {
  if (v === undefined || v === null) return '–';
  // Sonderwerte wie 65535 = „wie vorher“ (außerhalb des Reglerbereichs)
  if (typeof v === 'number' && f.max !== undefined && v > f.max) {
    const preset = f.presets?.find((p) => p.value === v);
    return preset ? (enumLabel(preset.name) ?? preset.name) : String(v);
  }
  switch (f.property) {
    case 'contact': return v ? 'Geschlossen' : 'Offen';
    case 'occupancy': case 'presence': return v ? 'Bewegung' : 'Ruhig';
    case 'water_leak': return v ? 'Wasser erkannt!' : 'Trocken';
    case 'smoke': return v ? 'Rauch erkannt!' : 'Kein Rauch';
    case 'battery_low': return v ? 'Ja' : 'Nein';
    case 'brightness': return `${Math.round((v / (f.max ?? 254)) * 100)} %`;
    case 'color_temp': return `${miredToKelvin(v)} K`;
  }
  if (f.type === 'binary') {
    if (v === f.on || v === true) return f.on === 'LOCK' ? 'Gesperrt' : 'An';
    if (v === f.off || v === false) return f.off === 'UNLOCK' ? 'Offen' : 'Aus';
  }
  if (f.type === 'enum') return enumLabel(v);
  if (typeof v === 'number') {
    const n = Number.isInteger(v) ? v : v.toLocaleString('de-DE', { maximumFractionDigits: 1 });
    return f.unit ? `${n} ${f.unit}` : String(n);
  }
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

export const miredToKelvin = (m) => Math.round(1e6 / m / 50) * 50;

export const KIND = {
  light: { icon: 'bulb', label: 'Lampe' },
  switch: { icon: 'plug', label: 'Schalter' },
  climate: { icon: 'radiator', label: 'Heizung' },
  cover: { icon: 'blinds', label: 'Rollladen' },
  lock: { icon: 'lock', label: 'Schloss' },
  fan: { icon: 'fan', label: 'Ventilator' },
  contact: { icon: 'door', label: 'Tür/Fenster' },
  motion: { icon: 'motion', label: 'Bewegungsmelder' },
  leak: { icon: 'drop', label: 'Wassermelder' },
  smoke: { icon: 'smoke', label: 'Rauchmelder' },
  button: { icon: 'button', label: 'Taster' },
  sensor: { icon: 'thermo', label: 'Sensor' },
  other: { icon: 'other', label: 'Gerät' },
};

export const feature = (device, prop) => device?.features?.find((f) => f.property === prop);

/** Kann man das Gerät mit einem Tippen umschalten? */
export function toggleFeature(device) {
  if (!['light', 'switch', 'fan'].includes(device.kind)) return null;
  const f = device.features.find((x) => x.property === 'state' && x.writable);
  return f ?? null;
}
export const isOn = (device) => {
  const f = toggleFeature(device) ?? feature(device, 'state');
  return f ? device.state[f.property] === (f.on ?? 'ON') : false;
};

/** Kurzer Status für Kacheln: "An · 60 %", "Offen", "21,4 °C · 58 %". */
export function summary(device) {
  const s = device.state;
  const fmt = (p) => {
    const f = feature(device, p);
    return f && s[p] !== undefined ? formatValue(f, s[p]) : null;
  };
  switch (device.kind) {
    case 'light': {
      if (!isOn(device)) return 'Aus';
      const b = fmt('brightness');
      return b ? `An · ${b}` : 'An';
    }
    case 'switch': case 'fan': {
      const p = fmt('power');
      return isOn(device) ? (p ? `An · ${p}` : 'An') : 'Aus';
    }
    case 'climate': {
      const set = fmt('occupied_heating_setpoint') ?? fmt('current_heating_setpoint');
      const cur = fmt('local_temperature');
      return [cur, set && `→ ${set}`].filter(Boolean).join(' ') || '–';
    }
    case 'cover': return s.position !== undefined ? (s.position === 0 ? 'Geschlossen' : s.position === 100 ? 'Offen' : `${s.position} % offen`) : enumLabel(s.state ?? '–');
    case 'lock': return fmt('state') ?? fmt('lock_state') ?? '–';
    case 'contact': return fmt('contact') ?? '–';
    case 'motion': return fmt('occupancy') ?? fmt('presence') ?? '–';
    case 'leak': return fmt('water_leak') ?? '–';
    case 'smoke': return fmt('smoke') ?? '–';
    case 'button': return s.action ? enumLabel(s.action) : 'Bereit';
    default: {
      const parts = ['temperature', 'humidity', 'power', 'illuminance'].map(fmt).filter(Boolean);
      return parts.slice(0, 2).join(' · ') || (device.interviewing ? 'Wird eingerichtet…' : '–');
    }
  }
}

/** Zustand, der Aufmerksamkeit verdient (offen, Bewegung, Wasser...). */
export function isAlert(device) {
  const s = device.state;
  return (device.kind === 'contact' && s.contact === false) || (device.kind === 'leak' && s.water_leak) || (device.kind === 'smoke' && s.smoke) || (device.kind === 'motion' && (s.occupancy || s.presence));
}

// --- Farben ---

export function xyToHex(x, y, bri = 1) {
  if (!x || !y) return '#ffffff';
  const z = 1 - x - y;
  const Y = bri;
  const X = (Y / y) * x;
  const Z = (Y / y) * z;
  let r = X * 1.656492 - Y * 0.354851 - Z * 0.255038;
  let g = -X * 0.707196 + Y * 1.655397 + Z * 0.036152;
  let b = X * 0.051713 - Y * 0.121364 + Z * 1.01153;
  const max = Math.max(r, g, b, 1);
  [r, g, b] = [r, g, b].map((c) => {
    c = Math.max(0, c / max);
    c = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
    return Math.round(Math.min(1, c) * 255).toString(16).padStart(2, '0');
  });
  return `#${r}${g}${b}`;
}

/** Ungefähre Lichtfarbe einer Farbtemperatur in Mired – für die Anzeige. */
export function miredToHex(m) {
  const t = Math.min(1, Math.max(0, (m - 153) / (500 - 153)));
  const cool = [206, 226, 255];
  const warm = [255, 176, 84];
  return `#${cool.map((c, i) => Math.round(c + (warm[i] - c) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** Farbe, in der eine Lampenkachel leuchtet. */
export function lightColor(device) {
  const s = device.state;
  if (s.color?.hex) return s.color.hex;
  if (s.color?.x) return xyToHex(s.color.x, s.color.y);
  if (s.color_mode !== 'xy' && s.color_temp) return miredToHex(s.color_temp);
  return '#ffc46b';
}

// --- Automationen in Worten ---

export const DAY_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export function daysText(days) {
  const d = [...days].sort().join(',');
  if (d === '1,2,3,4,5,6,7') return 'täglich';
  if (d === '1,2,3,4,5') return 'werktags';
  if (d === '6,7') return 'am Wochenende';
  return days.map((x) => DAY_SHORT[x - 1]).join(', ');
}
export const MODE = {
  home: { label: 'Zuhause', icon: 'home' },
  night: { label: 'Nacht', icon: 'moon' },
  away: { label: 'Abwesend', icon: 'away' },
};

const devName = (devices, id) => devices.find((d) => d.id === id)?.name ?? 'fehlendes Gerät';

function valueText(devices, deviceId, property, value) {
  const f = feature(devices.find((d) => d.id === deviceId), property) ?? { property, type: typeof value === 'boolean' ? 'binary' : 'x' };
  return formatValue(f, value);
}

export function describeTrigger(t, devices) {
  switch (t.type) {
    case 'time': return `Um ${t.at} Uhr, ${daysText(t.days)}`;
    case 'sun': {
      const ev = t.event === 'sunrise' ? 'Sonnenaufgang' : 'Sonnenuntergang';
      const off = t.offset ? `${Math.abs(t.offset)} min ${t.offset < 0 ? 'vor' : 'nach'} ` : 'Bei ';
      return `${off}${ev}, ${daysText(t.days)}`;
    }
    case 'device': {
      const name = devName(devices, t.device);
      const label = featureLabel({ property: t.property, label: t.property });
      let what = 'ändert sich';
      if (t.to !== undefined) what = `wird „${valueText(devices, t.device, t.property, t.to)}“`;
      else if (t.above !== undefined) what = `${label} über ${t.above}`;
      else if (t.below !== undefined) what = `${label} unter ${t.below}`;
      return `${name}: ${what}${t.for ? ` für ${t.for} min` : ''}`;
    }
    case 'mode': return `Modus wechselt zu „${MODE[t.mode].label}“`;
    default: return '?';
  }
}

export function describeCondition(c, devices) {
  switch (c.type) {
    case 'time': return `Zwischen ${c.after} und ${c.before} Uhr`;
    case 'days': return `Nur ${daysText(c.days)}`;
    case 'mode': return `Modus ist „${MODE[c.mode].label}“`;
    case 'sun': return c.is === 'dark' ? 'Wenn es dunkel ist' : 'Wenn es hell ist';
    case 'device': {
      const ops = { eq: 'ist', ne: 'ist nicht', gt: 'über', lt: 'unter' };
      const label = featureLabel({ property: c.property, label: c.property });
      const v = c.op === 'gt' || c.op === 'lt' ? c.value : `„${valueText(devices, c.device, c.property, c.value)}“`;
      return `${devName(devices, c.device)}: ${label} ${ops[c.op]} ${v}`;
    }
    default: return '?';
  }
}

export function describeSet(device, set) {
  return Object.entries(set).map(([k, v]) => {
    if (k === 'transition') return null;
    if (k === 'color') return `Farbe ${v.hex}`;
    const f = feature(device, k) ?? { property: k, type: 'x' };
    if (k === 'state') return formatValue(f, v) === 'An' ? 'an' : formatValue(f, v) === 'Aus' ? 'aus' : formatValue(f, v);
    return `${featureLabel(f)} ${formatValue(f, v)}`;
  }).filter(Boolean).join(', ');
}

export const GROUP_LABEL = { light: 'Alle Lampen', switch: 'Alle Steckdosen/Schalter', climate: 'Alle Heizungen', cover: 'Alle Rollläden' };

/** Geräte, die eine Gruppe gerade umfasst (wie der Server: ohne ausgeblendete). */
export function groupDevices(devices, target) {
  return devices.filter((d) => d.kind === target.kind && !d.hidden && (!target.room || d.room === target.room));
}

/** „Alle Lampen“ bzw. „Alle Lampen (Schlafzimmer)“ oder der Gerätename. */
export function targetName(a, devices, rooms = []) {
  if (!a.target) return devName(devices, a.device);
  const label = GROUP_LABEL[a.target.kind] ?? 'Alle Geräte';
  if (!a.target.room) return label;
  return `${label} (${rooms.find((r) => r.id === a.target.room)?.name ?? 'gelöschter Raum'})`;
}

/** Ein Gerät, an dem sich Bedienelemente/Bereiche einer Aktion ablesen lassen. */
export function sampleDevice(a, devices) {
  if (!a.target) return devices.find((d) => d.id === a.device);
  return groupDevices(devices, a.target)[0] ?? devices.find((d) => d.kind === a.target.kind);
}

export function describeAction(a, devices, scenes, rooms = []) {
  switch (a.type) {
    case 'device': return `${targetName(a, devices, rooms)}: ${describeSet(sampleDevice(a, devices), a.set)}`;
    case 'fade': {
      const temp = a.fromTemp ? `, ${miredToKelvin(a.fromTemp)}→${miredToKelvin(a.toTemp)} K` : '';
      return `${targetName(a, devices, rooms)}: in ${a.minutes} min von ${a.from} auf ${a.to} %${temp}`;
    }
    case 'scene': return `Szene „${scenes.find((s) => s.id === a.scene)?.name ?? 'gelöscht'}“`;
    case 'delay': return `${a.minutes ? `${a.minutes} min` : ''}${a.minutes && a.seconds ? ' ' : ''}${a.seconds ? `${a.seconds} s` : ''} warten`;
    case 'mode': return `Modus „${MODE[a.mode].label}“`;
    default: return '?';
  }
}

export function relativeTime(ts) {
  if (!ts) return 'nie';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.round(s / 60)} min`;
  if (s < 86400) return `vor ${Math.round(s / 3600)} h`;
  return new Date(ts).toLocaleDateString('de-DE');
}
