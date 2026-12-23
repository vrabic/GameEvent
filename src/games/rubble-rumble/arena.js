// The arena of Rubble Rumble: ships, rocks, shots and pickups in a world whose
// edges wrap around. game.js calls tick() TICK_RATE times a second and sends
// update() to everybody, or snapshot() to someone who has just arrived.

import {
  TICK_RATE, STEP, SHIP_RADIUS, SHOT_RADIUS, SHOT_SPEED, SHOT_TICKS, ROCK_RADIUS,
  PICKUP_RADIUS, PICKUP_TICKS, PICKUP_KINDS, delta, mod, positionAt, stepShip,
} from '../../../public/games/rubble-rumble/physics.js';

const READY_TICKS = 3 * TICK_RATE;
const RESPAWN_TICKS = 2 * TICK_RATE;
const SAFE_TICKS = Math.round(2.5 * TICK_RATE);
const ROCK_ARM_TICKS = Math.round(1.5 * TICK_RATE); // new rocks fade in harmlessly
const POWER_TICKS = 8 * TICK_RATE;
const SILENT_TICKS = 2 * TICK_RATE; // no word from the browser: let go of the keys
const COOLDOWN = 7;
const RAPID_COOLDOWN = 4;
const PICKUP_CHANCE = 0.12;

const KILL_POINTS = 100;
const ROCK_POINTS = [0, 30, 20, 10]; // small rocks are harder to hit

const IDLE = { turn: 0, thrust: false, fire: false };
const round1 = (n) => Math.round(n * 10) / 10;
const round3 = (n) => Math.round(n * 1000) / 1000;

function worldFor(players) {
  if (players <= 4) return { w: 2000, h: 1250 };
  if (players <= 10) return { w: 2800, h: 1750 };
  return { w: 3600, h: 2250 };
}

export class Arena {
  constructor({ seconds = 180, random = Math.random } = {}) {
    this.random = random;
    this.playTicks = Math.round(seconds * TICK_RATE);
    this.tickNo = 0;
    this.nextId = 1;
    this.players = new Map(); // id -> player
    this.left = new Map(); // id -> score of people who dropped out
    this.phase = 'ready';
    this.phaseEnds = READY_TICKS;
    this.world = worldFor(0);
    this.rocks = new Map();
    this.shots = new Map();
    this.pickups = new Map();
    this.#clearChanges();
    this.needsFull = true;
    this.#fillRocks(0);
  }

  get finished() {
    return this.phase === 'over';
  }

  addPlayer(id) {
    if (this.players.has(id)) return;
    const stats = this.left.get(id) ?? { score: 0, kills: 0, deaths: 0 };
    this.left.delete(id);
    const player = { id, seq: 0, age: 0, input: IDLE, ...stats };
    this.players.set(id, player);
    this.#spawnShip(player);
    if (this.phase === 'ready') this.#fitWorld();
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.left.set(id, { score: p.score, kills: p.kills, deaths: p.deaths });
    this.players.delete(id);
  }

  /** message: { seq, turn: -1|0|1, thrust, fire }, sent whenever keys change. */
  input(id, message) {
    const p = this.players.get(id);
    if (!p || !message || typeof message !== 'object') return;
    p.input = {
      turn: Math.sign(Number(message.turn)) || 0,
      thrust: message.thrust === true,
      fire: message.fire === true,
    };
    // A quick tap may be over before the next tick, but must still fire.
    if (p.input.fire) p.tapped = true;
    if (Number.isSafeInteger(message.seq)) {
      p.seq = message.seq;
      p.age = 0;
    }
  }

  tick() {
    this.tickNo++;
    if (this.phase !== 'over' && this.tickNo >= this.phaseEnds) {
      if (this.phase === 'ready') {
        this.phase = 'play';
        this.phaseEnds = this.tickNo + this.playTicks;
      } else {
        this.phase = 'over';
        for (const id of this.shots.keys()) this.#remove(this.shots, id);
      }
    }
    for (const p of this.players.values()) {
      if (++p.age === SILENT_TICKS) p.input = IDLE;
    }
    if (this.phase === 'ready') return;

    if (this.phase === 'over') {
      for (const p of this.players.values()) if (p.alive) stepShip(p, IDLE, this.world);
      return;
    }

    this.#moveShips();
    this.#expire();
    this.#hitWithShots();
    this.#crashShips();
    this.#collect();
    this.#topUpRocks();
  }

