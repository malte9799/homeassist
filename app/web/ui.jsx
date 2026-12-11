// Kleine Bausteine für die Oberfläche.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { DAY_SHORT } from './labels.js';

// --- Navigation ohne Bibliothek ---

const routeListeners = new Set();
/** Unterordner, in dem die App liegt (Online-Demo: /homeassist), sonst leer. */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
const currentPath = () => (location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length) : location.pathname) || '/';
/** Datei aus public/ (z. B. Symbole), auch im Unterordner. */
export const asset = (file) => `${import.meta.env.BASE_URL}${file}`;
/** Wie viele Schritte man innerhalb der App zurückgehen kann. */
let depth = 0;
export function navigate(path, { replace = false } = {}) {
  if (path === currentPath()) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', BASE + path);
  if (!replace) depth += 1;
  for (const l of routeListeners) l();
  window.scrollTo(0, 0);
}
window.addEventListener('popstate', () => {
  depth = Math.max(0, depth - 1);
  routeListeners.forEach((l) => l());
});
export function useRoute() {
  const [path, setPath] = useState(currentPath);
  useEffect(() => {
    const l = () => setPath(currentPath());
    routeListeners.add(l);
    return () => routeListeners.delete(l);
  }, []);
  return path;
}
export function back(fallback = '/') {
  if (depth > 0) history.back();
  else navigate(fallback, { replace: true });
}

const haptic = () => navigator.vibrate?.(8);

// --- Seitenrahmen ---

export function Page({ title, subtitle, back: backTo, actions, children, wide }) {
  return (
    <div class={`page${wide ? ' wide' : ''}`}>
      <header class="page-head">
        {backTo !== undefined && (
          <button class="icon-btn back" onClick={() => (typeof backTo === 'function' ? backTo() : back(backTo))} aria-label="Zurück">
            <Icon name="back" />
          </button>
        )}
        <div class="page-title">
          <h1>{title}</h1>
          {subtitle && <p class="muted">{subtitle}</p>}
        </div>
        <div class="page-actions">{actions}</div>
      </header>
      {children}
    </div>
  );
}

