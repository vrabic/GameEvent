// What the browser knows about the match. Smooths over the network: other tanks
// are shown a moment in the past, between two frames, while your own tank reacts
// at once and is corrected when the server answers. Does no drawing.
import {
  BRICK_HP, FLAG, FLOOR, SHELL_SPEED, TICK_RATE, angleDifference, createArena, driveTank,
} from './shared.js';

const DELAY = 3; // ticks that other tanks are shown behind the server
const STALE = 15;
const MAX_FRAMES = 40;

const radians = (degrees) => (degrees * Math.PI) / 180;
const byId = (rows) => new Map(rows.map(([id, x, y, hull, turret, hp, flags, ack]) => [id, {
  id, x: x / 100, y: y / 100, hull: radians(hull), turret: radians(turret), hp, flags, ack,
}]));
const mix = (a, b, t) => a + (b - a) * t;
const mixAngle = (a, b, t) => a + angleDifference(a, b) * t;

export class World {
  /** `on` gets { shot, bounce, shellGone, brick, kill } callbacks for effects and sound. */
  constructor(me, on = {}) {
    this.me = me;
    this.on = on;
    this.ready = false;
  }

  onMessage(message) {
    if (message.k === 'sync') this.#sync(message);
    else if (!this.ready) return;
    else if (message.k === 'frame') this.#frame(message);
    else if (message.k === 'join') this.#addScore({ ...message, kills: 0, deaths: 0 });
    else if (message.k === 'phase') this.#phase(message);
  }

  #sync(m) {
    this.ready = true;
    this.mode = m.mode;
    this.arena = createArena(m.arena);
    this.brickHp = new Map();
    this.arena.brickTiles.forEach((index, i) => this.#setBrick(index, Number(m.bricks[i])));
    this.scores = new Map();
    m.tanks.forEach((tank) => this.#addScore(tank));
    this.teams = m.teams;
    this.shells = new Map();
    for (const row of m.shells) this.#setShell(row, m.n);
    this.pickups = m.pickups;
    this.frames = [{ n: m.n, tanks: byId(m.rows) }];
    this.queue = [];
    this.clock = m.n;
    this.seq = 0;
    this.history = [];
    this.local = null;
    this.start = 0; // the countdown's end, unless it was over before we joined
    this.answered = { seq: 0, n: 0 };
    this.offset = { x: 0, y: 0 };
    this.#phase(m);
    this.#correctLocal(this.latest.get(this.me));
  }

  #phase({ phase, ends, winners }) {
    this.phase = phase;
    this.ends = ends;
    if (phase === 'countdown') this.start = ends;
    this.winners = winners;
    if (phase === 'over') this.shells.clear();
  }

