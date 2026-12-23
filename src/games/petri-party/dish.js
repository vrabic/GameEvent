// Pure rules of Petri Party: a round dish, cells that eat and grow, food and
// spores. No timers and no networking. Lengths are in dish units, times in
// seconds, and a cell's area grows with its mass.

export const START_MASS = 12;
export const MAX_PIECES = 8;
export const MIN_SPLIT_MASS = 30;
export const EAT_RATIO = 1.2; // how many times heavier the eater has to be
export const SPORE_RADIUS = 62;
export const RESPAWN_AFTER = 3;
export const SHIELD_TIME = 2.5; // after a spawn: cannot eat players or be eaten

const SPORE_BURST_MASS = 90; // heavier cells burst on a spore, lighter ones hide in it
const FOOD_PER_PLAYER = 45;
const FOOD_GROWTH_PER_PLAYER = 5; // new crumbs per second
const SHRINK_FREE_MASS = 40;
const SHRINK_PER_SECOND = 0.004;
const LAUNCH_DECAY = 4;
const LOOSE_TIME = 0.35; // fresh pieces fly apart before they push each other
const BUCKET = 120;

export const radiusOf = (mass) => 9 * Math.sqrt(mass);
export const speedOf = (mass) => 330 * (mass / START_MASS) ** -0.2;
export const dishRadius = (players) => Math.round(Math.min(2400, 520 * Math.sqrt(Math.max(players, 4))));

export class Dish {
  constructor(playerCount, { random = Math.random } = {}) {
    const size = Math.max(playerCount, 4);
    this.random = random;
    this.radius = dishRadius(playerCount);
    this.time = 0;
    this.nextCellId = 1;
    this.players = new Map();
    this.cells = [];
    // Food lives in numbered slots, so a change is just a slot number.
    this.food = Array.from({ length: size * FOOD_PER_PLAYER }, () => null);
    this.foodPerSecond = size * FOOD_GROWTH_PER_PLAYER;
    this.foodDue = 0;
    this.buckets = new Map();
    this.emptySlots = [];
    for (let slot = 0; slot < this.food.length; slot++) this.#placeFood(slot);
    this.spores = Array.from({ length: Math.round(size * 0.6) }, () => this.#sporeSpot());
  }

  // ---- players

  addPlayer(id) {
    if (this.players.has(id)) return;
    this.players.set(id, { id, aim: { x: 0, y: 0 }, best: 0, respawnAt: null, eatenBy: null });
    this.#spawn(id);
  }

  removePlayer(id) {
    this.players.delete(id);
    this.cells = this.cells.filter((c) => c.owner !== id);
  }

  /** Point the player somewhere, as an offset from the middle of their cells. */
  aim(id, x, y) {
    const player = this.players.get(id);
    if (!player || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const length = Math.hypot(x, y);
    const scale = length > 5000 ? 5000 / length : 1;
    player.aim = { x: x * scale, y: y * scale };
  }

  piecesOf(id) { return this.cells.filter((c) => c.owner === id); }

  massOf(id) { return this.piecesOf(id).reduce((sum, c) => sum + c.mass, 0); }

  /** Centre of a player's cells, weighted by mass; null while they are out. */
  centreOf(id) {
    let x = 0, y = 0, mass = 0;
    for (const c of this.cells) {
      if (c.owner !== id) continue;
      x += c.x * c.mass; y += c.y * c.mass; mass += c.mass;
    }
    return mass ? { x: x / mass, y: y / mass, mass } : null;
  }

  isShielded(cell) { return cell.shieldUntil > this.time; }

  /** Halve every cell that is big enough and launch the new halves. */
  split(id) {
    const player = this.players.get(id);
    const centre = player && this.centreOf(id);
    if (!centre) return false;
    const pieces = this.piecesOf(id).sort((a, b) => b.mass - a.mass);
    let count = pieces.length;
    for (const cell of pieces) {
      if (count >= MAX_PIECES || cell.mass < MIN_SPLIT_MASS) break;
      const angle = Math.atan2(centre.y + player.aim.y - cell.y, centre.x + player.aim.x - cell.x);
      this.#launch(cell, cell.mass / 2, angle);
      count++;
    }
    return count > pieces.length;
  }

  #launch(from, mass, angle) {
    from.mass -= mass;
    const speed = 560 + 3.2 * radiusOf(mass);
    const piece = this.#cell(from.owner, from.x, from.y, mass);
    piece.vx = Math.cos(angle) * speed;
    piece.vy = Math.sin(angle) * speed;
    piece.shieldUntil = from.shieldUntil;
    for (const c of [from, piece]) c.mergeAt = this.time + Math.min(20, 8 + c.mass * 0.02);
    this.cells.push(piece);
  }

  #cell(owner, x, y, mass) {
    return { id: this.nextCellId++, owner, x, y, mass, vx: 0, vy: 0, bornAt: this.time, mergeAt: 0, shieldUntil: 0 };
  }

