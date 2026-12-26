// Draws the building site and the runners on it: flat rules, a stage with depth.
import { AVATARS } from '../../party/avatars.js';
import {
  CRACK_TICKS, TALL, ballAt, barrelsAt, isOn, leftOf, pressAt, pressTrembles, topOf, untilSwitch,
} from './sim.js';

const DEPTH = 120; // from the front to the back of a roof
const LIFT = 0.3; // how far the back of a floor lies above its front
const SLAB = 15;
const FACE = 34; // size of a runner's head

const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.ceil(w), height: Math.ceil(h) });
// The same picture every time, without storing one.
const noise = (seed) => { const s = Math.sin(seed * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

function mix(hex, other, share) {
  const at = (color, i) => parseInt(color.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(at(hex, i) * (1 - share) + at(other, i) * share).toString(16).padStart(2, '0')).join('')}`;
}

const heads = new Map();
function headOf(avatar, color) {
  const key = `${avatar} ${color}`;
  if (!heads.has(key)) {
    const art = (AVATARS[avatar] ?? AVATARS[0]).art.replaceAll('var(--a)', color);
    const style = `.a{fill:${color}}.d{fill:${mix(color, '#10161b', 0.38)}}.k{fill:#151a1e}.w{fill:#fff}`
      + '.l{fill:none;stroke:#151a1e;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}'
      + `.s{fill:none;stroke:${color};stroke-width:4;stroke-linecap:round}`;
    const image = new Image();
    image.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="128" height="128"><style>${style}</style>${art}</svg>`)}`;
    heads.set(key, image);
  }
  return heads.get(key);
}

function paintFacade(w, seed) {
  const h = 460;
  const face = canvasOf(w, h);
  const pen = face.getContext('2d');
  const ground = pen.createLinearGradient(0, 0, w, h);
  ground.addColorStop(0, '#2b4554');
  ground.addColorStop(0.5, '#1c2f3b');
  ground.addColorStop(1, '#121c24');
  pen.fillStyle = ground;
  pen.fillRect(0, 0, w, h);
  const columns = Math.max(2, Math.round((w - 16) / 34));
  const gap = (w - 16) / columns;
  for (let row = 0; row < 12; row++) {
    for (let c = 0; c < columns; c++) {
      const dice = noise(seed * 31 + row * 17 + c * 5);
      pen.fillStyle = dice > 0.86 ? '#f8d2b0' : dice > 0.76 ? '#f18243' : dice > 0.6 ? '#4f9dba' : 'rgb(8 14 19 / .55)';
      pen.globalAlpha = dice > 0.6 ? 0.75 - row * 0.03 : 1;
      pen.fillRect(8 + c * gap + 5, 30 + row * 36, gap - 10, 20);
    }
  }
  pen.globalAlpha = 1;
  pen.fillStyle = 'rgb(255 255 255 / .12)';
  pen.fillRect(0, 0, w, 14);
  const fade = pen.createLinearGradient(0, 120, 0, h);
  fade.addColorStop(0, 'rgb(15 19 23 / 0)');
  fade.addColorStop(1, 'rgb(15 19 23 / .85)');
  pen.fillStyle = fade;
  pen.fillRect(0, 0, w, h);
  return face;
}

const SKY = 1400;
function paintSkyline(color, lamps, tall, seed) {
  const strip = canvasOf(SKY, 520);
  const pen = strip.getContext('2d');
  for (let x = 0, i = seed; x < SKY; i++) {
    const w = Math.min(SKY - x, 60 + noise(i) * 90);
    const h = tall * (0.35 + noise(i + 50) * 0.65);
    pen.fillStyle = color;
    pen.globalAlpha = 1;
    pen.fillRect(x, 520 - h, w - 6, h);
    if (noise(i + 9) > 0.6) pen.fillRect(x + w / 2 - 2, 520 - h - 40, 3, 40);
    for (let n = 0; n < h / 9; n++) {
      pen.fillStyle = noise(i * 7 + n) > 0.6 ? '#f49b67' : lamps;
      pen.globalAlpha = 0.18 + noise(n + i) * 0.35;
      pen.fillRect(x + 7 + Math.floor((noise(n * 3 + i) * (w - 24)) / 11) * 11, 520 - h + 12 + Math.floor((noise(n * 5 + i) * h) / 15) * 15, 5, 7);
    }
    x += w;
  }
  return strip;
}

function paintStripes() {
  const tile = canvasOf(40, 40);
  const pen = tile.getContext('2d');
  pen.fillStyle = '#f18243';
  pen.fillRect(0, 0, 40, 40);
  pen.fillStyle = '#151a1e';
  for (const x of [-40, 0, 40]) { pen.beginPath(); pen.moveTo(x, 40); pen.lineTo(x + 20, 40); pen.lineTo(x + 60, 0); pen.lineTo(x + 40, 0); pen.fill(); }
  return tile;
}

function paintBall() {
  const size = 160;
  const picture = canvasOf(size, size);
  const pen = picture.getContext('2d');
  const shade = pen.createRadialGradient(56, 48, 6, 80, 80, 78);
  shade.addColorStop(0, '#d8ecf3');
  shade.addColorStop(0.25, '#6d8794');
  shade.addColorStop(0.75, '#25333c');
  shade.addColorStop(1, '#4b8ba5');
  pen.fillStyle = shade;
  pen.beginPath();
  pen.arc(80, 80, 78, 0, 7);
  pen.fill();
  return picture;
}

function paintGlow(color) {
  const picture = canvasOf(128, 128);
  const pen = picture.getContext('2d');
  const shade = pen.createRadialGradient(64, 64, 0, 64, 64, 64);
  shade.addColorStop(0, color);
  shade.addColorStop(1, 'transparent');
  pen.fillStyle = shade;
  pen.fillRect(0, 0, 128, 128);
  return picture;
}

let kit = null; // pictures that are the same for every course

export function createScene(course) {
  kit ??= {
    far: paintSkyline('#16252f', '#5abee1', 330, 3),
    middle: paintSkyline('#101b23', '#8fdcf5', 230, 70),
    stripes: paintStripes(),
    ball: paintBall(),
    red: paintGlow('rgb(255 106 77 / .7)'),
    blue: paintGlow('rgb(90 190 225 / .6)'),
    warm: paintGlow('rgb(241 130 67 / .6)'),
  };
  const facades = new Map();
  const facadeOf = (p, i) => {
    if (!facades.has(i)) facades.set(i, paintFacade(p.w, i));
    return facades.get(i);
  };

  /**
   * area: { x, y, w, h } on the canvas. eye: { x, y } the spot of the course
   * that lies in the middle of the area. scale: canvas pixels per unit.
   * vanish: distance at which things look half as wide.
   */
  function draw(ctx, area, eye, scale, n, { runners, cracks = {}, particles = [], flag = -1, names = true, ratio = 1, sky = true, vanish = 1000 }) {
    const midX = area.x + area.w / 2;
    const midY = area.y + area.h / 2;
    const bottom = area.y + area.h;
    const X = (x, z = 0) => midX + ((x - eye.x) * scale * vanish) / (vanish + z);
    const Y = (y, z = 0) => midY + (y - eye.y - z * LIFT) * scale;
    const quad = (color, ...points) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
      ctx.closePath();
      ctx.fill();
    };
    const line = (color, width, ...points) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, width * scale);
      ctx.beginPath();
      for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
      ctx.stroke();
    };
    const glow = (picture, x, y, size) => ctx.drawImage(picture, x - size * scale, y - size * scale, size * 2 * scale, size * 2 * scale);
    // A box seen from the front and a little from above.
    const box = (x, y, w, h, front, side, top, z0 = 0, z1 = DEPTH) => {
      const [l, r, l2, r2] = [X(x, z0), X(x + w, z0), X(x, z1), X(x + w, z1)];
      const [t, b, t2, b2] = [Y(y, z0), Math.min(bottom + 9, Y(y + h, z0)), Y(y, z1), Math.min(bottom + 9, Y(y + h, z1))];
      if (l2 > l) { /* the left side faces away */ } else quad(side, l, t, l2, t2, l2, b2, l, b);
      if (r2 > r) quad(side, r, t, r2, t2, r2, b2, r, b);
      quad(top, l, t, r, t, r2, t2, l2, t2);
      if (front) { ctx.fillStyle = front; ctx.fillRect(l, t, r - l, b - t); }
      return { l, r, t, b, l2, r2, t2 };
    };

    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x, area.y, area.w, area.h);
    ctx.clip();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (sky) {
      for (const [strip, speed, size, low] of [[kit.far, 0.12, 1.1, 0.12], [kit.middle, 0.28, 1, 0]]) {
        const s = Math.max(scale * size, (area.h / 520) * 0.7);
        const wide = SKY * s;
        const from = -((((eye.x * speed * scale) % wide) + wide) % wide);
        const top = bottom - 520 * s - low * area.h - eye.y * speed * -scale * 0.3;
        for (let x = from; x < area.w; x += wide) ctx.drawImage(strip, area.x + x, top, wide + 1, 520 * s);
        ctx.fillStyle = low ? '#16252f' : '#101b23';
        ctx.fillRect(area.x, top + 520 * s - 1, area.w, area.h);
      }
      const haze = ctx.createLinearGradient(0, bottom - area.h * 0.45, 0, bottom);
      haze.addColorStop(0, 'rgb(0 122 165 / 0)');
      haze.addColorStop(1, 'rgb(0 122 165 / .28)');
      ctx.fillStyle = haze;
      ctx.fillRect(area.x, bottom - area.h * 0.45, area.w, area.h * 0.45);
    }

    const reach = area.w / 2 / scale + 160;
    const seen = [];
    course.parts.forEach((p, i) => {
      const [from, to] = course.reach(p);
      if (to > eye.x - reach && from < eye.x + reach) seen.push(i);
    });
    const labels = []; // where names stand already
    const all = (kind, paint) => { for (const i of seen) if (course.parts[i].k === kind) paint(course.parts[i], i); };

    // ---- things behind the way

    all('ball', (p) => {
      const at = X(p.x, 60);
      quad('#a9552a', at - 26 * scale, Y(p.y - 26, 60), at + 26 * scale, Y(p.y - 26, 60), at + 14 * scale, Y(p.y, 60), at - 14 * scale, Y(p.y, 60));
      line('#5d3a26', 9, X(p.x - 260, 60), Y(p.y - 26, 60), X(p.x + 260, 60), Y(p.y - 26, 60));
      line('#d9753c', 4, X(p.x - 260, 60), Y(p.y - 29, 60), X(p.x + 260, 60), Y(p.y - 29, 60));
    });
    all('mover', (p) => {
      const l = leftOf(p, n);
      const t = topOf(p, n);
      if (p.dx) {
        // Hangs from a crane rail.
        line('#35596b', 8, X(p.x - Math.abs(p.dx), 60), Y(-420, 60), X(p.x + p.w + Math.abs(p.dx), 60), Y(-420, 60));
        const hook = X(l + p.w / 2, 60);
        quad('#f18243', hook - 16 * scale, Y(-426, 60), hook + 16 * scale, Y(-426, 60), hook + 16 * scale, Y(-404, 60), hook - 16 * scale, Y(-404, 60));
        for (const x of [l + 8, l + p.w - 8]) line('rgb(197 202 203 / .55)', 2, hook, Y(-404, 60), X(x, 60), Y(t, 60));
      } else {
        for (const x of [p.x + 14, p.x + p.w - 14]) line('rgb(90 190 225 / .35)', 6, X(x, 100), Y(p.y - Math.abs(p.dy) - 60, 100), X(x, 100), bottom);
      }
    });
    all('vent', (p) => {
      const on = isOn(p, n);
      const soon = !on && untilSwitch(p, n) < 30;
      ctx.lineCap = 'butt';
      for (let i = 0; i < (on ? 26 : soon ? 6 : 2); i++) {
        const way = (noise(i) + n * (0.012 + noise(i + 40) * 0.008)) % 1;
        const from = 330 - way * (330 - p.y);
        ctx.globalAlpha = Math.sin(way * Math.PI) * (on ? 0.5 : 0.25);
        const x = X(p.x + 8 + noise(i + 80) * (p.w - 16), 20 + noise(i + 7) * 80);
        line(i % 3 ? '#c9ecf7' : '#5abee1', 7 + way * 12, x, Y(from, 40), x, Y(from - 60, 40));
      }
      ctx.lineCap = 'round';
      ctx.globalAlpha = 1;
      box(p.x - 6, 210, p.w + 12, 200, '#223744', '#16252f', on || soon ? '#8fdcf5' : '#3a5a6a', 0, 100);
    });

    // ---- the way

    all('block', (p, i) => {
      const { l, r, t, l2, r2, t2 } = box(p.x, p.y, p.w, 1400, null, '#0d161c', '#4a6a7a');
      const face = facadeOf(p, i);
      const tall = 460 * scale;
      if (t + tall < bottom) { ctx.fillStyle = '#10181e'; ctx.fillRect(l, t + tall - 2, r - l, bottom - t - tall + 2); }
      ctx.drawImage(face, l, t, r - l, tall);
      line('#8fdcf5', 2.5, l, t, r, t);
      line('rgb(143 220 245 / .3)', 1.5, l, t, l2, t2, r2, t2, r, t);
    });
    all('girder', (p) => {
      const { l, r, t, b } = box(p.x, p.y, p.w, SLAB + 5, '#b9602f', '#7c3e1e', '#e79663', 0, 100);
      ctx.strokeStyle = '#7c3e1e';
      ctx.lineWidth = 3 * scale;
      ctx.beginPath();
      for (let x = l, up = false; x <= r + 1; x += (r - l) / Math.round(p.w / 20), up = !up) ctx.lineTo(x, up ? t + 4 * scale : b - 3 * scale);
      ctx.stroke();
      line('#f8d2b0', 2, l, t, r, t);
      const foot = Math.min(bottom, Y(420, 50));
      for (const x of [p.x + 22, p.x + p.w - 22]) line('rgb(217 117 60 / .35)', 6, X(x, 50), b, X(x, 50), foot);
    });
    all('mover', (p) => {
      const { l, r, t } = box(leftOf(p, n), topOf(p, n), p.w, SLAB, '#2f87a6', '#17465a', '#7cc6de', 0, 100);
      line('#d5f3fc', 2.5, l, t, r, t);
    });
    all('plank', (p, i) => {
      const since = n - (cracks[i] ?? -1e9);
      let drop = 0;
      let shake = 0;
      if (since >= 0 && since < CRACK_TICKS) shake = Math.sin(n * 2.4) * 3;
      else if (since >= CRACK_TICKS && since < 170) drop = (since - CRACK_TICKS) ** 2 * 0.5;
      if (drop > 600) return;
      const { l, r, t, b } = box(p.x + shake, p.y + drop, p.w, 10, '#b58a5e', '#6e5136', '#e2c199', 0, 90);
      line(shake ? '#ff6a4d' : '#fff0dc', 2, l, t, r, t);
      for (const part of [0.33, 0.66]) line('#6e5136', 2, l + (r - l) * part, t, l + (r - l) * part, b);
    });
    all('belt', (p) => {
      const { l, r, t, b } = box(p.x, p.y, p.w, 24, '#26323a', '#161e23', '#3d4a53', 0, 100);
      ctx.save();
      ctx.beginPath();
      ctx.rect(l, t - 40 * scale, r - l, 80 * scale);
      ctx.clip();
      const way = Math.sign(p.v);
      const moved = (((n / 60) * p.v) % 44 + 44) % 44;
      for (let x = p.x - 44 + moved; x < p.x + p.w + 44; x += 44) {
        line('#f18243', 5, X(x - 9 * way, 18), Y(p.y, 18), X(x + 9 * way, 50), Y(p.y, 50), X(x - 9 * way, 82), Y(p.y, 82));
        line('#6c7d88', 3, X(x), t + 5 * scale, X(x), b - 5 * scale);
      }
      ctx.restore();
      line('#c5cacb', 2, l, t, r, t);
      line('rgb(108 125 136 / .4)', 8, (l + r) / 2, b, (l + r) / 2, bottom);
    });
    all('light', (p) => {
      const on = isOn(p, n);
      const left = untilSwitch(p, n);
      const flicker = on && left < 36 && Math.floor(n / 4) % 2;
      ctx.globalAlpha = on ? (flicker ? 0.35 : 0.95) : left < 30 ? 0.3 : 0.12;
      const { l, r, t } = box(p.x, p.y, p.w, 8, 'rgb(143 220 245 / .9)', 'rgb(0 122 165 / .5)', 'rgb(90 190 225 / .55)', 0, 100);
      line('#fff', 2.5, l, t, r, t);
      if (on && !flicker) { ctx.globalAlpha = 0.8; ctx.drawImage(kit.blue, l - 20 * scale, t - 30 * scale, r - l + 40 * scale, 90 * scale); }
      // The projector below shows where a bridge will be.
      ctx.globalAlpha = on ? 0.12 : 0.05;
      quad('#8fdcf5', l, t, r, t, (l + r) / 2 + 8 * scale, bottom, (l + r) / 2 - 8 * scale, bottom);
      ctx.globalAlpha = 1;
    });

    // ---- signs and traps

    course.flags.forEach((x, i) => {
      if (Math.abs(x - eye.x) > reach || !i) return;
      const lit = i <= flag;
      const foot = X(x, 95);
      const top = Y(-92, 95);
      line('#c5cacb', 4, foot, Y(0, 95), foot, top);
      const sway = Math.sin(n / 14 + i) * 4 * scale;
      quad(lit ? '#f18243' : 'rgb(143 220 245 / .55)', foot, top, foot + 46 * scale, top + 9 * scale + sway, foot + 40 * scale, top + 20 * scale + sway, foot, top + 32 * scale);
      if (lit) glow(kit.warm, foot + 20 * scale, top + 14 * scale, 46);
    });
    if (Math.abs(course.finish - eye.x) < reach + 200) drawFinish();
    function drawFinish() {
      const [a, b] = [course.finish, course.finish + 130];
      for (const z of [105, 6]) for (const x of [a, b]) line(z > 50 ? '#8f4a25' : '#f18243', 9, X(x, z), Y(0, z), X(x, z), Y(-190, z));
      const [l, r, t] = [X(a - 8, 6), X(b + 8, 6), Y(-236, 6)];
      const cell = (r - l) / 12;
      for (let row = 0; row < 3; row++) {
        for (let c = 0; c < 12; c++) { ctx.fillStyle = (row + c) % 2 ? '#fff' : '#151a1e'; ctx.fillRect(l + c * cell, t + row * cell, cell + 0.5, cell + 0.5); }
      }
      ctx.font = `600 ${Math.max(9, 26 * scale)}px 'Albert Sans', Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f8d2b0';
      ctx.fillText('Finish', (l + r) / 2, t - 8 * scale);
    }

    all('spring', (p) => {
      const at = X(p.x, 45);
      const coil = [];
      for (let i = 0; i <= 6; i++) coil.push(at + (i % 2 ? 14 : -14) * scale, Y(p.y - i * 2.4, 45));
      line('#c5cacb', 3, ...coil);
      box(p.x - 36, p.y - 20, 72, 7, '#f18243', '#a9552a', '#f8d2b0', 8, 84);
      ctx.fillStyle = '#151a1e';
      const y = Y(p.y - 20, 46);
      quad('#151a1e', at - 12 * scale, y + 5 * scale, at, y - 7 * scale, at + 12 * scale, y + 5 * scale);
    });
    all('wire', (p) => {
      const on = isOn(p, n);
      const left = untilSwitch(p, n);
      const middle = p.x + p.w / 2;
      const warn = !on && left < 28;
      quad(on ? 'rgb(255 106 77 / .4)' : warn && Math.floor(n / 4) % 2 ? 'rgb(255 106 77 / .3)' : 'rgb(8 14 19 / .5)',
        X(p.x), Y(p.y), X(p.x + p.w), Y(p.y), X(p.x + p.w, 110), Y(p.y, 110), X(p.x, 110), Y(p.y, 110));
      for (const z of [104, 6]) {
        const at = X(middle, z);
        line('#64757f', 7, at, Y(p.y, z), at, Y(p.y - p.h, z));
        ctx.fillStyle = on || (warn && Math.floor(n / 4) % 2) ? '#ff6a4d' : '#7fd4a5';
        ctx.beginPath();
        ctx.arc(at, Y(p.y - p.h - 6, z), 7 * scale, 0, 7);
        ctx.fill();
      }
      if (!on) return;
      glow(kit.red, X(middle, 50), Y(p.y - p.h / 2, 50), p.h * 0.62);
      for (let arc = 0; arc < 4; arc++) {
        const h = p.y - (p.h * (arc + 0.6)) / 4.3;
        const points = [];
        for (let i = 0; i <= 6; i++) {
          const z = 6 + (98 * i) / 6;
          const off = i % 6 ? (noise(Math.floor(n / 2) * 7 + i * 3 + arc * 11) - 0.5) * 40 : 0;
          points.push(X(middle + off, z), Y(h + off * 0.7, z));
        }
        line('rgb(255 106 77 / .8)', 7, ...points);
        line('#fff', 2, ...points);
      }
    });
    all('press', (p) => {
      const shake = pressTrembles(p, n) ? Math.sin(n * 2.6) * 2.5 : 0;
      const edge = pressAt(p, n);
      quad(shake ? 'rgb(255 106 77 / .4)' : 'rgb(8 14 19 / .4)', X(p.x), Y(p.y + 210), X(p.x + p.w), Y(p.y + 210), X(p.x + p.w, 110), Y(p.y + 210, 110), X(p.x, 110), Y(p.y + 210, 110));
      box(p.x + 34 + shake, edge - 700, p.w - 68, 640, '#5b6d78', '#2c3940', '#5b6d78', 30, 80);
      const { l, r, t, b } = box(p.x + shake, edge - 64, p.w, 64, '#3b4b55', '#1d282f', '#71858f', 4, 112);
      ctx.save();
      ctx.beginPath();
      ctx.rect(l, b - 20 * scale, r - l, 20 * scale);
      ctx.clip();
      const tile = 40 * scale * 0.7;
      for (let x = l; x < r; x += tile) ctx.drawImage(kit.stripes, x, b - 24 * scale, tile + 0.5, tile);
      ctx.restore();
      line('#c5cacb', 2, l, t, r, t);
    });

    // ---- runners

    for (const one of runners) {
      if (Math.abs(one.x - eye.x) > reach) continue;
      drawRunner(one);
    }
    function drawRunner({ x, y, face, ground, stun, hidden, color, avatar, z, name, me, fresh, moving, vy }) {
      if (hidden) return;
      const s = (scale * vanish) / (vanish + z);
      const at = X(x, z);
      const feet = Y(y, z);
      ctx.save();
      if (me) glow(kit.warm, at, feet - 22 * s, 52);
      if (ground) {
        ctx.fillStyle = 'rgb(0 0 0 / .4)';
        ctx.beginPath();
        ctx.ellipse(at, feet, 17 * s, 5 * s, 0, 0, 7);
        ctx.fill();
      }
      ctx.translate(at, feet);
      if (fresh) ctx.globalAlpha = 0.45;
      if (stun) ctx.rotate(Math.sin(n * 0.5) * 0.5);
      else ctx.rotate(ground && moving ? face * 0.1 : 0);
      ctx.scale(s * face, s);
      const stride = ground ? (moving ? Math.sin(x * 0.055 + z) : 0) : 0.75;
      const bob = ground ? (moving ? Math.abs(Math.cos(x * 0.055 + z)) * 3 : Math.sin(n / 12 + z) * 0.8) : 0;
      const dark = mix(color, '#10161b', 0.45);
      ctx.lineCap = 'round';
      for (const [side, shade] of [[-1, dark], [1, color]]) {
        const swing = stride * side * 11;
        const raise = ground ? Math.max(0, side * stride) * 6 : side > 0 ? 8 : 2;
        ctx.strokeStyle = shade;
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        ctx.moveTo(side * 2, -15 - bob);
        ctx.lineTo(swing * 0.5 + 2, -8 - raise * 0.6);
        ctx.lineTo(swing, -3 - raise);
        ctx.stroke();
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(side * 5, -20 - bob);
        if (ground) ctx.lineTo(-swing * 0.9 + side * 4, -13 - bob - Math.abs(swing) * 0.3);
        else ctx.lineTo(side * 16, vy < 0 ? -16 : -30);
        ctx.stroke();
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(-9, -26 - bob, 18, 16, 7);
      ctx.fill();
      ctx.scale(face, 1); // faces are never mirrored
      const head = headOf(avatar, color);
      if (head.complete && head.naturalWidth) ctx.drawImage(head, -FACE / 2 + face * 2, -TALL - 8 - bob, FACE, FACE);
      ctx.restore();

      const above = feet - 64 * s;
      if (me) {
        const tip = above + (3 + Math.sin(n / 9) * 3) * ratio;
        quad('#0f1317', at, tip + 3 * ratio, at - 12 * ratio, tip - 16 * ratio, at + 12 * ratio, tip - 16 * ratio);
        quad('#f18243', at, tip, at - 9 * ratio, tip - 13 * ratio, at + 9 * ratio, tip - 13 * ratio);
      } else if (names && !labels.some(([lx, ly]) => Math.abs(lx - at) < 46 * ratio && Math.abs(ly - above) < 12 * ratio)) {
        labels.push([at, above]);
        ctx.font = `600 ${Math.round(12 * ratio)}px 'Albert Sans', Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 3 * ratio;
        ctx.strokeStyle = 'rgb(15 19 23 / .8)';
        ctx.strokeText(name, at, above);
        ctx.fillStyle = '#fff';
        ctx.fillText(name, at, above);
        ctx.globalAlpha = 1;
      }
    }

    // ---- what flies about in front

    all('ball', (p) => {
      const { x, y } = ballAt(p, n);
      line('#8b9aa2', 4, X(p.x, 60), Y(p.y, 60), X(x, 60), Y(y, 60));
      const size = (p.r * scale * vanish) / (vanish + 60);
      ctx.drawImage(kit.ball, X(x, 60) - size, Y(y, 60) - size, size * 2, size * 2);
    });
    all('barrels', (p) => {
      for (const { x, y } of barrelsAt(p, n)) {
        const edge = Math.min(1, (x - p.x) / 40, (p.x + p.w - x) / 40);
        ctx.globalAlpha = Math.max(0, edge);
        const turn = x / p.r;
        for (const [z, color] of [[86, '#7c3e1e'], [70, '#c9672f'], [54, '#7c3e1e'], [38, '#c9672f'], [22, '#f18243']]) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(X(x, z), Y(y, z), p.r * scale, 0, 7);
          ctx.fill();
        }
        const [cx, cy] = [X(x, 22), Y(y, 22)];
        line('#f8d2b0', 3, cx - Math.cos(turn) * 13 * scale, cy - Math.sin(turn) * 13 * scale, cx + Math.cos(turn) * 13 * scale, cy + Math.sin(turn) * 13 * scale);
      }
      ctx.globalAlpha = 1;
    });
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.left / p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(X(p.x, 30), Y(p.y, 30), p.size * scale, 0, 7);
      ctx.fill();
    }
    ctx.restore();
  }

  return { draw };
}