  /** Full state, for someone who joins or reconnects. Changes nothing. */
  snapshot() {
    return {
      k: 'full',
      ...this.#common(),
      world: [this.world.w, this.world.h],
      rocks: [...this.rocks.values()].map(packRock),
      shots: [...this.shots.values()].map(packShot),
      pickups: [...this.pickups.values()].map(packPickup),
    };
  }

  /** What changed since the last update(). Call once, send to everybody. */
  update() {
    const full = this.needsFull;
    const message = full ? this.snapshot() : { k: 'tick', ...this.#common() };
    if (!full) {
      if (this.added.rocks.length) message.rocks = this.added.rocks;
      if (this.added.shots.length) message.shots = this.added.shots;
      if (this.added.pickups.length) message.pickups = this.added.pickups;
      if (this.removed.length) message.del = this.removed;
    }
    if (this.events.length) message.events = this.events;
    this.#clearChanges();
    return message;
  }

  /** The ranking, best first, with those who are disconnected right now. */
  results() {
    return [...this.players.values(), ...[...this.left].map(([id, stats]) => ({ id, ...stats }))]
      .map(({ id, score }) => ({ id, score }))
      .sort((a, b) => b.score - a.score);
  }

  // --- setup ---------------------------------------------------------------

  #fitWorld() {
    const world = worldFor(this.players.size);
    if (world.w === this.world.w) return;
    this.world = world;
    this.rocks.clear();
    for (const p of this.players.values()) p.alive = false;
    for (const p of this.players.values()) this.#spawnShip(p);
    this.#fillRocks(this.tickNo);
    this.needsFull = true;
  }

