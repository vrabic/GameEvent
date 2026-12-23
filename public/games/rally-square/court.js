// Draws the court as a holographic table in perspective. The viewer's own side
// is always the near edge, so "left" and "right" mean the same for everybody.
import { BALL_R, CORNER, PADDLE_T, SIZE, rowDepth, toLocal, toWorld } from './rules.js';
import { COLORS } from './style.js';

const PADDLE_H = 26;
const TRAIL = 12; // positions
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createCourt(canvas) {
  const ctx = canvas.getContext('2d');
  const table = document.createElement('canvas'); // everything that stands still
  const sprites = new Map();
  const trails = new Map();
  let ratio = 1;
  let tableKey = '';
  let cam = { w: 1, h: 1, x: 0, y: 0, k: 0 };

  function resize(width, height) {
    ratio = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [canvas, table]) {
      c.width = Math.max(1, Math.round(width * ratio));
      c.height = Math.max(1, Math.round(height * ratio));
    }
    // On an upright phone the table is seen from further above, to use the height.
    const upright = height > width;
    const steep = upright ? Math.max(0.72, Math.min(1.2, (height * 0.8) / (width * 0.93))) : 0.72;
    const w = Math.max(50, Math.min(width * 0.93, (height * 0.88) / steep));
    const h = w * steep;
    cam = { w, h, k: upright ? 0.2 : 0.42, x: width / 2, y: (height + h) / 2 + h * 0.01 };
    tableKey = '';
  }

  // Court position as the viewer sees it (u to the right, d away, z up) to pixels.
  function project(u, d, z = 0) {
    const far = d / SIZE;
    const scale = 1 / (1 + cam.k * far);
    return [
      cam.x + (u / SIZE - 0.5) * cam.w * scale,
      cam.y - cam.h * far * (1 + cam.k) * scale - (z / SIZE) * cam.w * scale,
      scale * (cam.w / SIZE),
    ];
  }

  function fill(g, points, color, alpha = 1) {
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.beginPath();
    for (const [x, y] of points) g.lineTo(x, y);
    g.closePath();
    g.fill();
  }

  function line(g, points, color, width, alpha = 1) {
    g.globalAlpha = alpha;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    for (const [x, y] of points) g.lineTo(x, y);
    g.stroke();
  }

  // Footprint of a box given in the frame of one side, in the viewer's frame.
  function footprint(side, view, u, d, w, depth) {
    const [x, y] = toWorld((side - view + 4) % 4, u, d);
    const turned = (side - view) % 2 !== 0;
    const hw = (turned ? depth : w) / 2;
    const hd = (turned ? w : depth) / 2;
    return { l: x - hw, r: x + hw, n: SIZE - y - hd, f: SIZE - y + hd };
  }

  // A glass box: a glow on the table, the faces that can be seen, a bright top.
  function box(g, { l, r, n, f }, height, color, top, solid = 1) {
    const base = [project(l, n), project(r, n), project(r, f), project(l, f)];
    g.lineJoin = 'round';
    for (const [width, alpha] of [[40, 0.05], [27, 0.06], [16, 0.08], [7, 0.12]]) {
      line(g, [...base, base[0], base[1]], color, width * base[0][2], alpha);
    }
    const inner = (l + r) / 2 < SIZE / 2 ? r : l;
    fill(g, [project(inner, n), project(inner, f), project(inner, f, height), project(inner, n, height)], color, 0.45 * solid);
    fill(g, [project(l, n), project(r, n), project(r, n, height), project(l, n, height)], color, 0.62 * solid);
    const lid = [project(l, n, height), project(r, n, height), project(r, f, height), project(l, f, height)];
    fill(g, lid, top, solid);
    line(g, [...lid, lid[0]], '#ffffff', 1, 0.55);
  }

  function drawTable(court, scores, view) {
    const g = table.getContext('2d');
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, table.width, table.height);

    const corners = [project(0, 0), project(SIZE, 0), project(SIZE, SIZE), project(0, SIZE)];
    // The edge of the table gives it thickness.
    const edge = cam.w * 0.022;
    const [a, b] = corners;
    fill(g, [a, b, [b[0], b[1] + edge], [a[0], a[1] + edge]], '#0b3a4b');
    const surface = g.createLinearGradient(0, corners[2][1], 0, a[1]);
    surface.addColorStop(0, '#10323f');
    surface.addColorStop(1, '#13202a');
    fill(g, corners, surface);
    for (let i = 1; i < 10; i++) {
      line(g, [project(i * 100, 0), project(i * 100, SIZE)], '#8fdcf5', 1, i === 5 ? 0.34 : 0.1);
      line(g, [project(0, i * 100), project(SIZE, i * 100)], '#8fdcf5', 1, i === 5 ? 0.34 : 0.1);
    }
    const ring = Array.from({ length: 61 }, (_, i) => project(SIZE / 2 + Math.cos((i / 30) * Math.PI) * 90, SIZE / 2 + Math.sin((i / 30) * Math.PI) * 90));
    line(g, ring, '#8fdcf5', 1.5, 0.5);
    line(g, [...corners, a], '#8fdcf5', 1, 0.45);

    for (let side = 0; side < 4; side++) {
      const goal = court.sides.includes(side);
      const { l, r, n, f } = footprint(side, view, SIZE / 2, goal ? 50 : 0, SIZE - 2 * court.corner, goal ? 100 : 0);
      if (!goal) continue;
      fill(g, [project(l, n), project(r, n), project(r, f), project(l, f)], COLORS[side], 0.13);
    }
    // Far things first, so that near ones cover them.
    const boxes = [];
    for (let side = 0; side < 4; side++) {
      if (!court.sides.includes(side)) boxes.push(footprint(side, view, SIZE / 2, -7, SIZE, 14));
      else if (court.corner) boxes.push(footprint(side, view, CORNER / 2, CORNER / 2, CORNER, CORNER));
    }
    boxes.sort((p, q) => q.n - p.n);
    for (const each of boxes) box(g, each, 30, '#8fdcf5', '#2b6379', 0.9);

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const side of court.sides) {
      const [wx, wy] = toWorld((side - view + 4) % 4, SIZE / 2, 270);
      const [x, y, scale] = project(wx, SIZE - wy);
      const size = Math.round(120 * scale);
      g.font = `600 ${size}px 'Albert Sans', Archivo, Arial, sans-serif`;
      const text = String(scores[side]);
      g.globalAlpha = 0.35;
      g.fillStyle = '#0b3a4b';
      for (let i = 4; i > 0; i--) g.fillText(text, x, y + i * size * 0.018);
      g.globalAlpha = 0.6;
      g.fillStyle = COLORS[side];
      g.fillText(text, x, y);
    }
    g.globalAlpha = 1;
  }

  // Soft round lights are painted once per colour and size, then reused.
  function light(color) {
    if (!sprites.has(color)) {
      const sprite = document.createElement('canvas');
      sprite.width = sprite.height = 128;
      const g = sprite.getContext('2d');
      const glow = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      glow.addColorStop(0, `${color}cc`);
      glow.addColorStop(0.3, `${color}55`);
      glow.addColorStop(1, `${color}00`);
      g.fillStyle = glow;
      g.fillRect(0, 0, 128, 128);
      const ball = g.createRadialGradient(59, 58, 1, 64, 64, 21);
      ball.addColorStop(0, '#ffffff');
      ball.addColorStop(0.5, '#ffffff');
      ball.addColorStop(1, color);
      g.fillStyle = ball;
      g.beginPath();
      g.arc(64, 64, 20, 0, Math.PI * 2);
      g.fill();
      sprites.set(color, sprite);
    }
    return sprites.get(color);
  }

  function drawBall(ball, view, still) {
    const [u, d] = toLocal(view, ball.x, ball.y);
    const color = ball.last === null ? '#ffffff' : COLORS[ball.last];
    if (!still && !(ball.wait > 0)) {
      const trail = trails.get(ball.id) ?? [];
      trails.set(ball.id, trail);
      trail.push([u, d]);
      if (trail.length > TRAIL) trail.shift();
      ctx.lineCap = 'butt';
      for (let i = 1; i < trail.length; i++) {
        const from = project(...trail[i - 1], BALL_R);
        line(ctx, [from, project(...trail[i], BALL_R)], color, (i / trail.length) * BALL_R * 1.5 * from[2], (i / trail.length) * 0.4);
      }
    }
    const [x, y, scale] = project(u, d, BALL_R);
    const size = (BALL_R * scale * 128) / 20;
    // Before it starts, a ball grows out of the middle.
    const grown = Math.max(0.2, 1 - Math.max(0, ball.wait) / 1.1);
    const outside = Math.max(0, -Math.min(ball.x, ball.y, SIZE - ball.x, SIZE - ball.y));
    ctx.globalAlpha = Math.max(0, 1 - outside / 90);
    ctx.drawImage(light(color), x - (size * grown) / 2, y - (size * grown) / 2, size * grown, size * grown);
  }

  // A curtain of light over the side that let a ball through.
  function drawFlash({ side, left }, court, view) {
    const { l, r, n, f } = footprint(side, view, SIZE / 2, 0, SIZE - 2 * court.corner, 0);
    const height = 170 * (1 - (1 - left) ** 3);
    const near = [project(l, n), project(r, f)];
    const top = [project(l, n, height), project(r, f, height)];
    const shine = ctx.createLinearGradient(0, near[0][1], 0, Math.min(top[0][1], top[1][1]));
    shine.addColorStop(0, COLORS[side]);
    shine.addColorStop(1, `${COLORS[side]}00`);
    fill(ctx, [near[0], near[1], top[1], top[0]], shine, 0.85 * left);
  }

  /** state: { court, scores, paddles, balls, me, view, flash: { side, left: 1..0 } | null } */
  function draw({ court, scores, paddles, balls, me, view, flash }) {
    const key = [view, court.corner, scores, document.fonts?.status].join();
    if (key !== tableKey) { drawTable(court, scores, view); tableKey = key; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(table, 0, 0);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    if (flash) drawFlash(flash, court, view);
    const things = paddles.map((p) => {
      const place = footprint(p.side, view, p.u, rowDepth(p.row), p.length, PADDLE_T);
      const own = p.id === me;
      return { near: place.n, draw: () => box(ctx, place, PADDLE_H, COLORS[p.side], own ? '#ffffff' : COLORS[p.side]) };
    });
    const still = calm();
    for (const ball of balls) things.push({ near: toLocal(view, ball.x, ball.y)[1], draw: () => drawBall(ball, view, still) });
    things.sort((a, b) => b.near - a.near);
    for (const thing of things) thing.draw();
    for (const id of trails.keys()) if (!balls.some((b) => b.id === id)) trails.delete(id);

    // A bright bar on the table's edge shows where your own paddle is.
    const own = paddles.find((p) => p.id === me);
    if (own) {
      const [x, y] = project(own.u, 0);
      const s = Math.max(7, cam.w * 0.013);
      fill(ctx, [[x, y + s * 0.4], [x + s, y + s * 1.7], [x - s, y + s * 1.7]], '#ffffff');
    }
    ctx.globalAlpha = 1;
  }

  /** Position along the viewer's wall for a pointer position on the page. */
  function wallPosition(clientX, row) {
    const [, , scale] = project(0, rowDepth(row));
    return SIZE / 2 + (clientX - canvas.getBoundingClientRect().left - cam.x) / scale;
  }

  return { draw, resize, wallPosition };
}
