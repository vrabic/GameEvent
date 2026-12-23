import {
  COLLAPSE_EVERY, COLLAPSE_START, COLLAPSE_WARNING, COUNTDOWN, CRATE, DIR_NAMES, DIRS, FLAG, FLAME, FLOOR, FUSE,
  KICK_STEP, MAX, POWERUPS, RUBBLE, SHIELD_GRACE, START, UNIT, blastTiles, isSolid, moveAny, overlaps,
  ringOf, speedOf, tileOf,
} from '../../../public/games/short-fuse/rules.js';
import { createMap, randomFrom, sizeFor, spawnTiles, toUnits } from './map.js';

const ADOPT_LIMIT = 0.75 * UNIT;
const DROP_CHANCE = 0.38;
const DROPS = 'bbbbffffssskkh'; // one letter per ticket

/**
 * One round of Short Fuse. Knows nothing about sockets, names or timers.
 * Call tick() TICK_RATE times a second; changes() then returns what is new.
 */
export class Arena {
  /** @param {Array<string|number>} ids the players of this round; a player's slot is their index here */
  constructor(ids, { seed = Math.floor(Math.random() * 2 ** 32), size = sizeFor(ids.length), crateShare } = {}) {
    this.random = randomFrom(seed);
    [this.w, this.h] = size;
    const spawns = spawnTiles(this.w, this.h, ids.length);
    this.grid = createMap(this.w, this.h, spawns, this.random, crateShare);
    for (let i = spawns.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [spawns[i], spawns[j]] = [spawns[j], spawns[i]];
    }
    this.players = new Map(ids.map((id, slot) => [id, {
      id, slot, ...toUnits(spawns[slot]), dir: 'down', wanted: [], moving: false,
      alive: true, outAt: null, kills: 0, ...START, kick: false, shield: false, graceUntil: 0,
    }]));
    this.phase = 'countdown'; // countdown → playing → over
    this.time = 0; // ticks since the phase began
    this.bombs = new Map();
    this.flames = new Map(); // tile index → { until, owner }
    this.collapsed = 0;
    this.nextBomb = 1;
    this.sent = new Map([...this.players.values()].map((p) => [p.slot, this.row(p).join()]));
    this.clearChanges();
  }

  /** Takes a player who left out of the round. */
  remove(id) {
    const player = this.players.get(id);
    if (!player?.alive) return;
    this.eliminate(player, null);
    this.checkEnd();
  }

  /**
   * Either { move: ['up', 'left'], at: [x, y] }, the newest key first and empty to stop, or { bomb: [x, y] }.
   * Both positions are where the browser shows the player, which is slightly ahead of the server.
   */
  input(id, message) {
    const player = this.players.get(id);
    if (!player || !message) return;
    if (Array.isArray(message.move)) {
      if (Array.isArray(message.at)) this.adopt(player, ...message.at.slice(0, 2));
      player.wanted = message.move.filter((d) => DIR_NAMES.includes(d)).slice(0, 2);
    } else if (Array.isArray(message.bomb)) {
      this.placeBomb(player, ...message.bomb.slice(0, 2));
    }
  }

  /**
   * Messages take varying time, so a turn may arrive a tick or two late, past the opening. Taking over
   * the browser's position keeps both on the same path. Only nearby, reachable spots are accepted.
   */
  adopt(p, x, y) {
    if (this.phase !== 'playing' || !p.alive || !Number.isInteger(x) || !Number.isInteger(y)) return;
    if ((x % UNIT && y % UNIT) || Math.abs(x - p.x) + Math.abs(y - p.y) > ADOPT_LIMIT) return;
    const blocked = this.blockedFor(p);
    for (const tileX of new Set([Math.floor(x / UNIT), Math.ceil(x / UNIT)])) {
      for (const tileY of new Set([Math.floor(y / UNIT), Math.ceil(y / UNIT)])) if (blocked(tileX, tileY)) return;
    }
    Object.assign(p, { x, y });
  }

  // --- round -------------------------------------------------------------------------------

  tick() {
    this.time++;
    if (this.phase === 'countdown' && this.time >= COUNTDOWN) {
      this.phase = 'playing';
      this.time = 0;
    }
    if (this.phase !== 'playing') return;
    for (const p of this.players.values()) if (p.alive) this.movePlayer(p);
    this.moveBombs();
    this.explodeDueBombs();
    this.burn();
    this.collapse();
    this.checkEnd();
  }

  index(x, y) { return y * this.w + x; }

  tileAt(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? undefined : this.grid[this.index(x, y)]; }

  setTile(i, tile) {
    this.grid[i] = tile;
    this.tiles.set(i, tile);
  }

  bombAt(x, y) {
    for (const b of this.bombs.values()) if (b.x === x && b.y === y) return b;
    return null;
  }

