import { JUMP, LEFT, RIGHT, step } from '../../../public/games/girder-gallop/sim.js';

// What a bot can choose from: what to do first, for how long, and what then.
// Each entry is a list of [keys, ticks]; the last one is held on.
const PLANS = [
  [[RIGHT, 999]],
  [[RIGHT | JUMP, 26], [RIGHT, 999]],
  [[RIGHT | JUMP, 7], [RIGHT, 999]],
  [[RIGHT, 7], [RIGHT | JUMP, 26], [RIGHT, 999]],
  [[RIGHT, 14], [RIGHT | JUMP, 26], [RIGHT, 999]],
  [[RIGHT, 22], [RIGHT | JUMP, 26], [RIGHT, 999]],
  [[RIGHT | JUMP, 26], [0, 999]],
  [[RIGHT | JUMP, 26], [LEFT, 5], [RIGHT, 999]],
  [[JUMP, 26], [RIGHT, 999]],
  [[0, 12]],
  [[LEFT, 10], [0, 8]],
  [[LEFT | JUMP, 22], [0, 999]],
];
const FAR = 85; // ticks a bot looks ahead
const SETTLE = 14; // it must still stand this long after stopping

const keysAt = (plan, t) => {
  for (const [keys, ticks] of plan) { if (t < ticks) return keys; t -= ticks; }
  return 0;
};

/** Runs for a bot by trying out in its head what would happen. */
export class Pacer {
  constructor(random = Math.random, skill = 0.4 + random() * 0.55) {
    this.random = random;
    this.skill = skill;
    this.plan = null;
    this.t = 0;
    this.until = 0;
    this.pause = Math.floor(random() * 30); // not all are off at the same moment
  }

  keys(course, r, n) {
    if (r.dead || r.stun || r.done) { this.plan = null; return 0; }
    if (this.pause > 0) { this.pause--; return 0; }
    if (!this.plan || this.t >= this.until) {
      if (r.ground < 0 && this.plan && this.t < 200) return keysAt(this.plan, this.t++);
      this.#choose(course, r, n);
      // Nobody reacts at once, and some take their time.
      if (r.ground >= 0 && this.random() > this.skill) this.pause = Math.floor(this.random() * 24);
      if (this.pause) { this.plan = null; return 0; }
    }
    return keysAt(this.plan, this.t++);
  }

  #choose(course, r, n) {
    this.t = 0;
    // Now and then a bot just goes for it.
    if (this.random() > 0.9 + this.skill * 0.1) {
      this.plan = PLANS[Math.floor(this.random() * 4)];
      this.until = 20;
      return;
    }
    let best = { score: -Infinity, plan: PLANS[9], until: 8 };
    for (const plan of PLANS) {
      const found = this.#foresee(course, r, n, plan);
      if (found.score > best.score) best = found;
    }
    this.plan = best.plan;
    this.until = best.until;
  }

  // The best moment of a plan is the one at which the runner stands furthest
  // ahead and would be safe if it stopped right there.
  #foresee(course, r, n, plan) {
    const me = { ...r, cracks: { ...r.cracks } };
    let best = { score: -Infinity, plan, until: 1 };
    let left = r.ground < 0;
    for (let t = 0; t < FAR; t++) {
      step(course, me, keysAt(plan, t), n + t);
      if (me.dead || me.stun) break;
      if (me.ground < 0) left = true;
      if (me.ground < 0 || (t % 6 !== 5 && !(left && me.event) && t < FAR - 1)) continue;
      const score = me.x - r.x - t * 1.2;
      if (score > best.score && safe(course, me, n + t + 1)) best = { score, plan, until: t + 1 };
      if (me.done) break;
      if (left) break; // landed: think again from there
    }
    return best;
  }
}

function safe(course, runner, n) {
  const me = { ...runner, cracks: { ...runner.cracks } };
  for (let t = 0; t < SETTLE; t++) {
    step(course, me, me.vx > 40 ? LEFT : 0, n + t);
    if (me.dead || me.stun) return false;
  }
  return me.y < 200;
}
