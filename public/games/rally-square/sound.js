// Square-wave blips, like the machines of the time. No sound files needed.
const KEY = 'rally-square-muted';

export function createSound() {
  let context = null;
  let muted = read();

  function blip(frequency, seconds, at = 0) {
    if (muted) return;
    try {
      context ??= new AudioContext();
      if (context.state === 'suspended') context.resume();
      const start = context.currentTime + at;
      const tone = new OscillatorNode(context, { type: 'square', frequency });
      const gain = new GainNode(context, { gain: 0.035 });
      gain.gain.setValueAtTime(0.035, start + seconds * 0.7);
      gain.gain.linearRampToValueAtTime(0, start + seconds);
      tone.connect(gain).connect(context.destination);
      tone.start(start);
      tone.stop(start + seconds);
    } catch { /* no audio here: play on silently */ }
  }

  return {
    hit: (own) => blip(own ? 460 : 230, own ? 0.06 : 0.03),
    goal: (good) => (good ? [330, 440, 660] : [220, 165]).forEach((f, i) => blip(f, 0.09, i * 0.09)),
    count: () => blip(330, 0.1),
    go: () => blip(660, 0.3),
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      try { localStorage.setItem(KEY, muted ? '1' : ''); } catch { /* private window */ }
    },
    close: () => context?.close(),
  };
}

function read() {
  try { return Boolean(localStorage.getItem(KEY)); } catch { return false; }
}
