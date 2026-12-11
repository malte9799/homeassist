import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { AutomationEditor, AutomationsPage } from './automations.jsx';
import { DeviceSheet, PairingSheet } from './devices.jsx';
import { Icon } from './icons.jsx';
import { ActivityPage, DevicesPage, HomePage, MorePage, RoomsPage, ScenesPage, SettingsPage } from './pages.jsx';
import { api, connect, setState, STATIC_DEMO, useStore } from './store.js';
import { asset, navigate, useRoute } from './ui.jsx';
import './styles.css';

const TABS = [
  { path: '/', icon: 'home', label: 'Zuhause' },
  { path: '/geraete', icon: 'devices', label: 'Geräte' },
  { path: '/automationen', icon: 'auto', label: 'Automationen' },
  { path: '/mehr', icon: 'more', label: 'Mehr' },
];

function route(path) {
  const auto = path.match(/^\/automationen\/([^/]+)$/);
  if (auto) return <AutomationEditor key={auto[1]} id={decodeURIComponent(auto[1])} />;
  switch (path) {
    case '/geraete': return <DevicesPage />;
    case '/automationen': return <AutomationsPage />;
    case '/mehr': return <MorePage />;
    case '/mehr/szenen': return <ScenesPage />;
    case '/mehr/raeume': return <RoomsPage />;
    case '/mehr/aktivitaet': return <ActivityPage />;
    case '/mehr/einstellungen': return <SettingsPage />;
    default: return <HomePage />;
  }
}

function Login() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/login', { password });
      setState({ status: 'connecting' });
      connect();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form class="login" onSubmit={submit}>
      <img src={asset('icons/plant.png')} alt="" width="72" height="72" />
      <h1>Zuhause</h1>
      <input class="input" type="password" autoComplete="current-password" placeholder="Passwort" value={password} onInput={(e) => setPassword(e.currentTarget.value)} autoFocus />
      {error && <p class="error-text">{error}</p>}
      <button class="btn primary block" disabled={busy || !password}>Anmelden</button>
    </form>
  );
}

function App() {
  const path = useRoute();
  const status = useStore((s) => s.status);
  const sheet = useStore((s) => s.sheet);
  const toast = useStore((s) => s.toast);
  const runningCount = useStore((s) => Object.keys(s.runs).length);
  const closeSheet = () => setState({ sheet: null });

  useEffect(() => {
    api('GET', '/session')
      .then((s) => (s.authenticated ? connect() : setState({ status: 'login' })))
      .catch(() => {
        setState({ status: 'offline' });
        connect();
      });
  }, []);

  if (status === 'login') return <Login />;
  if (status === 'connecting') return <div class="splash"><img src={asset('icons/plant.png')} alt="" width="64" height="64" /></div>;

  const tab = TABS.slice(1).find((t) => path.startsWith(t.path))?.path ?? '/';
  return (
    <div class="app">
      <nav class="tabbar" aria-label="Hauptnavigation">
        <div class="brand"><img src={asset('icons/plant.png')} alt="" width="28" height="28" /> Zuhause</div>
        {TABS.map((t) => (
          <a href={asset(t.path.slice(1))} class={tab === t.path ? 'active' : ''} aria-current={tab === t.path ? 'page' : undefined} onClick={(e) => {
            e.preventDefault();
            navigate(t.path);
          }}>
            <span class="tab-icon">
              <Icon name={t.icon} size={24} />
              {t.path === '/automationen' && runningCount > 0 && <span class="dot-badge" />}
            </span>
            <span>{t.label}</span>
          </a>
        ))}
      </nav>
      <main class="content">
        {STATIC_DEMO && path === '/' && (
          <div class="offline-banner demo-banner">
            <Icon name="info" size={18} />
            <span>Demo mit erfundenen Geräten – alles läuft nur in deinem Browser. <a href="https://github.com/malte9799/homeassist">Code &amp; Anleitung</a></span>
          </div>
        )}
        {status === 'offline' && <div class="offline-banner"><span class="spinner" /> Keine Verbindung zum Server – versuche es erneut …</div>}
        {route(path)}
      </main>
      {sheet?.type === 'device' && <DeviceSheet id={sheet.id} onClose={closeSheet} />}
      {sheet?.type === 'pairing' && <PairingSheet onClose={closeSheet} />}
      {toast && <div class={`toast ${toast.kind}`} role="status">{toast.text}</div>}
    </div>
  );
}

render(<App />, document.getElementById('app'));

// Die Online-Demo braucht keinen Offline-Speicher (und soll Besuchern nichts dauerhaft cachen).
if ('serviceWorker' in navigator && import.meta.env.PROD && window.isSecureContext && !STATIC_DEMO) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
