// Everything is synthesised, no files. "Sound off" is shared with the other games.
import { isMuted } from '../comet-run/sound.js';

export const STEP_MS = 250; // the music and the countdown move in quarters of a second
const COUNTDOWN_STEPS = 40;
const AHEAD_MS = 450; // steps are handed to the audio clock this early, so they stay even

// Tiptoeing in D minor, one note per step, in semitones above the low D.
const BASS = [0, null, 3, null, 5, 6, 5, null, 0, null, -2, null, -1, null, -5, null];
const LEAD = [null, null, 12, null, null, 15, null, 18, null, 17, null, null, 13, null, null, null];
const note = (semitones) => 73.4 * 2 ** (semitones / 12);

export function createSound() {
  let context = null;
  let noise = null;
  let playing = null; // which clock the next step belongs to
  let next = 0; // steps before the end of that clock

  const ready = () => !isMuted() && context?.state === 'running';

  function fade(source, volume, start, length, filter = null) {
    const gain = new GainNode(context, { gain: 0 });
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    (filter ? source.connect(filter) : source).connect(gain).connect(context.destination);
    source.start(start);
    source.stop(start + length);
  }

  function tone(from, to, length, { volume = 0.07, type = 'triangle', delay = 0 } = {}) {
    if (!ready()) return;
    const start = context.currentTime + delay;
    const oscillator = new OscillatorNode(context, { type, frequency: from });
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
    fade(oscillator, volume, start, length);
  }

  function hiss(frequency, length, { volume = 0.05, delay = 0 } = {}) {
    if (!ready()) return;
    if (!noise) {
      noise = new AudioBuffer({ length: context.sampleRate, sampleRate: context.sampleRate });
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const start = context.currentTime + delay;
    const filter = new BiquadFilterNode(context, { type: 'bandpass', frequency, Q: 1.2 });
    const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true });
    fade(source, volume, start, length, filter);
  }

  // The longer a phase lasts, the more voices join in.
  function music(n, progress, delay) {
    const step = ((-n % 16) + 16) % 16;
    if (BASS[step] !== null) tone(note(BASS[step]) * 2, note(BASS[step]) * 1.98, 0.28, { volume: 0.075, delay });
    if (step % 4 === 2) hiss(6500, 0.05, { volume: 0.03, delay });
    if (progress > 0.35 && step % 2 === 1) hiss(8500, 0.03, { volume: 0.02, delay });
    if (progress > 0.35 && LEAD[step] !== null) tone(note(LEAD[step]) * 4, note(LEAD[step]) * 3.96, 0.16, { volume: 0.022, type: 'square', delay });
    if (progress > 0.65 && step % 4 === 0) tone(120, 50, 0.16, { volume: 0.1, delay });
  }

  // A heartbeat, the dial of the safe that turns faster and faster, and a
  // chord that climbs below them.
  function countdown(n, delay) {
    const tension = 1 - n / COUNTDOWN_STEPS;
    const beat = n % 4;
    if (beat === 0) tone(170, 56, 0.2, { volume: 0.13 + 0.12 * tension, delay });
    if (beat === 3) tone(140, 50, 0.15, { volume: 0.07 + 0.08 * tension, delay });
    if (n % (n <= 12 ? 1 : 2) === 0) {
      hiss(2600 + 2200 * tension, 0.04, { volume: 0.08 + 0.1 * tension, delay });
      if (n <= 8) hiss(4800, 0.04, { volume: 0.14, delay: delay + STEP_MS / 2000 });
    }
    if (beat === 0) {
      const root = 147 * 2 ** ((8 * tension) / 12);
      for (const f of [root, root * 1.189, root * 1.414]) tone(f, f * 1.03, 1, { volume: 0.012 + 0.03 * tension, delay });
    }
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
    /**
     * Called often while a clock runs. id: names the clock; left and total in
     * ms; urgent: the last ten seconds become a countdown.
     */
    run(id, left, total, urgent) {
      const now = Math.floor(left / STEP_MS);
      if (id !== playing || now < next - 2) { // a new clock, or time was cut short
        playing = id;
        next = now;
      }
      for (; next > 0 && left - next * STEP_MS <= AHEAD_MS; next--) {
        const delay = (left - next * STEP_MS) / 1000;
        if (delay < 0) continue;
        if (urgent && next <= COUNTDOWN_STEPS) countdown(next, delay);
        else music(next, 1 - left / total, delay);
      }
    },
    rest() { playing = null; },
    tap: () => hiss(3200, 0.04, { volume: 0.16 }),
    hint: () => { tone(440, 440, 0.14); tone(587, 587, 0.14, { delay: 0.12 }); tone(698, 698, 0.3, { delay: 0.24 }); },
    timeUp: () => { tone(196, 40, 0.9, { volume: 0.22 }); tone(98, 49, 1.2, { volume: 0.08, type: 'sawtooth' }); },
    /** A roll on the drum for `length` seconds, until the door opens. */
    suspense(length) {
      for (let at = 0; at < length; at += 0.06) tone(150 + 60 * (at / length), 90, 0.07, { volume: 0.03 + 0.1 * (at / length), delay: at });
    },
    /** What was behind the door: 'loot' for the crew that opened it, 'theirs', 'empty' or 'alarm'. */
    opened(what) {
      hiss(900, 0.22, { volume: 0.25 });
      if (what === 'loot') [587, 740, 880, 1175].forEach((f, i) => tone(f, f, 0.35, { delay: 0.12 + i * 0.07 }));
      if (what === 'theirs') [440, 370, 294].forEach((f, i) => tone(f, f * 0.97, 0.28, { delay: 0.12 + i * 0.14 }));
      if (what === 'empty') tone(150, 62, 0.45, { volume: 0.2, delay: 0.1 });
      if (what === 'alarm') {
        for (let i = 0; i < 6; i++) tone(i % 2 ? 620 : 880, i % 2 ? 880 : 620, 0.4, { volume: 0.06, type: 'sawtooth', delay: 0.1 + i * 0.4 });
      }
    },
    win: () => [294, 370, 440, 587, 440, 587, 740].forEach((f, i) => tone(f, f, i === 6 ? 0.9 : 0.22, { volume: 0.08, delay: i * 0.13 })),
    close() { context?.close(); },
  };
}
