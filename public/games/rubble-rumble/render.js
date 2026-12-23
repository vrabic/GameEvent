import { ROCK_RADIUS, SHIP_RADIUS, PICKUP_RADIUS, PICKUP_TICKS, TICK_RATE, delta, mod } from './physics.js';
import { GEM, ROCKS, SHIP, drawMesh, ramp, rotation } from './meshes.js';

const MINE = '#f18243'; // the light under your own ship
const FRIENDLY = '#5abee1'; // your own shots
export const PICKUPS = [
  { name: 'Shield', color: '#8fdcf5' },
  { name: 'Triple shot', color: '#f8d2b0' },
  { name: 'Rapid fire', color: '#ff9de2' },
];
const HOSTILE = '#ff6a4d';
const FLOOR = 0.78; // how much slower the floor moves: it lies deeper
const GRID = 150;
const TAU = Math.PI * 2;

const shipRamps = new Map();
function shipRamp(color) {
  if (!shipRamps.has(color)) shipRamps.set(color, ramp(['#1d2328', color, color, '#ffffff'], 12));
  return shipRamps.get(color);
}
const ROCK_RAMP = ramp(['#0a2630', '#0b4a61', '#007aa5', '#5abee1', '#c9f0fb']);
const GEM_RAMPS = PICKUPS.map((p) => shipRamp(p.color));

// Soft light, painted once per colour and then only copied.
const glows = new Map();
function glow(ctx, color, x, y, radius, alpha) {
  if (!glows.has(color)) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [at, a] of [[0, 'ff'], [0.25, '88'], [0.55, '2a'], [1, '00']]) fill.addColorStop(at, color + a);
    g.fillStyle = fill;
    g.fillRect(0, 0, 64, 64);
    glows.set(color, c);
  }
  ctx.globalAlpha = alpha;
  ctx.drawImage(glows.get(color), x - radius, y - radius, radius * 2, radius * 2);
  ctx.globalAlpha = 1;
}