  #spawn(id) {
    // Of a few random places, take the one furthest from anybody's edge.
    let spot = null;
    let bestRoom = -Infinity;
    for (let i = 0; i < 12; i++) {
      const p = this.#randomPoint(this.radius * 0.9);
      const room = Math.min(...this.cells.map((c) => Math.hypot(c.x - p.x, c.y - p.y) - radiusOf(c.mass)), Infinity);
      if (room > bestRoom) { bestRoom = room; spot = p; }
    }
    const cell = this.#cell(id, spot.x, spot.y, START_MASS);
    cell.shieldUntil = this.time + SHIELD_TIME;
    this.cells.push(cell);
    const player = this.players.get(id);
    player.respawnAt = null;
    player.eatenBy = null;
    player.best = Math.max(player.best, START_MASS);
  }

  #randomPoint(within) {
    const angle = this.random() * Math.PI * 2;
    const distance = Math.sqrt(this.random()) * within;
    return { x: Math.round(Math.cos(angle) * distance), y: Math.round(Math.sin(angle) * distance) };
  }

  // ---- food and spores

  #bucketKey(x, y) { return Math.floor(x / BUCKET) * 1000 + Math.floor(y / BUCKET); }

  #placeFood(slot) {
    const p = this.#randomPoint(this.radius - 15);
    this.food[slot] = p;
    const key = this.#bucketKey(p.x, p.y);
    if (!this.buckets.has(key)) this.buckets.set(key, new Set());
    this.buckets.get(key).add(slot);
  }

  #takeFood(slot) {
    const p = this.food[slot];
    this.food[slot] = null;
    this.buckets.get(this.#bucketKey(p.x, p.y)).delete(slot);
    this.emptySlots.push(slot);
  }

  /** Slots of the food within a distance of a point. */
  foodNear(x, y, distance) {
    const found = [];
    const last = Math.floor((y + distance) / BUCKET);
    for (let bx = Math.floor((x - distance) / BUCKET); bx <= Math.floor((x + distance) / BUCKET); bx++) {
      for (let by = Math.floor((y - distance) / BUCKET); by <= last; by++) {
        for (const slot of this.buckets.get(bx * 1000 + by) ?? []) {
          const f = this.food[slot];
          if ((f.x - x) ** 2 + (f.y - y) ** 2 < distance * distance) found.push(slot);
        }
      }
    }
    return found;
  }

  #sporeSpot() {
    let spot;
    let tries = 0;
    do {
      spot = this.#randomPoint(this.radius * 0.88);
      tries++;
    } while (tries < 20 && this.cells.some((c) => Math.hypot(c.x - spot.x, c.y - spot.y) < radiusOf(c.mass) + 200));
    return spot;
  }

  // ---- time

  /** Advance by dt seconds. Returns what changed besides the cells. */
  step(dt) {
    this.time += dt;
    const changes = { foodAdded: [], foodGone: [], spores: [], eaten: [] };
    this.#growFood(dt, changes);
    for (const p of this.players.values()) if (p.respawnAt !== null && p.respawnAt <= this.time) this.#spawn(p.id);
    this.#move(dt);
    this.#arrangePieces();
    for (const c of this.cells) this.#keepInside(c);
    this.#eatFood(changes);
    this.#touchSpores(changes);
    this.#eatCells(changes);
    for (const c of this.cells) {
      if (c.mass > SHRINK_FREE_MASS) c.mass -= (c.mass - SHRINK_FREE_MASS) * SHRINK_PER_SECOND * dt;
    }
    const totals = new Map();
    for (const c of this.cells) totals.set(c.owner, (totals.get(c.owner) ?? 0) + c.mass);
    for (const [id, mass] of totals) {
      const player = this.players.get(id);
      player.best = Math.max(player.best, mass);
    }
    return changes;
  }

  #growFood(dt, changes) {
    this.foodDue = Math.min(this.foodDue + this.foodPerSecond * dt, this.emptySlots.length);
    while (this.foodDue >= 1) {
      this.foodDue--;
      const slot = this.emptySlots.shift();
      this.#placeFood(slot);
      changes.foodAdded.push(slot);
    }
  }

  #move(dt) {
    const centres = new Map([...this.players.keys()].map((id) => [id, this.centreOf(id)]));
    const fade = Math.exp(-LAUNCH_DECAY * dt);
    for (const c of this.cells) {
      const { aim } = this.players.get(c.owner);
      const centre = centres.get(c.owner);
      if (aim.x || aim.y) {
        const dx = centre.x + aim.x - c.x;
        const dy = centre.y + aim.y - c.y;
        const distance = Math.hypot(dx, dy);
        // Full speed once the pointer is outside the cell, slower inside it.
        const speed = speedOf(c.mass) * Math.min(1, distance / radiusOf(c.mass));
        if (distance > 1) { c.x += (dx / distance) * speed * dt; c.y += (dy / distance) * speed * dt; }
      }
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vx *= fade;
      c.vy *= fade;
    }
  }

  // A player's own pieces push each other apart until they may merge again.
  #arrangePieces() {
    const merged = new Set();
    for (const id of this.players.keys()) {
      const pieces = this.piecesOf(id);
      for (let i = 0; i < pieces.length; i++) {
        for (let j = i + 1; j < pieces.length; j++) {
          const a = pieces[i];
          const b = pieces[j];
          if (merged.has(a) || merged.has(b)) continue;
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let distance = Math.hypot(dx, dy);
          const ra = radiusOf(a.mass);
          const rb = radiusOf(b.mass);
          if (a.mergeAt <= this.time && b.mergeAt <= this.time) {
            if (distance > Math.max(ra, rb) - Math.min(ra, rb) * 0.4) continue;
            const [big, small] = a.mass >= b.mass ? [a, b] : [b, a];
            big.mass += small.mass;
            merged.add(small);
            continue;
          }
          const loose = this.time - Math.max(a.bornAt, b.bornAt) < LOOSE_TIME;
          const overlap = ra + rb - distance;
          if (loose || overlap <= 0) continue;
          if (distance < 0.01) { dx = 1; dy = 0; distance = 1; }
          const total = a.mass + b.mass;
          const push = Math.min(overlap, 40) / distance;
          a.x -= dx * push * (b.mass / total);
          a.y -= dy * push * (b.mass / total);
          b.x += dx * push * (a.mass / total);
          b.y += dy * push * (a.mass / total);
        }
      }
    }
    if (merged.size) this.cells = this.cells.filter((c) => !merged.has(c));
  }

  #keepInside(c) {
    const limit = Math.max(0, this.radius - radiusOf(c.mass) * 0.6);
    const distance = Math.hypot(c.x, c.y);
    if (distance > limit) { c.x *= limit / distance; c.y *= limit / distance; }
  }

  #eatFood(changes) {
    for (const c of this.cells) {
      for (const slot of this.foodNear(c.x, c.y, radiusOf(c.mass))) {
        this.#takeFood(slot);
        c.mass += 1;
        changes.foodGone.push(slot);
      }
    }
  }

  #touchSpores(changes) {
    this.spores.forEach((spore, index) => {
      const cell = this.cells.find((c) => c.mass >= SPORE_BURST_MASS && !this.isShielded(c)
        && Math.hypot(c.x - spore.x, c.y - spore.y) < radiusOf(c.mass));
      if (!cell) return;
      const parts = MAX_PIECES - this.piecesOf(cell.owner).length;
      const turn = this.random() * Math.PI * 2;
      const share = (cell.mass * 0.6) / Math.max(parts, 1);
      for (let i = 0; i < parts; i++) this.#launch(cell, share, turn + (i / parts) * Math.PI * 2);
      this.spores[index] = this.#sporeSpot();
      changes.spores.push(index);
    });
  }

  #eatCells(changes) {
    const bySize = [...this.cells].sort((a, b) => b.mass - a.mass);
    const gone = new Set();
    for (let i = 0; i < bySize.length; i++) {
      const big = bySize[i];
      if (gone.has(big) || this.isShielded(big)) continue;
      for (let j = i + 1; j < bySize.length; j++) {
        const small = bySize[j];
        if (gone.has(small) || small.owner === big.owner || this.isShielded(small)) continue;
        if (big.mass < small.mass * EAT_RATIO) continue;
        const reach = radiusOf(big.mass) - radiusOf(small.mass) * 0.4;
        if (Math.hypot(big.x - small.x, big.y - small.y) > reach) continue;
        big.mass += small.mass;
        gone.add(small);
        const isLast = !this.cells.some((c) => c.owner === small.owner && !gone.has(c));
        if (isLast) {
          const victim = this.players.get(small.owner);
          victim.respawnAt = this.time + RESPAWN_AFTER;
          victim.eatenBy = big.owner;
          changes.eaten.push({ id: small.owner, by: big.owner });
        }
      }
    }
    if (gone.size) this.cells = this.cells.filter((c) => !gone.has(c));
  }
}
