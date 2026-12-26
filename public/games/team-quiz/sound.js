// The music and sounds of the quiz, composed for it and made on the spot, so
// there are no audio files. "Sound off" is shared with the other games.
import { isMuted, setMuted } from '../comet-run/sound.js';

const STEP = 0.25; // seconds; the beat runs with the seconds of the clock
const AHEAD = 0.4; // notes are handed over this many seconds early
const VOLUME = 2.2; // quiet enough to talk over
const BAR = 16; // steps with the same chord

// Bass and three notes per chord. Steps are counted down to the end of the
// phase, so the last chord always leads up to the answer.
const TENSE = [[38, 62, 65, 69], [34, 62, 65, 70], [31, 62, 67, 70], [33, 61, 64, 69]];
const CALM = [[41, 60, 65, 69], [38, 62, 65, 69], [34, 62, 65, 70], [36, 60, 64, 67]];
const PLUCKS = [1, 3, 2, 3, 1, 2, 3, 2];

const hertz = (note) => 440 * 2 ** ((note - 69) / 12);

let context = null; // kept from match to match, browsers allow only a few
let master = null;

function open() {
  try {
    if (!context) {
      context = new AudioContext();
      master = new GainNode(context, { gain: VOLUME });
      master.connect(context.destination);
    }
    if (context.state !== 'running') context.resume().catch(() => {});
  } catch { /* no audio on this device */ }
}

function voice(out, at, { from, to = from, length, volume, type = 'sine', attack = 0.005 }) {
  const tone = new OscillatorNode(out.context, { type, frequency: from });
  const gain = new GainNode(out.context, { gain: 0 });
  tone.frequency.setValueAtTime(from, at);
  if (to !== from) tone.frequency.exponentialRampToValueAtTime(to, at + length);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  tone.connect(gain).connect(out);
  tone.start(at);
  tone.stop(at + length);
}

/**
 * Plays one step of the background music. `n` steps are left until the phase
 * ends, `total` is the length of a question in seconds, 0 between questions.
 */
export function playStep(out, at, n, { total, first }) {
  const chord = (total ? TENSE : CALM)[3 - (Math.floor((n - 1) / BAR) % 4)];
  const place = BAR - 1 - ((n - 1) % BAR);
  if (first || place === 0) {
    const length = (BAR - place) * STEP + 0.3;
    for (const note of chord.slice(1)) voice(out, at, { from: hertz(note - 12), length, volume: 0.022, type: 'triangle', attack: 0.3 });
  }
  if (place % (total ? 2 : 4) === 0) voice(out, at, { from: hertz(chord[0] + 12), length: 0.4, volume: 0.05, type: 'triangle' });
  const dense = total && n * STEP <= total / 2;
  if (dense || place % 2 === 0) voice(out, at, { from: hertz(chord[PLUCKS[place % 8]] + 12), length: 0.3, volume: 0.016, type: 'triangle' });
  if (total) playPressure(out, at, n, Math.min(10, total / 3));
}

// The last seconds: a heartbeat with every second, a tick that gets higher and
// then twice as fast, and a tone that swells until the clock stops.
function playPressure(out, at, n, seconds) {
  const left = n * STEP;
  if (left > seconds) return;
  if (n % 4 === 0) voice(out, at, { from: 95, to: 48, length: 0.2, volume: 0.13 });
  if (n % 4 === 3) voice(out, at, { from: 80, to: 45, length: 0.16, volume: 0.07 });
  if (n % (left <= seconds / 2 ? 2 : 4) === 0) {
    const pitch = 1500 - 700 * (left / seconds);
    voice(out, at, { from: pitch, to: pitch * 0.7, length: 0.06, volume: 0.05, type: 'triangle' });
  }
  if (left === 4) for (const note of [69, 76]) voice(out, at, { from: hertz(note), length: 4.2, volume: 0.022, type: 'triangle', attack: 4 });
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
      old.gain.setTargetAtTime(0, context.currentTime, 0.04);
      setTimeout(() => old.disconnect(), 400);
    }
    scene = to;
    bus = to === null ? null : new GainNode(context);
    bus?.connect(master);
    next = Infinity;
  }

  function sting(notes, { gap = 0.11, length = 0.7, volume = 0.06 } = {}) {
    if (!running()) return;
    notes.forEach((note, i) => voice(master, context.currentTime + 0.02 + i * gap, { from: hertz(note), length, volume, type: 'triangle' }));
  }

  return {
    get on() { return running(); },

    // The button turns the sound on if it is silent for whatever reason.
    ignore(button) { ignored = button; },
    toggle() {
      setMuted(running());
      open();
    },

    // Called all the time. A new name fades the old music out and starts anew.
    play(name, left, total = 0) {
      if (master) master.gain.value = isMuted() ? 0 : VOLUME;
      if (!running()) name = null;
      if (name !== scene) change(name);
      if (name === null) return;
      let n = Math.min(next, Math.floor(left / STEP));
      for (; n > 0 && left - n * STEP < AHEAD; n--) {
        playStep(bus, context.currentTime + left - n * STEP, n, { total, first: next === Infinity });
        next = n - 1;
      }
    },

    // right is null for people without an answer and on the big screen.
    reveal(right) {
      if (right) sting([62, 66, 69, 74]);
      else if (right === null) sting([50, 57, 62], { gap: 0, length: 1.4, volume: 0.045 });
      else sting([57, 53, 50], { gap: 0.17, volume: 0.05 });
    },
    fanfare: () => sting([65, 69, 72, 69, 72, 77], { gap: 0.13, length: 0.9 }),

    stop() {
      if (bus) change(null);
      for (const type of ['pointerup', 'keydown']) page.removeEventListener(type, wake);
    },
  };
}
