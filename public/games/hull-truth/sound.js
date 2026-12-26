// Short square-wave beeps, made on the fly.
export class Sound {
  /** Browsers only allow sound after a key press or click, so call this from one. */
  unlock() {
    this.context ??= globalThis.AudioContext ? new AudioContext() : null;
    if (this.context?.state === 'suspended') this.context.resume();
  }

  #tone(from, to, length, volume, type = 'square', delay = 0) {
    const { context } = this;
    if (context?.state !== 'running') return;
    const start = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + length);
  }

  tick() { this.#tone(660, 880, 0.06, 0.03); }
  wrong() { this.#tone(200, 120, 0.15, 0.04); }
  done() { [523, 659, 784].forEach((f, i) => this.#tone(f, f, 0.1, 0.04, 'square', i * 0.07)); }
  blast() { this.#tone(150, 28, 0.7, 0.12, 'sawtooth'); }
  found() { this.#tone(880, 1320, 0.2, 0.04); }
  dark() { this.#tone(400, 50, 0.9, 0.06, 'triangle'); }
  meeting() { [440, 330, 440, 330].forEach((f, i) => this.#tone(f, f, 0.18, 0.05, 'square', i * 0.2)); }

  close() { this.context?.close(); }
}
