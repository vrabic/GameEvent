import {
  COUNTDOWN, H, HAUNT_EVERY, HIDDEN, TICK_RATE, W,
  createBoard, createSequence, dropBallast, fallTicks, fits, place, restRow, spawnOf,
} from './rules.js';
import { arrange, createField, drawMini } from './draw.js';
import { TINTS } from './sprites.js';
import { Stage, turned } from './stage.js';
import { createSound } from './sound.js';
import { HTML } from './style.js';
import { colorOf } from '../../palette.js';

const TICK_MS = 1000 / TICK_RATE;
const ROWS = H - HIDDEN;
const LOCK_MS = 500; // how long a block may still be moved once it touches down
const MOST_DELAYS = 12; // moves that extend this
const SOFT_MS = 38;
const REPEAT_AFTER = 165;
const REPEAT_EVERY = 42;
const FLIGHT_MS = 480;
const KEYS = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'down', KeyS: 'down',
  ArrowUp: 'turn', KeyW: 'turn', Space: 'drop', Tab: 'aim', KeyM: 'mute',
};

/** Without `me` this is the big screen: every field, nothing to control. */
function createView({ root, me, room, send }) {
  const watchOnly = me === null;
  const box = document.createElement('div');
  box.className = 'th';
  box.innerHTML = HTML;
  root.append(box);
  const $ = (selector) => box.querySelector(selector);
  const canvas = $('.scene');
  const g = canvas.getContext('2d');
  const density = Math.min(2, window.devicePixelRatio || 1);
  const field = createField(density);
  const sound = createSound();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const off = new AbortController();
  const listen = (target, type, handler, options) => target.addEventListener(type, handler, { signal: off.signal, ...options });

  let people = new Map(room.players.map((p) => [p.id, p]));
  let state = null; // { round, rounds, ids, sequence, scores, ... }
  let players = []; // one per slot
  let mySlot = -1;
  let mine = null; // our own field, always a little ahead of the server
  let current = null; // the block we are steering
  let watching = null; // slot shown large once we are out, and the aim of our single blocks
  let clock = 0; // when the round began, on this computer
  let layout = null;
  let size = { w: 0, h: 0 };
  let flights = [];
  let bits = [];
  let shake = 0;
  let shout = null; // { text, small, until }
  let lastBeep = null;
  let touching = matchMedia('(pointer: coarse)').matches;
  let frame = 0;
  let lastFrame = performance.now();

  const nameOf = (slot) => people.get(state.ids[slot])?.name ?? 'Someone';
  const seatColor = (slot) => {
    const person = people.get(state.ids[slot]);
    if (person) players[slot].color = colorOf(person.color);
    return players[slot].color ?? '#c5cacb';
  };
  const time = () => (performance.now() - clock) / TICK_MS;
  const self = () => players[mySlot];
  const living = () => players.filter((p) => p.alive);
  const large = () => (watchOnly ? null : self()?.alive ? mySlot : watching);

  // --- messages ----------------------------------------------------------------------------

  function onMessage(message) {
    if (message.k === 'sync') begin(message);
    if (!state) return;
    if (message.k === 'tick') advance(message);
    if (message.k === 'over') finishRound(message);
  }

  function begin(message) {
    const { players: rows, ...rest } = message;
    state = { ...rest, sequence: createSequence(message.seed) };
    clock = performance.now() - message.time * TICK_MS;
    mySlot = message.ids.indexOf(me);
    players = rows.map((row, slot) => {
      const p = { ...row, slot, board: createBoard(row), seen: null, dirty: true, canvas: null };
      p.stage = new Stage(p.board.cells, { speed: slot === mySlot ? 1 : 1.3, on: (step) => onStep(slot, step) });
      return p;
    });
    flights = [];
    bits = [];
    shout = lastBeep = current = null;
    held.clear();
    watching = null;
    mine = null;
    if (self()?.alive) {
      mine = { board: createBoard(self().board), n: self().n, pending: [] };
      nextBlock();
    }
    keepWatching();
    $('.feed').replaceChildren();
    $('.result').hidden = true;
    if (message.result) finishRound(message, true);
    resize();
  }

  function advance(message) {
    // Messages can only be late, so the earliest one tells the time best.
    clock = Math.min(clock + 1, performance.now() - message.time * TICK_MS);
    for (const [slot, n, turn, x, y] of message.seen ?? []) {
      const p = players[slot];
      if (n === p.n) { p.seen = { turn, x, y }; p.dirty = true; }
    }
    for (const [slot, queue] of message.queues ?? []) {
      const p = players[slot];
      const more = sum(queue) > sum(p.queue);
      p.queue = queue;
      if (slot === mySlot && more && p.alive) sound.warn();
    }
    for (const [slot, aim] of message.aims ?? []) players[slot].aim = aim;
    for (const land of message.lands ?? []) onLand(land);
    for (const [from, to] of message.haunts ?? []) fly(from, to, 1);
    if (message.rain) {
      state.rain = message.rain;
      say('Ballast rain', 'It gets heavier until one is left');
    }
    for (const out of message.outs ?? []) onOut(out);
  }

  const sum = (queue) => queue.reduce((total, [cells]) => total + cells, 0);

  function onLand({ s, n, p: [turn, x, y], b, hit }) {
    const p = players[s];
    const kind = state.sequence(n);
    const { steps } = place(p.board, kind, turn, x, y);
    const fallen = b ? dropBallast(p.board, b).steps : [];
    p.n = n + 1;
    p.seen = null;
    p.dirty = true;
    if (hit) { p.sent = (p.sent ?? 0) + hit[1]; fly(s, hit[0], hit[1]); }
    if (s !== mySlot || !mine) return p.stage.play([...steps, ...fallen]);

    const [first] = mine.pending;
    const known = first?.n === n;
    const agreed = known && first.turn === turn && first.x === x && first.y === y;
    if (known) mine.pending.shift();
    else { // the server put it down for us
      mine.pending = [];
      mine.n = n + 1;
    }
    if (agreed && !b) return;
    // Take the server's field, and put on top of it what it does not know yet.
    mine.board = createBoard(p.board);
    if (!known) p.stage.play(steps);
    p.stage.play(fallen);
    for (const next of mine.pending) {
      const row = restRow(mine.board, state.sequence(next.n), next.turn, next.x, next.y);
      if (row !== null) p.stage.play(place(mine.board, state.sequence(next.n), next.turn, next.x, row).steps);
    }
    if (!agreed && !fallen.length && !mine.pending.length) p.stage.play([{ type: 'place', at: [], cells: [...mine.board.cells] }]);
    if (!known) nextBlock();
    else if (current) while (!fits(mine.board, current.kind, current.turn, current.x, current.y) && current.y > -4) current.y--;
  }

  function onOut([slot, by, left]) {
    const p = players[slot];
    p.alive = false;
    p.dirty = true;
    p.place = left;
    if (by !== null) players[by].kos++;
    report(...(by === null ? [slot, ' is out', null] : [by, ' toppled ', slot]));
    if (by !== null && by === mySlot) { sound.knockout(); say('Knockout', `You toppled ${nameOf(slot)}`, 1500); }
    if (slot === mySlot) {
      mine = current = null;
      p.haunt = time() + 3 * TICK_RATE;
      sound.out();
      say('Toppled', `Place ${left}. You can still drop single blocks on the others.`, 3000);
      if (by !== null) watching = by;
      if (!calm) shake = 0.4;
    }
    keepWatching();
    if (slot === mySlot) resize();
  }

  function keepWatching() {
    if (watchOnly || self()?.alive || players[watching]?.alive) return;
    const before = watching;
    watching = living()[0]?.slot ?? before ?? 0;
    layout = null;
  }

  /** One line in the feed: who, what, and to whom. */
  function report(who, what, whom) {
    const line = document.createElement('div');
    for (const part of [who, what, whom]) {
      if (part === null) continue;
      const span = document.createElement('span');
      span.textContent = typeof part === 'number' ? nameOf(part) : part;
      if (typeof part === 'number') span.style.color = seatColor(part);
      line.append(span);
    }
    $('.feed').append(line);
    while ($('.feed').children.length > 3) $('.feed').firstChild.remove();
    setTimeout(() => line.remove(), 5000);
  }

  function say(text, small = '', ms = 2200) { shout = { text, small, until: performance.now() + ms }; }

  function finishRound({ result, scores }, late = false) {
    state.scores = scores;
    state.result = result;
    current = null;
    const winner = result.find((r) => r.place === 1);
    $('.result h2').textContent = winner.id === me ? 'You win the round' : `${people.get(winner.id)?.name ?? 'Someone'} wins the round`;
    $('.result tbody').replaceChildren(...result.map((r) => {
      const row = document.createElement('tr');
      if (r.id === me) row.className = 'me';
      for (const text of [r.place, people.get(r.id)?.name ?? 'Left', r.kos, r.sent, `+${r.points}`, scores[r.id] ?? 0]) {
        const cell = document.createElement('td');
        cell.textContent = text;
        row.append(cell);
      }
      row.children[1].style.color = seatColor(state.ids.indexOf(r.id));
      return row;
    }));
    const shown = state;
    setTimeout(() => { if (state === shown) $('.result').hidden = false; }, late ? 0 : 1100);
    if (winner.id === me && !late) sound.win();
  }

  // --- our own block -------------------------------------------------------------------------

  function nextBlock() {
    const kind = state.sequence(mine.n);
    const spot = spawnOf(kind);
    // Without room for it we are out. The server says so in a moment.
    current = fits(mine.board, kind, spot.turn, spot.x, spot.y) ? { kind, ...spot, fall: 0, ground: 0, delays: 0 } : null;
    reported = '';
  }

  const playing = () => current && !state.result && time() >= COUNTDOWN && !self().stage.clearing;

  function shift(dx) {
    if (!playing() || !fits(mine.board, current.kind, current.turn, current.x + dx, current.y)) return false;
    current.x += dx;
    delay();
    sound.move();
    return true;
  }

  function turn() {
    if (!playing()) return;
    const spot = turned(mine.board, current.kind, current);
    if (!spot) return;
    Object.assign(current, spot);
    delay();
    sound.turn();
  }

  // A block that is still being moved does not lock at once, but not forever either.
  function delay() { if (current.ground && current.delays++ < MOST_DELAYS) current.ground = 0; }

  function drop() {
    if (!playing()) return;
    const row = restRow(mine.board, current.kind, current.turn, current.x, current.y);
    if (row > current.y) trail(current, row);
    current.y = row;
    land();
  }

  function land() {
    const { kind, turn: t, x, y } = current;
    send({ place: [mine.n, t, x, y] });
    mine.pending.push({ n: mine.n, turn: t, x, y });
    self().stage.play(place(mine.board, kind, t, x, y).steps);
    mine.n++;
    sound.land();
    nextBlock();
  }

  function fall(ms) {
    if (!playing()) return;
    if (!fits(mine.board, current.kind, current.turn, current.x, current.y + 1)) {
      current.fall = 0;
      current.ground += ms;
      if (current.ground >= LOCK_MS) land();
      return;
    }
    const each = Math.min(fallTicks(time()) * TICK_MS, held.has('down') ? SOFT_MS : Infinity);
    current.fall += ms;
    while (current.fall >= each && fits(mine.board, current.kind, current.turn, current.x, current.y + 1)) {
      current.fall -= each;
      current.y++;
      current.ground = 0;
    }
  }

  // The others see where our block is, a few times a second.
  let reported = '';
  let reportedAt = 0;
  function reportBlock(now) {
    if (!playing() || now - reportedAt < 220) return;
    const at = [mine.n, current.turn, current.x, current.y];
    if (at.join() === reported) return;
    reported = at.join();
    reportedAt = now;
    send({ at });
  }

  // --- aiming --------------------------------------------------------------------------------

  /** Alive: who gets our ballast. Out: whom we watch, and drop blocks on. */
  function choose(slot) {
    if (watchOnly || !players[slot]?.alive || slot === mySlot) return;
    if (!self()?.alive) { watching = slot; layout = null; return; }
    self().aim = self().aim === slot ? null : slot;
    send({ aim: self().aim });
  }

  function chooseNext(step) {
    const others = living().filter((p) => p.slot !== mySlot).map((p) => p.slot);
    if (!others.length) return;
    if (!self()?.alive) return choose(others[(others.indexOf(watching) + step + others.length) % others.length]);
    const list = [null, ...others]; // null: a different one each time
    const next = list[(list.indexOf(self().aim) + step + list.length) % list.length];
    self().aim = next;
    send({ aim: next });
  }

  function haunt() {
    if (!self() || self().alive || state.result || time() < self().haunt || !players[watching]?.alive) return;
    self().haunt = time() + HAUNT_EVERY;
    send({ haunt: watching });
  }

  // --- input ---------------------------------------------------------------------------------

  const held = new Map(); // what is held down → when it acts again
  function press(action) {
    if (!state || watchOnly) return;
    if (action === 'aim') return chooseNext(1);
    if (!self()?.alive) {
      if (action === 'drop') haunt();
      if (action === 'left') chooseNext(-1);
      if (action === 'right') chooseNext(1);
      return;
    }
    if (action === 'turn') turn();
    if (action === 'drop') drop();
    if (action === 'left' || action === 'right') {
      held.delete(action === 'left' ? 'right' : 'left');
      shift(action === 'left' ? -1 : 1);
    }
    held.set(action, performance.now() + REPEAT_AFTER);
  }
  const release = (action) => held.delete(action);

  function repeat(now) {
    for (const [action, dx] of [['left', -1], ['right', 1]]) {
      while (held.has(action) && held.get(action) <= now) {
        held.set(action, held.get(action) + REPEAT_EVERY);
        if (!shift(dx)) { held.set(action, now + REPEAT_EVERY); break; }
      }
    }
  }

  const showMute = () => { $('.mute').textContent = sound.muted ? 'Sound off' : 'Sound on'; };
  const setTouching = (on) => { if (touching !== on) { touching = on; resize(); } };

  listen(window, 'keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || !KEYS[event.code]) return;
    sound.unlock();
    event.preventDefault();
    if (event.repeat) return;
    if (KEYS[event.code] === 'mute') { sound.toggle(); showMute(); return; }
    if (event.code === 'Tab' && event.shiftKey) return chooseNext(-1);
    press(KEYS[event.code]);
  });
  listen(window, 'keyup', (event) => release(KEYS[event.code]));
  listen(window, 'blur', () => held.clear());
  listen(window, 'pointerdown', (event) => {
    sound.unlock();
    if (event.pointerType === 'touch') setTouching(true);
  });
  listen($('.mute'), 'click', () => { sound.toggle(); showMute(); $('.mute').blur(); });
  listen(box, 'contextmenu', (event) => event.preventDefault());
  listen($('.haunt'), 'click', () => { haunt(); $('.haunt').blur(); });
  for (const [selector, action] of [['.go-left', 'left'], ['.go-right', 'right'], ['.touch .turn', 'turn'], ['.touch .drop', 'drop']]) {
    const button = $(selector);
    listen(button, 'pointerdown', (event) => { event.preventDefault(); button.setPointerCapture(event.pointerId); press(action); });
    for (const type of ['pointerup', 'pointercancel']) listen(button, type, () => release(action));
  }

  // On the field itself: drag to move, tap to turn, swipe down to drop.
  let finger = null;
  listen(canvas, 'pointerdown', (event) => {
    if (!layout) return;
    const [x, y] = spotOf(event);
    const slot = miniAt(x, y);
    if (slot !== null) return choose(slot);
    if (event.pointerType === 'mouse' || finger) return;
    canvas.setPointerCapture(event.pointerId);
    finger = { id: event.pointerId, x, y, x0: x, y0: y, at: performance.now(), moved: false, n: mine?.n };
  });
  listen(canvas, 'pointermove', (event) => {
    if (finger?.id !== event.pointerId || !layout?.main) return;
    const [x, y] = spotOf(event);
    const step = Math.max(18, layout.main.cell * 0.9);
    const quick = (y - finger.y0) / (performance.now() - finger.at) > 0.4;
    while (Math.abs(x - finger.x) >= step && !(quick && y - finger.y0 > Math.abs(x - finger.x0))) {
      const dx = Math.sign(x - finger.x);
      finger.x += dx * step;
      finger.moved = true;
      if (!shift(dx)) break;
    }
    // Pulling down slowly lowers the block, but only the one that the finger began with.
    while (!quick && y - finger.y >= step && Math.abs(x - finger.x0) < y - finger.y0) {
      finger.y += step;
      finger.moved = true;
      if (playing() && finger.n === mine.n && fits(mine.board, current.kind, current.turn, current.x, current.y + 1)) current.y++;
    }
  });
  listen(canvas, 'pointerup', (event) => {
    if (finger?.id !== event.pointerId) return;
    const { x0, y0, at, moved, n } = finger;
    finger = null;
    const [x, y] = spotOf(event);
    const [dx, dy, ms] = [x - x0, y - y0, performance.now() - at];
    if (dy > 40 && dy > Math.abs(dx) * 1.3 && dy / ms > 0.4) { if (n === mine?.n) drop(); return; }
    if (!moved && Math.hypot(dx, dy) < 14 && ms < 400) turn();
  });
  listen(canvas, 'pointercancel', () => { finger = null; });

  const spotOf = (event) => {
    const area = canvas.getBoundingClientRect();
    return [event.clientX - area.left, event.clientY - area.top];
  };
  function miniAt(x, y) {
    const found = layout.shown.find(({ spot: m }) => x > m.x - 5 && x < m.x + m.cell * W + 5 && y > m.y - 4 && y < m.y + m.cell * ROWS + m.name + 6);
    return found ? found.slot : null;
  }

  // --- layout --------------------------------------------------------------------------------

  function resize() {
    size = { w: box.clientWidth, h: box.clientHeight };
    if (!size.w || !size.h) return;
    Object.assign(canvas, { width: Math.round(size.w * density), height: Math.round(size.h * density) });
    layout = null;
  }

  function lay() {
    const others = players.filter((p) => p.slot !== large());
    layout = arrange({ ...size, count: others.length, big: watchOnly, touching: touching && !watchOnly, density });
    layout.shown = others.map((p, i) => ({ slot: p.slot, spot: layout.minis[i] }));
    for (const { slot, spot } of layout.shown) {
      const p = players[slot];
      p.canvas ??= document.createElement('canvas');
      Object.assign(p.canvas, { width: Math.ceil(spot.cell * W * density), height: Math.ceil(spot.cell * ROWS * density) });
      p.dirty = true;
    }
    box.classList.toggle('touching', touching && Boolean(self()?.alive));
    const { main, gutter } = layout;
    for (const note of box.querySelectorAll('.note')) note.hidden = !main;
    const big = $('.big').style;
    [big.left, big.top, big.width] = main
      ? [`${main.x + (main.cell * W) / 2}px`, `${main.y + main.cell * ROWS * 0.36}px`, `${Math.min(size.w, Math.max(main.cell * W, 340))}px`] : ['50%', '40%', '90%'];
    big.setProperty('--size', `${main ? Math.max(40, Math.min(84, main.cell * 2.2)) : 110}px`);
    if (!main) return;
    const put = (node, x, y, w) => Object.assign(node.style, { left: `${x}px`, top: `${y}px`, width: `${w}px` });
    put($('.incoming'), main.x - gutter, main.y, gutter - 12);
    put($('.next'), main.x + main.cell * W + 12, main.y, gutter - 12);
    $('.target').style.marginTop = `${main.cell * 6.6}px`;
    ['.go-left', '.go-right', '.touch .turn', '.touch .drop'].forEach((selector, i) => {
      const [x, y, w, h] = layout.buttons[i];
      put($(selector), x, y, w);
      $(selector).style.height = `${h}px`;
    });
    put($('.haunt'), layout.haunt.x, layout.haunt.y, layout.haunt.w);
    $('.haunt').style.height = `${layout.haunt.h}px`;
  }

  // --- pictures of what happens ----------------------------------------------------------------

  /** Where a field is on the page: its middle, and the size of its cells. */
  function centreOf(slot) {
    if (!layout) return null;
    const spot = slot === large() ? layout.main : layout.shown.find((s) => s.slot === slot)?.spot;
    return spot && { x: spot.x + (spot.cell * W) / 2, y: spot.y + spot.cell * ROWS * 0.5, spot };
  }

  function fly(from, to, amount) { flights.push({ from, to, amount, start: performance.now() }); }

  function onStep(slot, step) {
    if (slot !== large() || !layout?.main) return;
    const { x, y, cell } = layout.main;
    if (step.type === 'clear') {
      if (slot === mySlot) {
        sound.clear(step.rows.length, step.chain);
        if (step.chain > 1) say(`Chain ${step.chain}`, '', 900);
        else if (step.rows.length > 2) say(`${step.rows.length} rows`, '', 900);
      }
      for (const row of step.rows) {
        for (let i = 0; i < 26 && !calm; i++) burst(x + Math.random() * cell * W, y + (row - HIDDEN + Math.random()) * cell, ['#f8d2b0', '#f18243', '#8fdcf5', '#ffffff'][i % 4], cell);
      }
    }
    if (step.type === 'ballast' && step.drops.length) {
      if (slot === mySlot) sound.ballast(step.drops.length);
      if (!calm) shake = Math.max(shake, 0.12 + step.drops.length * 0.03);
    }
  }

  function burst(x, y, color, cell) {
    const angle = Math.random() * Math.PI * 2;
    const speed = cell * (2 + Math.random() * 9);
    bits.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - cell * 4, life: 0.35 + Math.random() * 0.4, color, size: cell * (0.08 + Math.random() * 0.12) });
  }

  function trail(block, row) {
    if (calm || !layout?.main) return;
    const { x, y, cell } = layout.main;
    for (let i = 0; i < 12; i++) burst(x + (block.x + 0.5 + Math.random() * 2) * cell, y + (row - HIDDEN + 1.5) * cell, TINTS[block.kind], cell * 0.6);
  }

  // --- drawing -------------------------------------------------------------------------------

  function loop(now) {
    frame = requestAnimationFrame(loop);
    const ms = Math.min(100, now - lastFrame);
    lastFrame = now;
    if (!state || !size.w) return;
    if (mine) {
      repeat(now);
      fall(ms);
      reportBlock(now);
    }
    for (const p of players) p.stage.advance(performance.now());
    if (!layout) lay();
    paint(ms / 1000);
    updateHud();
  }

  function paint(seconds) {
    const now = performance.now();
    g.setTransform(density, 0, 0, density, 0, 0);
    g.clearRect(0, 0, size.w, size.h);
    for (const { slot, spot } of layout.shown) paintMini(players[slot], spot);
    const slot = large();
    if (layout.main && slot !== null) {
      const p = players[slot];
      g.save();
      if (shake > 0) {
        g.translate((Math.random() - 0.5) * shake * 26, (Math.random() - 0.5) * shake * 26);
        shake = Math.max(0, shake - seconds);
      }
      let falling = null;
      if (slot === mySlot) falling = current && !p.stage.clearing ? current : null;
      else if (p.alive && p.seen && !p.stage.clearing) falling = { ...p.seen, kind: state.sequence(p.n) };
      if (falling) falling = { ...falling, rest: slot === mySlot ? restRow(mine.board, falling.kind, falling.turn, falling.x, falling.y) : null };
      field.draw(g, layout.main, p.stage, falling, now, !p.alive);
      g.restore();
      paintNext(slot);
      paintIncoming(p);
    }
    paintFlights(now);
    bits = bits.filter((bit) => (bit.life -= seconds) > 0);
    for (const bit of bits) {
      bit.vy += seconds * 900;
      bit.x += bit.vx * seconds;
      bit.y += bit.vy * seconds;
      g.globalAlpha = Math.min(1, bit.life * 4);
      g.fillStyle = bit.color;
      g.fillRect(bit.x, bit.y, bit.size, bit.size);
    }
    g.globalAlpha = 1;
  }

  function paintMini(p, { x, y, cell, name }) {
    const [w, h] = [cell * W, cell * ROWS];
    if (p.dirty || p.stage.moving) {
      const falling = p.alive && p.seen && !p.stage.clearing ? { ...p.seen, kind: state.sequence(p.n) } : null;
      drawMini(p.canvas.getContext('2d'), cell, p.stage, falling, density);
      p.dirty = p.stage.moving;
    }
    const aimed = !watchOnly && (self()?.alive ? self().aim === p.slot : false);
    const threat = self()?.alive && p.alive && p.aim === mySlot;
    g.globalAlpha = p.alive ? 1 : 0.35;
    g.fillStyle = 'rgb(10 18 25 / .82)';
    g.fillRect(x, y, w, h);
    g.drawImage(p.canvas, x, y, w, h);
    g.lineWidth = aimed ? 3 : Math.max(1, Math.min(2, cell / 5));
    g.strokeStyle = aimed ? '#f18243' : 'rgb(90 190 225 / .55)';
    g.strokeRect(x - g.lineWidth / 2 - 0.5, y - g.lineWidth / 2 - 0.5, w + g.lineWidth + 1, h + g.lineWidth + 1);
    const waiting = Math.min(ROWS, sum(p.queue));
    if (waiting) {
      const bar = Math.max(2, cell * 0.45);
      g.fillStyle = '#ff6a4d';
      g.fillRect(x - bar - 3, y + h - (waiting / ROWS) * h, bar, (waiting / ROWS) * h);
    }
    if (threat) { // aims at us
      g.fillStyle = '#ff6a4d';
      g.beginPath();
      g.moveTo(x + w / 2 - 7, y - 1);
      g.lineTo(x + w / 2 + 7, y - 1);
      g.lineTo(x + w / 2, y + 9);
      g.fill();
    }
    g.textAlign = 'center';
    if (!p.alive) {
      g.globalAlpha = 0.9;
      g.fillStyle = '#ffffff';
      g.font = `600 ${Math.max(12, cell * 2.6)}px "Albert Sans", Arial, sans-serif`;
      g.fillText(String(p.place ?? 'Out'), x + w / 2, y + h * 0.55);
    }
    if (name) {
      g.globalAlpha = p.alive ? 1 : 0.6;
      g.fillStyle = seatColor(p.slot);
      const font = Math.max(12, Math.min(26, cell * 1.35));
      g.font = `600 ${font}px "Albert Sans", Arial, sans-serif`;
      g.fillText(shorten(nameOf(p.slot), w + 14), x + w / 2, y + h + font * 0.95 + 3);
    }
    g.globalAlpha = 1;
  }

  function shorten(text, width) {
    if (g.measureText(text).width <= width) return text;
    let end = text.length;
    while (end > 1 && g.measureText(`${text.slice(0, end)}…`).width > width) end--;
    return `${text.slice(0, end)}…`;
  }

  function paintNext(slot) {
    const { main, gutter } = layout;
    const from = slot === mySlot && mine ? mine.n + 1 : players[slot].n + 1;
    const cell = Math.min(main.cell * 0.8, (gutter - 14) / 3);
    for (let i = 0; i < 3; i++) {
      const s = i ? cell * 0.72 : cell;
      g.globalAlpha = i ? 0.75 : 1;
      field.block(g, state.sequence(from + i), main.x + main.cell * W + 12 + cell * 1.5, main.y + 26 + cell * (1.6 + (i ? 0.6 + i * 2.7 : 0)), s);
    }
    g.globalAlpha = 1;
  }

  /** The ballast on its way: a column of stones beside the field, hot when it is about to fall. */
  function paintIncoming(p) {
    const { main } = layout;
    const cell = main.cell * 0.44;
    let n = 0;
    for (const [cells, at] of p.queue) {
      const ready = at <= time();
      for (let i = 0; i < cells && n < 36; i++, n++) {
        const [x, y] = [main.x - 14 - cell * (1 + (n % 3) * 1.12), main.y + 28 + Math.floor(n / 3) * cell * 1.12];
        g.fillStyle = ready ? (Math.floor(performance.now() / 160) % 2 && !calm ? '#ffb39f' : '#ff6a4d') : '#7c8791';
        g.fillRect(x, y, cell, cell);
      }
    }
  }

  function paintFlights(now) {
    flights = flights.filter((f) => now - f.start < FLIGHT_MS);
    for (const f of flights) {
      const [a, b] = [centreOf(f.from), centreOf(f.to)];
      if (!a || !b) continue;
      const own = watchOnly || f.from === large() || f.to === large();
      const t = (now - f.start) / FLIGHT_MS;
      const bend = Math.min(140, Math.hypot(b.x - a.x, b.y - a.y) * 0.3);
      for (let i = 0; i < 9; i++) {
        const p = Math.max(0, t - i * 0.035);
        const e = p * p * (3 - 2 * p);
        const r = (own ? 5 + Math.min(9, f.amount) : 2.5) * (1 - i / 10);
        g.globalAlpha = (own ? 0.9 : 0.4) * (1 - i / 9);
        g.fillStyle = i ? '#f18243' : '#fff1e4';
        g.beginPath();
        g.arc(a.x + (b.x - a.x) * e, a.y + (b.y - a.y) * e - Math.sin(Math.PI * e) * bend, r, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.globalAlpha = 1;
  }

  // --- words -----------------------------------------------------------------------------------

  const write = (node, text) => { if (node.textContent !== text) node.textContent = text; };

  function updateHud() {
    const now = time();
    write($('.round'), `Round ${state.round} of ${state.rounds}`);
    write($('.left-count'), `${living().length} left`);
    const p = self();
    write($('.kos'), p?.kos ? `${p.kos} ${p.kos === 1 ? 'KO' : 'KOs'}` : '');
    $('.mute').hidden = watchOnly;

    if (!watchOnly) {
      const alive = Boolean(p?.alive);
      write($('.incoming .label'), alive ? 'Incoming' : '');
      write($('.target .soft'), alive ? 'Aim' : 'Watching');
      write($('.aim'), alive ? (p.aim === null ? 'Random' : nameOf(p.aim)) : nameOf(watching));
      const threats = alive ? living().filter((o) => o.aim === mySlot).length : 0;
      write($('.danger'), threats ? `${threats} aiming at you` : '');
      const button = $('.haunt');
      button.hidden = !p || alive || Boolean(state.result);
      if (!button.hidden) {
        const wait = Math.ceil((p.haunt - now) / TICK_RATE);
        button.disabled = wait > 0;
        write(button, wait > 0 ? `Next block in ${wait}` : 'Drop a block');
      }
    }

    let [text, small] = ['', ''];
    if (now < COUNTDOWN && !state.result) {
      const seconds = Math.ceil((COUNTDOWN - now) / TICK_RATE);
      text = String(seconds);
      small = watchOnly || !p ? 'Full rows send ballast to the others'
        : `Fill rows to send ballast.\nBallast needs two full rows.\n${touching ? 'Drag to move, tap to turn, swipe down to drop. Tap a player to aim.' : 'Arrows move and turn, Space drops, Tab or a click picks your target.'}`;
      if (seconds !== lastBeep) { lastBeep = seconds; sound.beep(false); }
    } else if (now < COUNTDOWN + TICK_RATE * 0.7) {
      text = 'Go';
      if (lastBeep) { lastBeep = 0; sound.beep(true); }
    } else if (shout && performance.now() < shout.until && !state.result) [text, small] = [shout.text, shout.small];
    else if (!p && !watchOnly && !state.result) small = 'You are in from the next round';
    const big = $('.big');
    big.classList.toggle('brief', now >= COUNTDOWN + TICK_RATE);
    if (big.dataset.text !== text + small) {
      big.dataset.text = text + small;
      const line = document.createElement('small');
      line.textContent = small;
      big.replaceChildren(text, line);
    }
  }

  const observer = new ResizeObserver(resize);
  observer.observe(box);
  showMute();
  resize();
  frame = requestAnimationFrame(loop);

  return {
    onMessage,
    onRoom(next) { people = new Map(next.players.map((p) => [p.id, p])); },
    destroy() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      off.abort();
      sound.close();
      box.remove();
    },
  };
}

export const view = {
  about: 'Glass blocks fall into your shaft. Fill rows to clear them and send ballast to the others. What hangs loose falls, and chains hit harder. The last shaft standing wins.',
  scoring: 'One point for everybody you outlast, two per knockout, three for winning a round.',
  options: [{ key: 'rounds', label: 'Rounds', values: [1, 3, 5] }],
  createView,
};
