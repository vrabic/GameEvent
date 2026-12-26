// Short effects, made on the spot. Muting is shared with the other games.
import { isMuted } from '../comet-run/sound.js';

export function createSound() {
  let context = null;

  function tone(from, to, length, volume = 0.05, type = 'square', delay = 0) {
    if (isMuted()) return;
    try {
      context ??= new AudioContext();
      if (context.state === 'suspended') context.resume();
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
    } catch { /* no audio on this device */ }
  }

  return {
    close() { context?.close(); },
    jump: () => tone(260, 560, 0.13, 0.035),
    land: () => tone(150, 70, 0.07, 0.07, 'triangle'),
    crack: () => { tone(210, 90, 0.05, 0.04); tone(160, 60, 0.07, 0.04, 'square', 0.06); },
    spring: () => tone(180, 1100, 0.3, 0.08, 'triangle'),
    hit: () => { tone(120, 45, 0.25, 0.14, 'triangle'); tone(300, 80, 0.12, 0.04); },
    fall: () => tone(520, 60, 0.45, 0.045, 'sawtooth'),
    back: () => tone(330, 660, 0.12, 0.05, 'triangle'),
    flag: () => { tone(660, 660, 0.09, 0.05, 'triangle'); tone(990, 990, 0.16, 0.05, 'triangle', 0.08); },
    done: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.22, 0.06, 'triangle', i * 0.09)),
  };
}