export class Renderer {
  constructor(canvas, radar, model, person, calm) {
    this.canvas = canvas;
    this.radar = radar;
    this.model = model;
    this.person = person; // id -> { name, color }
    this.calm = calm; // reduced motion
    this.camera = { x: 0, y: 0, fx: 0, fy: 0 };
    this.effects = [];
    this.shake = 0;
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3_600_000 / (w * h)));
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.radar.width = this.radar.clientWidth * 2;
    this.radar.height = this.radar.clientHeight * 2;
    // Everybody sees about the same area, whatever the screen.
    const scale = Math.max(Math.sqrt((w * h) / (1450 * 820)), w / 1850, h / 1100, 0.66);
    Object.assign(this, { w, h, dpr, scale, shipScale: scale });
    if (this.model.me === null) this.#fitWorld();
  }

  // The big screen shows the whole arena at once, with larger ships.
  #fitWorld() {
    const { w, h } = this.model.world;
    this.scale = Math.min(this.w / w, this.h / h);
    this.shipScale = this.scale * 1.5;
    Object.assign(this.camera, { x: w / 2, y: h / 2 });
  }

  place(p) {
    const { world } = this.model;
    return [
      this.w / 2 + delta(p.x, this.camera.x, world.w) * this.scale,
      this.h / 2 + delta(p.y, this.camera.y, world.h) * this.scale,
    ];
  }

  visible(x, y, r) { return x > -r && y > -r && x < this.w + r && y < this.h + r; }

  explode(p, color, size) {
    const shards = this.calm ? 5 : 8 + size * 5;
    this.effects.push({ ...p, color, size, age: 0, life: 0.5 + size * 0.14, shards: Array.from({ length: shards }, () => ({
      a: Math.random() * TAU, v: (60 + Math.random() * 170) * (0.7 + size * 0.2), spin: Math.random() * 12 - 6, r: 3 + Math.random() * 6,
    })) });
  }

  draw(dt, now) {
    if (!this.w) this.resize();
    if (!this.w || !this.model.ready) return;
    const { model, scale } = this;
    const ctx = this.canvas.getContext('2d');
    this.#moveCamera(dt);
    this.shake = Math.max(0, this.shake - dt * 26);
    const jolt = this.calm ? 0 : this.shake;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, Math.random() * jolt, Math.random() * jolt);
    ctx.fillStyle = '#0f1317';
    ctx.fillRect(-20, -20, this.w + 40, this.h + 40);
    this.#drawFloor(ctx);

    for (const u of model.pickups.values()) {
      const [x, y] = this.place(u);
      if (this.visible(x, y, 60)) this.#drawPickup(ctx, u, x, y, now);
    }
    for (const r of model.rocks.values()) {
      const [x, y] = this.place(model.thingAt(r));
      const size = ROCK_RADIUS[r.size] * scale;
      if (this.visible(x, y, size * 1.6)) this.#drawRock(ctx, r, x, y, size);
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const s of model.shots.values()) {
      const [x, y] = this.place(model.thingAt(s));
      if (this.visible(x, y, 50)) this.#drawShot(ctx, s, x, y);
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const s of model.ships.values()) if (s.alive) this.#drawShip(ctx, s, now);
    this.#drawEffects(ctx, dt);
    if (model.me !== null) this.#drawRadar();
  }

  #moveCamera(dt) {
    const { model, camera } = this;
    if (model.me === null) return this.#fitWorld();
    const me = model.ships.get(model.me);
    if (!me || (!me.alive && this.following === me.id)) return;
    const at = model.shipAt(me);
    const dx = delta(at.x, camera.x, model.world.w);
    const dy = delta(at.y, camera.y, model.world.h);
    // Glide to the new place after coming back, otherwise stay on the ship.
    this.lag = this.following === me.id && Math.hypot(dx, dy) > 120 && !this.calm ? 1 : Math.max(0, (this.lag ?? 0) - dt * 2);
    const part = this.lag > 0 ? 1 - Math.exp(-dt * (12 + (1 - this.lag) * 60)) : 1;
    this.following = me.id;
    camera.x = mod(camera.x + dx * part, model.world.w);
    camera.y = mod(camera.y + dy * part, model.world.h);
    // The floor never wraps, so it must not jump at the edge of the world.
    camera.fx += dx * part * FLOOR;
    camera.fy += dy * part * FLOOR;
  }

  #drawFloor(ctx) {
    const { w, h, scale, camera } = this;
    const light = (x, y, r, color) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
      ctx.fillStyle = g;
      ctx.fillRect(-20, -20, w + 40, h + 40);
    };
    light(w * 0.08, h * 0.96, Math.max(w, h) * 0.75, 'rgba(0,122,165,.38)');
    light(w * 0.86, h * 0.2, Math.max(w, h) * 0.6, 'rgba(241,130,67,.17)');

    const step = GRID * FLOOR * scale;
    const x0 = w / 2 - mod(camera.fx * scale, step) - Math.ceil(w / 2 / step) * step;
    const y0 = h / 2 - mod(camera.fy * scale, step) - Math.ceil(h / 2 / step) * step;
    ctx.beginPath();
    for (let x = x0; x < w + step; x += step) { ctx.moveTo(x, -20); ctx.lineTo(x, h + 20); }
    for (let y = y0; y < h + step; y += step) { ctx.moveTo(-20, y); ctx.lineTo(w + 20, y); }
    ctx.strokeStyle = 'rgba(90,190,225,.13)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(143,220,245,.4)';
    for (let x = x0; x < w + step; x += step) for (let y = y0; y < h + step; y += step) ctx.fillRect(x - 1, y - 1, 2, 2);
  }

  /** The light cone from the floor that carries every hologram. */
  #drawBeam(ctx, x, y, size, color, alpha) {
    const fx = this.w / 2 + (x - this.w / 2) * FLOOR;
    const fy = this.h / 2 + (y - this.h / 2) * FLOOR + size * 0.5;
    glow(ctx, color, fx, fy, size * 1.5, alpha);
  }

  #drawRock(ctx, r, x, y, size) {
    const fadeIn = Math.min(1, Math.max(0, 1 - (r.armAt - this.model.clock) / 45));
    this.#drawBeam(ctx, x, y, size, '#007aa5', 0.55 * fadeIn);
    ctx.globalAlpha = fadeIn < 1 ? 0.15 + fadeIn * 0.35 : 1;
    const t = this.model.clock / TICK_RATE;
    const spin = (0.25 + ((r.id * 7) % 10) / 16) * (r.id % 2 ? 1 : -1) * (4 - r.size) ** 0.5;
    drawMesh(ctx, ROCKS[r.id % ROCKS.length], x, y, size * (0.6 + fadeIn * 0.4),
      rotation(t * spin + r.id, t * spin * 0.7, r.id * 1.3), ROCK_RAMP, 'rgba(143,220,245,.42)');
    ctx.globalAlpha = 1;
  }

  #drawShot(ctx, s, x, y) {
    const color = s.owner === this.model.me ? FRIENDLY : HOSTILE;
    const speed = Math.hypot(s.vx, s.vy) || 1;
    const tail = 24 * this.scale;
    const [tx, ty] = [x - (s.vx / speed) * tail, y - (s.vy / speed) * tail];
    glow(ctx, color, x, y, 17 * this.scale, 0.8);
    ctx.lineCap = 'round';
    for (const [width, style] of [[6, `${color}66`], [2.6, s.owner === this.model.me ? '#e2f8ff' : '#ffc9bd']]) {
      ctx.strokeStyle = style;
      ctx.lineWidth = width * this.scale;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  }

  #drawPickup(ctx, u, x, y, now) {
    const { color, name } = PICKUPS[u.kind];
    const left = (PICKUP_TICKS - (this.model.clock - u.t0)) / TICK_RATE;
    if (left < 3 && !this.calm && (now / 180) % 2 < 0.7) return;
    const size = PICKUP_RADIUS * this.scale;
    this.#drawBeam(ctx, x, y, size * 1.4, color, 0.6);
    drawMesh(ctx, GEM, x, y, size, rotation(0.5, now / 700, 0), GEM_RAMPS[u.kind], '#ffffff88');
    this.#label(ctx, name, x, y + size + 16, color);
  }

  #label(ctx, text, x, y, color) {
    ctx.font = '600 13px "Albert Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0f1317cc';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  #drawShip(ctx, s, now) {
    const { model, shipScale: scale } = this;
    const at = model.shipAt(s);
    const [x, y] = this.place(at);
    const size = SHIP_RADIUS * scale;
    if (!this.visible(x, y, size * 4)) return;
    const mine = s.id === model.me;
    const { name, color } = this.person(s.id);
    this.#drawBeam(ctx, x, y, size * (mine ? 1.9 : 1.5), mine ? MINE : color, mine ? 0.9 : 0.55);
    const [cos, sin] = [Math.cos(at.a), Math.sin(at.a)];

    if (model.thrusting(s)) {
      const long = size * (1.7 + (this.calm ? 0 : Math.random() * 0.7));
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, '#5abee1', x - cos * size * 1.2, y - sin * size * 1.2, size * 1.3, 0.8);
      ctx.fillStyle = '#c9f0fb';
      ctx.beginPath();
      ctx.moveTo(x - cos * size * 0.7 - sin * size * 0.32, y - sin * size * 0.7 + cos * size * 0.32);
      ctx.lineTo(x - cos * (size * 0.7 + long), y - sin * (size * 0.7 + long));
      ctx.lineTo(x - cos * size * 0.7 + sin * size * 0.32, y - sin * size * 0.7 - cos * size * 0.32);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    if (s.safe) ctx.globalAlpha = this.calm ? 0.55 : 0.45 + 0.35 * Math.sin(now / 90);
    drawMesh(ctx, SHIP, x, y, size * 1.35, rotation(s.bank * 0.75, 0, at.a), shipRamp(color), mine ? '#fff1e2' : '#ffffff70');
    ctx.globalAlpha = 1;
    if (s.shield || s.safe) {
      ctx.strokeStyle = s.shield ? '#8fdcf5' : '#ffffff55';
      ctx.lineWidth = s.shield ? 2.4 : 1;
      ctx.beginPath();
      ctx.arc(x, y, size * 1.75, 0, TAU);
      ctx.stroke();
      if (s.shield) glow(ctx, '#5abee1', x, y, size * 2.1, 0.35);
    }
    if (!mine) this.#label(ctx, name, x, y + size * 1.7 + 14, '#ffffff');
  }

  #drawEffects(ctx, dt) {
    const { scale } = this;
    for (const e of this.effects) {
      e.age += dt;
      const t = e.age / e.life;
      if (t >= 1) continue;
      const [x, y] = this.place(e);
      if (!this.visible(x, y, 200)) continue;
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, e.color, x, y, (30 + e.size * 34) * scale * (0.6 + t), (1 - t) ** 2);
      ctx.strokeStyle = e.color;
      ctx.globalAlpha = (1 - t) * 0.8;
      ctx.lineWidth = 3 * (1 - t) + 0.5;
      ctx.beginPath();
      ctx.arc(x, y, (14 + (40 + e.size * 24) * Math.sqrt(t)) * scale, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = e.color;
      for (const p of e.shards) {
        const far = p.v * e.age * scale;
        const a = p.spin * e.age + p.a;
        const [px, py, r] = [x + Math.cos(p.a) * far, y + Math.sin(p.a) * far, p.r * scale * (1.2 - t)];
        ctx.beginPath();
        for (const k of [0, 2.2, 3.9]) ctx.lineTo(px + Math.cos(a + k) * r, py + Math.sin(a + k) * r);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    this.effects = this.effects.filter((e) => e.age < e.life);
  }

  // The radar keeps you in the middle, since the world has no edges.
  #drawRadar() {
    const { model, radar, camera } = this;
    const ctx = radar.getContext('2d');
    const { width: w, height: h } = radar;
    ctx.clearRect(0, 0, w, h);
    const dot = (p, r, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(w / 2 + (delta(p.x, camera.x, model.world.w) / model.world.w) * w,
        h / 2 + (delta(p.y, camera.y, model.world.h) / model.world.h) * h, r, 0, TAU);
      ctx.fill();
    };
    for (const r of model.rocks.values()) dot(model.thingAt(r), 1.5 + r.size * 1.5, 'rgba(90,190,225,.35)');
    for (const u of model.pickups.values()) dot(u, 4, PICKUPS[u.kind].color);
    for (const s of model.ships.values()) {
      if (s.alive) dot(model.shipAt(s), s.id === model.me ? 7 : 5, this.person(s.id).color);
    }
    const [vw, vh] = [(this.w / this.scale / model.world.w) * w, (this.h / this.scale / model.world.h) * h];
    ctx.strokeStyle = 'rgba(255,255,255,.3)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect((w - vw) / 2, (h - vh) / 2, vw, vh);
  }
}
