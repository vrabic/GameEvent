// What the browser knows about the arena, shown without waiting for the server.
//
// Every message is older than what the player is doing now. So after each one
// all ships are taken from the server and moved forward to the present: the
// own ship with the keys pressed since then, the others with the keys they
// were last seen holding. Rocks and shots need only the clock.

import { STEP, PICKUP_TICKS, SHOT_TICKS, delta, positionAt, stepShip } from './physics.js';

const MAX_LEAD = 12; // ticks to look ahead at most, about 400 ms
const RESEND_TICKS = 8;
const IDLE = { turn: 0, thrust: false, fire: false };

export class Model {
  /** me: the own player id, or null on a big screen that only watches. */
  constructor(me, send) {
    this.me = me;
    this.send = send;
    this.ready = false;
    this.world = { w: 2000, h: 1250 };
    this.ships = new Map();
    this.rocks = new Map();
    this.shots = new Map();
    this.pickups = new Map();
    this.clock = 0; // server time in ticks, running ahead by the delay
    this.ticks = 0; // own ticks since the start
    this.rest = 0; // seconds since the last own tick
    this.seq = 0;
    this.sentAt = new Map(); // seq -> own tick
    this.inputs = new Map(); // own tick -> input
    this.input = IDLE;
    this.lead = 0;
  }

  /** Takes in a message and returns its events. */
  receive(m) {
    if (m.k === 'full') {
      this.world = { w: m.world[0], h: m.world[1] };
      for (const map of [this.rocks, this.shots, this.pickups]) map.clear();
      this.ready = true;
    }
    if (!this.ready) return [];
    this.phase = m.phase;
    this.ends = m.ends;
    for (const [id, x, y, vx, vy, t0, size, armAt] of m.rocks ?? []) this.rocks.set(id, { id, x, y, vx, vy, t0, size, armAt });
    for (const [id, x, y, vx, vy, t0, owner] of m.shots ?? []) this.shots.set(id, { id, x, y, vx, vy, t0, owner });
    for (const [id, x, y, t0, kind] of m.pickups ?? []) this.pickups.set(id, { id, x, y, vx: 0, vy: 0, t0, kind });
    for (const id of m.del ?? []) for (const map of [this.rocks, this.shots, this.pickups]) map.delete(id);

    const mine = m.ships.find((row) => row[0] === this.me);
    const sent = mine && this.sentAt.get(mine[10]);
    if (sent !== undefined) {
      this.lead = Math.min(MAX_LEAD, Math.max(0, this.ticks - sent - mine[11]));
      for (const seq of this.sentAt.keys()) if (seq < mine[10]) this.sentAt.delete(seq);
    }
    const seen = new Set();
    for (const row of m.ships) {
      seen.add(row[0]);
      this.#takeShip(row, m.k === 'full');
    }
    for (const id of this.ships.keys()) if (!seen.has(id)) this.ships.delete(id);

    const target = m.tick + this.lead + this.rest / STEP;
    const error = target - this.clock;
    this.clock = Math.abs(error) > 8 ? target : this.clock + error * 0.1;
    return m.events ?? [];
  }

  #takeShip([id, x, y, a, vx, vy, flags, score, kills, deaths, , , backAt], jump) {
    const old = this.ships.get(id);
    const before = old && this.#shown(old);
    const ship = {
      id, x, y, a, vx, vy, score, kills, deaths, backAt,
      input: { turn: (flags & 3) - 1, thrust: Boolean(flags & 4) },
      alive: Boolean(flags & 8), safe: Boolean(flags & 16), shield: Boolean(flags & 32),
      triple: Boolean(flags & 64), rapid: Boolean(flags & 128),
      dx: 0, dy: 0, da: 0, bank: old?.bank ?? 0,
    };
    if (this.phase !== 'ready' && ship.alive) {
      for (let i = this.ticks - this.lead; i < this.ticks; i++) stepShip(ship, this.#inputOf(ship, i), this.world);
    }
    if (old?.alive && ship.alive && !jump) {
      const now = this.#shown(ship);
      const dx = delta(before.x, now.x, this.world.w);
      const dy = delta(before.y, now.y, this.world.h);
      // Glide over small corrections, jump over large ones.
      if (Math.hypot(dx, dy) < 160) Object.assign(ship, { dx, dy, da: delta(before.a, now.a, Math.PI * 2) });
    }
    this.ships.set(id, ship);
  }

  #inputOf(ship, tick) {
    if (this.phase === 'over') return IDLE;
    return ship.id === this.me ? this.inputs.get(tick) ?? ship.input : ship.input;
  }

  /** Moves everything on by dt seconds, with the keys held right now. */
  advance(dt, input = IDLE) {
    if (!this.ready) return;
    this.clock += dt / STEP;
    this.rest += dt;
    while (this.rest >= STEP) {
      this.rest -= STEP;
      this.#tick(input);
    }
    const fade = Math.exp(-dt * 9);
    for (const s of this.ships.values()) {
      s.dx *= fade; s.dy *= fade; s.da *= fade;
      const turn = this.phase === 'play' && s.alive ? this.#inputOf(s, this.ticks - 1).turn : 0;
      s.bank += (turn - s.bank) * Math.min(1, dt * 10);
    }
    for (const [id, s] of this.shots) if (this.clock - s.t0 > SHOT_TICKS) this.shots.delete(id);
    for (const [id, u] of this.pickups) if (this.clock - u.t0 > PICKUP_TICKS) this.pickups.delete(id);
  }

  #tick(input) {
    const { turn, thrust, fire } = this.input;
    const changed = input.turn !== turn || input.thrust !== thrust || input.fire !== fire;
    if (this.me !== null && (changed || this.ticks % RESEND_TICKS === 0)) {
      this.input = { ...input };
      this.sentAt.set(++this.seq, this.ticks);
      this.send({ seq: this.seq, ...this.input });
    }
    this.inputs.set(this.ticks, this.input);
    this.inputs.delete(this.ticks - MAX_LEAD * 2);
    if (this.phase !== 'ready') {
      for (const s of this.ships.values()) if (s.alive) stepShip(s, this.#inputOf(s, this.ticks), this.world);
    }
    this.ticks++;
  }

  /** Where to draw a ship: between two ticks, corrections smoothed. */
  #shown(s) {
    const back = this.phase === 'ready' ? 0 : STEP - this.rest;
    return { x: s.x - s.vx * back + s.dx, y: s.y - s.vy * back + s.dy, a: s.a + s.da };
  }

  shipAt(s) { return this.#shown(s); }

  thingAt(thing) { return positionAt(thing, Math.max(thing.t0, this.clock - 1), this.world); }

  thrusting(s) { return s.alive && this.phase === 'play' && this.#inputOf(s, this.ticks - 1).thrust; }

  secondsLeft() { return Math.max(0, (this.ends - this.clock) * STEP); }

  ranking() { return [...this.ships.values()].sort((a, b) => b.score - a.score || a.id - b.id); }
}
