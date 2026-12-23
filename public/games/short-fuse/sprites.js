// The look of the arena, drawn once per zoom level and then copied every frame.
// A sprite is one tile wide and SPRITE_HEIGHT tiles high; its tile is the lowest square.

export const SPRITE_HEIGHT = 1.6;
const ABOVE = SPRITE_HEIGHT - 1;
const BLOCK = 0.3; // how far walls and crates rise above the floor
export const DARK = '#0f1317';

function sprite(tile, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(tile);
  canvas.height = Math.ceil(tile * SPRITE_HEIGHT);
  const context = canvas.getContext('2d');
  context.scale(tile, tile);
  context.translate(0, ABOVE);
  draw(context);
  return canvas;
}

/** Mixes a #rrggbb colour with another one. */
export function mix(color, other, share) {
  const parse = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [a, b] = [parse(color), parse(other)];
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * share).toString(16).padStart(2, '0')).join('')}`;
}

function gradient(context, [x0, y0, x1, y1], ...stops) {
  const result = context.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((color, i) => result.addColorStop(i / (stops.length - 1), color));
  return result;
}

function shape(context, fill, x, y, w, h, radius) {
  context.beginPath();
  context.roundRect(x, y, w, h, radius);
  context.fillStyle = fill;
  context.fill();
}

function block(context, { front, top, edge, inset = 0.03, radius = 0.12 }) {
  const w = 1 - inset * 2;
  shape(context, front, inset, inset, w, w, radius);
  shape(context, top, inset, inset - BLOCK, w, w, radius);
  context.lineWidth = 0.035;
  context.strokeStyle = edge;
  context.beginPath();
  context.roundRect(inset + 0.02, inset + 0.02 - BLOCK, w - 0.04, w - 0.04, radius);
  context.stroke();
}

const wall = (context) => block(context, {
  front: gradient(context, [0, 0.6, 0, 1], '#0b3a4b', '#07222d'),
  top: gradient(context, [0, -BLOCK, 1, 0.7], '#3a7f9a', '#1d4a5e', '#173c4d'),
  edge: gradient(context, [0, -BLOCK, 1, 0.7], '#8fdcf5', 'rgb(90 190 225 / .25)'),
});

function crate(context) {
  block(context, {
    front: gradient(context, [0, 0.6, 0, 1], '#8a4421', '#5b2c15'),
    top: gradient(context, [0, -BLOCK, 1, 0.7], '#e08a50', '#b9632f'),
    edge: gradient(context, [0, -BLOCK, 1, 0.7], '#f8d2b0', 'rgb(248 210 176 / .15)'),
    inset: 0.05,
  });
  context.strokeStyle = 'rgb(91 44 21 / .55)';
  context.lineWidth = 0.05;
  context.beginPath();
  context.roundRect(0.2, 0.2 - BLOCK, 0.6, 0.6, 0.06);
  context.moveTo(0.22, 0.78 - BLOCK);
  context.lineTo(0.78, 0.22 - BLOCK);
  context.stroke();
}

function rubble(context) {
  block(context, {
    front: '#20171a',
    top: gradient(context, [0, -BLOCK, 1, 0.7], '#4a3338', '#2b2024'),
    edge: 'rgb(255 106 77 / .3)',
    inset: 0.01,
    radius: 0.05,
  });
  context.strokeStyle = 'rgb(15 19 23 / .7)';
  context.lineWidth = 0.04;
  context.beginPath();
  context.moveTo(0.2, -0.25);
  context.lineTo(0.45, 0.15);
  context.lineTo(0.35, 0.4);
  context.moveTo(0.45, 0.15);
  context.lineTo(0.85, 0.3);
  context.stroke();
}

function floor(context, shade) {
  context.fillStyle = shade;
  context.fillRect(0, 0, 1, 1);
  context.strokeStyle = 'rgb(90 190 225 / .16)';
  context.lineWidth = 0.03;
  context.strokeRect(0, 0, 1, 1);
}

/** Icon paths inside a unit square, stroked by the caller. */
const ICONS = {
  b(c) { c.arc(0.46, 0.58, 0.27, 0, 7); c.moveTo(0.64, 0.36); c.lineTo(0.8, 0.18); c.moveTo(0.46, 0.47); c.lineTo(0.46, 0.69); c.moveTo(0.35, 0.58); c.lineTo(0.57, 0.58); },
  f(c) {
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      c.moveTo(0.5 + x * 0.1, 0.5 + y * 0.1);
      c.lineTo(0.5 + x * 0.38, 0.5 + y * 0.38);
      c.moveTo(0.5 + x * 0.25 + y * 0.13, 0.5 + y * 0.25 + x * 0.13);
      c.lineTo(0.5 + x * 0.38, 0.5 + y * 0.38);
      c.lineTo(0.5 + x * 0.25 - y * 0.13, 0.5 + y * 0.25 - x * 0.13);
    }
  },
  s(c) { for (const x of [0.22, 0.5]) { c.moveTo(x, 0.22); c.lineTo(x + 0.28, 0.5); c.lineTo(x, 0.78); } },
  k(c) { c.arc(0.28, 0.5, 0.16, 0, 7); c.moveTo(0.54, 0.5); c.lineTo(0.88, 0.5); c.moveTo(0.72, 0.33); c.lineTo(0.88, 0.5); c.lineTo(0.72, 0.67); },
  h(c) { c.moveTo(0.5, 0.12); c.lineTo(0.82, 0.24); c.bezierCurveTo(0.84, 0.6, 0.7, 0.78, 0.5, 0.9); c.bezierCurveTo(0.3, 0.78, 0.16, 0.6, 0.18, 0.24); c.closePath(); },
};

function strokeIcon(context, kind, color, width) {
  context.strokeStyle = color;
  context.lineWidth = width;
  context.lineCap = context.lineJoin = 'round';
  context.beginPath();
  ICONS[kind](context);
  context.stroke();
}

export function drawIcon(kind, pixels) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = pixels;
  const context = canvas.getContext('2d');
  context.scale(pixels, pixels);
  strokeIcon(context, kind, '#ffffff', 0.1);
  return canvas;
}

function powerUp(context, kind) {
  const light = context.createRadialGradient(0.5, 0.62, 0, 0.5, 0.62, 0.5);
  light.addColorStop(0, 'rgb(143 220 245 / .75)');
  light.addColorStop(1, 'rgb(90 190 225 / 0)');
  context.fillStyle = light;
  context.fillRect(0, 0, 1, 1);
  shape(context, '#0b3a4b', 0.15, 0.1, 0.7, 0.72, 0.18);
  shape(context, gradient(context, [0.15, 0, 0.85, 0.7], '#5abee1', '#007aa5'), 0.15, 0.02, 0.7, 0.7, 0.18);
  context.save();
  context.translate(0.24, 0.11);
  context.scale(0.52, 0.52);
  strokeIcon(context, kind, '#ffffff', 0.13);
  context.restore();
}

/** Tiles that look the same for everybody. */
export function drawTiles(tile) {
  return {
    floor: ['#17242c', '#1a2a33'].map((shade) => sprite(tile, (c) => floor(c, shade))),
    '#': sprite(tile, wall),
    '%': sprite(tile, crate),
    X: sprite(tile, rubble),
    ...Object.fromEntries(Object.keys(ICONS).map((kind) => [kind, sprite(tile, (c) => powerUp(c, kind))])),
  };
}

function robot(context, color, dir, step) {
  const dark = mix(color, DARK, 0.5);
  context.fillStyle = 'rgb(0 0 0 / .4)';
  context.beginPath();
  context.ellipse(0.5, 0.86, 0.32, 0.12, 0, 0, 7);
  context.fill();

  const lift = [[0, 0], [0.08, 0], [0, 0.08]][step];
  [0.36, 0.64].forEach((x, i) => shape(context, mix(color, DARK, 0.7), x - 0.11, 0.72 - lift[i], 0.22, 0.17, 0.07));

  const bob = step ? 0.02 : 0;
  context.save();
  context.translate(0, -bob);
  shape(context, dark, 0.17, 0.05, 0.66, 0.74, 0.28); // the underside gives the body its thickness
  shape(context, gradient(context, [0.2, -0.25, 0.8, 0.7], mix(color, '#ffffff', 0.5), color, mix(color, DARK, 0.25)), 0.17, -0.2, 0.66, 0.9, 0.3);

  const side = { left: -1, right: 1 }[dir] ?? 0;
  if (dir !== 'up') {
    shape(context, gradient(context, [0, 0, 0, 0.35], '#0f1317', '#2b3a44'), 0.24 + side * 0.07, 0, 0.52, 0.32, 0.15);
    context.fillStyle = '#ffffff';
    for (const x of side ? [0.5 + side * 0.05, 0.5 + side * 0.2] : [0.4, 0.6]) {
      context.beginPath();
      context.ellipse(x, 0.16, 0.045, 0.08, 0, 0, 7);
      context.fill();
    }
  } else {
    shape(context, dark, 0.34, 0.12, 0.32, 0.3, 0.08); // backpack
  }
  shape(context, 'rgb(255 255 255 / .55)', 0.27, -0.13, 0.2, 0.06, 0.03);
  context.strokeStyle = dark;
  context.lineWidth = 0.05;
  context.beginPath();
  context.moveTo(0.5, -0.2);
  context.lineTo(0.5, -0.34);
  context.stroke();
  context.fillStyle = mix(color, '#ffffff', 0.6);
  context.beginPath();
  context.arc(0.5, -0.38, 0.07, 0, 7);
  context.fill();
  context.restore();
}

function orb(context, color, hot) {
  const [cx, cy, r] = [0.5, 0.42, 0.33];
  context.fillStyle = 'rgb(0 0 0 / .45)';
  context.beginPath();
  context.ellipse(cx, 0.76, 0.3, 0.12, 0, 0, 7);
  context.fill();
  const body = context.createRadialGradient(cx - 0.12, cy - 0.14, 0.02, cx, cy, r);
  if (hot) ['#ffffff', '#f8d2b0', '#ff6a4d'].forEach((c, i) => body.addColorStop(i / 2, c));
  else ['#8794a3', '#333942', '#151a1e'].forEach((c, i) => body.addColorStop([0, 0.45, 1][i], c));
  context.fillStyle = body;
  context.beginPath();
  context.arc(cx, cy, r, 0, 7);
  context.fill();
  context.strokeStyle = color;
  context.lineWidth = 0.07;
  context.beginPath();
  context.ellipse(cx, cy + 0.03, r * 0.98, 0.12, 0, 0, Math.PI); // the band shows whose bomb it is
  context.stroke();
  context.lineWidth = 0.03;
  context.beginPath();
  context.arc(cx, cy, r - 0.015, 0, 7);
  context.stroke();
}

function glow(context, color) {
  const light = context.createRadialGradient(0.5, 0.5, 0, 0.5, 0.5, 0.5);
  light.addColorStop(0, `${color}aa`);
  light.addColorStop(1, `${color}00`);
  context.fillStyle = light;
  context.fillRect(0, 0, 1, 1);
}

/** Everything in one player's colour. player[direction][step]: step 0 stands, 1 and 2 walk. */
export function drawLook(tile, color) {
  const turn = (dir) => [0, 1, 2].map((step) => sprite(tile, (c) => robot(c, color, dir, step)));
  return {
    player: { up: turn('up'), right: turn('right'), down: turn('down'), left: turn('left') },
    bomb: [false, true].map((hot) => sprite(tile, (c) => orb(c, color, hot))),
    glow: sprite(tile, (c) => glow(c, color)),
    color,
  };
}