  #clearChanges() {
    this.added = { rocks: [], shots: [], pickups: [] };
    this.removed = [];
    this.events = [];
    this.needsFull = false;
  }

  #common() {
    return {
      tick: this.tickNo,
      phase: this.phase,
      ends: this.phaseEnds,
      ships: [...this.players.values()].map((p) => this.#packShip(p)),
    };
  }

  #packShip(p) {
    const { turn, thrust } = p.input;
    const flags = (turn + 1) | (thrust << 2) | (p.alive << 3)
      | ((p.safeUntil > this.tickNo) << 4) | (p.shield << 5)
      | ((p.tripleUntil > this.tickNo) << 6) | ((p.rapidUntil > this.tickNo) << 7);
    return [
      p.id, round1(p.x), round1(p.y), round3(p.a), round1(p.vx), round1(p.vy),
      flags, p.score, p.kills, p.deaths, p.seq, p.age, p.alive ? 0 : p.respawnAt,
    ];
  }

  // --- things in the arena ---------------------------------------------------

  #add(kind, thing, pack) {
    this[kind].set(thing.id, thing);
    this.added[kind].push(pack(thing));
  }

  #remove(map, id) {
    map.delete(id);
    this.removed.push(id);
  }

  /** The emptiest of a few random places. */
  #freeSpot() {
    let best;
    let bestGap = -Infinity;
    for (let i = 0; i < 16; i++) {
      const spot = { x: this.random() * this.world.w, y: this.random() * this.world.h };
      let gap = Infinity;
      for (const p of this.players.values()) {
        if (p.alive) gap = Math.min(gap, this.#distance(spot, p));
      }
      for (const r of this.rocks.values()) {
        gap = Math.min(gap, this.#distance(spot, positionAt(r, this.tickNo, this.world)) - ROCK_RADIUS[r.size]);
      }
      if (gap > bestGap) [best, bestGap] = [spot, gap];
    }
    return best;
  }

  #distance(a, b) {
    return Math.hypot(delta(a.x, b.x, this.world.w), delta(a.y, b.y, this.world.h));
  }

  #spawnShip(p) {
    Object.assign(p, this.#freeSpot(), {
      a: this.random() * Math.PI * 2, vx: 0, vy: 0, alive: true,
      tapped: false, coolUntil: 0,
      safeUntil: Math.max(this.tickNo, this.phase === 'ready' ? this.phaseEnds : 0) + SAFE_TICKS,
      respawnAt: 0, shield: false, tripleUntil: 0, rapidUntil: 0,
    });
  }

  #addRock(size, x, y, armAt) {
    const heading = this.random() * Math.PI * 2;
    const speed = (40 + this.random() * 50) * (1 + (3 - size) * 0.45);
    this.#add('rocks', {
      id: this.nextId++, x: round1(x), y: round1(y),
      vx: round1(Math.cos(heading) * speed), vy: round1(Math.sin(heading) * speed),
      t0: this.tickNo, size, armAt,
    }, packRock);
  }

  /** Keeps the amount of rock per area steady; a big one splits into 4 small. */
  #fillRocks(armAt) {
    const wanted = Math.round((this.world.w * this.world.h) / 320_000);
    let mass = 0;
    for (const r of this.rocks.values()) mass += 2 ** (r.size - 3);
    for (; mass + 1 <= wanted; mass++) {
      const { x, y } = this.#freeSpot();
      this.#addRock(3, x, y, armAt);
    }
  }

  #topUpRocks() {
    if (this.tickNo % TICK_RATE === 0) this.#fillRocks(this.tickNo + ROCK_ARM_TICKS);
  }

  // --- one tick of play --------------------------------------------------------

  #moveShips() {
    for (const p of this.players.values()) {
      if (!p.alive) {
        if (this.tickNo < p.respawnAt) continue;
        this.#spawnShip(p);
      }
      stepShip(p, p.input, this.world);
      if ((p.input.fire || p.tapped) && this.tickNo >= p.coolUntil) this.#fire(p);
      p.tapped = false;
    }
  }

  #fire(p) {
    p.coolUntil = this.tickNo + (p.rapidUntil > this.tickNo ? RAPID_COOLDOWN : COOLDOWN);
    p.safeUntil = 0; // no shooting from behind the start protection
    for (const spread of p.tripleUntil > this.tickNo ? [-0.16, 0, 0.16] : [0]) {
      const cos = Math.cos(p.a + spread);
      const sin = Math.sin(p.a + spread);
      this.#add('shots', {
        id: this.nextId++, owner: p,
        x: round1(mod(p.x + cos * SHIP_RADIUS, this.world.w)),
        y: round1(mod(p.y + sin * SHIP_RADIUS, this.world.h)),
        vx: round1(p.vx + cos * SHOT_SPEED), vy: round1(p.vy + sin * SHOT_SPEED),
        t0: this.tickNo,
      }, packShot);
    }
  }

  // Clients know these lifetimes too, so nothing needs to be announced.
  #expire() {
    for (const s of this.shots.values()) if (this.tickNo - s.t0 > SHOT_TICKS) this.shots.delete(s.id);
    for (const u of this.pickups.values()) if (this.tickNo - u.t0 > PICKUP_TICKS) this.pickups.delete(u.id);
  }

  #hitWithShots() {
    for (const shot of this.shots.values()) {
      const at = positionAt(shot, this.tickNo, this.world);
      const rock = this.#solidRocks().find((r) => this.#swept(at, shot, positionAt(r, this.tickNo, this.world), r,
        ROCK_RADIUS[r.size] + SHOT_RADIUS));
      if (rock) {
        this.#remove(this.shots, shot.id);
        shot.owner.score += ROCK_POINTS[rock.size];
        this.#breakRock(rock);
        continue;
      }
      for (const p of this.players.values()) {
        if (p === shot.owner || !this.#vulnerable(p)) continue;
        if (!this.#swept(at, shot, p, p, SHIP_RADIUS + SHOT_RADIUS)) continue;
        this.#remove(this.shots, shot.id);
        this.#hurt(p, shot.owner);
        break;
      }
    }
  }

  /** Did a shot touch the target at any moment of this tick? */
  #swept(at, shot, targetAt, target, reach) {
    const dx = delta(at.x, targetAt.x, this.world.w);
    const dy = delta(at.y, targetAt.y, this.world.h);
    const fresh = shot.t0 === this.tickNo;
    const mx = fresh ? 0 : (shot.vx - target.vx) * STEP;
    const my = fresh ? 0 : (shot.vy - target.vy) * STEP;
    const length2 = mx * mx + my * my;
    const back = length2 ? Math.min(1, Math.max(0, (dx * mx + dy * my) / length2)) : 0;
    return Math.hypot(dx - mx * back, dy - my * back) < reach;
  }

  #solidRocks() {
    return [...this.rocks.values()].filter((r) => r.armAt <= this.tickNo);
  }

  #vulnerable(p) {
    return p.alive && p.safeUntil <= this.tickNo;
  }

  #breakRock(rock) {
    const { x, y } = positionAt(rock, this.tickNo, this.world);
    this.#remove(this.rocks, rock.id);
    this.events.push(['rock', round1(x), round1(y), rock.size]);
    if (rock.size > 1) {
      this.#addRock(rock.size - 1, x, y, this.tickNo);
      this.#addRock(rock.size - 1, x, y, this.tickNo);
    }
    if (this.random() < PICKUP_CHANCE) {
      this.#add('pickups', {
        id: this.nextId++, x: round1(x), y: round1(y), vx: 0, vy: 0, t0: this.tickNo,
        kind: Math.floor(this.random() * PICKUP_KINDS.length),
      }, packPickup);
    }
  }

  #hurt(p, by) {
    if (p.shield) {
      p.shield = false;
      p.safeUntil = this.tickNo + TICK_RATE; // time to get away
      this.events.push(['block', p.id]);
      return;
    }
    p.alive = false;
    p.deaths++;
    p.respawnAt = this.tickNo + RESPAWN_TICKS;
    if (by) {
      by.score += KILL_POINTS;
      by.kills++;
    }
    this.events.push(['die', p.id, by ? by.id : 0, round1(p.x), round1(p.y)]);
  }

  #crashShips() {
    const ships = [...this.players.values()];
    for (const p of ships) {
      if (!this.#vulnerable(p)) continue;
      const rock = this.#solidRocks().find((r) => this.#distance(p, positionAt(r, this.tickNo, this.world))
        < ROCK_RADIUS[r.size] * 0.92 + SHIP_RADIUS * 0.8);
      if (rock) {
        this.#breakRock(rock);
        this.#hurt(p, null);
      }
    }
    for (const [i, a] of ships.entries()) {
      for (const b of ships.slice(i + 1)) {
        if (!this.#vulnerable(a) || !this.#vulnerable(b)) continue;
        if (this.#distance(a, b) > SHIP_RADIUS * 1.8) continue;
        // A shield turns ramming into a weapon.
        const [aShield, bShield] = [a.shield, b.shield];
        this.#hurt(a, bShield && !aShield ? b : null);
        this.#hurt(b, aShield && !bShield ? a : null);
      }
    }
  }

  #collect() {
    for (const u of this.pickups.values()) {
      for (const p of this.players.values()) {
        if (!p.alive || this.#distance(p, u) > SHIP_RADIUS + PICKUP_RADIUS) continue;
        const kind = PICKUP_KINDS[u.kind];
        if (kind === 'shield') p.shield = true;
        else p[`${kind}Until`] = this.tickNo + POWER_TICKS;
        this.#remove(this.pickups, u.id);
        this.events.push(['get', p.id, u.kind]);
        break;
      }
    }
  }
}

const packRock = (r) => [r.id, r.x, r.y, r.vx, r.vy, r.t0, r.size, r.armAt];
const packShot = (s) => [s.id, s.x, s.y, s.vx, s.vy, s.t0, s.owner.id];
const packPickup = (u) => [u.id, u.x, u.y, u.t0, u.kind];
