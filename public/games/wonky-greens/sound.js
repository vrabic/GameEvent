// Soft clicks and blips, made on the spot. "Sound off" is shared with the
// other games that use the same setting.
import { isMuted } from '../comet-run/sound.js';

let context = null;

function blip(from, to, ms, volume, type = 'triangle', delay = 0) {
  if (isMuted()) return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') context.resume();
    const start = context.currentTime + delay / 1000;
    const end = start + ms / 1000;
    const tone = new OscillatorNode(context, { type, frequency: from });
    const gain = new GainNode(context, { gain: volume });
    tone.frequency.exponentialRampToValueAtTime(to, end);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    tone.connect(gain).connect(context.destination);
    tone.start(start);
    tone.stop(end);
  } catch { /* no audio on this device */ }
}

// near is 1 for the own ball and less for everybody else's.
export const sound = {
  putt: (power, near) => blip(520 + power * 300, 160, 70, (0.08 + power * 0.1) * near),
  knock: (speed, near) => blip(260 + speed * 0.25, 140, 55, Math.min(0.12, speed / 7000) * near),
  click: (near) => blip(1500, 900, 35, 0.06 * near),
  bumper: (near) => { blip(420, 840, 110, 0.07 * near, 'square'); },
  portal: (near) => { blip(300, 1200, 220, 0.09 * near, 'sine'); },
  splash: (near) => { blip(700, 90, 380, 0.13 * near, 'sine'); blip(320, 60, 420, 0.08 * near, 'triangle', 60); },
  sunk: (near) => [523, 659, 784].forEach((f, i) => blip(f, f, 160, 0.12 * near, 'triangle', i * 70)),
  ace: () => [523, 659, 784, 1047, 1319].forEach((f, i) => blip(f, f, 280, 0.13, 'triangle', i * 90)),
};
