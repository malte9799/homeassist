// Optionale Anmeldung mit einem Passwort (APP_PASSWORD). Ohne Passwort ist die App offen.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const COOKIE = 'zh_session';
const MAX_AGE = 400 * 24 * 3600; // so lange erlauben Browser höchstens
const sha = (s) => createHash('sha256').update(s).digest();

export function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map((p) => p.trim().split('=')).filter(([k]) => k).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}

export function createAuth({ password, dir, trustProxy }) {
  const file = join(dir, 'sessions.json');
  /** sha256(token) -> { created, lastUsed } – im Klartext liegt kein Token auf der Platte. */
  let sessions = {};
  try {
    sessions = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    sessions = {};
  }
  const save = () => {
    writeFileSync(`${file}.tmp`, JSON.stringify(sessions));
    renameSync(`${file}.tmp`, file);
  };
  const failures = new Map(); // ip -> [Zeitpunkte]

  const ip = (req) => (trustProxy && req.headers['x-forwarded-for']?.split(',')[0].trim()) || req.socket.remoteAddress;
  const secure = (req) => Boolean(req.socket.encrypted) || (trustProxy && req.headers['x-forwarded-proto'] === 'https');

  return {
    enabled: Boolean(password),

    isAuthenticated(req) {
      if (!password) return true;
      const token = parseCookies(req.headers.cookie)[COOKIE];
      if (!token) return false;
      const key = sha(token).toString('hex');
      const session = sessions[key];
      if (!session) return false;
      if (Date.now() - session.lastUsed > 3600_000) {
        session.lastUsed = Date.now();
        save();
      }
      return true;
    },

    /** @returns {string | null} Set-Cookie-Header oder null bei falschem Passwort */
    login(req, attempt) {
      const now = Date.now();
      const recent = (failures.get(ip(req)) ?? []).filter((t) => now - t < 10 * 60_000);
      if (recent.length >= 8) throw Object.assign(new Error('Zu viele Versuche, bitte in 10 Minuten erneut'), { status: 429 });
      if (typeof attempt !== 'string' || !timingSafeEqual(sha(attempt), sha(password))) {
        failures.set(ip(req), [...recent, now]);
        return null;
      }
      failures.delete(ip(req));
      const token = randomBytes(32).toString('base64url');
      sessions[sha(token).toString('hex')] = { created: now, lastUsed: now };
      save();
      return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secure(req) ? '; Secure' : ''}`;
    },

    logout(req) {
      const token = parseCookies(req.headers.cookie)[COOKIE];
      if (token) {
        delete sessions[sha(token).toString('hex')];
        save();
      }
      return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
    },
  };
}
