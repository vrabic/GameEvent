// The music and sounds of the game, composed for it and made on the spot, so
// there are no audio files. "Sound off" is shared with the other games.
import { isMuted, setMuted } from '../comet-run/sound.js';

const STEP = 0.125; // seconds; eight steps to a second of the clock
const AHEAD = 0.4; // notes are handed over this many seconds early
const VOLUME = 2;
const BAR = 16;
const RUSH = 10; // the last seconds of a round, when it gets serious

// A creeping bass in E minor, two bars with a twist at the end of the second.
const BASS = [40, 0, 0, 40, 0, 0, 43, 0, 40, 0, 0, 40, 0, 46, 45, 43, 40, 0, 0, 40, 0, 0, 43, 0, 45, 0, 46, 0, 45, 43, 39, 0];
const PLUCKS = [64, 0, 67, 0, 71, 0, 70, 0, 67, 0, 64, 0, 63, 0, 66, 0];

const hertz = (note) => 440 * 2 ** ((note - 69) / 12);

let context = null; // kept from match to match, browsers allow only a few
let master = null;
const noises = new WeakMap(); // audio context => a second of noise

function open() {
  try {
    if (!context) {
      context = new AudioContext();
      master = new GainNode(context, { gain: VOLUME });
      // Many sounds at once get squeezed instead of crackling.
      master.connect(new DynamicsCompressorNode(context, { threshold: -10, ratio: 8 })).connect(context.destination);
    }
    if (context.state !== 'running') context.resume().catch(() => {});
  } catch { /* no audio on this device */ }
}

function envelope(out, at, { length, volume, attack = 0.004 }) {
  const gain = new GainNode(out.context, { gain: 0 });
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(out);
  return gain;
}

function voice(out, at, { from, to = from, type = 'triangle', ...shape }) {
  const tone = new OscillatorNode(out.context, { type, frequency: from });
  tone.frequency.setValueAtTime(from, at);
  if (to !== from) tone.frequency.exponentialRampToValueAtTime(to, at + shape.length);
  tone.connect(envelope(out, at, shape));
  tone.start(at);
  tone.stop(at + shape.length);
}

function hiss(out, at, { pitch, ...shape }) {
  const { context: audio } = out;
  if (!noises.has(audio)) {
    const buffer = new AudioBuffer({ length: audio.sampleRate, sampleRate: audio.sampleRate });
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    noises.set(audio, buffer);
  }
  const noise = new AudioBufferSourceNode(audio, { buffer: noises.get(audio), loop: true });
  noise.connect(new BiquadFilterNode(audio, { type: 'bandpass', frequency: pitch, Q: 1.2 })).connect(envelope(out, at, shape));
  noise.start(at, Math.random());
  noise.stop(at + shape.length);
}

/**
 * Plays one step of the music, `n` steps before the phase ends.
 * mode: 'write', 'stop' (somebody has everything), 'judge' or 'calm'.
 * `total` is how long the phase takes, in seconds.
 */
export function playStep(out, at, n, { mode, total }) {
  const left = n * STEP;
  const second = n % 8 === 0;
  const half = n % 4 === 0;
  // Counted down to the end, so the tune always leads up to it.
  const place = 2 * BAR - 1 - ((n - 1) % (2 * BAR));
  const writing = mode === 'write' || mode === 'stop';
  // 0 at first, 1 from the middle on, 2 in the last third or after "stop".
  const heat = mode === 'stop' ? 2 : mode === 'write' ? Math.min(2, Math.floor(3 * (1 - left / total))) : 0;
  const rush = writing && left <= RUSH;
  const lift = rush ? Math.floor((RUSH - left) / 2) : 0; // everything climbs a semitone every two seconds

  if (BASS[place]) voice(out, at, { from: hertz(BASS[place] + 12 + lift), length: 0.2, volume: writing ? 0.075 : 0.045 });
  if (writing && half) hiss(out, at, { pitch: second ? 2600 : 1900, length: 0.05, volume: 0.09 }); // tick, tock
  if ((heat >= 1 || mode === 'judge') && PLUCKS[place % BAR]) {
    voice(out, at, { from: hertz(PLUCKS[place % BAR] + lift + (heat === 2 ? 12 : 0)), length: 0.16, volume: 0.02, type: heat === 2 ? 'square' : 'triangle' });
  }
  if (heat === 2 && n % 2 === 0) hiss(out, at, { pitch: 7000, length: 0.035, volume: 0.05 });
  if (heat >= 1 && second) voice(out, at, { from: 120, to: 45, length: 0.18, volume: 0.13, type: 'sine' });
  if (rush) playRush(out, at, n, 1 - left / RUSH, lift);
  else if (mode === 'judge' && left <= 5 && second) voice(out, at, { from: 988, length: 0.09, volume: 0.04 });
}

