import { DIRECTIONS, PLACE_RADIUS, SPEED, STAND, STEP_MS, placeAt, squareFor } from '../../../public/games/crowd-cover/rules.js';

const EDGE = 24;
const ticks = (seconds) => Math.round((seconds * 1000) / STEP_MS);

/**
 * All figures on the square. A figure follows a plan, a list of { d, n }: walk
 * in direction d for n steps. People and the computer make the same kind of
 * plans, so the way a figure moves never depends on who steers it.
 */
export class Crowd {
  constructor(count, random) {
    this.random = random;
    this.square = squareFor(count);
    this.figures = Array.from({ length: count }, () => this.#figure());
  }

  #figure() {
    const f = { x: 0, y: 0, d: STAND, plan: [], steered: false, gone: false, call: null };
    Object.assign(f, this.random() < 0.6 ? this.#inPlace(this.#pick(this.square.places)) : this.#anywhere());
    f.plan = [{ d: STAND, n: ticks(this.random() * 4) }];
    return f;
  }

  #pick(list) { return list[Math.floor(this.random() * list.length)]; }
  between(from, to) { return from + (to - from) * this.random(); }

  #inPlace(place) {
    const angle = this.random() * Math.PI * 2;
    const r = Math.sqrt(this.random()) * PLACE_RADIUS * 0.85;
    return this.#inside(place.x + Math.cos(angle) * r, place.y + Math.sin(angle) * r);
  }

  #anywhere() {
    return { x: this.between(EDGE, this.square.width - EDGE), y: this.between(EDGE, this.square.height - EDGE) };
  }

  #inside(x, y) {
    return { x: Math.max(EDGE, Math.min(this.square.width - EDGE, x)), y: Math.max(EDGE, Math.min(this.square.height - EDGE, y)) };
  }

  // ---- plans

  /** One diagonal and one straight stretch, in either order. */
  route(f, x, y) {
    const to = this.#inside(x, y);
    const dx = to.x - f.x;
    const dy = to.y - f.y;
    const slant = Math.min(Math.abs(dx), Math.abs(dy));
    const sx = Math.sign(dx);
    const sy = Math.sign(dy);
    const find = (a, b) => DIRECTIONS.findIndex(([u, v]) => Math.sign(u) === a && Math.sign(v) === b);
    const legs = [
      { d: find(sx, sy), n: Math.round((slant * Math.SQRT2) / SPEED) },
      { d: Math.abs(dx) > Math.abs(dy) ? find(sx, 0) : find(0, sy), n: Math.round(Math.abs(Math.abs(dx) - Math.abs(dy)) / SPEED) },
    ].filter((leg) => leg.n > 0 && leg.d !== STAND);
    return this.random() < 0.5 ? legs : legs.reverse();
  }

  walkTo(f, x, y) { f.plan = this.route(f, x, y); }

  toPlace(f, index) {
    const { x, y } = this.#inPlace(this.square.places[index]);
    this.walkTo(f, x, y);
  }

  head(f, d) { f.plan = d === STAND ? [] : [{ d, n: Infinity }]; }

  /** What a computer figure does next, with the little oddities people have. */
  think(f) {
    const here = placeAt(this.square, f.x, f.y);
    const chance = this.random();
    if (chance < 0.72) {
      const others = this.square.places.map((_, i) => i).filter((i) => i !== here);
      this.toPlace(f, this.#pick(others));
      if (this.random() < 0.22) this.#hesitate(f);
      f.plan.push({ d: STAND, n: ticks(this.between(1.4, 5.5)) });
    } else if (chance < 0.86) {
      const { x, y } = this.#anywhere();
      this.walkTo(f, x, y);
      f.plan.push({ d: STAND, n: ticks(this.between(0.4, 3)) });
    } else { // wanders about, changing its mind
      f.plan = [];
      let d = Math.floor(this.random() * 8);
      for (let i = 1 + Math.floor(this.random() * 4); i > 0; i--) {
        f.plan.push({ d, n: ticks(this.between(0.3, 2.2)) });
        if (this.random() < 0.3) f.plan.push({ d: STAND, n: ticks(this.between(0.2, 1.2)) });
        d = (d + this.#pick([1, 7, 2, 6, 1, 7])) % 8;
      }
      f.plan.push({ d: STAND, n: ticks(this.between(0.3, 2)) });
    }
  }

  // Stops for a moment on the way.
  #hesitate(f) {
    const leg = this.#pick(f.plan);
    if (!leg || leg.n < 20) return;
    const n = Math.round(this.between(0.2, 0.8) * leg.n);
    f.plan.splice(f.plan.indexOf(leg), 1, { d: leg.d, n }, { d: STAND, n: ticks(this.between(0.3, 1.3)) }, { d: leg.d, n: leg.n - n });
  }

  // ---- calls that every computer figure follows, more or less

  freeze(from, until) {
    for (const f of this.figures) {
      const late = this.random() < 0.1 ? this.between(0.8, 3) : this.between(-0.5, 0.4);
      f.call = { from: from + ticks(late), until: until + ticks(this.between(0, 1.6)) };
    }
  }

  gather(place, now, until) {
    for (const f of this.figures) {
      f.call = this.random() < 0.1 ? null : { from: now + ticks(this.between(0.3, 2.8)), until: until + ticks(this.between(-1.5, 2)), place };
    }
  }

  // Returns true while the figure has to stand still.
  #obey(f, tick) {
    const { call } = f;
    if (!call || tick < call.from) return false;
    if (tick >= call.until) {
      if (call.sent) f.plan = [];
      f.call = null;
      return false;
    }
    if (call.place === undefined) return true;
    if (!call.sent) {
      call.sent = true;
      this.toPlace(f, call.place);
      f.plan.push({ d: STAND, n: call.until - tick });
    }
    return false;
  }

  // ---- moving

  /** Moves everybody by one step and returns who turned, always in the order of the figures. */
  step(tick) {
    const changed = [];
    this.figures.forEach((f, i) => {
      if (f.gone) return;
      const held = !f.steered && this.#obey(f, tick);
      if (!f.steered && !held && !f.plan.length) this.think(f);
      let leg = held ? null : f.plan[0];
      if (leg && this.#blocked(f, leg.d)) { f.plan.shift(); leg = null; }
      const d = leg?.d ?? STAND;
      if (d !== f.d) {
        f.d = d;
        changed.push([i, Math.round(f.x), Math.round(f.y), d]); // where it was when it turned
      }
      f.x += DIRECTIONS[d][0] * SPEED;
      f.y += DIRECTIONS[d][1] * SPEED;
      if (leg && --leg.n <= 0) f.plan.shift();
    });
    return changed;
  }

  #blocked(f, d) {
    const x = f.x + DIRECTIONS[d][0] * SPEED;
    const y = f.y + DIRECTIONS[d][1] * SPEED;
    return x < EDGE || y < EDGE || x > this.square.width - EDGE || y > this.square.height - EDGE;
  }

  remove(i) { Object.assign(this.figures[i], { gone: true, steered: false, d: STAND, plan: [], call: null }); }

  /** Somebody new steps onto the square from its edge. */
  enter(i) {
    const { width, height } = this.square;
    const side = Math.floor(this.random() * 4);
    const x = side === 0 ? EDGE : side === 1 ? width - EDGE : this.between(EDGE, width - EDGE);
    const y = side === 2 ? EDGE : side === 3 ? height - EDGE : this.between(EDGE, height - EDGE);
    Object.assign(this.figures[i], { x, y, gone: false, plan: [{ d: STAND, n: ticks(0.5) }] });
  }
}
