import { pointAt } from '../../../public/games/desk-derby/tracks.js';
import { BRAKE, CAR_RADIUS, GAS, LEFT, NITRO, RESET, RIGHT, awayFrom } from '../../../public/games/desk-derby/sim.js';

const LANES = [-70, -50, -30, -10, 10, 30, 50, 70];
const STUCK_TICKS = 60;

const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

// For every sample of the lap: which lanes are free of things to crash into.
const freeLanes = new WeakMap();
function lanesOf(track) {
  if (!freeLanes.has(track)) {
    freeLanes.set(track, Array.from({ length: track.n }, (_, i) => LANES.filter((side) => {
      const p = pointAt(track, i, side);
      return track.solids.every((s) => awayFrom(s, p.x, p.y).d > CAR_RADIUS + 12);
    })));
  }
  return freeLanes.get(track);
}

/** Drives one car. Also takes over cars that have crossed the finish line. */
export class Driver {
  constructor(random = Math.random) {
    this.random = random;
    this.lane = (random() - 0.5) * 130;
    this.care = 0.8 + random() * 0.35; // below 1 brakes early, above 1 slides wide
    this.best = -Infinity;
    this.since = 0;
  }

  keys(track, car) {
    if (car.fall) { this.since = 0; return 0; }
    if (car.prog > this.best) { this.best = car.prog; this.since = 0; }
    if (++this.since > STUCK_TICKS) { this.since = 0; this.best = car.prog; return RESET; }
    if (this.random() < 0.01) this.lane = (this.random() - 0.5) * 130;

    const speed = Math.hypot(car.vx, car.vy);
    const ahead = car.prog + 4 + Math.round(speed / 55);
    let lane = this.lane;
    for (let i = car.prog + 1; i <= ahead + 5; i++) {
      const free = lanesOf(track)[((i % track.n) + track.n) % track.n];
      if (free.length === LANES.length || !free.length) continue;
      lane = free.reduce((a, b) => (Math.abs(b - this.lane) < Math.abs(a - this.lane) ? b : a));
    }
    const target = pointAt(track, ahead, lane);
    const turn = wrap(Math.atan2(target.y - car.y, target.x - car.x) - car.a);
    let keys = 0;
    if (turn > 0.08) keys |= RIGHT; else if (turn < -0.08) keys |= LEFT;

    const bend = Math.abs(wrap(pointAt(track, car.prog + 22).rot - pointAt(track, car.prog + 4).rot));
    const limit = (560 - bend * 165) * this.care;
    if (speed > limit + 60 && speed > 200) keys |= BRAKE;
    else if (speed < limit || speed < 200) keys |= GAS;
    if (bend < 0.25 && Math.abs(turn) < 0.1 && car.nitros && this.random() < 0.02) keys |= NITRO;
    return keys;
  }
}