  /** A bomb blocks everyone except those already standing on it. */
  blockedFor(p) {
    return (x, y) => isSolid(this.tileAt(x, y)) || (!overlaps(p, x, y) && this.bombAt(x, y) !== null);
  }

  movePlayer(p) {
    const moved = moveAny(p, p.wanted, speedOf(p.speed), this.blockedFor(p));
    p.moving = moved !== null;
    if (p.wanted.length) p.dir = moved ?? p.wanted[0];
    if (!moved && p.kick && p.wanted.length) this.kickBomb(p, p.wanted[0]);
    const i = this.index(tileOf(p.x), tileOf(p.y));
    if (this.grid[i] in POWERUPS) this.pickUp(p, i);
  }

  pickUp(p, i) {
    const kind = this.grid[i];
    this.setTile(i, FLOOR);
    if (kind === 'b') p.bombs = Math.min(MAX.bombs, p.bombs + 1);
    if (kind === 'f') p.range = Math.min(MAX.range, p.range + 1);
    if (kind === 's') p.speed = Math.min(MAX.speed, p.speed + 1);
    if (kind === 'k') p.kick = true;
    if (kind === 'h') p.shield = true;
    this.events.push({ e: 'pick', slot: p.slot, kind });
  }

  // --- bombs -------------------------------------------------------------------------------

  /** The browser names the tile it shows the player on, because it runs slightly ahead of the server. */
  placeBomb(p, x, y) {
    if (this.phase !== 'playing' || !p.alive) return false;
    const claimed = Number.isInteger(x) && Number.isInteger(y) && overlaps(p, x, y) && !isSolid(this.tileAt(x, y));
    if (!claimed) [x, y] = [tileOf(p.x), tileOf(p.y)];
    const active = [...this.bombs.values()].filter((b) => b.owner === p.slot).length;
    if (active >= p.bombs || this.bombAt(x, y)) return false;
    const id = this.nextBomb++;
    this.bombs.set(id, { id, x, y, owner: p.slot, ownerId: p.id, range: p.range, fuse: FUSE, slide: null, wait: 0 });
    this.bombsChanged = true;
    return true;
  }

  kickBomb(p, dir) {
    if (p.x % UNIT || p.y % UNIT) return;
    const [dx, dy] = DIRS[dir];
    const bomb = this.bombAt(p.x / UNIT + dx, p.y / UNIT + dy);
    if (bomb && !bomb.slide) Object.assign(bomb, { slide: dir, wait: 0 });
  }

  moveBombs() {
    for (const b of this.bombs.values()) {
      if (!b.slide || b.wait-- > 0) continue;
      const [dx, dy] = DIRS[b.slide];
      const [x, y] = [b.x + dx, b.y + dy];
      const occupied = [...this.players.values()].some((p) => p.alive && overlaps(p, x, y));
      if (isSolid(this.tileAt(x, y)) || this.bombAt(x, y) || occupied) {
        b.slide = null;
        continue;
      }
      Object.assign(b, { x, y, wait: KICK_STEP - 1 });
      const i = this.index(x, y);
      if (this.grid[i] in POWERUPS) this.setTile(i, FLOOR);
      this.bombsChanged = true;
    }
  }

  explodeDueBombs() {
    const due = [];
    for (const b of this.bombs.values()) {
      if (--b.fuse <= 0 || this.flames.has(this.index(b.x, b.y))) due.push(b);
    }
    if (!due.length) return;
    this.bombsChanged = true;
    const crates = new Set();
    const queued = new Set(due);
    // All blasts of one chain see the same crates, so the order of the chain does not matter.
    for (const b of queued) {
      this.bombs.delete(b.id);
      const tiles = blastTiles(b.x, b.y, b.range, (x, y) => this.tileAt(x, y));
      const indexes = tiles.map(([x, y]) => this.index(x, y));
      for (const i of indexes) {
        if (this.grid[i] === CRATE) crates.add(i);
        else {
          if (this.grid[i] in POWERUPS) this.setTile(i, FLOOR);
          this.flames.set(i, { until: this.time + FLAME, owner: b.ownerId });
        }
      }
      for (const other of this.bombs.values()) {
        if (!queued.has(other) && indexes.includes(this.index(other.x, other.y))) queued.add(other);
      }
      this.booms.push([b.owner, b.x, b.y, ...indexes]);
    }
    for (const i of crates) {
      const drop = this.random() < DROP_CHANCE ? DROPS[Math.floor(this.random() * DROPS.length)] : FLOOR;
      this.setTile(i, drop);
    }
  }

