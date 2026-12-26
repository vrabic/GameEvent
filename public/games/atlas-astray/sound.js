// A few synthesised sounds. "Sound off" is shared with the other games.
import { isMuted } from '../comet-run/sound.js';

export function createSound() {
  let context = null;

  function tone(from, to, length, { volume = 0.07, type = 'triangle', delay = 0 } = {}) {
    if (isMuted() || context?.state !== 'running') return;
    const start = context.currentTime + delay;
    const oscillator = new OscillatorNode(context, { type, frequency: from });
    const gain = new GainNode(context, { gain: volume });
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + length);
  }

  const unlock = () => {
    try {
      context ??= new AudioContext();
      if (context.state === 'suspended') context.resume().catch(() => {});
    } catch { /* no audio on this device */ }
  };
  unlock(); // works at once if the page has been used before

  return {
    unlock,
    ask: () => { tone(392, 392, 0.12); tone(587, 587, 0.2, { delay: 0.12 }); },
    pin: () => tone(520, 180, 0.12),
    lock: () => { tone(330, 330, 0.07); tone(660, 660, 0.12, { delay: 0.07 }); },
    tick: () => tone(1100, 800, 0.05, { volume: 0.04 }),
    drop: (i) => tone(480 - i * 9, 160, 0.09, { volume: 0.035 }),
    found: () => [440, 554, 659, 880].forEach((note, i) => tone(note, note, 0.3, { delay: i * 0.08 })),
    close() { context?.close(); },
  };
}
