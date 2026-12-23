import { BALLAST, BLOCKS, H, HIDDEN, W, kindOf } from './rules.js';
import { SHADES, TINTS, createSprites, drawBlock, joinsOf } from './sprites.js';
import { joins } from './stage.js';

const ROWS = H - HIDDEN;
const DEEP = 0.89; // how much smaller the back wall is than the front

/** Places everything on the page. All sizes are CSS pixels. */
export function arrange({ w, h, count, big, touching, density }) {
  const snap = (v) => Math.floor(v * density) / density;
  if (big) {
    const minis = miniGrid({ x: 16, y: 52, w: w - 32, h: h - 60 }, count, 60);
    const last = minis.at(-1);
    const spare = h - 8 - (last.y + last.cell * ROWS + last.name + 8);
    return { minis: minis.map((m) => ({ ...m, y: m.y + Math.max(0, spare / 2) })), main: null };
  }
  if (w > h * 1.15) {
    const cell = snap(Math.min((h - 52 - 14) / ROWS, (w * 0.36) / W));
    const main = { cell, x: snap((w - cell * W) / 2), y: 52 };
    const gutter = Math.max(88, Math.min(140, cell * 3.2));
    const side = { y: 52, w: main.x - gutter - 14, h: h - 52 - (touching ? 88 : 10) };
    if (!touching) side.h -= 84; // for the news at the bottom
    const left = miniGrid({ ...side, x: 12 }, Math.ceil(count / 2), 15);
    return {
      main, gutter,
      minis: [
        ...left,
        ...miniGrid({ ...side, x: main.x + cell * W + gutter + 2 }, count - left.length, left[0]?.cell ?? 15),
      ],
      haunt: { x: main.x - gutter, y: main.y + cell * 10, w: gutter - 12, h: 72 },
      buttons: [[14, h - 76, 76, 62], [100, h - 76, 76, 62], [w - 176, h - 76, 76, 62], [w - 90, h - 76, 76, 62]],
    };
  }
  const lines = count > 10 ? 2 : 1;
  const strip = { x: 8, y: 48, w: w - 16, h: Math.min(lines * 74, h * 0.2) };
  const minis = miniGrid(strip, count, 8, lines);
  const top = Math.max(48, ...minis.map((m) => m.y + m.cell * ROWS + 6)) + 20;
  const bottom = touching ? 84 : 14;
  const cell = snap(Math.min((h - top - bottom) / ROWS, (w - 2 * 74) / W));
  const main = { cell, x: snap((w - cell * W) / 2), y: snap(top + (h - top - bottom - cell * ROWS) / 2) };
  const step = (w - 24 + 8) / 4;
  const haunt = touching ? { x: 12, y: h - 72, w: w - 24, h: 60 } : { x: 8, y: main.y + cell * 10, w: main.x - 20, h: 76 };
  return { main, gutter: main.x - 8, minis, haunt, buttons: [0, 1, 2, 3].map((i) => [12 + i * step, h - 72, step - 8, 60]) };
}

function miniGrid(area, count, most, lines) {
  let best = { cell: 0 };
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols);
    if (lines && rows !== lines) continue;
    const named = (cell) => (cell >= 5 ? Math.max(16, cell * 1.6) : 0);
    let cell = Math.min(most, (area.w / cols - 14) / W, (area.h / rows - 10) / ROWS);
    if (named(cell)) cell = Math.min(cell, Math.max(4.9, (area.h / rows - 10 - named(cell)) / ROWS));
    if (cell > best.cell) best = { cell, cols, rows, name: named(cell) };
  }
  const cell = Math.max(1.5, Math.floor(best.cell * 2) / 2);
  const width = Math.min(area.w / best.cols, cell * W + 34);
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / best.cols);
    const inRow = Math.min(best.cols, count - row * best.cols);
    return {
      cell, name: best.name,
      x: area.x + (area.w - inRow * width) / 2 + (i % best.cols) * width + (width - cell * W) / 2,
      y: area.y + row * (cell * ROWS + best.name + 10) + 2,
    };
  });
}

