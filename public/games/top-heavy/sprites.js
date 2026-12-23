import { BALLAST, BLOCKS, CRACKED } from './rules.js';

// Small blocks are cold light, large ones are warm. By kind, 0 is empty.
export const TINTS = [null, '#ffffff', '#8fdcf5', '#5abee1', '#1f93c4', '#f18243', '#f8b483', '#ff6a4d', '#ffd23f', '#c9a2ff'];
TINTS[BALLAST] = '#59626d';
TINTS[CRACKED] = '#a3adb5';

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const mix = (a, b, share) => {
  const [from, to] = [channels(a), channels(b)];
  return `rgb(${from.map((v, i) => Math.round(v + (to[i] - v) * share)).join(' ')})`;
};
export const SHADES = TINTS.map((tint) => tint && { side: mix(tint, '#0b1a24', 0.62), dim: mix(tint, '#0b1a24', 0.76) });

/** Glass blocks with a tube of light inside, drawn once per kind and way of being joined. */
export function createSprites(size) {
  const cache = new Map();
  return (kind, joined) => {
    const key = kind * 16 + joined;
    if (!cache.has(key)) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      (kind >= BALLAST ? drawStone : drawGlass)(canvas.getContext('2d'), size, kind, joined);
      cache.set(key, canvas);
    }
    return cache.get(key);
  };
}

function outline(g, size, joined, inset) {
  const [up, right, down, left] = [1, 2, 4, 8].map((bit) => Boolean(joined & bit));
  const r = size * 0.24;
  const [x0, y0] = [left ? 0 : inset, up ? 0 : inset];
  const [x1, y1] = [right ? size : size - inset, down ? size : size - inset];
  g.beginPath();
  g.roundRect(x0, y0, x1 - x0, y1 - y0, [up || left ? 0 : r, up || right ? 0 : r, down || right ? 0 : r, down || left ? 0 : r]);
}

function drawGlass(g, s, kind, joined) {
  const tint = TINTS[kind];
  outline(g, s, joined, s * 0.03);
  g.fillStyle = mix(tint, '#0f1317', 0.34);
  g.fill();
  g.save();
  g.clip();
  // light on the upper edge, shade on the lower one
  g.fillStyle = 'rgb(255 255 255 / .5)';
  if (!(joined & 1)) g.fillRect(0, 0, s, s * 0.09);
  g.fillStyle = 'rgb(255 255 255 / .22)';
  if (!(joined & 8)) g.fillRect(0, 0, s * 0.08, s);
  g.fillStyle = 'rgb(8 14 20 / .4)';
  if (!(joined & 4)) g.fillRect(0, s * 0.9, s, s * 0.1);
  g.restore();
  // the tube, running through the whole piece
  const c = s / 2;
  const ends = [[1, c, 0], [2, s, c], [4, c, s], [8, 0, c]].filter(([bit]) => joined & bit);
  g.lineCap = 'round';
  for (const [width, color] of [[0.4, mix(tint, '#0f1317', 0.05)], [0.17, mix(tint, '#ffffff', 0.72)]]) {
    g.strokeStyle = color;
    g.lineWidth = s * width;
    g.beginPath();
    g.moveTo(c, c);
    g.lineTo(c, c + 0.01);
    for (const [, x, y] of ends) { g.moveTo(c, c); g.lineTo(x, y); }
    g.stroke();
  }
}

function drawStone(g, s, kind) {
  const cracked = kind === CRACKED;
  outline(g, s, 0, s * 0.03);
  g.fillStyle = cracked ? '#87919a' : '#414953';
  g.fill();
  g.save();
  g.clip();
  g.strokeStyle = cracked ? 'rgb(255 255 255 / .16)' : 'rgb(255 255 255 / .1)';
  g.lineWidth = s * 0.13;
  for (let i = -1; i < 3; i++) {
    g.beginPath();
    g.moveTo(i * s * 0.4, s);
    g.lineTo(i * s * 0.4 + s, 0);
    g.stroke();
  }
  g.fillStyle = 'rgb(255 255 255 / .28)';
  g.fillRect(0, 0, s, s * 0.08);
  g.fillStyle = 'rgb(0 0 0 / .35)';
  g.fillRect(0, s * 0.88, s, s * 0.12);
  g.restore();
  if (cracked) {
    g.strokeStyle = '#151a1e';
    g.lineWidth = Math.max(1, s * 0.06);
    g.beginPath();
    for (const line of [[0.1, 0.25, 0.42, 0.45, 0.5, 0.95], [0.42, 0.45, 0.62, 0.3, 0.95, 0.38], [0.62, 0.3, 0.58, 0.04]]) {
      g.moveTo(line[0] * s, line[1] * s);
      for (let i = 2; i < line.length; i += 2) g.lineTo(line[i] * s, line[i + 1] * s);
    }
    g.stroke();
  } else {
    // four rivets
    g.fillStyle = '#98a2ab';
    for (const [x, y] of [[0.24, 0.26], [0.76, 0.26], [0.24, 0.74], [0.76, 0.74]]) {
      g.beginPath();
      g.arc(x * s, y * s, s * 0.06, 0, Math.PI * 2);
      g.fill();
    }
  }
}

/** A whole block on its own, centred on (x, y), for the list of what comes next. */
export function drawBlock(g, sprites, kind, x, y, size) {
  const cells = BLOCKS[kind].turns[0];
  const [xs, ys] = [cells.map(([cx]) => cx), cells.map(([, cy]) => cy)];
  const left = x - ((Math.min(...xs) + Math.max(...xs) + 1) / 2) * size;
  const top = y - ((Math.min(...ys) + Math.max(...ys) + 1) / 2) * size;
  for (const [cx, cy] of cells) g.drawImage(sprites(kind, joinsOf(cells, cx, cy)), left + cx * size, top + cy * size, size, size);
}

export function joinsOf(cells, x, y) {
  const has = (dx, dy) => cells.some(([cx, cy]) => cx === x + dx && cy === y + dy);
  return (has(0, -1) ? 1 : 0) | (has(1, 0) ? 2 : 0) | (has(0, 1) ? 4 : 0) | (has(-1, 0) ? 8 : 0);
}
