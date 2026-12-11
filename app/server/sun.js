// Sonnenauf- und -untergang nach der "sunrise equation" (Genauigkeit ~1-2 min).
const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const J2000 = 2451545;

const toJulian = (ms) => ms / DAY_MS + 2440587.5;
const fromJulian = (j) => Math.round((j - 2440587.5) * DAY_MS);

/**
 * @param {Date} date beliebiger Zeitpunkt am gewünschten lokalen Tag
 * @returns {{ sunrise: Date, sunset: Date } | null} null bei Polartag/-nacht
 */
export function sunTimes(date, lat, lon) {
  const noon = new Date(date);
  noon.setHours(12, 0, 0, 0);
  const n = Math.round(toJulian(noon.getTime()) - J2000 - 0.0008);
  const jStar = n - lon / 360;
  const m = (357.5291 + 0.98560028 * jStar) % 360;
  const c = 1.9148 * Math.sin(m * RAD) + 0.02 * Math.sin(2 * m * RAD) + 0.0003 * Math.sin(3 * m * RAD);
  const lambda = (m + c + 180 + 102.9372) % 360;
  const transit = J2000 + jStar + 0.0053 * Math.sin(m * RAD) - 0.0069 * Math.sin(2 * lambda * RAD);
  const sinDecl = Math.sin(lambda * RAD) * Math.sin(23.4397 * RAD);
  const cosDecl = Math.cos(Math.asin(sinDecl));
  const cosOmega = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * sinDecl) / (Math.cos(lat * RAD) * cosDecl);
  if (cosOmega < -1 || cosOmega > 1) return null;
  const omega = Math.acos(cosOmega) / RAD;
  return {
    sunrise: new Date(fromJulian(transit - omega / 360)),
    sunset: new Date(fromJulian(transit + omega / 360)),
  };
}
