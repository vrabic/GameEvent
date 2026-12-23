// Everything that is painted on the canvas. One tile is 32 units wide; the
// caller sets the scale. Heights are faked by stacking slightly shifted layers.
import { BRICK, STEEL, TRENCH } from './shared.js';

export const TILE = 32;
const TAU = Math.PI * 2;
const EDGE = 9; // visible front side of a wall block

export function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function shade(hex, amount) {
  const target = amount < 0 ? 0 : 255;
  const mix = (at) => {
    const value = parseInt(hex.slice(at, at + 2), 16);
    return Math.round(value + (target - value) * Math.abs(amount));
  };
  return `rgb(${mix(1)} ${mix(3)} ${mix(5)})`;
}

/** A soft round light. Painted once per colour, because blurring every frame is slow. */
const glows = new Map();
export function drawGlow(g, color, x, y, radius, strength = 1) {
  if (!glows.has(color)) {
    const canvas = makeCanvas(64, 64);
    const c = canvas.getContext('2d');
    const light = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    light.addColorStop(0, color);
    light.addColorStop(1, `${color}00`);
    c.fillStyle = light;
    c.fillRect(0, 0, 64, 64);
    glows.set(color, canvas);
  }
  g.globalAlpha = strength;
  g.globalCompositeOperation = 'lighter';
  g.drawImage(glows.get(color), x - radius, y - radius, radius * 2, radius * 2);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
}

/** Floor, walls and trenches: everything that only changes when a brick breaks. */
export function drawArena(g, arena, brickHp) {
  const { w, h, tiles } = arena;
  const [width, height] = [w * TILE, h * TILE];
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : tiles[y * w + x]);
  const isBlock = (tile) => tile === STEEL || tile === BRICK;

  g.fillStyle = '#121a21';
  g.fillRect(0, 0, width, height);
  for (const [x, y, color] of [[0, height, '#007aa5'], [width, 0, '#a9552a']]) {
    const light = g.createRadialGradient(x, y, 0, x, y, width * 0.7);
    light.addColorStop(0, `${color}70`);
    light.addColorStop(1, `${color}00`);
    g.fillStyle = light;
    g.fillRect(0, 0, width, height);
  }
  g.strokeStyle = 'rgba(143,220,245,.09)';
  g.lineWidth = 1;
  g.beginPath();
  for (let x = 1; x < w; x++) { g.moveTo(x * TILE, 0); g.lineTo(x * TILE, height); }
  for (let y = 1; y < h; y++) { g.moveTo(0, y * TILE); g.lineTo(width, y * TILE); }
  g.stroke();

  const each = (paint) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) paint(at(x, y), x, y, x * TILE, y * TILE);
  };

  each((tile, x, y, px, py) => {
    if (tile !== TRENCH) return;
    g.fillStyle = '#05080b';
    g.fillRect(px, py, TILE, TILE);
    if (at(x, y - 1) !== TRENCH) {
      const wall = g.createLinearGradient(0, py, 0, py + 14);
      wall.addColorStop(0, '#0f5673');
      wall.addColorStop(1, '#05080b');
      g.fillStyle = wall;
      g.fillRect(px, py, TILE, 14);
    }
    g.strokeStyle = '#5abee1';
    g.lineWidth = 1.5;
    outline(g, px, py, TILE, TILE, (dx, dy) => at(x + dx, y + dy) !== TRENCH);
  });

  // Shadows first, so that they never fall on a neighbouring block.
  g.fillStyle = 'rgba(0,0,0,.38)';
  each((tile, x, y, px, py) => isBlock(tile) && g.fillRect(px + 5, py + 6, TILE, TILE));

  each((tile, x, y, px, py) => {
    if (!isBlock(tile)) return;
    const same = (dx, dy) => at(x + dx, y + dy) === tile;
    const front = !isBlock(at(x, y + 1));
    const steel = tile === STEEL;
    const top = TILE - (front ? EDGE : 0);
    const cracked = !steel && brickHp.get(y * w + x) === 1;
    g.fillStyle = steel ? '#2a4654' : cracked ? '#9a5836' : '#e0763a';
    g.fillRect(px, py, TILE, top);
    // A light band across the whole yard makes the tops look like one sheet of glass.
    const sheen = Math.max(0, 1 - Math.abs(((x + y * 1.4) % 13) - 6) / 5) * 0.2;
    g.fillStyle = `rgba(255,255,255,${steel ? sheen : sheen * 0.8 + 0.03})`;
    g.fillRect(px, py, TILE, top);
    if (front) {
      g.fillStyle = steel ? '#0b3a4b' : cracked ? '#54301e' : '#8a431f';
      g.fillRect(px, py + top, TILE, EDGE);
    }
    if (!steel) {
      g.strokeStyle = 'rgba(80,32,10,.55)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(px, py + top / 2);
      g.lineTo(px + TILE, py + top / 2);
      const seam = (x + y) % 2 ? 10 : 22;
      g.moveTo(px + seam, py);
      g.lineTo(px + seam, py + top / 2);
      g.moveTo(px + TILE - seam, py + top / 2);
      g.lineTo(px + TILE - seam, py + top);
      g.stroke();
    }
    if (cracked) {
      g.strokeStyle = '#1b0f08';
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(px + 4, py + 2);
      g.lineTo(px + 13, py + 11);
      g.lineTo(px + 9, py + 17);
      g.lineTo(px + 20, py + 22);
      g.moveTo(px + 13, py + 11);
      g.lineTo(px + 27, py + 5);
      g.stroke();
    }
    g.strokeStyle = steel ? '#8fdcf5' : cracked ? '#d9753c' : '#f8d2b0';
    g.lineWidth = 1.5;
    outline(g, px, py, TILE, top, (dx, dy) => !same(dx, dy) || (dy === 1 && front));
  });
}

