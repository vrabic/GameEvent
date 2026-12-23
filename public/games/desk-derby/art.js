// What the tables, the things on them and the cars look like. Flat pictures
// are painted once; view.js stacks them up in layers, which gives real depth
// when the camera moves.

const ORANGE = '#f18243';
const PALE = '#f8d2b0';
const BURNT = '#d9753c';
const RUST = '#a9552a';
const BLUE = '#007aa5';
const HOLO = '#5abee1';
const ICE = '#8fdcf5';
const DEEP = '#0b3a4b';
const WHITE = '#ffffff';
const GREY = '#c5cacb';
const MID = '#454c56';
const DARK = '#151a1e';

const THEMES = {
  desk: { ground: ['#154a61', '#0c2531'], mark: ICE, neon: ORANGE, road: '#141b21' },
  lunch: { ground: ['#77401f', '#3a2115'], mark: PALE, neon: HOLO, road: '#17181c' },
  bench: { ground: ['#4a535d', '#262d34'], mark: WHITE, neon: PALE, road: '#13181c' },
};

function newCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w);
  canvas.height = Math.ceil(h);
  return canvas;
}

export function shapeOf(s) {
  const path = new Path2D();
  if (s.hx || s.hy) path.roundRect(-s.hx - s.r, -s.hy - s.r, (s.hx + s.r) * 2, (s.hy + s.r) * 2, s.r);
  else path.arc(0, 0, s.r, 0, 7);
  return path;
}

export function lineOf(track, scale = 1) {
  const path = new Path2D();
  for (let i = 0; i < track.n; i++) path.lineTo(track.x[i] * scale, track.y[i] * scale);
  path.closePath();
  return path;
}

/** The flat table top with its road, `scale` pixels per table unit. */
export function paintTable(track, scale) {
  const theme = THEMES[track.id];
  const { w, h, half } = track;
  const canvas = newCanvas(w * scale, h * scale);
  const c = canvas.getContext('2d');
  c.scale(scale, scale);

  const ground = c.createLinearGradient(0, 0, w, h);
  ground.addColorStop(0, theme.ground[0]);
  ground.addColorStop(1, theme.ground[1]);
  c.fillStyle = ground;
  c.fillRect(0, 0, w, h);
  PATTERNS[track.id](c, w, h, theme.mark);
  c.globalAlpha = 1;
  c.strokeStyle = theme.mark;
  c.lineWidth = 8;
  c.strokeRect(4, 4, w - 8, h - 8);

  const line = lineOf(track);
  c.lineJoin = 'round';
  const stroke = (width, color, alpha) => { c.globalAlpha = alpha; c.strokeStyle = color; c.lineWidth = width; c.stroke(line); };
  for (let glow = 64; glow > 0; glow -= 8) stroke(half * 2 + glow, theme.neon, 0.045);
  stroke(half * 2 + 6, theme.neon, 1);
  stroke(half * 2 - 6, theme.road, 1);
  for (let glow = 0; glow < 4; glow++) { // light spilling onto the road from its edges
    c.globalAlpha = 0.05;
    c.strokeStyle = theme.neon;
    c.lineWidth = half * 2 - 6;
    c.stroke(line);
    stroke(half * 2 - 18 - glow * 12, theme.road, 0.5);
  }
  stroke(half * 2 - 60, theme.road, 1);
  c.setLineDash([34, 46]);
  stroke(5, theme.mark, 0.4);
  c.setLineDash([]);
  c.globalAlpha = 1;

  at(c, { x: track.x[0], y: track.y[0], rot: track.angle[0] }, () => {
    const size = (half * 2 - 6) / 16;
    for (let row = 0; row < 16; row++) {
      for (let col = 0; col < 3; col++) {
        c.fillStyle = (row + col) % 2 ? WHITE : DARK;
        c.fillRect((col - 1.5) * size, row * size - half + 3, size + 0.3, size + 0.3);
      }
    }
  });

  for (const s of track.spills) {
    const slick = s.kind === 'slick';
    at(c, { ...s, rot: 0 }, () => {
      const blob = new Path2D();
      for (let k = 0; k < 60; k++) {
        const a = (k / 60) * Math.PI * 2;
        const r = s.r * (1 + Math.sin(a * 3 + s.x) * 0.06 + Math.sin(a * 5 + s.y) * 0.04);
        blob.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      blob.closePath();
      const fill = c.createRadialGradient(-s.r * 0.3, -s.r * 0.4, s.r * 0.1, 0, 0, s.r * 1.1);
      const [light, deep, rim] = slick ? [HOLO, '#0a4c68', ICE] : [PALE, BURNT, PALE];
      fill.addColorStop(0, light);
      fill.addColorStop(1, deep);
      c.fillStyle = fill;
      c.globalAlpha = 0.85;
      c.fill(blob);
      c.globalAlpha = 1;
      c.strokeStyle = rim;
      c.lineWidth = 3;
      c.stroke(blob);
      c.fillStyle = 'rgb(255 255 255 / .6)';
      c.beginPath();
      c.ellipse(-s.r * 0.4, -s.r * 0.45, s.r * 0.22, s.r * 0.1, -0.6, 0, 7);
      c.fill();
    });
  }

  for (const p of track.pads) {
    at(c, p, () => {
      c.fillStyle = 'rgb(255 255 255 / .1)';
      c.beginPath();
      c.roundRect(-44, -36, 88, 72, 14);
      c.fill();
      c.lineCap = c.lineJoin = 'round';
      c.lineWidth = 11;
      [0.35, 0.65, 1].forEach((alpha, k) => {
        c.globalAlpha = alpha;
        c.strokeStyle = theme.neon;
        c.beginPath();
        c.moveTo(-32 + k * 25, -22);
        c.lineTo(-14 + k * 25, 0);
        c.lineTo(-32 + k * 25, 22);
        c.stroke();
      });
      c.globalAlpha = 1;
    });
  }

  for (const s of track.solids) { // soft shadows
    at(c, { x: s.x + 8, y: s.y + 12, rot: s.rot }, () => {
      c.shadowColor = 'rgb(0 0 0 / .8)';
      c.shadowBlur = 30 * scale;
      c.fillStyle = 'rgb(0 0 0 / .55)';
      c.fill(shapeOf(s));
    });
  }
  return canvas;
}

function at(c, { x, y, rot }, draw) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  draw();
  c.restore();
}

