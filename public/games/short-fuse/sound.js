// Short square-wave effects, made on the spot. Browsers allow sound only after a key press or tap.
const KEY = 'short-fuse-muted';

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

  function boom(volume) {
    if (muted || !context) return;
    const length = 0.35;
    const buffer = context.createBuffer(1, context.sampleRate * length, context.sampleRate);
    const data = buffer.getChannelData(0);
    let level = 0;
    for (let i = 0; i < data.length; i++) {
      if (i % 24 === 0) level = Math.random() * 2 - 1; // coarse steps sound like an old console
      data[i] = level * (1 - i / data.length) ** 2;
    }
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = volume;
    source.connect(gain).connect(context.destination);
    source.start();
  }

  return {
    unlock() { context ??= new AudioContext(); if (context.state === 'suspended') context.resume(); },
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* storage may be blocked */ }
    },
    close() { context?.close(); },
    place: () => tone(220, 110, 0.08),
    pick: () => { tone(520, 780, 0.07); tone(780, 1170, 0.09, 0.05, 'square', 0.07); },
    shield: () => tone(900, 300, 0.25, 0.05, 'triangle'),
    out: () => tone(440, 55, 0.6, 0.07),
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.14, 0.05, 'square', i * 0.12)),
    beep: (high) => tone(high ? 880 : 440, high ? 880 : 440, high ? 0.3 : 0.1),
    boom,
  };
}
