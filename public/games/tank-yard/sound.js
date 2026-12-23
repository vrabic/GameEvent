// Short square-wave beeps, made on the fly.
export class Sound {
  constructor() {
    this.on = true;
    this.lastAt = new Map();
  }

  /** Browsers only allow sound after a key press or click, so call this from one. */
  unlock() {
    this.context ??= globalThis.AudioContext ? new AudioContext() : null;
    if (this.context?.state === 'suspended') this.context.resume();
  }

  #tone(name, { from, to, length, volume, type = 'square' }) {
    const { context } = this;
    if (!this.on || !context || context.state !== 'running') return;
    const now = context.currentTime;
    if (now - (this.lastAt.get(name) ?? -1) < 0.05) return; // 20 tanks at once get loud
    this.lastAt.set(name, now);
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, now);
    oscillator.frequency.exponentialRampToValueAtTime(to, now + length);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + length);
  }

  shot(mine) {
    this.#tone(mine ? 'myShot' : 'shot', { from: 520, to: 110, length: 0.12, volume: mine ? 0.06 : 0.012 });
  }

  bounce() { this.#tone('bounce', { from: 900, to: 1300, length: 0.05, volume: 0.012 }); }

  hit() { this.#tone('hit', { from: 240, to: 90, length: 0.15, volume: 0.07, type: 'sawtooth' }); }

  explosion(mine) {
    this.#tone('explosion', { from: 160, to: 30, length: 0.45, volume: mine ? 0.12 : 0.04, type: 'sawtooth' });
  }

  pickup() { this.#tone('pickup', { from: 440, to: 1320, length: 0.18, volume: 0.05 }); }

  count(last) { this.#tone('count', { from: last ? 880 : 440, to: last ? 880 : 440, length: 0.15, volume: 0.05 }); }

  close() { this.context?.close(); }
}
