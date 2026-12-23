// The small tasks at the consoles. Each returns { node, key(code) } and calls
// done() once it is solved. key() is told every key pressed meanwhile.
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const press = (className, label, act) => {
  const button = el('button', className, label);
  button.type = 'button';
  button.addEventListener('pointerdown', (event) => { event.preventDefault(); act(); });
  button.addEventListener('click', (event) => { if (event.detail === 0) act(); }); // from the keyboard
  return button;
};
const shuffled = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

const DIRECTIONS = ['Up', 'Right', 'Down', 'Left'];
const KEYS = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };

function arrow(direction) {
  const node = el('span', 'ht-arrow');
  node.style.setProperty('--turn', `${direction * 90}deg`);
  return node;
}

/** Repeat a row of arrows. */
function pulses(done, sound) {
  const code = Array.from({ length: 5 }, () => Math.floor(Math.random() * 4));
  let at = 0;
  const row = el('div', 'ht-code');
  row.append(...code.map((d) => { const i = el('i'); i.append(arrow(d)); return i; }));
  const show = () => [...row.children].forEach((i, n) => {
    i.classList.toggle('ht-set', n < at);
    i.classList.toggle('ht-next', n === at);
  });
  const enter = (direction) => {
    if (at === code.length) return;
    if (code[at] === direction) { at++; sound.tick(); } else { at = 0; sound.wrong(); }
    show();
    if (at === code.length) done();
  };
  const pad = el('div', 'ht-pad');
  DIRECTIONS.forEach((name, d) => {
    const button = press(`ht-key ht-${name.toLowerCase()}`, '', () => enter(d));
    button.setAttribute('aria-label', name);
    button.append(arrow(d));
    pad.append(button);
  });
  show();
  const node = el('div', 'ht-task');
  node.append(el('p', '', 'Send the pulses in this order.'), row, pad);
  return { node, key: (code) => { if (code in KEYS) enter(KEYS[code]); } };
}

/** Stop the needle in the lit zone, three times. */
function pressure(done, sound) {
  const WIDTH = 0.2;
  let hits = 0;
  let zone;
  const start = performance.now();
  const gauge = el('div', 'ht-gauge');
  const lit = el('i', 'ht-zone');
  const needle = el('i', 'ht-needle');
  gauge.append(lit, needle);
  const lamps = el('div', 'ht-lamps');
  lamps.append(el('i'), el('i'), el('i'));
  const place = () => { zone = 0.05 + Math.random() * (0.9 - WIDTH); lit.style.left = `${zone * 100}%`; lit.style.width = `${WIDTH * 100}%`; };
  // There and back in 2.2 seconds.
  const position = () => { const t = ((performance.now() - start) / 1100) % 2; return t < 1 ? t : 2 - t; };
  const stop = () => {
    if (hits === 3) return;
    const p = position();
    if (p < zone - 0.015 || p > zone + WIDTH + 0.015) return sound.wrong();
    lamps.children[hits++].className = 'ht-set';
    sound.tick();
    if (hits === 3) done(); else place();
  };
  place();
  const node = el('div', 'ht-task');
  node.append(el('p', '', 'Vent when the needle is in the lit zone, three times.'), gauge, lamps, press('primary ht-vent', 'Vent', stop));
  return {
    node,
    frame: () => { needle.style.left = `${position() * 100}%`; },
    key: (code) => { if (code === 'Space' || code === 'KeyE' || code === 'Enter') stop(); },
  };
}

/** Switch off every lit fuse. */
function fuses(done, sound) {
  const lit = new Set(shuffled([0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 5));
  let left = lit.size;
  const grid = el('div', 'ht-fuses');
  const flip = (i) => {
    if (!left) return;
    if (lit.has(i)) { lit.delete(i); sound.tick(); } else { lit.add(i); sound.wrong(); }
    left = lit.size;
    show();
    if (!left) done();
  };
  const cells = Array.from({ length: 9 }, (_, i) => press('ht-key', String(i + 1), () => flip(i)));
  const show = () => cells.forEach((cell, i) => cell.classList.toggle('ht-hot', lit.has(i)));
  grid.append(...cells);
  show();
  const node = el('div', 'ht-task');
  node.append(el('p', '', 'Switch off every glowing fuse.'), grid);
  return { node, key: (code) => { const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code); if (digit) flip(digit[1] - 1); } };
}

const JOBS = [pulses, pressure, fuses];
export const createJob = (index, done, sound) => JOBS[index % JOBS.length](done, sound);