  burn() {
    for (const [i, flame] of this.flames) if (flame.until <= this.time) this.flames.delete(i);
    for (const p of this.players.values()) {
      if (!p.alive || p.graceUntil > this.time) continue;
      const flame = this.flames.get(this.index(tileOf(p.x), tileOf(p.y)));
      if (!flame) continue;
      if (p.shield) {
        p.shield = false;
        p.graceUntil = this.time + SHIELD_GRACE;
        this.events.push({ e: 'shield', slot: p.slot });
      } else {
        this.eliminate(p, this.players.get(flame.owner) ?? null);
      }
    }
  }

  eliminate(p, by) {
    p.alive = false;
    p.moving = false;
    p.outAt = this.time;
    if (by && by !== p) by.kills++;
    this.events.push({ e: 'out', slot: p.slot, by: by ? by.slot : null });
  }

  // --- collapse ----------------------------------------------------------------------------

  /** The ring that is about to fall, or 0. */
  get warningRing() {
    if (this.phase !== 'playing') return 0;
    const next = COLLAPSE_START + this.collapsed * COLLAPSE_EVERY;
    return this.time >= next - COLLAPSE_WARNING ? this.collapsed + 1 : 0;
  }

  /** After a while the arena falls in from the outside, so that every round ends. */
  collapse() {
    if (this.time < COLLAPSE_START + this.collapsed * COLLAPSE_EVERY) return;
    const ring = ++this.collapsed;
    for (let i = 0; i < this.grid.length; i++) {
      if (ringOf(i % this.w, Math.floor(i / this.w), this.w, this.h) !== ring) continue;
      this.setTile(i, RUBBLE);
      this.flames.delete(i);
    }
    for (const b of this.bombs.values()) {
      if (this.tileAt(b.x, b.y) !== RUBBLE) continue;
      this.bombs.delete(b.id);
      this.bombsChanged = true;
    }
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      const [x, y] = [tileOf(p.x), tileOf(p.y)];
      if (this.tileAt(x, y) === RUBBLE) this.eliminate(p, null);
      else if ([[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].some(([a, b]) => overlaps(p, a, b) && this.tileAt(a, b) === RUBBLE)) {
        Object.assign(p, toUnits([x, y]));
      }
    }
    this.events.push({ e: 'collapse', ring });
  }

  checkEnd() {
    if (this.finished || [...this.players.values()].filter((p) => p.alive).length > 1) return;
    this.phase = 'over';
    this.time = 0;
  }

  get finished() { return this.phase === 'over'; }

  /** Best first. Players who went out in the same tick share a place; `outlasted` counts those who went out earlier. */
  standings() {
    const lasted = (p) => (p.alive ? Infinity : p.outAt);
    const list = [...this.players.values()];
    return list
      .map((p) => ({
        id: p.id, alive: p.alive, kills: p.kills,
        place: 1 + list.filter((q) => lasted(q) > lasted(p)).length,
        outlasted: list.filter((q) => lasted(q) < lasted(p)).length,
      }))
      .sort((a, b) => a.place - b.place || b.kills - a.kills);
  }

  // --- network -----------------------------------------------------------------------------

  clearChanges() {
    this.tiles = new Map();
    this.events = [];
    this.booms = [];
    this.bombsChanged = false;
  }

  row(p) {
    const flags = (p.alive && FLAG.alive) | (p.kick && FLAG.kick) | (p.shield && FLAG.shield)
      | (p.graceUntil > this.time && FLAG.grace) | (p.moving && FLAG.moving);
    return [p.slot, p.x, p.y, DIR_NAMES.indexOf(p.dir), flags, p.bombs, p.range, p.speed, p.kills];
  }

  head() {
    return { phase: this.phase, time: this.time, ring: this.collapsed, warn: this.warningRing };
  }

  bombRows() { return [...this.bombs.values()].map((b) => [b.id, b.x, b.y, b.owner, b.fuse]); }

  /** Everything a browser needs to start drawing. */
  complete() {
    return {
      ...this.head(), w: this.w, h: this.h, grid: this.grid.join(''), ids: [...this.players.keys()],
      players: [...this.players.values()].map((p) => this.row(p)), bombs: this.bombRows(),
    };
  }

  /** What changed since the last call. Leaves out everything that did not. */
  changes() {
    const out = this.head();
    const players = [];
    for (const p of this.players.values()) {
      const row = this.row(p);
      const key = row.join();
      if (this.sent.get(p.slot) === key) continue;
      this.sent.set(p.slot, key);
      players.push(row);
    }
    if (players.length) out.players = players;
    if (this.tiles.size) out.tiles = [...this.tiles];
    if (this.bombsChanged) out.bombs = this.bombRows();
    if (this.booms.length) out.booms = this.booms;
    if (this.events.length) out.events = this.events;
    this.clearChanges();
    return out;
  }
}
