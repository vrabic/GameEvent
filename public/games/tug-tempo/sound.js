// Chip music made on the fly, set to the beat of the round. No sound files needed.
const KEY = 'tug-tempo-muted';
const ROOTS = [110, 110, 87.31, 98]; // A A F G, one per bar
const LINE = [1, 1, 1.5, 1, 2, 1, 1.5, 1.782];

export function createSound() {
  let context = null;
  let noise = null;
  let muted = read();
  let playing = [];

  function ready() {
    if (muted) return null;
    try {
      context ??= new AudioContext();
      if (context.state === 'suspended') context.resume();
      return context;
    } catch { return null; } // no audio here: play on silently
  }

  // in: ms from now, heard at that moment and not only sent to the speaker
  function when(ms) {
    return context.currentTime + Math.max(0, ms / 1000 - (context.outputLatency || context.baseLatency || 0));
  }

  function tone(type, from, to, seconds, volume, ms) {
    if (!ready()) return;
    const start = when(ms);
    const source = new OscillatorNode(context, { type, frequency: from });
    source.frequency.exponentialRampToValueAtTime(to, start + seconds);
    shape(source, seconds, volume, start);
  }

  function hiss(seconds, volume, ms) {
    if (!ready()) return;
    if (!noise) {
      noise = context.createBuffer(1, context.sampleRate / 4, context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    shape(new AudioBufferSourceNode(context, { buffer: noise }), seconds, volume, when(ms));
  }

  function shape(source, seconds, volume, start) {
    const gain = new GainNode(context, { gain: 0 });
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0005, start + seconds);
    source.connect(gain).connect(context.destination);
    source.start(start);
    source.stop(start + seconds);
    playing.push(source);
    source.onended = () => { playing = playing.filter((s) => s !== source); };
  }

  return {
    // The notes to tap are drums; the bass keeps the time in between.
    tick({ step, bar, phrase }, ms) {
      const pitch = ROOTS[bar % 4] * LINE[step];
      if (phrase >= 0) tone('square', pitch, pitch, 0.12, 0.022, ms);
      if (step % 2 === 0) hiss(0.03, phrase < 0 ? 0.03 : 0.014, ms);
    },
    note(kind, ms) {
      tone('sine', kind === 2 ? 210 : 160, 45, kind === 2 ? 0.26 : 0.15, 0.4, ms);
      if (kind === 2) {
        hiss(0.16, 0.07, ms);
        for (const f of [440, 523, 659]) tone('square', f, f, 0.2, 0.016, ms);
      }
    },
    tap(grade) { if (grade) tone('triangle', 440 + grade * 220, 440 + grade * 220, 0.05, 0.05, 0); },
    end(good) { (good ? [440, 554, 659, 880] : [330, 294, 220]).forEach((f, i) => tone('square', f, f, 0.16, 0.035, i * 110)); },
    stop() {
      for (const source of playing) try { source.stop(); } catch { /* already over */ }
      playing = [];
    },
    wake: ready,
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      if (muted) this.stop();
      else ready();
      try { localStorage.setItem(KEY, muted ? '1' : ''); } catch { /* private window */ }
    },
    close: () => context?.close(),
  };
}

function read() {
  try { return Boolean(localStorage.getItem(KEY)); } catch { return false; }
}
