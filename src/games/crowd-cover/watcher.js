import { REACH, STAND, STEP_MS, placeAt } from '../../../public/games/crowd-cover/rules.js';

const seconds = (ticks) => (ticks * STEP_MS) / 1000;

/**
 * What an attentive person could notice about the figures. Built only from what
 * every browser gets to see, so bot players know nothing that people don't.
 */
export class Watcher {
  constructor(square, figures) {
    this.square = square;
    this.seen = figures.map((f) => this.#fresh(f.d, 0));
  }

  #fresh(d, tick) { return { suspicion: 0, d, since: tick }; }

  forget(i, tick) { this.seen[i] = this.#fresh(STAND, tick); }

  /** turned: the list that is also sent to everybody. */
  notice(turned, tick) {
    for (const [i, x, y, d] of turned) {
      const s = this.seen[i];
      if (s.d === STAND && d !== STAND) {
        // Exactly long enough for an errand, then straight on.
        const stood = seconds(tick - s.since);
        if (placeAt(this.square, x, y) >= 0 && stood >= 1.9 && stood < 3) s.suspicion += 0.4;
        else if (stood >= 1) s.suspicion *= 0.75;
      }
      if (d === STAND || s.d === STAND) s.since = tick;
      s.d = d;
    }
  }

  /** Called once a second. */
  fade() { for (const s of this.seen) s.suspicion *= 0.985; }

  /** Called while everybody should be standing still. */
  catchWalkers(amount) { for (const s of this.seen) if (s.d !== STAND) s.suspicion += amount; }

  /** Whoever tried to unmask somebody was standing close by. */
  attempt(figures, target) {
    const { x, y } = figures[target];
    figures.forEach((f, i) => {
      if (i !== target && !f.gone && Math.hypot(f.x - x, f.y - y) <= REACH) this.seen[i].suspicion += 0.25;
    });
  }
}
