// Short effects, made on the spot. Browsers allow sound only after a key press or tap.
const KEY = 'top-heavy-muted';

export function createSound() {
  let context = null;
  let muted = false;
  try { muted = localStorage.getItem(KEY) === '1'; } catch { /* storage may be blocked */ }

  function tone(from, to, length, volume = 0.05, type = 'square', delay = 0) {
    if (muted || !context) return;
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

  return {
    unlock() { context ??= new AudioContext(); if (context.state === 'suspended') context.resume(); },
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* storage may be blocked */ }
    },
    close() { context?.close(); },
    move: () => tone(300, 260, 0.03, 0.018),
    turn: () => tone(420, 560, 0.05, 0.022),
    land: () => tone(170, 70, 0.1, 0.06, 'triangle'),
    clear: (rows, chain) => [0, 4, 7, 12].slice(0, rows + 1).forEach((step, i) => {
      const f = 392 * 2 ** ((step + (chain - 1) * 3) / 12);
      tone(f, f, 0.13, 0.05, 'square', i * 0.06);
    }),
    ballast: (cells) => { tone(110, 38, 0.3, 0.05 + cells * 0.008, 'sawtooth'); tone(62, 30, 0.35, 0.12, 'triangle'); },
    warn: () => { tone(200, 190, 0.09, 0.04); tone(200, 190, 0.09, 0.04, 'square', 0.13); },
    knockout: () => { tone(330, 660, 0.1); tone(660, 990, 0.16, 0.05, 'square', 0.1); },
    out: () => tone(440, 45, 0.8, 0.07, 'sawtooth'),
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.14, 0.05, 'square', i * 0.12)),
    beep: (high) => tone(high ? 880 : 440, high ? 880 : 440, high ? 0.3 : 0.1),
  };
}