function outline(g, x, y, width, height, isOpen) {
  g.beginPath();
  if (isOpen(0, -1)) { g.moveTo(x, y); g.lineTo(x + width, y); }
  if (isOpen(0, 1)) { g.moveTo(x, y + height); g.lineTo(x + width, y + height); }
  if (isOpen(-1, 0)) { g.moveTo(x, y); g.lineTo(x, y + height); }
  if (isOpen(1, 0)) { g.moveTo(x + width, y); g.lineTo(x + width, y + height); }
  g.stroke();
}

function box(g, x, y, width, height, radius) {
  g.beginPath();
  g.roundRect(x, y, width, height, radius);
}

/** Paints the same shape several times, each a little higher, so that it gets sides. */
function stack(g, x, y, angle, from, to, paint) {
  for (let height = from; height <= to; height += 1) {
    g.save();
    g.translate(x, y - height);
    g.rotate(angle);
    paint(height === to);
    g.restore();
  }
}

export function drawTank(g, { x, y, hull, turret, color, isMe, recoil }) {
  const side = shade(color, -0.55);
  g.save();
  g.translate(x + 4, y + 5);
  g.rotate(hull);
  g.fillStyle = 'rgba(0,0,0,.4)';
  box(g, -14, -14, 28, 28, 4);
  g.fill();
  g.restore();

  stack(g, x, y, hull, 0, 3, (top) => {
    g.fillStyle = top ? '#454c56' : '#151a1e';
    for (const track of [-14, 7]) {
      box(g, -14, track, 28, 7, 2.5);
      g.fill();
    }
    if (!top) return;
    g.fillStyle = '#1d2329';
    for (let i = -11; i < 13; i += 5) {
      g.fillRect(i, -14, 2, 7);
      g.fillRect(i, 7, 2, 7);
    }
  });
  stack(g, x, y, hull, 2, 6, (top) => {
    g.fillStyle = top ? color : side;
    box(g, -13, -9, 26, 18, 4);
    g.fill();
    if (!top) return;
    g.fillStyle = 'rgba(255,255,255,.3)';
    g.fillRect(8, -7, 2.5, 14); // headlight strip marks the front
    if (isMe) {
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.stroke();
    }
  });
  stack(g, x, y, turret, 7, 11, (top) => {
    g.fillStyle = top ? '#f2f6f8' : '#59626d';
    box(g, 4 - recoil, -2.5, 17, 5, 1.5);
    g.fill();
    g.fillStyle = top ? shade(color, 0.35) : side;
    g.beginPath();
    g.arc(0, 0, 7.5, 0, TAU);
    g.fill();
    if (!top) return;
    g.strokeStyle = 'rgba(15,19,23,.75)';
    g.lineWidth = 1.5;
    g.stroke();
  });
}

