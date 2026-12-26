import { avatarNode } from '../../party/avatars.js';
import { colorOf } from '../../palette.js';
import { format } from './number.js';

const SHARE = 0.75; // of the estimates that fit on the tape, the others stand at its ends

/** The part of the number line to show, with `centre` in its middle. */
export function windowAround(centre, values, isYear = false) {
  const far = values.map((v) => Math.abs(v - centre)).sort((a, b) => a - b);
  const reach = far[Math.max(0, Math.ceil(far.length * SHARE) - 1)] ?? 0;
  const half = Math.max(reach * 1.18, isYear ? 5 : centre * 0.02, 2);
  return { from: centre - half, to: centre + half };
}

/** Round numbers for the marks, about `count` of them, none below zero. */
export function marks({ from, to }, count) {
  const rough = (to - from) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, power * [1, 2, 5, 10].find((n) => n * power >= rough * 0.999));
  const list = [];
  for (let n = Math.max(0, Math.ceil(from / step)); n * step <= to; n++) list.push(n * step);
  return list;
}

/**
 * Puts people of the same width on the tape without covering each other.
 * xs has to be in ascending order. Returns a row for each, 0 is the lowest.
 */
export function stack(xs, width, maxRows) {
  const ends = [];
  return xs.map((x) => {
    let row = ends.findIndex((end) => end <= x - width / 2);
    if (row < 0) row = ends.length < maxRows ? ends.length : ends.indexOf(Math.min(...ends));
    ends[row] = x + width / 2;
    return row;
  });
}

function div(className, ...children) {
  const node = document.createElement('div');
  node.className = className;
  node.append(...children);
  return node;
}

/** A measuring tape with everybody standing on it where they guessed. */
export function createScale({ me, person }) {
  const crowd = div('gt-stand');
  const pulled = div('gt-pulled');
  const tape = div('gt-tape', pulled);
  const labels = div('gt-marks');
  const needle = div('gt-needle');
  const node = div('gt-scale', crowd, tape, labels, needle);
  node.setAttribute('aria-hidden', 'true'); // the list below says the same
  const pins = new Map();
  let shown = null;

  function draw() {
    const width = node.clientWidth;
    if (!shown || !width) return;
    const { guesses, answer, isYear } = shown;
    const values = guesses.map(([, value]) => value);
    const centre = answer ?? values[Math.floor((values.length - 1) / 2)] ?? 0;
    const view = windowAround(centre, values, isYear);
    const size = width < 600 ? 34 : Math.min(48, Math.max(40, width / 28));
    const edge = size / 2 + 6;
    const at = (value) => edge + ((value - view.from) / (view.to - view.from)) * (width - 2 * edge);
    const spots = guesses.filter(([id]) => person(id)).map(([id, value]) => {
      const x = at(value);
      const side = x < edge ? 'left' : x > width - edge ? 'right' : null;
      return { id, value, side, x: Math.min(width - edge, Math.max(edge, x)) };
    });
    // The same height in both pictures, so that nothing below jumps.
    const maxRows = Math.max(2, Math.min(width < 600 ? 5 : 4, Math.ceil(spots.length / 3)));
    const rows = stack(spots.map((s) => s.x), size + 4, maxRows);
    node.style.setProperty('--size', `${size}px`);
    node.style.setProperty('--rows', maxRows);

    spots.forEach((spot, i) => {
      if (!pins.has(spot.id)) {
        const { avatar, color, name } = person(spot.id);
        const pin = div(spot.id === me ? 'gt-pin me' : 'gt-pin', avatarNode(avatar, colorOf(color)));
        pin.title = name;
        pin.style.setProperty('--order', i);
        pins.set(spot.id, pin);
        crowd.append(pin);
      }
      const pin = pins.get(spot.id);
      pin.style.setProperty('--x', `${spot.x}px`);
      pin.style.setProperty('--row', rows[i]);
      pin.style.zIndex = 5 - rows[i];
      pin.dataset.side = spot.side ?? '';
      pin.classList.toggle('best', answer !== undefined && Math.abs(spot.value - answer) === shown.best);
    });
    labels.replaceChildren(...marks(view, width < 600 ? 3 : 6).map((value) => {
      const x = at(value);
      const mark = div('gt-mark', format(value, isYear));
      mark.style.left = `${x}px`;
      const half = String(value).length * 5 + 8;
      mark.classList.toggle('bare', x < half || x > width - half);
      return mark;
    }));
    node.classList.toggle('solved', answer !== undefined);
    node.style.setProperty('--truth', `${at(centre)}px`);
  }

  const watch = new ResizeObserver(draw);
  watch.observe(node);

  return {
    node,
    /** guesses: [[id, value]], lowest first. answer: undefined while it is secret. */
    show(guesses, answer, isYear) {
      const best = answer === undefined ? null : Math.min(...guesses.map(([, value]) => Math.abs(value - answer)));
      shown = { guesses, answer, isYear, best };
      draw();
    },
    clear() {
      shown = null;
      pins.clear();
      crowd.replaceChildren();
      node.classList.remove('solved');
    },
    destroy: () => watch.disconnect(),
  };
}