  #addScore({ id, team, kills, deaths }) {
    this.scores.set(id, { id, team, kills, deaths });
  }

  #setBrick(index, hp) {
    this.brickHp.set(index, hp);
    if (hp < BRICK_HP) this.bricksChanged = true;
    if (hp === 0) this.arena.tiles[index] = FLOOR;
  }

  #setShell([id, owner, x, y, angle], n) {
    this.shells.set(id, { id, owner, x: x / 100, y: y / 100, angle: radians(angle), n });
  }

  #frame(m) {
    this.frames.push({ n: m.n, tanks: byId(m.rows) });
    if (this.frames.length > MAX_FRAMES) this.frames.shift();
    // Your own shells are shown without the delay, to match your own tank.
    const mine = (id) => this.shells.get(id)?.owner === this.me;
    const later = { ...m, shells: [], gone: [] };
    for (const row of m.shells ?? []) {
      if (row[1] === this.me) this.#shellEvent(row, m.n, true);
      else later.shells.push(row);
    }
    for (const row of m.gone ?? []) {
      if (mine(row[0])) this.#goneEvent(row, true);
      else later.gone.push(row);
    }
    this.queue.push(later);
    this.#correctLocal(this.latest.get(this.me));
    // A tab in the background draws nothing, but must not pile up work.
    if (m.n - this.clock > STALE) {
      this.clock = m.n;
      this.#playEvents();
    }
  }

  #shellEvent(row, n, live) {
    const known = this.shells.has(row[0]);
    this.#setShell(row, n);
    if (live) this.on[known ? 'bounce' : 'shot']?.(this.shells.get(row[0]));
  }

  #goneEvent([id, x, y], live) {
    this.shells.delete(id);
    if (live) this.on.shellGone?.(x / 100, y / 100);
  }

  #playEvents() {
    while (this.queue.length && this.queue[0].n <= this.renderTick) {
      const m = this.queue.shift();
      const live = this.renderTick - m.n < STALE;
      for (const row of m.shells) this.#shellEvent(row, m.n, live);
      for (const row of m.gone) this.#goneEvent(row, live);
      for (const [index, hp] of m.bricks ?? []) {
        this.#setBrick(index, hp);
        if (live) this.on.brick?.(index, hp);
      }
      if (m.pickups) this.pickups = m.pickups;
      if (m.teams) this.teams = m.teams;
      for (const [killer, victim, kills, deaths] of m.kills ?? []) {
        if (this.scores.has(killer)) this.scores.get(killer).kills = kills;
        if (this.scores.has(victim)) this.scores.get(victim).deaths = deaths;
        if (live) this.on.kill?.(killer, victim, this.tankAt(victim));
      }
    }
  }

  /** Newest state of all tanks, by player id. */
  get latest() {
    return this.frames.at(-1).tanks;
  }

  get latestTick() {
    return this.frames.at(-1).n;
  }

  get renderTick() {
    return this.clock - DELAY;
  }

  get secondsLeft() {
    return Math.max(0, (this.ends - this.clock) / TICK_RATE);
  }

  /** Moves the clock on. Call once per drawn picture. */
  advance(dt) {
    this.clock += dt * TICK_RATE;
    const drift = this.frames.at(-1).n - this.clock;
    this.clock += Math.abs(drift) > STALE ? drift : drift * Math.min(1, dt * 3);
    const fade = Math.exp(-dt * 12);
    this.offset.x *= fade;
    this.offset.y *= fade;
    this.#playEvents();
  }

  /** Drives your own tank for one tick, without waiting for the server. */
  stepLocal(move) {
    this.seq++;
    if (!this.local) return;
    this.history.push({ seq: this.seq, move });
    if (this.history.length > 60) this.history.shift();
    this.before = { ...this.local };
    if (this.#canDrive(this.seq)) driveTank(this.arena, this.local, move);
  }

  /** Whether the match will be running when the server gets to this input. */
  #canDrive(seq) {
    return this.phase !== 'over' && this.answered.n + seq - this.answered.seq > this.start;
  }

  #correctLocal(row) {
    if (!row || row.flags & FLAG.GONE) {
      this.local = null;
      this.history = [];
      return;
    }
    const shown = this.local;
    const { x, y, hull } = row;
    this.local = { x, y, hull };
    this.history = this.history.filter(({ seq }) => seq > row.ack);
    this.answered = { seq: row.ack, n: this.latestTick };
    for (const { seq, move } of this.history) {
      if (this.#canDrive(seq)) driveTank(this.arena, this.local, move);
    }
    if (shown) {
      const dx = shown.x - this.local.x;
      const dy = shown.y - this.local.y;
      if (Math.hypot(dx, dy) < 2) {
        this.offset.x += dx;
        this.offset.y += dy;
        this.before.x -= dx;
        this.before.y -= dy;
        return;
      }
    }
    this.offset = { x: 0, y: 0 };
    this.before = { ...this.local };
  }

  /** Your own tank as it should be drawn; `part` is how far the next tick has come, 0 to 1. */
  ownTank(part = 1) {
    const row = this.latest.get(this.me);
    if (!row || !this.local) return null;
    return {
      ...row,
      x: mix(this.before.x, this.local.x, part) + this.offset.x,
      y: mix(this.before.y, this.local.y, part) + this.offset.y,
      hull: mixAngle(this.before.hull, this.local.hull, part),
    };
  }

  /** Any tank at the delayed time, or null if it is not on the field. */
  tankAt(id) {
    const time = this.renderTick;
    let after = this.frames.findIndex((frame) => frame.n > time);
    if (after < 0) after = this.frames.length - 1;
    const b = this.frames[after];
    const a = this.frames[Math.max(0, after - 1)];
    const from = a.tanks.get(id);
    const to = b.tanks.get(id);
    if (!from || !to || from.flags & FLAG.GONE) return null;
    if (to.flags & FLAG.GONE || Math.hypot(to.x - from.x, to.y - from.y) > 2) return from;
    const t = b.n === a.n ? 1 : Math.max(0, Math.min(1, (time - a.n) / (b.n - a.n)));
    return {
      ...from,
      x: mix(from.x, to.x, t),
      y: mix(from.y, to.y, t),
      hull: mixAngle(from.hull, to.hull, t),
      turret: mixAngle(from.turret, to.turret, t),
    };
  }

  shellPositions() {
    return [...this.shells.values()].map((shell) => {
      const time = shell.owner === this.me ? this.clock : this.renderTick;
      const way = Math.max(0, time - shell.n) * SHELL_SPEED;
      return {
        owner: shell.owner,
        angle: shell.angle,
        x: shell.x + Math.cos(shell.angle) * way,
        y: shell.y + Math.sin(shell.angle) * way,
      };
    });
  }
}
