// A few synthesised sounds, so there are no audio files to load.
let context = null;
let muted = false;
try { muted = localStorage.getItem('muted') === 'yes'; } catch { /* storage blocked */ }

export const isMuted = () => muted;
export function setMuted(value) {
  muted = value;
  try { localStorage.setItem('muted', value ? 'yes' : 'no'); } catch { /* not kept */ }
}

function tone({ from, to = from, ms, type = 'triangle', volume = 0.12, delay = 0 }) {
  if (muted) return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') context.resume();
    const start = context.currentTime + delay / 1000;
    const end = start + ms / 1000;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, end);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(end);
  } catch { /* no audio on this device */ }
}

export const sounds = {
  count: () => tone({ from: 440, ms: 130 }),
  go: () => tone({ from: 880, ms: 350 }),
  turn: () => tone({ from: 620, to: 700, ms: 45, volume: 0.05 }),
  boost: () => tone({ from: 220, to: 880, ms: 320, type: 'sawtooth', volume: 0.06 }),
  crash: () => tone({ from: 180, to: 50, ms: 220, type: 'square', volume: 0.05 }),
  myCrash: () => tone({ from: 320, to: 40, ms: 600, type: 'sawtooth', volume: 0.12 }),
  win: () => [523, 659, 784, 1047].forEach((from, i) => tone({ from, ms: 260, delay: i * 110 })),
};
