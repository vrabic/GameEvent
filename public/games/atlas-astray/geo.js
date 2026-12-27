// What the server and the browser both need to know about the globe.
const RADIUS = 6371; // km
const rad = Math.PI / 180;

/** The part of the world a map shows, and how fast the points fall with distance. */
export const MAPS = {
  europe: { title: 'Europe', west: -25, east: 45, south: 34, north: 72, falloff: 600 },
  world: { title: 'World', west: -180, east: 180, south: -56, north: 80, falloff: 1500 },
};

export const wrapLon = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180;

export function distance(lat1, lon1, lat2, lon2) {
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 2 * RADIUS * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Where you get when you go `km` from a place in the direction `bearing` (radians). */
export function travel(lat, lon, km, bearing) {
  const d = km / RADIUS;
  const p = lat * rad;
  const q = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(bearing));
  const l = Math.atan2(Math.sin(bearing) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(q));
  return [q / rad, wrapLon(lon + l / rad)];
}

/** Points along the shortest way between two places, as [lat, lon]. */
export function shortestWay(lat1, lon1, lat2, lon2, steps = 40) {
  const vector = (lat, lon) => [Math.cos(lat * rad) * Math.cos(lon * rad), Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad)];
  const a = vector(lat1, lon1);
  const b = vector(lat2, lon2);
  const angle = distance(lat1, lon1, lat2, lon2) / RADIUS;
  if (angle < 1e-6 || Math.PI - angle < 1e-6) return [[lat1, lon1], [lat2, lon2]];
  return Array.from({ length: steps + 1 }, (_, i) => {
    const s = Math.sin(angle * (1 - i / steps)) / Math.sin(angle);
    const t = Math.sin((angle * i) / steps) / Math.sin(angle);
    const [x, y, z] = a.map((v, j) => s * v + t * b[j]);
    return [Math.atan2(z, Math.hypot(x, y)) / rad, Math.atan2(y, x) / rad];
  });
}
