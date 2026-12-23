// Small 3D shapes, drawn with flat shading on a plain 2D canvas.

const PHI = (1 + Math.sqrt(5)) / 2;
const unit = ([x, y, z]) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };

function icosahedron() {
  const v = [];
  for (const a of [-1, 1]) for (const b of [-PHI, PHI]) v.push([0, a, b], [a, b, 0], [b, 0, a]);
  const faces = [];
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) {
    const near = (p, q) => Math.hypot(...v[p].map((n, c) => n - v[q][c])) < 2.01;
    if (near(i, j) && near(j, k) && near(i, k)) faces.push([i, j, k]);
  }
  return { points: v.map(unit), faces };
}

function subdivide({ points, faces }) {
  const out = [...points];
  const known = new Map();
  const middle = (i, j) => {
    const key = i < j ? `${i},${j}` : `${j},${i}`;
    if (!known.has(key)) known.set(key, out.push(unit(points[i].map((n, c) => n + points[j][c]))) - 1);
    return known.get(key);
  };
  return {
    points: out,
    faces: faces.flatMap(([a, b, c]) => {
      const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
      return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]];
    }),
  };
}

/** Turns every face so that it looks away from the centre. */
function outward({ points, faces }) {
  return {
    points,
    faces: faces.map(([a, b, c]) => {
      const n = normal(points[a], points[b], points[c]);
      const m = [0, 1, 2].map((i) => points[a][i] + points[b][i] + points[c][i]);
      return n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0 ? [a, c, b] : [a, b, c];
    }),
  };
}

function normal(a, b, c) {
  const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

function rock(seed) {
  const ball = subdivide(icosahedron());
  const dents = Array.from({ length: 5 }, (_, i) => {
    const r = (n) => { const x = Math.sin((seed * 31 + i * 7 + n) * 127.1) * 43758.5453; return x - Math.floor(x); };
    return { at: unit([r(1) - 0.5, r(2) - 0.5, r(3) - 0.5]), depth: 0.12 + r(4) * 0.22 };
  });
  return outward({
    faces: ball.faces,
    points: ball.points.map((p, i) => {
      let size = 1.06 + Math.sin(i * 12.9 + seed * 5) * 0.06;
      for (const d of dents) size -= d.depth * Math.max(0, p[0] * d.at[0] + p[1] * d.at[1] + p[2] * d.at[2]) ** 3;
      return p.map((n) => n * size);
    }),
  });
}

export const ROCKS = [1, 2, 3, 4, 5, 6].map(rock);

// Nose towards +x, belly towards -z.
export const SHIP = outward({
  points: [[1.35, 0, 0], [-0.9, 0.95, -0.12], [-0.9, -0.95, -0.12], [-0.45, 0, 0.5], [-0.55, 0, -0.2]],
  faces: [[0, 1, 3], [0, 3, 2], [1, 4, 3], [2, 3, 4], [0, 4, 1], [0, 2, 4]],
});

export const GEM = outward({
  points: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
  faces: [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [0, 2, 5], [2, 1, 5], [1, 3, 5], [3, 0, 5]],
});

/** Turns around x (roll), then y (pitch), then z (heading). */
export function rotation(roll, pitch, yaw) {
  const [sr, cr, sp, cp, sy, cy] = [Math.sin(roll), Math.cos(roll), Math.sin(pitch), Math.cos(pitch), Math.sin(yaw), Math.cos(yaw)];
  return [
    cy * cp, cy * sp * sr - sy * cr, cy * sp * cr + sy * sr,
    sy * cp, sy * sp * sr + cy * cr, sy * sp * cr - cy * sr,
    -sp, cp * sr, cp * cr,
  ];
}

const LIGHT = unit([-0.55, -0.7, 0.75]);
const DEPTH = 7; // the smaller, the stronger the perspective

/** ramp: colours from shadow to light. */
export function drawMesh(ctx, mesh, x, y, size, m, ramp, edge) {
  const p = mesh.points.map(([a, b, c]) => [
    m[0] * a + m[1] * b + m[2] * c, m[3] * a + m[4] * b + m[5] * c, m[6] * a + m[7] * b + m[8] * c,
  ]);
  ctx.lineWidth = Math.max(0.6, size * 0.02);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = edge;
  const at = (i) => { const k = size * DEPTH / (DEPTH - p[i][2]); return [x + p[i][0] * k, y + p[i][1] * k]; };
  const front = [];
  for (const f of mesh.faces) {
    const n = normal(p[f[0]], p[f[1]], p[f[2]]);
    if (n[2] > 0.02) front.push([p[f[0]][2] + p[f[1]][2] + p[f[2]][2], f, n]);
  }
  front.sort((a, b) => a[0] - b[0]);
  for (const [, f, n] of front) {
    const light = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
    ctx.fillStyle = ramp[Math.min(ramp.length - 1, Math.floor(light * ramp.length))];
    ctx.beginPath();
    ctx.moveTo(...at(f[0])); ctx.lineTo(...at(f[1])); ctx.lineTo(...at(f[2]));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Blends a few key colours into a smooth ramp. */
export function ramp(keys, steps = 14) {
  const stops = keys.map(rgb);
  return Array.from({ length: steps }, (_, i) => {
    const t = (i / (steps - 1)) * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(t));
    return `rgb(${stops[k].map((n, c) => Math.round(n + (stops[k + 1][c] - n) * (t - k))).join(' ')})`;
  });
}
