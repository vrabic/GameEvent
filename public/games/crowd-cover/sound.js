// Short tones made on the spot; silent until the first click or key press.
// There is deliberately no sound for a finished errand or a chosen figure:
// people often sit next to each other, and it would give them away.
const STORAGE_KEY = 'crowd-cover-muted';

export function createSound() {
  let context = null;
  let muted = false;
  try { muted = localStorage.getItem(STORAGE_KEY) === '1'; } catch { /* storage is blocked */ }

  function tone(from, to, seconds, { type = 'triangle', volume = 0.09, after = 0 } = {}) {
    if (muted || context?.state !== 'running') return;
    const start = context.currentTime + after;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + seconds);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + seconds);
  }
  const tune = (notes, gap, seconds, options) => notes.forEach((f, i) => tone(f, f, seconds, { ...options, after: i * gap }));

  return {
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      try { localStorage.setItem(STORAGE_KEY, muted ? '1' : '0'); } catch { /* storage is blocked */ }
    },
    unlock() {
      context ??= window.AudioContext ? new AudioContext() : null;
      if (context?.state === 'suspended') context.resume();
    },
    beep(final) { tone(final ? 880 : 440, final ? 880 : 440, final ? 0.35 : 0.12); },
    freeze() { tune([1319, 988, 784], 0.09, 0.5); },
    thaw() { tune([784, 1175], 0.1, 0.3, { volume: 0.05 }); },
    gather() { tune([523, 659, 784, 1047], 0.13, 0.3); },
    hit() { tune([392, 523, 659, 1047], 0.07, 0.25, { type: 'square', volume: 0.045 }); },
    miss() { tone(300, 210, 0.22, { type: 'sawtooth', volume: 0.05 }); tone(220, 110, 0.4, { type: 'sawtooth', volume: 0.05, after: 0.22 }); },
    end() { tune([523, 659, 784, 1047, 1319], 0.12, 0.5); },
    close() { context?.close(); },
  };
}
