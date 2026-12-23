// Draws a course as a solid thing in space: a tilted slab with walls standing
// on it. All drawing is done on a flat canvas with an own small projection.
import { FIELD } from './courses.js';
import { ARM, BALL, HOLE, HUB, PORTAL, TICKS, gateAt } from './sim.js';

const WALL_HEIGHT = 30;
const SLAB = 34;
const PIECE = 70; // walls are cut up this short, so that balls can stand in between
const EYE = 2600; // distance of the camera

const BLUE_LOOK = { floor: ['#1b5a70', '#0d2a38'], line: '#8fdcf5', top: '#8fdcf5', lit: '#2f9cc4', dim: '#0f5672', slab: '#0b3a4b' };
const WARM_LOOK = { floor: ['#48505b', '#1d242b'], line: '#f8d2b0', top: '#f8b98e', lit: '#e07a3d', dim: '#8d4522', slab: '#5e2f18' };
const PORTALS = ['#8fdcf5', '#ffb27d', '#c9b3ff'];

const TAU = Math.PI * 2;
const smooth = (t) => t * t * (3 - 2 * t);
const around = (x, y, r, n = 32) => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * TAU) * r, y + Math.sin((i / n) * TAU) * r]);
function rounded(x, y, w, h, r = 18) {
  const corners = [[x + w - r, y + h - r, 0], [x + r, y + h - r, 1], [x + r, y + r, 2], [x + w - r, y + r, 3]];
  return corners.flatMap(([cx, cy, q]) => [0, 1, 2, 3, 4].map((i) => {
    const a = (q + i / 4) * (Math.PI / 2);
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  }));
}
/** The outline of a line with thickness. */
function plank(x1, y1, x2, y2, r) {
  const d = Math.hypot(x2 - x1, y2 - y1);
  const nx = (-(y2 - y1) / d) * r;
  const ny = ((x2 - x1) / d) * r;
  return [[x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x2 - nx, y2 - ny], [x2 + nx, y2 + ny]];
}