// The last ten seconds: a heartbeat, a ticking that gets higher and faster, and
// an uneasy chord that swells until the clock stops.
function playRush(out, at, n, tension, lift) {
  if (n % 8 === 0) voice(out, at, { from: 105, to: 42, length: 0.24, volume: 0.17 + 0.1 * tension, type: 'sine' });
  if (n % 8 === 6) voice(out, at, { from: 90, to: 40, length: 0.17, volume: 0.1 + 0.08 * tension, type: 'sine' });
  if (n % (n <= 24 ? 1 : n <= 48 ? 2 : 4) === 0) {
    const pitch = 800 + 1000 * tension;
    voice(out, at, { from: pitch, to: pitch * 0.7, length: 0.05, volume: 0.03 + 0.03 * tension });
  }
  if (n % 8 === 0) for (const note of [52, 55, 58, 61]) voice(out, at, { from: hertz(note + lift), length: 1.05, volume: 0.008 + 0.022 * tension, type: 'sawtooth', attack: 0.3 });
}

// root is where a tap or key press may wake the audio: browsers keep a page
// silent until somebody has used it.
export function createSound(root) {
  let scene = null; // what is playing now, null for silence
  let bus = null;
  let next = 0;
  let ignored = null;

  const wake = (event) => { if (!ignored?.contains(event.target)) open(); };
  const page = root.ownerDocument;
  for (const type of ['pointerup', 'keydown']) page.addEventListener(type, wake);
  open();

  const running = () => !isMuted() && context?.state === 'running';

  function change(to) {
    if (bus) {
      const old = bus;
      old.gain.setTargetAtTime(0, context.currentTime, 0.03);
      setTimeout(() => old.disconnect(), 300);
    }
    scene = to;
    bus = to === null ? null : new GainNode(context);
    bus?.connect(master);
    next = Infinity;
  }

  // One shot: play(out, now) hands over its notes.
  const shot = (play) => (...args) => { if (running()) play(master, context.currentTime + 0.01, ...args); };
  const tune = (notes, gap, shape) => shot((out, now) => notes.forEach((note, i) => voice(out, now + i * gap, { from: hertz(note), ...shape })));

  return {
    get on() { return running(); },

    // The button turns the sound on if it is silent for whatever reason.
    ignore(button) { ignored = button; },
    toggle() {
      setMuted(running());
      open();
    },

    // Called all the time. A new name fades the old music out and starts anew.
    play(name, mode, left, total) {
      if (master) master.gain.value = isMuted() ? 0 : VOLUME;
      if (!running()) name = null;
      if (name !== scene) change(name);
      if (name === null) return;
      let n = Math.min(next, Math.floor(left / STEP));
      for (; n > 0 && left - n * STEP < AHEAD; n--) {
        playStep(bus, context.currentTime + left - n * STEP, n, { mode, total });
        next = n - 1;
      }
    },

    // The board clatters, `share` of the way through, then the letter is there.
    flap: shot((out, now, share) => {
      hiss(out, now, { pitch: 1500 + 1300 * share, length: 0.05, volume: 0.13 });
      voice(out, now, { from: 200 + 220 * share, length: 0.05, volume: 0.05 });
    }),
    letter: shot((out, now) => {
      voice(out, now, { from: 130, to: 40, length: 0.5, volume: 0.24, type: 'sine' });
      for (const note of [52, 59, 64, 67, 71]) voice(out, now, { from: hertz(note), length: 1.4, volume: 0.045 });
    }),
    // An answer that fits.
    good: tune([76, 83], 0.06, { length: 0.14, volume: 0.045 }),
    // Somebody has everything: two tones like a siren.
    alarm: shot((out, now) => {
      [76, 70, 76, 70].forEach((note, i) => voice(out, now + i * 0.17, { from: hertz(note), length: 0.17, volume: 0.05, type: 'square' }));
      voice(out, now, { from: 130, to: 38, length: 0.6, volume: 0.2, type: 'sine' });
    }),
    timeUp: shot((out, now) => {
      voice(out, now, { from: 196, to: 38, length: 1, volume: 0.24 });
      for (const note of [40, 46, 52]) voice(out, now, { from: hertz(note), length: 1.3, volume: 0.05, type: 'sawtooth' });
    }),
    struck: shot((out, now) => {
      hiss(out, now, { pitch: 900, length: 0.16, volume: 0.16 });
      voice(out, now, { from: 330, to: 90, length: 0.24, volume: 0.07, type: 'sawtooth' });
    }),
    scored: tune([64, 68, 71, 76], 0.08, { length: 0.4, volume: 0.06 }),
    nothing: tune([55, 52], 0.15, { length: 0.35, volume: 0.05 }),
    fanfare: tune([64, 68, 71, 68, 71, 76], 0.12, { length: 0.6, volume: 0.06 }),

    stop() {
      if (bus) change(null);
      for (const type of ['pointerup', 'keydown']) page.removeEventListener(type, wake);
    },
  };
}