/** Draws the large field in depth: a glass shaft seen from the front. */
export function createField(density) {
  let sprites = null;
  let shaft = null;
  let size = 0;

  function prepare(cell) {
    if (size === cell) return;
    size = cell;
    sprites = createSprites(Math.round(cell * density));
    shaft = drawShaft(cell, density);
  }

  // The point where all depth runs together, in cells.
  const [eyeX, eyeY] = [W / 2, ROWS * 0.42];
  const back = (x, y) => [eyeX + (x - eyeX) * DEEP, eyeY + (y - eyeY) * DEEP];

  function face(g, cell, color, x0, y0, x1, y1) {
    const [bx0, by0] = back(x0, y0);
    const [bx1, by1] = back(x1, y1);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x0 * cell, y0 * cell);
    g.lineTo(x1 * cell, y1 * cell);
    g.lineTo(bx1 * cell, by1 * cell);
    g.lineTo(bx0 * cell, by0 * cell);
    g.fill();
  }

  /** The sides of one cell that face the eye. */
  function sides(g, cell, kind, joined, x, y) {
    const e = 0.04;
    const { side, dim } = SHADES[kind];
    const [x0, y0] = [x + (joined & 8 ? 0 : e), y + (joined & 1 ? 0 : e)];
    const [x1, y1] = [x + 1 - (joined & 2 ? 0 : e), y + 1 - (joined & 4 ? 0 : e)];
    if (!(joined & 2) && x1 < eyeX) face(g, cell, side, x1, y0, x1, y1);
    if (!(joined & 8) && x0 > eyeX) face(g, cell, side, x0, y0, x0, y1);
    if (!(joined & 1) && y0 > eyeY) face(g, cell, dim, x0, y0, x1, y0);
    if (!(joined & 4) && y1 < eyeY) face(g, cell, dim, x0, y1, x1, y1);
  }

  return {
    prepare,
    block: (g, kind, x, y, cell) => drawBlock(g, sprites, kind, x, y, cell),
    /** falling: { kind, turn, x, y, rest } or null. */
    draw(g, { cell, x, y }, stage, falling, time, dead) {
      prepare(cell);
      g.save();
      g.translate(x, y);
      g.drawImage(shaft.canvas, -shaft.margin, -shaft.margin, shaft.w, shaft.h);
      g.beginPath();
      g.rect(-2, -cell * 1.2, cell * W + 4, cell * (ROWS + 1.2) + 2);
      g.clip();
      if (dead) g.globalAlpha = 0.4;
      if (falling) beam(g, cell, falling);

      const shown = [];
      stage.cells.forEach((value, i) => {
        if (!value) return;
        const row = Math.floor(i / W);
        shown.push([i, kindOf(value), joins(stage.cells, i), i % W, row - HIDDEN - stage.offset(i), row]);
      });
      for (const [, kind, joined, cx, cy, row] of shown) if (!stage.isClearing(row)) sides(g, cell, kind, joined, cx, cy);
      const moving = falling ? BLOCKS[falling.kind].turns[falling.turn] : [];
      for (const [dx, dy] of moving) sides(g, cell, falling.kind, joinsOf(moving, dx, dy), falling.x + dx, falling.y + dy - HIDDEN);
      for (const [i, kind, joined, cx, cy, row] of shown) {
        const leaving = stage.clearingRow(row);
        if (leaving && kind !== BALLAST) g.globalAlpha = Math.max(0, 1 - leaving * 1.3);
        g.drawImage(sprites(kind, joined), cx * cell, cy * cell, cell, cell);
        if (!dead) g.globalAlpha = 1;
        const glow = stage.glow(i, time);
        if (glow) {
          g.fillStyle = `rgb(255 255 255 / ${glow * 0.55})`;
          g.fillRect(cx * cell, cy * cell, cell, cell);
        }
      }
      for (const [dx, dy] of moving) {
        g.drawImage(sprites(falling.kind, joinsOf(moving, dx, dy)), (falling.x + dx) * cell, (falling.y + dy - HIDDEN) * cell, cell, cell);
      }
      for (let row = HIDDEN; row < H; row++) {
        if (!stage.isClearing(row)) continue;
        // a blade of light from the middle outwards
        const p = stage.clearingRow(row);
        const half = (W / 2) * cell * Math.min(1, p * 2.4);
        g.fillStyle = `rgb(255 244 232 / ${1 - p})`;
        g.fillRect((W / 2) * cell - half, (row - HIDDEN + 0.5 - 0.5 * (1 - p)) * cell, half * 2, cell * (1 - p));
      }
      g.restore();
    },
  };

  /** Light below the falling block down to where it would land. */
  function beam(g, cell, { kind, turn, x, y, rest }) {
    if (rest === null) return;
    const lowest = new Map();
    for (const [dx, dy] of BLOCKS[kind].turns[turn]) lowest.set(dx, Math.max(dy, lowest.get(dx) ?? -9));
    for (const [dx, dy] of lowest) {
      const from = (y + dy + 1 - HIDDEN) * cell;
      const to = (rest + dy + 1 - HIDDEN) * cell;
      if (to > from) {
        const light = g.createLinearGradient(0, from, 0, to);
        light.addColorStop(0, `${TINTS[kind]}0a`);
        light.addColorStop(1, `${TINTS[kind]}4d`);
        g.fillStyle = light;
        g.fillRect((x + dx) * cell + 1, from, cell - 2, to - from);
      }
      g.fillStyle = TINTS[kind];
      g.fillRect((x + dx) * cell + 1, to - Math.max(2, cell * 0.1), cell - 2, Math.max(2, cell * 0.1));
    }
  }
}

