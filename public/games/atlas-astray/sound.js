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
    /**
     * One quarter of a second of the countdown, `delay` seconds from now, with
     * `n` quarters left of `total`: a heartbeat with every second, a tick that
     * gets higher and then faster, and a chord that swells below them.
     */
    countdown(n, total, delay) {
      const tension = 1 - n / total; // 0 at the start, nearly 1 at the end
      const beat = n % 4;
      const every = n <= 8 ? 1 : n <= 20 ? 2 : 4;
      if (beat === 0) tone(170, 58, 0.2, { volume: 0.12 + 0.12 * tension, delay });
      if (beat === 3) tone(140, 52, 0.15, { volume: 0.06 + 0.08 * tension, delay });
      if (n % every === 0) {
        const pitch = 700 + 900 * tension;
        tone(pitch, pitch * 0.7, 0.05, { volume: 0.03 + 0.04 * tension, delay });
      }
      if (beat === 0) {
        const root = 147 * 2 ** ((8 * tension) / 12); // climbs by more than half an octave
        for (const note of [root, root * 1.189, root * 1.414]) tone(note, note * 1.03, 1, { volume: 0.012 + 0.03 * tension, delay });
      }
    },
    timeUp: () => { tone(196, 40, 0.9, { volume: 0.22 }); tone(98, 49, 1.2, { volume: 0.1, type: 'sawtooth' }); },
    drop: (i) => tone(480 - i * 9, 160, 0.09, { volume: 0.035 }),
    found: () => [440, 554, 659, 880].forEach((note, i) => tone(note, note, 0.3, { delay: i * 0.08 })),
    close() { context?.close(); },
  };
}