const PATTERNS = {
  desk(c, w, h, mark) { // boards
    c.strokeStyle = mark;
    c.lineWidth = 2;
    for (let y = 150, row = 0; y < h; y += 150, row++) {
      c.globalAlpha = 0.2;
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(w, y);
      for (let x = 300 + (row % 3) * 370; x < w; x += 1100) { c.moveTo(x, y); c.lineTo(x, y - 150); }
      c.stroke();
    }
  },
  lunch(c, w, h, mark) { // chequered cloth
    c.fillStyle = mark;
    c.globalAlpha = 0.1;
    for (let x = 0; x < w; x += 160) c.fillRect(x, 0, 80, h);
    for (let y = 0; y < h; y += 160) c.fillRect(0, y, w, 80);
  },
  bench(c, w, h, mark) { // cutting mat
    c.strokeStyle = mark;
    for (const [gap, width, alpha] of [[50, 1, 0.12], [250, 3, 0.25]]) {
      c.lineWidth = width;
      c.globalAlpha = alpha;
      c.beginPath();
      for (let x = gap; x < w; x += gap) { c.moveTo(x, 0); c.lineTo(x, h); }
      for (let y = gap; y < h; y += gap) { c.moveTo(0, y); c.lineTo(w, y); }
      c.stroke();
    }
  },
};

// ---- things on the table
// height, side colours from bottom to top, the colour of the top and a painter
// for its details. taper(t) narrows a thing towards its top.

const dome = (t) => Math.sqrt(1 - (t * 0.92) ** 2);

