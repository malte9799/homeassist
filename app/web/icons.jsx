// Eigene Strich-Icons (24x24), damit keine fremde Bibliothek nötig ist.
const P = {
  home: 'M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5.5h4V20',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z',
  plug: 'M9 3v5M15 3v5M6.5 8h11v3a5.5 5.5 0 0 1-11 0V8zM12 16.5V21',
  thermo: 'M10 14.5V5a2 2 0 1 1 4 0v9.5a4 4 0 1 1-4 0zM12 9v8',
  door: 'M6 21V4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21M3.5 21h17M14.5 12.5h.01',
  motion: 'M13 4.2a1.1 1.1 0 1 0 2.2 0 1.1 1.1 0 1 0-2.2 0M13.2 7.4l-2 6.2M6.5 11.5l3.1-3.2 3.6-.9 2.4 3.5 3.4 1.5M11.2 13.6 9 17.8l-3.5 2.7M11.2 13.6l3.4 2.8.8 4.8',
  drop: 'M12 3.5s-6 6.3-6 10.5a6 6 0 0 0 12 0c0-4.2-6-10.5-6-10.5z',
  flame: 'M12 21a6 6 0 0 0 6-6c0-3.5-2.5-5.5-3.5-8-1.5 1.5-2 3-2 4.5C11 10 10 8 10.5 5 8 6.5 6 10 6 15a6 6 0 0 0 6 6z',
  radiator: 'M6 6v12M10 6v12M14 6v12M18 6v12M4 9h16M4 15h16M5 20v1.5M19 20v1.5',
  blinds: 'M4 4h16M5 4v11h14V4M5 8h14M5 11.5h14M12 15v3M10.5 19.5a1.5 1.5 0 1 0 3 0',
  lock: 'M6.5 11h11v9.5h-11zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  button: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  sensor: 'M5 12a7 7 0 0 1 14 0M8.5 12a3.5 3.5 0 0 1 7 0M12 12v8',
  fan: 'M12 12c0-4 1-8 4-8 2 0 3 2 1 4l-5 4zM12 12c4 0 8 1 8 4 0 2-2 3-4 1l-4-5zM12 12c0 4-1 8-4 8-2 0-3-2-1-4l5-4zM12 12c-4 0-8-1-8-4 0-2 2-3 4-1l4 5z',
  smoke: 'M4 8h16M6 8v2a6 6 0 0 0 12 0V8M9 18.5c1 1.5 5 1.5 6 0',
  other: 'M4.5 4.5h15v15h-15zM9 9h6v6H9z',
  tv: 'M3.5 5.5h17v11h-17zM8 20h8M12 16.5V20',
  speaker: 'M7 3h10v18H7zM12 17a2.5 2.5 0 1 0 0-.01M12 7.5h.01',
  sofa: 'M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M3 13a1.5 1.5 0 0 1 3 0v1h12v-1a1.5 1.5 0 0 1 3 0v5H3zM5 18v2M19 18v2',
  bed: 'M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6M7 11.5a1.5 1.5 0 1 0 0-.01',
  kitchen: 'M7 3v7M5 3v4a2 2 0 0 0 4 0V3M7 10v11M16 21V3c-2 1.5-3 4-3 7h3',
  bath: 'M4 12h16v3a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM6 12V5.5A2.5 2.5 0 0 1 10.5 4M7 20l-1 1.5M17 20l1 1.5',
  desk: 'M3 8h18M5 8v12M19 8v12M5 13h6M11 8v12',
  garden: 'M12 21v-8M12 13c-4 0-6-3-6-6 3 0 6 2 6 6zM12 15c3 0 5-2 5-5-2.5 0-5 2-5 5z',
  car: 'M5 16.5h14M5 16.5V12l2-5h10l2 5v4.5M5 16.5V19M19 16.5V19M7.5 13.5h.01M16.5 13.5h.01',
  stairs: 'M3 20h5v-4h4v-4h4V8h5',
  baby: 'M12 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM9.5 10.5h.01M14.5 10.5h.01M10 14c1 .8 3 .8 4 0',
  // Bedienung
  power: 'M12 3v8M6.3 6.5a8 8 0 1 0 11.4 0',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  chevron: 'M9 5l7 7-7 7',
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'M5 12.5 10 17.5 19 7',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  play: 'M7 4.5v15l12-7.5z',
  stop: 'M6.5 6.5h11v11h-11z',
  up: 'M6 14l6-6 6 6',
  down: 'M6 10l6 6 6-6',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z',
  // Bereiche
  devices: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  auto: 'M13 3 5 13.5h6L10 21l8-10.5h-6z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  scene: 'M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM18.5 15l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z',
  room: 'M4 20V4h10v16M14 6h6v14M2.5 20h19M10.5 12h.01',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2',
  sun: 'M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z',
  away: 'M10 4H5v16h5M15 8l4 4-4 4M9 12h10',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.4 7.4 0 0 0 7 6.5l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.4 7.4 0 0 0 2.6-1.5l2.4 1 2-3.4z',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  logout: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.5h.01',
  battery: 'M3 8h15v8H3zM21 10.5v3',
  signal: 'M4 20v-3M9 20v-7M14 20V9M19 20V4',
  wait: 'M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9',
  fade: 'M3 19h18M5 19c3-1 4-9 7-11s5-2 7-3',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0',
};

export const ICON_NAMES = Object.keys(P);
export const ROOM_ICONS = ['sofa', 'bed', 'kitchen', 'bath', 'desk', 'baby', 'stairs', 'garden', 'car', 'room', 'home'];
export const SCENE_ICONS = ['scene', 'sun', 'moon', 'tv', 'bed', 'sofa', 'power', 'bulb', 'away', 'kitchen'];

export function Icon({ name, size = 22, class: cls = '', fill = false, ...rest }) {
  return (
    <svg class={`icon ${cls}`} width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" {...rest}>
      <path d={P[name] ?? P.other} />
    </svg>
  );
}
