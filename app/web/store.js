// Globaler Zustand: kommt per WebSocket vom Server, Änderungen gehen per fetch zurück.
import { useEffect, useState } from 'preact/hooks';

const state = {
  status: 'connecting', // connecting | online | offline | login
  devices: [],
  config: { mode: 'home', settings: {}, rooms: [], scenes: [], automations: [] },
  runs: {},
  bridge: {},
  log: [],
  toast: null,
};
const listeners = new Set();
function emit() {
  for (const l of listeners) l();
}
export function setState(patch) {
  Object.assign(state, typeof patch === 'function' ? patch(state) : patch);
  emit();
}
export const getState = () => state;

/** Re-rendert die Komponente, wenn sich der ausgewählte Teil ändert. */
export function useStore(select) {
  const [value, setValue] = useState(() => select(state));
  useEffect(() => {
    const l = () => setValue(() => select(state));
    listeners.add(l);
    l();
    return () => listeners.delete(l);
  }, []);
  return value;
}

let toastTimer;
export function toast(text, kind = 'info') {
  clearTimeout(toastTimer);
  setState({ toast: { text, kind } });
  toastTimer = setTimeout(() => setState({ toast: null }), 3500);
}

/** Online-Demo ohne Server (GitHub Pages): der Kern läuft im Browser. */
export const STATIC_DEMO = import.meta.env.VITE_STATIC_DEMO === '1';
let demoBackend = null;
function demo() {
  demoBackend ??= import('./demo/backend.js').then((m) => m.startDemo(handleMessage));
  return demoBackend;
}
/** Online-Demo auf das Beispiel-Zuhause zurücksetzen. */
export const resetDemo = () => demo().then((d) => d.reset());

export async function api(method, path, body) {
  if (STATIC_DEMO) {
    if (path === '/session') return { authenticated: true, required: false };
    return (await demo()).request(method, path, body);
  }
  // Der Server nimmt schreibende Anfragen nur als JSON an (Schutz vor fremden Seiten).
  if (body === undefined && method !== 'GET') body = {};
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') {
    setState({ status: 'login' });
  }
  if (!res.ok) throw new Error(data.error ?? `Fehler ${res.status}`);
  return data;
}

/** Wie api(), zeigt Fehler aber gleich als Hinweis an. */
export async function act(method, path, body) {
  try {
    return await api(method, path, body);
  } catch (error) {
    toast(error.message, 'error');
    throw error;
  }
}

/** Server- und Handyuhr können abweichen: Schrittbeginn in lokale Zeit umrechnen. */
function localRuns(runs) {
  const offset = (serverNow) => Date.now() - serverNow;
  return Object.fromEntries(Object.entries(runs).map(([id, r]) => [id, { ...r, stepStartedLocal: r.stepStartedAt + offset(r.serverNow ?? Date.now()) }]));
}

// --- Live-Verbindung ---

let ws = null;
let retry = 0;
let retryTimer = null;

function handleMessage(msg) {
  switch (msg.type) {
    case 'snapshot':
      setState({ status: 'online', devices: msg.devices, config: msg.config, runs: localRuns(msg.runs), bridge: msg.bridge, log: msg.log });
      break;
    case 'device':
      setState((s) => ({ devices: s.devices.some((d) => d.id === msg.device.id) ? s.devices.map((d) => (d.id === msg.device.id ? msg.device : d)) : [...s.devices, msg.device] }));
      break;
    case 'devices':
      setState({ devices: msg.devices });
      break;
    case 'config':
      setState({ config: msg.config });
      break;
    case 'runs':
      setState({ runs: localRuns(msg.runs) });
      break;
    case 'bridge':
      setState({ bridge: msg.bridge });
      break;
    case 'log':
      setState((s) => ({ log: [...s.log.slice(-199), msg.entry] }));
      break;
  }
}

export function connect() {
  if (STATIC_DEMO) {
    demo().then((d) => handleMessage(d.snapshot()));
    return;
  }
  clearTimeout(retryTimer);
  if (ws && ws.readyState <= 1) return;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => {
    retry = 0;
  };
  ws.onmessage = (event) => handleMessage(JSON.parse(event.data));
  ws.onclose = async () => {
    ws = null;
    // Abgelaufene Anmeldung von Netzwerkproblemen unterscheiden.
    try {
      const session = await fetch('/api/session').then((r) => r.json());
      if (!session.authenticated) return setState({ status: 'login' });
    } catch {
      // Server nicht erreichbar
    }
    if (state.status !== 'login') setState({ status: 'offline' });
    retry = Math.min(retry + 1, 6);
    retryTimer = setTimeout(connect, 500 * 2 ** retry);
  };
}

// Handy aus dem Standby: sofort neu verbinden statt auf den Timer zu warten.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.status !== 'login' && !STATIC_DEMO) {
    retry = 0;
    connect();
  }
});

/** Sofort lokal anzeigen, der Server bestätigt per WebSocket. */
export function optimistic(deviceId, patch) {
  setState((s) => ({ devices: s.devices.map((d) => (d.id === deviceId ? { ...d, state: { ...d.state, ...patch } } : d)) }));
}

export async function setDevice(deviceId, payload) {
  const { transition: _t, ...visible } = payload;
  if (visible.state !== 'TOGGLE') optimistic(deviceId, visible);
  return act('POST', `/devices/${encodeURIComponent(deviceId)}/set`, payload);
}