const THINGS = {
  mug: { height: 95, side: [RUST, ORANGE], top: PALE, paint(p, s) {
    p.disc(0, 0, s.r * 0.84, DEEP);
    p.disc(0, 0, s.r * 0.8, '#3b1f12');
    p.disc(-s.r * 0.2, -s.r * 0.25, s.r * 0.42, 'rgb(248 210 176 / .25)');
  } },
  plant: { height: 105, side: [DEEP, HOLO], top: HOLO, taper: (t) => 1 - t * 0.35, paint(p, s) {
    for (let k = 0; k < 9; k++) p.leaf((k / 9) * Math.PI * 2, s.r * 0.95, 26, k % 2 ? ICE : BLUE);
    for (let k = 0; k < 6; k++) p.leaf((k / 6) * Math.PI * 2 + 0.3, s.r * 0.6, 20, WHITE);
  } },
  keyboard: { height: 22, side: [DEEP, BLUE], top: '#1c2a33', paint(p, s) {
    const key = 43;
    for (let row = 0; row < 5; row++) {
      const y = -s.hy - 2 + row * 47;
      for (let x = -s.hx; x < s.hx - 10;) {
        const space = row === 4 && x > -220 && x < -170;
        const width = space ? key * 6 : x === -s.hx ? key + (row % 3) * 12 : key;
        const w = Math.min(width, s.hx - x);
        p.box(x, y, w - 5, key - 3, 7, row === 0 && x === -s.hx ? ORANGE : (row === 2 && Math.abs(x + 90) < 22 ? PALE : ICE));
        p.box(x + 4, y + 3, w - 13, key - 14, 5, 'rgb(255 255 255 / .45)');
        x += width;
      }
    }
  } },
  mouse: { height: 34, side: [MID, WHITE], top: WHITE, taper: (t) => 1 - t * t * 0.3, paint(p) {
    p.box(10, -2, 60, 4, 2, GREY);
    p.box(24, -6, 22, 12, 6, ORANGE);
  } },
  notebook: { height: 26, side: [GREY, WHITE], top: ORANGE, paint(p, s) {
    p.box(-s.hx - s.r, -s.hy - s.r, 46, (s.hy + s.r) * 2, 0, RUST);
    p.box(-60, -40, 230, 80, 10, WHITE);
    p.box(-36, -14, 180, 8, 4, GREY);
    p.box(-36, 8, 120, 8, 4, GREY);
    p.box(s.hx - 34, -s.hy - s.r, 12, (s.hy + s.r) * 2, 0, DARK);
  } },
  sticky: { height: 14, side: [BURNT, PALE], top: PALE, paint(p) {
    p.box(-46, -34, 92, 8, 4, BURNT);
    p.box(-46, -8, 74, 8, 4, BURNT);
    p.box(-46, 18, 84, 8, 4, BURNT);
  } },
  stapler: { height: 48, side: [RUST, ORANGE], top: ORANGE, paint(p, s) {
    p.box(-s.hx + 6, -9, s.hx * 1.5, 18, 9, PALE);
    p.box(s.hx - 18, -s.hy - s.r, 40, 90, 0, GREY);
  } },
  pencil: { height: 14, side: [RUST, ORANGE], top: ORANGE, paint(p, s) {
    p.box(-s.hx - 12, -3, s.hx * 2, 5, 0, PALE);
    p.box(-s.hx - 12, -14, 24, 28, 0, HOLO);
    p.box(-s.hx + 12, -14, 14, 28, 0, GREY);
    p.box(s.hx - 34, -14, 34, 28, 0, PALE);
    p.box(s.hx - 6, -14, 24, 28, 0, DARK);
  } },
  eraser: { height: 20, side: [GREY, WHITE], top: WHITE, paint: (p) => p.box(-14, -40, 90, 80, 0, HOLO) },
  plate: { height: 16, side: [GREY, WHITE], top: WHITE, paint(p, s) {
    p.ring(0, 0, s.r * 0.9, 6, HOLO);
    p.disc(0, 0, s.r * 0.68, '#dfe5e7');
    for (const side of [-1, 1]) { // two halves of a sandwich
      const half = (size, gap) => [[-1, -1], [1, -1], [-1, 1]].map(([x, y]) => [side * (x * size - gap) * s.r, side * (y * size - gap) * s.r]);
      p.polygon(half(0.4, 0.03), BURNT);
      p.polygon(half(0.31, 0.06), PALE);
    }
  } },
  fork: { height: 8, side: [MID, GREY], top: WHITE, paint(p, s) { for (const y of [-6, 0, 6]) p.box(s.hx - 60, y - 1.5, 80, 3, 0, MID); } },
  glass: { height: 120, side: [BLUE, ICE], top: ICE, clear: true, taper: (t) => 0.86 + t * 0.14, paint(p, s) {
    p.disc(0, 0, s.r * 0.88, ORANGE);
    p.disc(-s.r * 0.15, -s.r * 0.15, s.r * 0.6, PALE);
    p.box(-6, -s.r * 0.8, 12, s.r * 1.1, 6, WHITE);
    p.box(20, 10, 34, 34, 7, 'rgb(255 255 255 / .8)');
  } },
  apple: { height: 105, side: [RUST, ORANGE], top: ORANGE, taper: dome, paint(p, s) {
    p.disc(0, 0, s.r * 0.35, RUST);
    p.box(-8, -45, 16, 50, 8, DARK);
    p.leaf(-0.6, s.r * 0.9, 34, HOLO);
  } },
  carton: { height: 100, side: [BLUE, WHITE], top: WHITE, paint(p, s) {
    p.box(-s.hx - 8, -12, s.hx * 2 + 16, 24, 0, HOLO);
    p.disc(0, 58, 24, ORANGE);
  } },
  cube: { height: 40, side: [GREY, WHITE], top: WHITE, paint: (p) => p.box(-18, -18, 36, 36, 5, '#e6f4fa') },
  tapemeasure: { height: 60, side: [RUST, ORANGE], top: ORANGE, paint(p) {
    p.disc(0, 0, 92, DARK);
    p.ring(0, 0, 78, 5, PALE);
    p.disc(0, 0, 26, PALE);
    p.box(-50, 38, 100, 12, 6, WHITE);
  } },
  nut: { height: 26, side: [MID, GREY], top: GREY, paint(p, s) {
    p.polygon([0, 1, 2, 3, 4, 5].map((k) => [Math.cos((k * Math.PI) / 3) * s.r * 0.92, Math.sin((k * Math.PI) / 3) * s.r * 0.92]), WHITE);
    p.disc(0, 0, s.r * 0.5, DARK);
    p.ring(0, 0, s.r * 0.42, 4, HOLO);
  } },
  battery: { height: 44, side: [DARK, MID], top: MID, paint(p, s) {
    p.box(s.hx - 60, -40, 80, 80, 0, ORANGE);
    p.box(-s.hx, -24, s.hx * 2, 10, 5, 'rgb(255 255 255 / .3)');
    p.box(-60, -5, 34, 10, 2, WHITE);
  } },
  screw: { height: 18, side: [MID, GREY], top: GREY, paint(p, s) {
    for (let x = -s.hx + 24; x < s.hx + 14; x += 14) p.box(x, -20, 5, 40, 0, MID);
    p.box(-s.hx - 14, -20, 26, 40, 6, WHITE);
  } },
  taperoll: { height: 60, side: [DEEP, HOLO], top: HOLO, paint(p, s) {
    for (let r = 0.7; r < 1; r += 0.08) p.ring(0, 0, s.r * r, 2, BLUE);
    p.disc(0, 0, s.r * 0.6, PALE);
    p.disc(0, 0, s.r * 0.5, '#1b2228');
  } },
  hammer: { height: 34, side: [RUST, ORANGE], top: ORANGE, paint(p, s) {
    p.box(-s.hx - 24, -30, 190, 60, 0, DARK);
    for (let x = -s.hx; x < -s.hx + 150; x += 24) p.box(x, -30, 8, 60, 0, MID);
    p.box(s.hx - 62, -30, 100, 60, 0, GREY);
  } },
  cone: { height: 38, side: [RUST, ORANGE], top: WHITE, taper: (t) => 1 - t * 0.72, paint() {} },
};