export function Section({ title, action, children, class: cls = '' }) {
  return (
    <section class={`section ${cls}`}>
      {(title || action) && (
        <div class="section-head">
          <h2>{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Empty({ icon, title, text, children }) {
  return (
    <div class="empty">
      <div class="empty-icon"><Icon name={icon} size={30} /></div>
      <h3>{title}</h3>
      {text && <p class="muted">{text}</p>}
      {children}
    </div>
  );
}

// --- Listen ---

export function List({ children, inset = true }) {
  return <div class={`list${inset ? ' inset' : ''}`}>{children}</div>;
}

export function Row({ icon, iconColor, title, subtitle, value, onClick, chevron = Boolean(onClick), children, danger, class: cls = '' }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag class={`row${danger ? ' danger' : ''} ${cls}`} onClick={onClick} type={onClick ? 'button' : undefined}>
      {icon && <span class="row-icon" style={iconColor ? { '--c': iconColor } : undefined}><Icon name={icon} size={19} /></span>}
      <span class="row-main">
        <span class="row-title">{title}</span>
        {subtitle && <span class="row-sub">{subtitle}</span>}
      </span>
      {value !== undefined && <span class="row-value">{value}</span>}
      {children}
      {chevron && <Icon name="chevron" size={16} class="row-chevron" />}
    </Tag>
  );
}

// --- Eingaben ---

export function Toggle({ checked, onChange, label, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      class={`toggle${checked ? ' on' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        haptic();
        onChange(!checked);
      }}
    >
      <span />
    </button>
  );
}

export function Segmented({ options, value, onChange, class: cls = '' }) {
  return (
    <div class={`segmented ${cls}`} role="radiogroup">
      {options.map((o) => (
        <button type="button" role="radio" aria-checked={o.value === value} class={o.value === value ? 'active' : ''} onClick={() => (haptic(), onChange(o.value))}>
          {o.icon && <Icon name={o.icon} size={17} />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label class="field">
      <span class="field-label">{label}</span>
      {children}
      {hint && <span class="field-hint">{hint}</span>}
    </label>
  );
}

export function Stepper({ value, onChange, min, max, step = 1, format = (v) => v }) {
  const set = (v) => onChange(Math.min(max, Math.max(min, Math.round(v / step) * step)));
  return (
    <div class="stepper">
      <button type="button" class="icon-btn" onClick={() => set(value - step)} disabled={value <= min} aria-label="Weniger"><Icon name="minus" /></button>
      <span class="stepper-value">{format(value)}</span>
      <button type="button" class="icon-btn" onClick={() => set(value + step)} disabled={value >= max} aria-label="Mehr"><Icon name="plus" /></button>
    </div>
  );
}

export function DaysPicker({ value, onChange }) {
  const toggle = (d) => {
    const next = value.includes(d) ? value.filter((x) => x !== d) : [...value, d].sort();
    if (next.length) onChange(next);
  };
  return (
    <div class="days">
      {DAY_SHORT.map((label, i) => (
        <button type="button" class={value.includes(i + 1) ? 'on' : ''} aria-pressed={value.includes(i + 1)} onClick={() => toggle(i + 1)}>{label}</button>
      ))}
    </div>
  );
}

/**
 * Schieberegler, der beim Ziehen gedrosselt Werte meldet (onInput) und am Ende onChange.
 * vertical: großer Lampenregler wie auf dem Handy gewohnt.
 */
export function Slider({ value, min = 0, max = 100, step = 1, onInput, onChange, vertical = false, class: cls = '', style, label, children }) {
  const ref = useRef();
  const [drag, setDrag] = useState(null);
  const last = useRef(0);
  const shown = drag ?? value ?? min;
  const frac = (shown - min) / (max - min || 1);

  function valueAt(e) {
    const r = ref.current.getBoundingClientRect();
    const f = vertical ? 1 - (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    const v = min + Math.min(1, Math.max(0, f)) * (max - min);
    return Math.round(v / step) * step;
  }
  const start = useRef(null);
  function down(e) {
    ref.current.setPointerCapture(e.pointerId);
    // Großer Regler: relatives Ziehen, damit ein Tippen nicht springt.
    start.current = vertical ? { y: e.clientY, v: shown } : null;
    const v = vertical ? shown : valueAt(e);
    setDrag(v);
  }
  function move(e) {
    if (drag === null) return;
    let v;
    if (vertical) {
      const r = ref.current.getBoundingClientRect();
      v = start.current.v + ((start.current.y - e.clientY) / r.height) * (max - min);
      v = Math.min(max, Math.max(min, Math.round(v / step) * step));
    } else v = valueAt(e);
    setDrag(v);
    if (onInput && Date.now() - last.current > 250) {
      last.current = Date.now();
      onInput(v);
    }
  }
  function up() {
    if (drag === null) return;
    const v = drag;
    setDrag(null);
    haptic();
    onChange?.(v);
  }
  function key(e) {
    const d = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: step * 10, PageDown: -step * 10 }[e.key];
    if (d === undefined) return;
    e.preventDefault();
    onChange?.(Math.min(max, Math.max(min, shown + d)));
  }
  return (
    <div
      ref={ref}
      class={`slider${vertical ? ' vertical' : ''}${drag !== null ? ' dragging' : ''} ${cls}`}
      style={{ '--f': frac, ...style }}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={shown}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={key}
    >
      <div class="slider-fill" />
      {!vertical && <div class="slider-thumb" />}
      {children?.(shown)}
    </div>
  );
}

// --- Bottom Sheet ---

/** Ab dieser Breite erscheinen Sheets als Modal in der Mitte (wie in styles.css). */
const MODAL = window.matchMedia('(min-width: 700px)');

export function Sheet({ open, onClose, title, children, actions, tall }) {
  const ref = useRef();
  const [dy, setDy] = useState(0);
  const drag = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.classList.add('sheet-open');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('sheet-open');
    };
  }, [open]);
  if (!open) return null;

  // Nach unten wischen schließt – nur am Griff/Kopf, damit der Inhalt scrollen kann.
  // Am Computer ist es ein Modal: dort wird nicht gewischt.
  const handlers = {
    onPointerDown: (e) => {
      if (MODAL.matches) return;
      drag.current = e.clientY;
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e) => drag.current !== null && setDy(Math.max(0, e.clientY - drag.current)),
    onPointerUp: () => {
      if (dy > 90) onClose();
      drag.current = null;
      setDy(0);
    },
  };
  return (
    <div class="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} class={`sheet${tall ? ' tall' : ''}`} role="dialog" aria-modal="true" aria-label={title} style={dy ? { transform: `translateY(${dy}px)`, transition: 'none' } : undefined}>
        <div class="sheet-head" {...handlers}>
          <div class="sheet-grip" />
          <div class="sheet-title-row">
            <h2>{title}</h2>
            <button class="icon-btn" onClick={onClose} aria-label="Schließen"><Icon name="close" /></button>
          </div>
        </div>
        <div class="sheet-body">{children}</div>
        {actions && <div class="sheet-actions">{actions}</div>}
      </div>
    </div>
  );
}

/** Bestätigen per eigenem Dialog statt window.confirm (sieht in der App besser aus). */
export function useConfirm() {
  const [ask, setAsk] = useState(null);
  const confirm = (text, { ok = 'Löschen', danger = true } = {}) => new Promise((resolve) => setAsk({ text, ok, danger, resolve }));
  const close = (v) => {
    ask?.resolve(v);
    setAsk(null);
  };
  const dialog = ask && (
    <div class="sheet-backdrop center" onClick={(e) => e.target === e.currentTarget && close(false)}>
      <div class="dialog" role="alertdialog">
        <p>{ask.text}</p>
        <div class="dialog-actions">
          <button class="btn" onClick={() => close(false)}>Abbrechen</button>
          <button class={`btn ${ask.danger ? 'danger' : 'primary'}`} onClick={() => close(true)}>{ask.ok}</button>
        </div>
      </div>
    </div>
  );
  return [confirm, dialog];
}

export function IconPicker({ icons, value, onChange }) {
  return (
    <div class="icon-picker">
      {icons.map((n) => (
        <button type="button" class={value === n ? 'on' : ''} onClick={() => onChange(n)} aria-label={n} aria-pressed={value === n}>
          <Icon name={n} />
        </button>
      ))}
    </div>
  );
}