function drawShaft(cell, density) {
  const margin = 24;
  const [w, h] = [cell * W + margin * 2, cell * ROWS + margin * 2];
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: Math.ceil(w * density), height: Math.ceil(h * density) });
  const g = canvas.getContext('2d');
  g.scale(density, density);
  g.translate(margin, margin);
  const [bw, bh] = [cell * W, cell * ROWS];
  const at = (x, y) => [W / 2 + (x - W / 2) * DEEP, ROWS * 0.42 + (y - ROWS * 0.42) * DEEP].map((v) => v * cell);
  g.fillStyle = 'rgb(10 18 25 / .9)';
  g.fillRect(0, 0, bw, bh);
  const glow = g.createLinearGradient(0, 0, 0, bh);
  glow.addColorStop(0, 'rgb(0 122 165 / .05)');
  glow.addColorStop(1, 'rgb(0 122 165 / .38)');
  g.fillStyle = glow;
  g.fillRect(0, 0, bw, bh);
  const line = (a, b) => { g.moveTo(...a); g.lineTo(...b); };
  g.lineWidth = 1;
  g.strokeStyle = 'rgb(90 190 225 / .17)';
  g.beginPath();
  for (let x = 0; x <= W; x++) { line(at(x, 0), at(x, ROWS)); line(at(x, ROWS), [x * cell, bh]); }
  for (let y = 0; y <= ROWS; y++) { line(at(0, y), at(W, y)); line(at(0, y), [0, y * cell]); line(at(W, y), [bw, y * cell]); }
  g.stroke();
  // Nothing may stay above this line.
  g.fillStyle = 'rgb(255 106 77 / .5)';
  g.fillRect(0, 0, bw, 2);
  g.shadowColor = 'rgb(90 190 225 / .9)';
  g.shadowBlur = 14 * density;
  g.strokeStyle = '#5abee1';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-1, 0);
  g.lineTo(-1, bh + 1);
  g.lineTo(bw + 1, bh + 1);
  g.lineTo(bw + 1, 0);
  g.stroke();
  return { canvas, margin, w, h };
}

/** One of the small fields, flat, on its own canvas so that it is redrawn only when it changes. */
export function drawMini(g, cell, stage, falling, density) {
  const c = cell * density;
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  const gap = c >= 8 ? 1 : 0;
  const box = (x, y, color, joined) => {
    g.fillStyle = color;
    const [x0, y0] = [Math.round(x * c), Math.round(y * c)];
    g.fillRect(x0, y0, Math.round((x + 1) * c) - x0 - (joined & 2 ? 0 : gap), Math.round((y + 1) * c) - y0 - (joined & 4 ? 0 : gap));
  };
  stage.cells.forEach((value, i) => {
    if (!value) return;
    const row = Math.floor(i / W);
    box(i % W, row - HIDDEN - stage.offset(i), stage.isClearing(row) ? '#ffffff' : TINTS[kindOf(value)], joins(stage.cells, i));
  });
  if (falling) for (const [dx, dy] of BLOCKS[falling.kind].turns[falling.turn]) box(falling.x + dx, falling.y + dy - HIDDEN, TINTS[falling.kind], 15);
}