function painter(c) {
  const fill = (color, trace) => { c.fillStyle = color; c.beginPath(); trace(); c.fill(); };
  return {
    disc: (x, y, r, color) => fill(color, () => c.arc(x, y, r, 0, 7)),
    box: (x, y, w, h, r, color) => fill(color, () => c.roundRect(x, y, w, h, r)),
    polygon: (points, color) => fill(color, () => points.forEach(([x, y]) => c.lineTo(x, y))),
    ring(x, y, r, width, color) { c.strokeStyle = color; c.lineWidth = width; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); },
    leaf(angle, length, width, color) {
      c.save();
      c.rotate(angle);
      fill(color, () => { c.moveTo(0, 0); c.quadraticCurveTo(length / 2, -width, length, 0); c.quadraticCurveTo(length / 2, width, 0, 0); });
      c.restore();
    },
  };
}

const channel = (color, i) => parseInt(color.slice(1 + i * 2, 3 + i * 2), 16);
export function mix(a, b, t) {
  return `rgb(${[0, 1, 2].map((i) => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * t)).join(' ')})`;
}

/** Everything view.js needs to stack up one thing. */
export function buildThing(s, scale) {
  const { height, side, top, paint, taper = () => 1, clear = false } = THINGS[s.kind];
  const shape = shapeOf(s);
  const w = (s.hx + s.r) * 2 + 4;
  const h = (s.hy + s.r) * 2 + 4;
  const face = newCanvas(w * scale, h * scale);
  const c = face.getContext('2d');
  c.scale(scale, scale);
  c.translate(w / 2, h / 2);
  c.save();
  c.clip(shape);
  c.fillStyle = top;
  c.fill(shape);
  paint(painter(c), s);
  const shine = c.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  shine.addColorStop(0, 'rgb(255 255 255 / .32)');
  shine.addColorStop(0.5, 'rgb(255 255 255 / 0)');
  shine.addColorStop(1, 'rgb(0 0 0 / .22)');
  c.fillStyle = shine;
  c.fill(shape);
  c.restore();
  c.strokeStyle = 'rgb(255 255 255 / .75)';
  c.lineWidth = 2.5;
  c.stroke(shape);
  const layers = 24;
  return {
    ...s, shape, face, w, h, height, taper, clear, tapered: taper(1) !== 1 && !clear,
    shades: Array.from({ length: layers + 1 }, (_, i) => mix(side[0], side[1], i / layers)),
  };
}

