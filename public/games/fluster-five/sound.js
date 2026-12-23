// Short square-wave effects, made on the spot. Browsers allow sound only after a key press or tap.
const KEY = 'fluster-five-muted';

export function createSound() {
  let context = null;
  let muted = false;
  try { muted = localStorage.getItem(KEY) === '1'; } catch { /* storage may be blocked */ }

  function tone(from, to, length, { volume = 0.045, type = 'square', delay = 0 } = {}) {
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
  const tune = (notes, gap, length = gap) => notes.forEach((f, i) => tone(f, f, length, { delay: i * gap }));

  return {
    unlock() {
      try {
        context ??= new AudioContext();
        if (context.state === 'suspended') context.resume();
      } catch { /* no sound then */ }
    },
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* storage may be blocked */ }
    },
    close() { context?.close(); },
    command: () => tune([392, 523], 0.09, 0.12),
    faster: () => tune([392, 494, 587, 784, 988], 0.07, 0.1),
    go: () => tone(784, 784, 0.12),
    tick: (last) => tone(last ? 1320 : 880, last ? 1320 : 880, 0.04, { volume: 0.02 }),
    press: () => tone(300, 420, 0.05, { volume: 0.03, type: 'triangle' }),
    won: () => tune([659, 988], 0.08, 0.14),
    lost: () => { tone(220, 90, 0.35); tone(233, 95, 0.35); },
    out: () => tune([392, 330, 262, 196], 0.13, 0.18),
    back: () => tune([262, 392, 523, 659, 784], 0.08, 0.14),
    over: () => tune([523, 659, 784, 1047, 784, 1047], 0.11, 0.16),
  };
}
