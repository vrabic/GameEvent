// Short arcade-style tones, made on the spot. Browsers only allow sound after
// the first click or key press, so until then everything stays silent.
const STORAGE_KEY = 'petri-party-muted';

export function createSound() {
  let context = null;
  let muted = false;
  let streak = 0;
  let lastCrumb = 0;
  try { muted = localStorage.getItem(STORAGE_KEY) === '1'; } catch { /* storage is blocked */ }

  function tone(from, to, seconds, { type = 'square', volume = 0.05, after = 0 } = {}) {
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
    // Crumbs eaten in quick succession climb up the scale.
    crumb() {
      const now = performance.now();
      if (now - lastCrumb < 45) return;
      streak = now - lastCrumb < 700 ? Math.min(streak + 1, 14) : 0;
      lastCrumb = now;
      const note = 440 * 2 ** ([0, 2, 4, 7, 9][streak % 5] / 12 + Math.floor(streak / 5));
      tone(note, note, 0.06, { volume: 0.025 });
    },
    split() { tone(700, 180, 0.14); },
    ate() { [523, 659, 784].forEach((f, i) => tone(f, f, 0.09, { after: i * 0.06 })); },
    eaten() { tone(420, 60, 0.6, { type: 'sawtooth' }); },
    beep(final) { tone(final ? 880 : 440, final ? 880 : 440, final ? 0.35 : 0.12); },
    close() { context?.close(); },
  };
}