// ---- cars, 36 long and 20 wide, pointing right

const rounded = (x, y, w, h, r) => { const p = new Path2D(); p.roundRect(x, y, w, h, r); return p; };
const CAR = {
  shadow: rounded(-20, -12, 40, 24, 8),
  wheels: [[-13, -12], [7, -12], [-13, 7], [7, 7]].map(([x, y]) => rounded(x, y, 9, 5, 2)),
  body: rounded(-18, -10, 36, 20, 7),
  hood: rounded(-16.5, -8.5, 33, 17, 6),
  cabin: rounded(-10, -7.5, 19, 15, 5),
  roof: rounded(-7, -6, 11, 12, 4),
  spoiler: rounded(-19, -10, 4, 20, 1.5),
  lamps: [rounded(14, -8, 4, 4.5, 1.5), rounded(14, 3.5, 4, 4.5, 1.5)],
  tail: [rounded(-18.5, -8, 2.5, 5, 1), rounded(-18.5, 3, 2.5, 5, 1)],
};

/** Layers of a car from the ground up: [height, colour, paths]. */
export function buildCar(color) {
  const glow = newCanvas(120, 120);
  const c = glow.getContext('2d');
  const light = c.createRadialGradient(60, 60, 8, 60, 60, 60);
  light.addColorStop(0, `${color}90`);
  light.addColorStop(1, `${color}00`);
  c.fillStyle = light;
  c.fillRect(0, 0, 120, 120);
  return {
    glow,
    layers: [
      [2, '#05080a', CAR.wheels],
      [3, mix(color, '#0b1015', 0.65), [CAR.body]],
      [6, mix(color, '#0b1015', 0.4), [CAR.body]],
      [9, color, [CAR.body]],
      [10, '#fff6d8', CAR.lamps],
      [10, '#ff4b3a', CAR.tail],
      [11, mix(color, '#ffffff', 0.25), [CAR.hood]],
      [14, '#10212b', [CAR.cabin]],
      [17, '#1d4a5e', [CAR.cabin]],
      [19, mix(color, '#ffffff', 0.45), [CAR.roof]],
      [13, mix(color, '#0b1015', 0.3), [CAR.spoiler]],
    ],
    shadow: CAR.shadow,
  };
}