/** The projector ring on the floor that shows which tank is yours. */
export function drawOwnRing(g, x, y, time) {
  g.save();
  g.translate(x, y);
  g.rotate(time * 0.8);
  g.lineWidth = 3;
  for (let i = 0; i < 10; i++) {
    g.strokeStyle = i % 2 ? '#f18243' : '#8fdcf5';
    g.beginPath();
    g.arc(0, 0, 25, (i / 10) * TAU, (i / 10) * TAU + 0.42);
    g.stroke();
  }
  g.restore();
}

export function drawShield(g, x, y, color, strength) {
  g.globalAlpha = strength;
  g.fillStyle = `${color}26`;
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(x, y - 4, 21, 0, TAU);
  g.fill();
  g.stroke();
  g.globalAlpha = 1;
}

export const PICKUP_COLOR = { repair: '#6fe39a', armor: '#5abee1', rapid: '#ffd36b', triple: '#f49b67' };

const ICONS = {
  repair(g) { g.moveTo(0, -6); g.lineTo(0, 6); g.moveTo(-6, 0); g.lineTo(6, 0); },
  armor(g) { g.moveTo(0, -7); g.lineTo(6, -4); g.lineTo(5, 3); g.lineTo(0, 7); g.lineTo(-5, 3); g.lineTo(-6, -4); g.closePath(); },
  rapid(g) { for (const x of [-6, 0]) { g.moveTo(x, -5); g.lineTo(x + 5, 0); g.lineTo(x, 5); } },
  triple(g) { for (const a of [-0.6, 0, 0.6]) { g.moveTo(-6, 0); g.lineTo(-6 + Math.cos(a) * 13, Math.sin(a) * 13); } },
};

/** A floating hologram above a projector disc. */
export function drawPickup(g, kind, x, y, time) {
  const color = PICKUP_COLOR[kind];
  const lift = 9 + Math.sin(time * 2.5 + x) * 2;
  drawGlow(g, color, x, y + 4, 26, 0.55);
  g.fillStyle = `${color}2e`;
  g.beginPath();
  g.moveTo(x - 5, y + 9);
  g.lineTo(x - 13, y - lift + 6);
  g.lineTo(x + 13, y - lift + 6);
  g.lineTo(x + 5, y + 9);
  g.fill();
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.beginPath();
  g.ellipse(x, y + 9, 9, 4, 0, 0, TAU);
  g.stroke();

  g.save();
  g.translate(x, y - lift + 4);
  g.fillStyle = shade(color, -0.6);
  box(g, -12, -9, 24, 24, 6);
  g.fill();
  g.fillStyle = '#1b262e';
  box(g, -12, -12, 24, 24, 6);
  g.fill();
  g.stroke();
  g.lineWidth = 2.75;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  ICONS[kind](g);
  g.stroke();
  g.restore();
}

export function drawShell(g, x, y, angle, color) {
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  drawGlow(g, color, x, y, 15, 0.9);
  g.lineCap = 'round';
  g.strokeStyle = `${color}66`;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(x - dx * 16, y - dy * 16);
  g.lineTo(x, y);
  g.stroke();
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, 5, 0, TAU);
  g.fill();
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(x, y, 2.75, 0, TAU);
  g.fill();
}
