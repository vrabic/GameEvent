import { ERRAND_MS, REACH, STEP_MS, placeAt } from '../../../public/games/crowd-cover/rules.js';

/**
 * Plays for a seat without a person: runs errands, blends in more or less well
 * and accuses whoever looks suspicious to the watcher.
 */
export class BotPlayer {
  constructor(random) {
    this.random = random;
    this.calm = 0.35 + random() * 0.6; // how patiently it blends in
    this.waitUntil = 0;
    this.bold = 1 + random() * 1.1; // how much suspicion it needs
  }

  /** Returns the index of a figure to unmask, or null. */
  play({ seat, crowd, watcher, tick, ready, frozen }) {
    const figure = crowd.figures[seat.figure];
    if (frozen && !this.careless) {
      if (this.careless === undefined) this.careless = this.random() > 0.62 + this.calm * 0.38;
      if (!this.careless && figure.plan.length) { this.paused = true; figure.plan = []; }
    }
    if (!frozen) this.careless = undefined;
    if (!frozen || this.careless) this.#walk(seat, figure, crowd, tick);
    return ready ? this.#suspect(seat, figure, crowd, watcher) : null;
  }

  #walk(seat, figure, crowd, tick) {
    if (figure.plan.length || tick < this.waitUntil) return;
    const pause = (from, to) => { this.waitUntil = tick + Math.round((crowd.between(from, to) * 1000) / STEP_MS); };
    if (placeAt(crowd.square, figure.x, figure.y) === seat.errand) return pause(ERRAND_MS / 1000, ERRAND_MS / 1000 + 0.3);
    if (this.random() < this.calm * 0.45) { // does something pointless, like the crowd
      crowd.think(figure);
      return;
    }
    crowd.toPlace(figure, seat.errand);
    this.waitUntil = 0;
  }

  #suspect(seat, own, crowd, watcher) {
    let best = null;
    let most = this.bold;
    crowd.figures.forEach((f, i) => {
      if (i === seat.figure || f.gone || Math.hypot(f.x - own.x, f.y - own.y) > REACH) return;
      const doubt = watcher.seen[i].suspicion * (0.7 + this.random() * 0.6);
      if (doubt > most) { most = doubt; best = i; }
    });
    return best !== null && this.random() < 0.08 ? best : null;
  }
}
