// The music of Team Quiz while people think. The last seconds, the wait for the
// answer and the tape running out to it have sounds of their own, made on the spot.
import { isMuted } from '../comet-run/sound.js';
import { createSound as createMusic } from '../team-quiz/sound.js';

const STEP = 0.25; // seconds
const AHEAD = 0.4; // notes are handed over this many seconds early
const COUNTDOWN = 10; // seconds, or half the time if that is less
const TAPE = 0.95; // seconds until the tape has reached the answer, as in style.css

function voice(out, at, from, to, length, volume, { type = 'triangle', attack = 0.004 } = {}) {
  const tone = new OscillatorNode(out.context, { type, frequency: from });
  const gain = new GainNode(out.context, { gain: 0 });
  tone.frequency.setValueAtTime(from, at);
  tone.frequency.exponentialRampToValueAtTime(to, at + length);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  tone.connect(gain).connect(out);
  tone.start(at);
  tone.stop(at + length);
}

/**
 * The end of the time to answer, `n` steps before it: a heartbeat that gets
 * stronger, a tick that gets higher and faster, and a dark chord that climbs.
 */
export function playCountdown(out, at, n, total) {
  const tension = 1 - (n * STEP) / total;
  const beat = n % 4;
  if (beat === 0) voice(out, at, 170, 55, 0.22, 0.2 + 0.2 * tension);
  if (beat === 3) voice(out, at, 140, 50, 0.16, 0.1 + 0.14 * tension);
  if (n % (n <= 12 ? 1 : n <= 24 ? 2 : 4) === 0) voice(out, at, 700 + 1000 * tension, 500 + 700 * tension, 0.05, 0.05 + 0.06 * tension);
  if (beat === 0) {
    const root = 146.8 * 2 ** ((9 * tension) / 12);
    for (const note of [root, root * 1.189, root * 1.414]) voice(out, at, note, note * 1.03, 1.05, 0.03 + 0.05 * tension, { attack: 0.08 });
  }
}

/** The wait for the answer: a drum roll that swells under a rising tone. */
export function playRoll(out, at, n, total) {
  const tension = 1 - (n * STEP) / total;
  const strokes = tension < 0.4 ? 2 : 4;
  for (let i = 0; i < strokes; i++) {
    voice(out, at + (i * STEP) / strokes, 125 + 50 * tension, 60, 0.1, (0.07 + 0.2 * tension) * (i % 2 ? 0.7 : 1));
  }
  const pitch = 147 * 2 ** (1.5 * tension);
  for (const note of [pitch, pitch * 1.498]) voice(out, at, note, note * 2 ** ((1.5 * STEP) / total), STEP + 0.1, 0.02 + 0.06 * tension, { attack: 0.06 });
}

/** The tape runs out, clicking faster and higher, and hits the answer. */
export function playTape(out, at) {
  const clicks = 20;
  for (let i = 0; i < clicks; i++) {
    const share = i / clicks;
    voice(out, at + TAPE * share ** 0.75, 420 + 1100 * share, 300 + 700 * share, 0.04, 0.05 + 0.07 * share);
  }
  voice(out, at + TAPE, 190, 38, 0.9, 0.5);
  voice(out, at + TAPE, 2400, 1900, 0.25, 0.06);
}

export function playGong(out, at) {
  voice(out, at, 196, 45, 0.9, 0.4);
  voice(out, at, 98, 49, 1.1, 0.12, { type: 'sawtooth' });
}

/** Where the sounds go in: loud enough next to the music, and never distorted. */
export function createOutput(audio) {
  const input = new GainNode(audio, { gain: 1.9 });
  input.connect(new DynamicsCompressorNode(audio, { threshold: -5, knee: 4, ratio: 12, attack: 0.002, release: 0.1 })).connect(audio.destination);
  return input;
}

let context = null; // kept from match to match, browsers allow only a few
let master = null;

function open() {
  try {
    if (!context) {
      context = new AudioContext();
      master = createOutput(context);
    }
    if (context.state !== 'running') context.resume().catch(() => {});
  } catch { /* no audio on this device */ }
}

// root is where a tap or key press may wake the audio, as in Team Quiz.
export function createSound(root) {
  const music = createMusic(root);
  const page = root.ownerDocument;
  for (const type of ['pointerup', 'keydown']) page.addEventListener(type, open);
  open();
  const running = () => !isMuted() && context?.state === 'running';

  let scene = '';
  let next = Infinity;
  let last = null; // the phase before
  let resultTimer = 0;

  return {
    get on() { return music.on; },
    ignore: music.ignore,
    toggle: music.toggle,

    /** Called all the time with the seconds left. phase is null for silence. */
    play(phase, left, { round, total }) {
      const countdown = phase === 'guess' && Math.min(COUNTDOWN, total / 2);
      const own = phase === 'line' || (countdown && left <= countdown);
      music.play(phase === null || own ? null : `${round} ${phase}`, left, total);

      if (phase && phase !== last) {
        if (last === 'guess' && running()) playGong(master, context.currentTime);
        last = phase;
      }
      const name = own ? `${round} ${phase}` : '';
      if (name !== scene) next = Infinity;
      scene = name;
      if (!own || !running()) return;
      let n = Math.min(next, Math.floor(left / STEP));
      for (; n > 0 && left - n * STEP < AHEAD; n--) {
        const at = context.currentTime + left - n * STEP;
        if (countdown) playCountdown(master, at, n, countdown);
        else playRoll(master, at, n, 5);
        next = n - 1;
      }
    },

    // right is null for people without an estimate and on the big screen.
    reveal(right) {
      if (running()) playTape(master, context.currentTime);
      resultTimer = setTimeout(() => music.reveal(right), TAPE * 1000 + 250);
    },

    stop() {
      clearTimeout(resultTimer);
      music.stop();
      for (const type of ['pointerup', 'keydown']) page.removeEventListener(type, open);
    },
  };
}
