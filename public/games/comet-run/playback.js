/**
 * Plays the server's ticks at an even pace, although they arrive unevenly.
 * It runs just late enough that a tick was nearly always received in time:
 * a few milliseconds on a good line, more on a shaky one.
 */
export class Playback {
  #samples = [];
  #base = null; // local time at which tick 0 is due
  #lastFrame = null;

  constructor(stepMs, tick) {
    this.stepMs = stepMs;
    this.tick = tick; // the last tick that was applied
    this.queue = [];
  }

  /** Messages without a tick number (n) keep their place in the order. */
  receive(message, now) {
    this.queue.push(message);
    if (message.k !== 'tick') return;
    this.#samples.push(now - message.n * this.stepMs);
    if (this.#samples.length > 45) this.#samples.shift();
  }

  /** Applies everything that is due and returns the progress (0 to 1) to the next tick. */
  advance(now, apply) {
    this.#follow(now);
    const due = this.#base === null ? this.tick : (now - this.#base) / this.stepMs;
    while (this.queue.length && !(this.queue[0].k === 'tick' && this.queue[0].n > due)) {
      const message = this.queue.shift();
      if (message.k === 'tick') this.tick = message.n;
      apply(message);
    }
    return Math.max(0, Math.min(1, due - this.tick));
  }

  // Moves towards the latest arrival of the last seconds, slowly enough that
  // nobody sees the speed change.
  #follow(now) {
    if (!this.#samples.length) return;
    const target = Math.max(...this.#samples) + 2;
    const elapsed = now - (this.#lastFrame ?? now);
    this.#lastFrame = now;
    if (this.#base === null || Math.abs(target - this.#base) > 300) this.#base = target;
    else this.#base += Math.max(-elapsed * 0.04, Math.min(elapsed * 0.25, target - this.#base));
  }
}