/** Turns places on the course into places on the screen and back. */
export function createCamera() {
  let quarter = false;
  let sin = 0;
  let cos = 1;
  let size = 1;
  let left = 0;
  let top = 0;
  const flat = (x, y) => (quarter ? [y - FIELD.h / 2, FIELD.w / 2 - x] : [x - FIELD.w / 2, y - FIELD.h / 2]);
  const raw = (x, y, z) => {
    const [u, v] = flat(x, y);
    const d = 1 - (v * sin + z * cos) / EYE;
    return [u / d, (v * cos - z * sin) / d, 1 / d];
  };
  return {
    /** Fits the course into a part of the screen, turned by 90 degrees if that is taller than wide. */
    aim({ x, y, w, h }, tilt) {
      quarter = h > w;
      sin = Math.sin(tilt);
      cos = Math.cos(tilt);
      const edges = [60, FIELD.w - 60].flatMap((a) => [60, FIELD.h - 60].flatMap((b) => [raw(a, b, WALL_HEIGHT), raw(a, b, -SLAB)]));
      const xs = edges.map((e) => e[0]);
      const ys = edges.map((e) => e[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      size = Math.min(w / (x1 - x0), h / (y1 - y0));
      left = x + w / 2 - ((x0 + x1) / 2) * size;
      top = y + h / 2 - ((y0 + y1) / 2) * size;
    },
    /** [x, y, pixels per unit] */
    see(x, y, z = 0) {
      const [a, b, s] = raw(x, y, z);
      return [left + a * size, top + b * size, s * size];
    },
    /** The place on the ground under a point of the screen. */
    ground(px, py) {
      const b = (py - top) / size;
      const v = b / (cos + (b * sin) / EYE);
      const u = ((px - left) / size) * (1 - (v * sin) / EYE);
      return quarter ? [FIELD.w / 2 - v, u + FIELD.h / 2] : [u + FIELD.w / 2, v + FIELD.h / 2];
    },
    depth: (x, y) => flat(x, y)[1],
    /** Does a side that faces (nx, ny) at (x, y) show? */
    faces(x, y, nx, ny) {
      const [u, v] = flat(x, y);
      const [a, b] = quarter ? [ny, -nx] : [nx, ny];
      return -u * a + (EYE * sin - v) * b > 0;
    },
    /** How a direction on a rolling ball looks from here: [right, down, towards us]. */
    turn(x, y, z) {
      const [u, v] = quarter ? [y, -x] : [x, y];
      return [u, v * cos - z * sin, v * sin + z * cos];
    },
  };
}

export function createRenderer(course, number) {
  const look = number % 2 ? WARM_LOOK : BLUE_LOOK;
  const camera = createCamera();
  const backdrop = document.createElement('canvas');
  const flashes = course.bumpers.map(() => 0);
  const sprites = new Map();
  let ctx = null; // where the helpers below draw to

  const hill = (x, y) => {
    let z = 0;
    for (const p of course.pulls) {
      const t = 1 - (Math.hypot(x - p.x, y - p.y) - p.flat) / (p.r - p.flat);
      if (t > 0) z += smooth(Math.min(1, t)) * (p.force < 0 ? 75 : -46);
    }
    return z;
  };
  const see = (x, y, z = 0) => camera.see(x, y, z + hill(x, y));

  const pieces = [];
  for (const w of course.walls) {
    const n = Math.ceil(Math.hypot(w.x2 - w.x1, w.y2 - w.y1) / PIECE);
    for (let i = 0; i < n; i++) {
      const at = (t) => [w.x1 + (w.x2 - w.x1) * t, w.y1 + (w.y2 - w.y1) * t];
      const [a, b] = [at(i / n), at((i + 1) / n)];
      pieces.push({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, shape: plank(...a, ...b, w.r), open: true });
    }
    for (const [x, y] of [[w.x1, w.y1], [w.x2, w.y2]]) pieces.push({ x, y, shape: around(x, y, w.r, 12) });
  }

  function trace(points, z = 0, close = true) {
    ctx.beginPath();
    for (const [x, y] of points) { const [a, b] = see(x, y, z); ctx.lineTo(a, b); }
    if (close) ctx.closePath();
  }

  // A solid with straight sides. Points run either way round. An open one is
  // a plank whose two ends are hidden by what comes next.
  function prism(points, from, to, { top, lit, dim }, open = false) {
    let area = 0;
    points.forEach(([x, y], i) => { const [a, b] = points[(i + 1) % points.length]; area += x * b - a * y; });
    const way = area > 0 ? 1 : -1;
    points.forEach(([x, y], i) => {
      if (open && i % 2 === 0) return;
      const [a, b] = points[(i + 1) % points.length];
      const nx = (b - y) * way;
      const ny = (x - a) * way;
      if (!camera.faces(x, y, nx, ny)) return;
      const [sideways, down] = camera.turn(nx, ny, 0);
      ctx.fillStyle = down > Math.abs(sideways) * 0.7 ? lit : dim;
      ctx.beginPath();
      for (const [px, py, pz] of [[x, y, from], [a, b, from], [a, b, to], [x, y, to]]) { const [sx, sy] = see(px, py, pz); ctx.lineTo(sx, sy); }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ctx.fillStyle; // closes the hairline to the next piece
      ctx.lineWidth = 1;
      ctx.stroke();
    });
    trace(points, to);
    ctx.fillStyle = top;
    ctx.fill();
    ctx.strokeStyle = top;
    ctx.stroke();
  }

  function drawZone(z) {
    const shape = z.r === undefined ? rounded(z.x, z.y, z.w, z.h) : around(z.x, z.y, z.r, 40);
    const [cx, cy] = z.r === undefined ? [z.x + z.w / 2, z.y + z.h / 2] : [z.x, z.y];
    const colors = {
      sand: ['#e7bd92', '#f8d2b0'], ice: ['rgb(190 236 250 / .42)', 'rgb(255 255 255 / .8)'], water: ['#062c4f', '#3aa6ff'],
    }[z.kind];
    trace(shape);
    ctx.fillStyle = colors[0];
    ctx.fill();
    ctx.strokeStyle = colors[1];
    ctx.lineWidth = 2 * camera.see(cx, cy)[2];
    ctx.stroke();
    ctx.save();
    ctx.clip();
    const w = z.w ?? z.r * 2;
    const h = z.h ?? z.r * 2;
    const x0 = cx - w / 2;
    const y0 = cy - h / 2;
    if (z.kind === 'sand') {
      ctx.fillStyle = 'rgb(140 84 46 / .5)';
      for (let i = 0; i < (w * h) / 130; i++) { // scattered, but the same every time
        const [a, b, s] = see(x0 + ((i * 0.618034) % 1) * w, y0 + ((i * 0.754878) % 1) * h);
        ctx.fillRect(a, b, 2 * s, 2 * s);
      }
    } else if (z.kind === 'ice') {
      ctx.strokeStyle = 'rgb(255 255 255 / .28)';
      for (let i = -h; i < w; i += 70) {
        ctx.lineWidth = (i % 140 ? 9 : 3) * see(cx, cy)[2];
        trace([[x0 + i, y0 + h], [x0 + i + h, y0]], 0, false);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function paintBackdrop(width, height) {
    backdrop.width = width;
    backdrop.height = height;
    ctx = backdrop.getContext('2d');
    ctx.lineJoin = 'round';
    // the slab: its underside, its sides, its surface
    for (const points of course.floors) {
      ctx.save();
      ctx.shadowColor = look.line;
      ctx.shadowBlur = 40 * see(800, 450)[2];
      trace(points, -SLAB);
      ctx.fillStyle = look.slab;
      ctx.fill();
      ctx.restore();
      prism(points, -SLAB, 0, { top: look.floor[1], lit: look.slab, dim: look.slab });
      const [, far] = [see(80, 80), see(1520, 80), see(80, 820), see(1520, 820)].reduce(([lo, hi], [, y]) => [Math.min(lo, y), Math.max(hi, y)], [Infinity, -Infinity]);
      const near = Math.min(see(80, 80)[1], see(1520, 80)[1]);
      const fill = ctx.createLinearGradient(0, near, 0, far);
      fill.addColorStop(0, look.floor[1]);
      fill.addColorStop(1, look.floor[0]);
      trace(points);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.save();
      ctx.clip();
      for (const p of course.pulls) {
        for (let k = 1; k <= 9; k++) {
          trace(around(p.x, p.y, p.flat + (p.r - p.flat) * (1 - k / 10), 40));
          ctx.fillStyle = p.force < 0 ? 'rgb(241 130 67 / .13)' : 'rgb(6 14 24 / .16)';
          ctx.fill();
        }
      }
      ctx.strokeStyle = look.line;
      ctx.globalAlpha = 0.2;
      ctx.lineWidth = 1.3 * see(800, 450)[2];
      const bent = course.pulls.length > 0;
      const run = (n) => Array.from({ length: (bent ? n / 20 : 1) + 1 }, (_, i) => i * (bent ? 20 : n));
      for (let x = 80; x <= 1520; x += 60) { trace(run(900).map((y) => [x, y]), 0, false); ctx.stroke(); }
      for (let y = 30; y <= 870; y += 60) { trace(run(1600).map((x) => [x, y]), 0, false); ctx.stroke(); }
      ctx.restore();
    }
    course.zones.forEach(drawZone);
    for (const b of course.belts) {
      trace(rounded(b.x, b.y, b.w, b.h, 10));
      ctx.fillStyle = 'rgb(9 14 18 / .55)';
      ctx.fill();
      ctx.strokeStyle = 'rgb(255 255 255 / .25)';
      ctx.lineWidth = 2 * see(b.x, b.y)[2];
      ctx.stroke();
    }
    trace(around(course.tee.x, course.tee.y, 34));
    ctx.fillStyle = 'rgb(255 255 255 / .1)';
    ctx.fill();
    ctx.strokeStyle = 'rgb(255 255 255 / .6)';
    ctx.lineWidth = 2 * see(course.tee.x, course.tee.y)[2];
    ctx.stroke();
    ctx.fillStyle = 'rgb(0 0 0 / .32)'; // shadows of the walls
    for (const p of pieces) { trace(p.shape.map(([x, y]) => [x + 9, y + 12])); ctx.fill(); }
    pieces.sort((a, b) => camera.depth(a.x, a.y) - camera.depth(b.x, b.y));
    pieces.forEach(drawPiece);
  }
  const drawPiece = (p) => prism(p.shape, 0, WALL_HEIGHT, look, p.open);

  // ---- things that move or glow

  function drawBelts(time) {
    ctx.lineCap = 'round';
    for (const b of course.belts) {
      const strong = Math.hypot(b.px, b.py);
      const [dx, dy] = [b.px / strong, b.py / strong];
      const long = Math.abs(dx) * b.w + Math.abs(dy) * b.h;
      const wide = Math.abs(dy) * b.w + Math.abs(dx) * b.h;
      const [cx, cy] = [b.x + b.w / 2, b.y + b.h / 2];
      ctx.lineWidth = 7 * see(cx, cy)[2];
      for (let d = (time * 110) % 65; d < long; d += 65) {
        const fade = Math.min(1, d / 50, (long - d) / 50);
        ctx.strokeStyle = `rgb(241 130 67 / ${0.75 * fade})`;
        for (const side of [-wide / 4, wide / 4]) {
          const at = (along, across) => [cx + dx * (along - long / 2) - dy * across, cy + dy * (along - long / 2) + dx * across];
          trace([at(d - 18, side - 30), at(d, side), at(d - 18, side + 30)], 0, false);
          ctx.stroke();
        }
      }
    }
  }

  function drawWaves(time) {
    ctx.strokeStyle = 'rgb(143 220 245 / .55)';
    for (const z of course.zones) {
      if (z.kind !== 'water') continue;
      const cx = z.x + (z.w ?? 0) / 2;
      const cy = z.y + (z.h ?? 0) / 2;
      ctx.lineWidth = 2 * see(cx, cy)[2];
      for (let k = 0; k < 3; k++) {
        const t = (time * 0.35 + k / 3) % 1;
        ctx.globalAlpha = 1 - t;
        trace(z.r ? around(z.x, z.y, z.r * t) : rounded(cx - (z.w / 2) * t, cy - (z.h / 2) * t, z.w * t, z.h * t, 18 * t));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawPortals(time) {
    course.portals.forEach((p, i) => {
      const color = PORTALS[(i >> 1) % PORTALS.length];
      const s = see(p.x, p.y)[2];
      trace(around(p.x, p.y, PORTAL + 5));
      ctx.fillStyle = 'rgb(5 8 14 / .9)';
      ctx.fill();
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = 18 * s;
      ctx.strokeStyle = color;
      ctx.lineWidth = 5 * s;
      ctx.stroke();
      ctx.restore();
      ctx.lineWidth = 3 * s;
      for (let k = 0; k < 3; k++) {
        const spiral = Array.from({ length: 12 }, (_, n) => {
          const a = time * 3 * (i % 2 ? -1 : 1) + (k / 3) * TAU + n * 0.2;
          return [p.x + Math.cos(a) * n * 2.6, p.y + Math.sin(a) * n * 2.6];
        });
        trace(spiral, 0, false);
        ctx.stroke();
      }
    });
  }

  function drawHole(time) {
    const { x, y } = course.hole;
    const s = see(x, y)[2];
    ctx.lineWidth = 2.5 * s;
    ctx.strokeStyle = '#f18243';
    for (let k = 0; k < 2; k++) {
      const t = (time * 0.5 + k / 2) % 1;
      ctx.globalAlpha = (1 - t) * 0.7;
      trace(around(x, y, HOLE + 4 + t * 34));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    trace(around(x, y, HOLE));
    ctx.fillStyle = '#05080b';
    ctx.fill();
    ctx.lineWidth = 4 * s;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
  }

  function drawFlag(time) {
    const { x, y } = course.hole;
    const [fx, fy, s] = see(x, y);
    const [tx, ty] = see(x, y, 150);
    const beam = ctx.createLinearGradient(fx, fy, tx, ty);
    beam.addColorStop(0, 'rgb(241 130 67 / .45)');
    beam.addColorStop(1, 'rgb(241 130 67 / 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(fx - HOLE * s, fy);
    ctx.lineTo(tx - HOLE * 1.7 * s, ty);
    ctx.lineTo(tx + HOLE * 1.7 * s, ty);
    ctx.lineTo(fx + HOLE * s, fy);
    ctx.fill();
    // Seen from above a pole would be a stub, so it leans out of the picture.
    const high = 92 * s;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3.5 * s;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx, fy - high);
    ctx.stroke();
    ctx.fillStyle = '#f18243';
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) ctx.lineTo(fx + i * 6.5 * s, fy - high + (Math.sin(time * 5 - i * 0.8) * i * 0.55) * s);
    for (let i = 8; i >= 0; i--) ctx.lineTo(fx + i * 6.5 * s, fy - high + (30 - i * 1.6 + Math.sin(time * 5 - i * 0.8) * i * 0.55) * s);
    ctx.fill();
  }

  const ORANGE = { top: '#ffb27d', lit: '#f18243', dim: '#a9552a' };
  const HOT = { top: '#ffffff', lit: '#ffd0ac', dim: '#f18243' };
  function drawBumper(b, i) {
    const hot = flashes[i] > 0.4;
    const s = see(b.x, b.y)[2];
    if (flashes[i] > 0) {
      trace(around(b.x, b.y, b.r + 10 + (1 - flashes[i]) * 40));
      ctx.strokeStyle = `rgb(248 210 176 / ${flashes[i]})`;
      ctx.lineWidth = 5 * s;
      ctx.stroke();
    }
    prism(around(b.x, b.y, b.r, 28), 0, 34, hot ? HOT : ORANGE);
    trace(around(b.x, b.y, b.r * 0.62), 34);
    ctx.fillStyle = hot ? '#f18243' : '#151a1e';
    ctx.fill();
    trace(around(b.x, b.y, b.r * 0.34), 34);
    ctx.fillStyle = '#f8d2b0';
    ctx.fill();
  }

  function drawPlanet(p, i) {
    const [x, y, s] = camera.see(p.x, p.y, p.r * 0.55 - 30);
    const r = p.r * s;
    const [light, dark] = [['#8fdcf5', '#0b4763'], ['#ffc79d', '#8d3f1c'], ['#d6c8ff', '#473a7d']][i % 3];
    const glow = ctx.createRadialGradient(x, y, r * 0.9, x, y, r * 1.45);
    glow.addColorStop(0, `${light}66`);
    glow.addColorStop(1, `${light}00`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.45, 0, TAU);
    ctx.fill();
    const body = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.05, x, y, r);
    body.addColorStop(0, '#fff');
    body.addColorStop(0.25, light);
    body.addColorStop(1, dark);
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = `${light}cc`;
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.35, r * 0.34, -0.35, -0.15, Math.PI + 0.15);
    ctx.stroke();
  }

  const STEEL = { top: '#ffffff', lit: '#c5cacb', dim: '#7c868d' };
  function drawRotor(r, seconds) {
    const arms = Array.from({ length: r.arms }, (_, i) => r.spin * seconds + (i / r.arms) * TAU)
      .map((a) => [Math.cos(a), Math.sin(a)])
      .sort((a, b) => camera.turn(...a, 0)[1] - camera.turn(...b, 0)[1]);
    for (const [cx, cy] of arms) {
      const shape = plank(r.x + cx * HUB * 0.5, r.y + cy * HUB * 0.5, r.x + cx * (r.reach + 4), r.y + cy * (r.reach + 4), ARM);
      trace(shape.map(([x, y]) => [x + 8, y + 11]));
      ctx.fillStyle = 'rgb(0 0 0 / .35)';
      ctx.fill();
      prism(shape, 4, 30, STEEL);
      trace(plank(r.x + cx * r.reach * 0.62, r.y + cy * r.reach * 0.62, r.x + cx * r.reach * 0.85, r.y + cy * r.reach * 0.85, ARM), 30);
      ctx.fillStyle = '#f18243';
      ctx.fill();
    }
    prism(around(r.x, r.y, HUB, 20), 0, 42, ORANGE);
  }

  function drawGate(g, seconds) {
    const at = gateAt(g, seconds);
    prism(plank(g.x1 + at.x, g.y1 + at.y, g.x2 + at.x, g.y2 + at.y, g.r + 2), 0, 36, STEEL);
  }

  // ---- balls

  function spriteOf(color) {
    if (sprites.has(color)) return sprites.get(color);
    const paint = (draw) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 96;
      const c = canvas.getContext('2d');
      c.beginPath();
      c.arc(48, 48, 46, 0, TAU);
      draw(c);
      c.fill();
      return canvas;
    };
    const sprite = {
      body: paint((c) => { c.fillStyle = color; }),
      shine: paint((c) => {
        const light = c.createRadialGradient(34, 28, 2, 48, 48, 47);
        light.addColorStop(0, 'rgb(255 255 255 / .95)');
        light.addColorStop(0.28, 'rgb(255 255 255 / .22)');
        light.addColorStop(0.6, 'rgb(0 0 0 / .06)');
        light.addColorStop(1, 'rgb(0 0 0 / .62)');
        c.fillStyle = light;
      }),
    };
    sprites.set(color, sprite);
    return sprite;
  }

  // b: { x, y, color, dots (points on the ball), trail, faint, sink }
  function drawBall(b) {
    const z = hill(b.x, b.y) + BALL - (b.sink ?? 0) * 40;
    const [x, y, s] = camera.see(b.x, b.y, z);
    const r = BALL * 1.12 * s * (1 - (b.sink ?? 0) * 0.5);
    ctx.globalAlpha = b.faint ?? 1;
    if (!b.sink) {
      const [gx, gy] = see(b.x + 7, b.y + 9);
      ctx.fillStyle = 'rgb(0 0 0 / .45)';
      ctx.beginPath();
      ctx.ellipse(gx, gy, r, r * 0.8, 0, 0, TAU);
      ctx.fill();
    }
    const { body, shine } = spriteOf(b.color);
    ctx.drawImage(body, x - r, y - r, r * 2, r * 2);
    ctx.fillStyle = 'rgb(15 19 23 / .55)';
    for (const dot of b.dots) {
      const [u, v, near] = camera.turn(...dot);
      if (near < 0.1) continue;
      ctx.beginPath();
      ctx.ellipse(x + u * r * 0.9, y + v * r * 0.9, r * 0.24 * near + 0.3, r * 0.24, Math.atan2(v, u), 0, TAU);
      ctx.fill();
    }
    ctx.drawImage(shine, x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  function drawTrail({ trail, color, x, y }) {
    if (trail.length < 2) return;
    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    let from = see(x, y, BALL * 0.5);
    for (let i = trail.length - 1; i >= 0; i--) {
      const to = see(trail[i][0], trail[i][1], BALL * 0.5);
      const t = (i + 1) / (trail.length + 1);
      ctx.globalAlpha = t * 0.5;
      ctx.lineWidth = BALL * 1.7 * t * to[2];
      ctx.beginPath();
      ctx.moveTo(from[0], from[1]);
      ctx.lineTo(to[0], to[1]);
      ctx.stroke();
      from = to;
    }
    ctx.globalAlpha = 1;
  }

  return {
    camera,
    see,
    flash(i) { flashes[i] = 1; },
    /** After the camera has moved or the window has changed. */
    refresh(width, height) { paintBackdrop(width, height); },
    /** overGround(ctx) draws on the ground, below everything that stands. */
    draw(target, { tick, dt, balls, overGround }) {
      ctx = target;
      const seconds = tick / TICKS;
      flashes.forEach((f, i) => { flashes[i] = Math.max(0, f - dt * 3.5); });
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, target.canvas.width, target.canvas.height);
      ctx.lineJoin = 'round';
      ctx.drawImage(backdrop, 0, 0);
      drawBelts(seconds);
      drawWaves(seconds);
      drawPortals(seconds);
      drawHole(seconds);
      balls.forEach(drawTrail);
      overGround(ctx);

      // Everything that stands or rolls, the far things first. Walls are in
      // the backdrop already; those in front of something are drawn again.
      const things = [
        ...course.bumpers.map((b, i) => ({ ...b, draw: () => drawBumper(b, i) })),
        ...course.planets.map((p, i) => ({ ...p, draw: () => drawPlanet(p, i) })),
        ...course.rotors.map((r) => ({ x: r.x, y: r.y, r: r.reach, draw: () => drawRotor(r, seconds) })),
        ...course.gates.map((g) => {
          const at = gateAt(g, seconds);
          return { x: (g.x1 + g.x2) / 2 + at.x, y: (g.y1 + g.y2) / 2 + at.y, r: Math.hypot(g.x2 - g.x1, g.y2 - g.y1) / 2, draw: () => drawGate(g, seconds) };
        }),
        ...balls.map((b) => ({ x: b.x, y: b.y, r: BALL, draw: () => drawBall(b) })),
      ];
      for (const t of things) t.depth = camera.depth(t.x, t.y);
      const front = pieces
        .map((p) => ({ depth: camera.depth(p.x, p.y), p, draw: () => drawPiece(p) }))
        .filter(({ depth, p }) => things.some((t) => depth > t.depth && Math.abs(p.x - t.x) < t.r + 75 && Math.abs(p.y - t.y) < t.r + 75));
      [...things, ...front].sort((a, b) => a.depth - b.depth).forEach((t) => t.draw());
      drawFlag(seconds);
    },
  };
}
