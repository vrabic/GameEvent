import {
  COLLAPSE_START, COUNTDOWN, DIR_NAMES, FLAG, FLAME, POWERUPS, TICK_RATE, UNIT,
  isSolid, moveAny, overlaps, ringOf, speedOf, tileOf,
} from './rules.js';
import { drawIcon, drawKeg, drawPlayer, drawTiles, mix } from './sprites.js';
import { createSound } from './sound.js';
import { colorOf } from '../../palette.js';

const TILE = 16;
const TICK_MS = 1000 / TICK_RATE;
const DELAY = 2; // others are shown this many ticks late, so that they move smoothly
const KEYS = {
  ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down', ArrowLeft: 'left',
  KeyW: 'up', KeyD: 'right', KeyS: 'down', KeyA: 'left',
};

const HTML = `
<style>
.sf { position: absolute; inset: 0; overflow: hidden; background: #17131f; color: #fff6e0; user-select: none; -webkit-user-select: none;
  touch-action: none; font: bold 15px/1.3 ui-monospace, "Cascadia Mono", Menlo, Consolas, monospace; }
.sf canvas { position: absolute; inset: 0; width: 100%; height: 100%; image-rendering: pixelated; }
.sf .names { image-rendering: auto; pointer-events: none; }
.sf .box { background: #17131f; border: 3px solid #fff6e0; box-shadow: 0 0 0 3px #17131f; }
.sf .top { position: absolute; top: max(9px, env(safe-area-inset-top)); left: 9px; right: 9px; display: flex; gap: 12px; align-items: flex-start; pointer-events: none; }
.sf .top > * { padding: 4px 10px; min-height: 36px; display: flex; align-items: center; gap: 12px; white-space: nowrap; }
.sf .grow { flex: 1; visibility: hidden; padding: 0; }
.sf .stat { display: flex; align-items: center; gap: 5px; }
.sf .stat canvas { position: static; width: 24px; height: 24px; }
.sf .stat.off { opacity: .3; }
.sf .alarm { color: #ffd23f; }
.sf button { font: inherit; color: inherit; cursor: pointer; pointer-events: auto; border-radius: 0; }
.sf button:focus-visible { outline: 3px solid #ffd23f; }
.sf .feed { position: absolute; left: 12px; top: 64px; display: grid; gap: 4px; pointer-events: none; font-size: 14px; text-shadow: 2px 2px 0 #17131f; }
.sf .feed b { font-weight: inherit; }
.sf .map { position: absolute; inset: auto 12px 12px auto; width: auto; height: auto; pointer-events: none; }
.sf .big { position: absolute; left: 0; right: 0; top: 24%; text-align: center; font-size: clamp(30px, 7vw, 64px); line-height: 1.1; pointer-events: none;
  color: #ffd23f; text-shadow: 3px 3px 0 #17131f, -3px 3px 0 #17131f, 3px -3px 0 #17131f, -3px -3px 0 #17131f; }
.sf .big small { display: block; font-size: clamp(15px, 2.4vw, 20px); color: #fff6e0; margin-top: 8px; }
.sf .result { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(480px, calc(100% - 32px)); max-height: calc(100% - 32px);
  overflow: auto; padding: 16px 20px; touch-action: pan-y; }
.sf .result h2 { margin: 0 0 10px; font: inherit; font-size: 24px; color: #ffd23f; overflow-wrap: anywhere; }
.sf table { width: 100%; border-collapse: collapse; }
.sf th, .sf td { padding: 2px 4px; text-align: right; font: inherit; }
.sf th { color: #a9a3c9; }
.sf th:nth-child(2), .sf td:nth-child(2) { text-align: left; width: 60%; overflow-wrap: anywhere; }
.sf tr.me td { background: #3a3348; }
.sf .touch { display: none; }
.sf.touching .touch { display: block; }
.sf .pad { position: absolute; left: max(14px, env(safe-area-inset-left)); bottom: max(18px, env(safe-area-inset-bottom)); width: 156px; height: 156px; opacity: .8; }
.sf .pad i { position: absolute; width: 52px; height: 52px; background: #17131f; border: 3px solid #fff6e0; }
.sf .pad i.on { background: #ffd23f; }
.sf .pad .up { left: 52px; top: 0; } .sf .pad .left { left: 0; top: 52px; } .sf .pad .right { right: 0; top: 52px; } .sf .pad .down { left: 52px; bottom: 0; }
.sf .drop { position: absolute; right: max(18px, env(safe-area-inset-right)); bottom: max(36px, env(safe-area-inset-bottom)); width: 104px; height: 104px;
  background: #d8322b; border: 3px solid #fff6e0; opacity: .85; }
.sf .drop:active { background: #ffd23f; }
.sf.touching .map { inset: 64px 12px auto auto; }
.sf [hidden] { display: none; }
@media (max-width: 560px) { .sf .top { gap: 8px; font-size: 14px; } .sf .top > * { padding: 2px 6px; gap: 7px; } .sf .stat canvas { width: 16px; height: 16px; } }
</style>
<canvas class="scene"></canvas><canvas class="names"></canvas>
<div class="top">
  <div class="box"><span class="round"></span><span class="left"></span></div>
  <div class="box stats"></div>
  <span class="grow"></span>
  <button class="box mute" type="button"></button>
</div>
<div class="feed"></div>
<canvas class="map box"></canvas>
<div class="big" aria-live="polite"></div>
<div class="touch"><div class="pad"><i class="up"></i><i class="left"></i><i class="right"></i><i class="down"></i></div>
<button class="drop" type="button">BOMB</button></div>
<div class="result box" hidden><h2></h2><table><thead><tr><th>#</th><th>Player</th><th>KOs</th><th>Points</th><th>Total</th></tr></thead><tbody></tbody></table></div>`;

const STATS = [['b', 'Bombs'], ['f', 'Blast'], ['s', 'Speed'], ['k', 'Kick'], ['h', 'Shield']];
const playerOf = ([slot, x, y, dir, flags, bombs, range, speed, kills]) => ({
  slot, x, y, dir: DIR_NAMES[dir], bombs, range, speed, kills,
  alive: Boolean(flags & FLAG.alive), kick: Boolean(flags & FLAG.kick), shield: Boolean(flags & FLAG.shield),
  grace: Boolean(flags & FLAG.grace), moving: Boolean(flags & FLAG.moving),
});

function createView({ root, me, room, send }) {
  const box = document.createElement('div');
  box.className = 'sf';
  box.innerHTML = HTML;
  root.append(box);
  const $ = (selector) => box.querySelector(selector);
  const scene = $('.scene').getContext('2d');
  const names = $('.names').getContext('2d');
  const map = $('.map').getContext('2d');
  const tiles = drawTiles();
  const sound = createSound();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const looks = new Map(); // colour → sprites
  const off = new AbortController();

  let people = new Map(room.players.map((p) => [p.id, p]));
  let state = null; // the round as last reported by the server
  let history = []; // positions per tick, for smooth movement of the others
  let ticks = 0; // messages received this round
  let shownTick = 0;
  let mine = null; // our own player, moved at once without waiting for the server
  let flames = [];
  let bits = [];
  let shake = 0;
  let camera = null;
  let watching = null; // slot we follow after going out
  let held = [];
  let lastBeep = null;
  let frame = 0;
  let lastFrame = performance.now();
  let size = { w: 0, h: 0, scale: 1 };

  const personOf = (slot) => people.get(state.ids[slot]);
  const nameOf = (slot) => personOf(slot)?.name ?? 'Someone';
  const colorOfSlot = (slot) => {
    state.colors[slot] = personOf(slot) ? colorOf(personOf(slot).color) : state.colors[slot] ?? '#a9a3c9';
    return state.colors[slot];
  };
  const look = (slot) => {
    const color = colorOfSlot(slot);
    if (!looks.has(color)) looks.set(color, { player: drawPlayer(color), keg: drawKeg(color), flame: mix(color, '#d8322b', 0.25) });
    return looks.get(color);
  };
  const tileAt = (x, y) => (x < 0 || y < 0 || x >= state.w || y >= state.h ? undefined : state.grid[y * state.w + x]);
  const mySlot = () => state.ids.indexOf(me);

  // --- messages ----------------------------------------------------------------------------

  function onMessage(message) {
    if (message.k === 'sync') begin(message);
    if (!state) return;
    if (message.k === 'tick') advance(message);
    if (message.k === 'over') finishRound(message);
  }

  function begin(message) {
    state = { ...message, colors: [], grid: [...message.grid], players: new Map(), bombs: new Map() };
    for (const row of message.players) state.players.set(row[0], playerOf(row));
    readBombs(message.bombs);
    history = [];
    ticks = shownTick = 0;
    flames = [];
    bits = [];
    camera = watching = lastBeep = null;
    remember();
    const self = state.players.get(mySlot());
    mine = self?.alive ? { x: self.x, y: self.y, px: self.x, py: self.y, errX: 0, errY: 0, trail: [], dir: self.dir, moving: false, idle: 0, due: performance.now() } : null;
    $('.feed').replaceChildren();
    $('.result').hidden = true;
    if (message.result) finishRound(message);
    sendMove();
    resize();
    updateHud();
  }

  function readBombs(rows) {
    const old = state.bombs;
    state.bombs = new Map(rows.map(([id, x, y, owner, fuse]) => {
      const before = old.get(id);
      return [id, { id, x, y, owner, end: performance.now() + fuse * TICK_MS, sx: before?.sx ?? x, sy: before?.sy ?? y }];
    }));
    if (rows.some(([id, , , owner]) => owner === mySlot() && !old.has(id))) sound.place();
  }

  function advance(message) {
    const wasPlaying = state.phase === 'playing';
    Object.assign(state, { phase: message.phase, time: message.time, ring: message.ring, warn: message.warn });
    for (const [i, tile] of message.tiles ?? []) {
      if (state.grid[i] === '%' && tile !== 'X') scatter(i % state.w, Math.floor(i / state.w), ['#cf8238', '#98531f', '#f0ae5b'], 7);
      state.grid[i] = tile;
    }
    for (const row of message.players ?? []) state.players.set(row[0], playerOf(row));
    if (message.bombs) readBombs(message.bombs);
    for (const boom of message.booms ?? []) blast(boom);
    for (const event of message.events ?? []) happen(event);
    ticks++;
    remember();
    correct();
    if (!wasPlaying && state.phase === 'playing') sound.beep(true);
    updateHud();
  }

  function remember() {
    history.push({ n: ticks, at: new Map([...state.players].map(([slot, p]) => [slot, [p.x, p.y]])) });
    if (history.length > 12) history.shift();
  }

  /** Compares our own movement with the server's. It is fine if the server is where we were a moment ago. */
  function correct() {
    const self = state.players.get(mySlot());
    if (!mine || !self) return;
    if (!self.alive) { mine = null; return; }
    const known = mine.trail.some(([x, y]) => Math.abs(x - self.x) + Math.abs(y - self.y) < 350);
    const settled = mine.idle > 8 && !self.moving && (mine.x !== self.x || mine.y !== self.y);
    if (known && !settled) return;
    mine.errX += mine.x - self.x;
    mine.errY += mine.y - self.y;
    Object.assign(mine, { x: self.x, y: self.y, px: self.x, py: self.y, trail: [[self.x, self.y]] });
  }

  function blast([owner, x, y, ...indexes]) {
    const reached = new Set(indexes);
    const color = look(owner).flame;
    const until = performance.now() + FLAME * TICK_MS;
    for (const i of indexes) {
      const [fx, fy] = [i % state.w, Math.floor(i / state.w)];
      flames.push({
        x: fx, y: fy, color, until,
        across: fy === y, down: fx === x,
        ends: [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => !reached.has((fy + dy) * state.w + fx + dx)),
      });
    }
    const gap = camera ? Math.hypot(x - camera.x / TILE, y - camera.y / TILE) : 99;
    sound.boom(Math.max(0.015, 0.16 - gap * 0.012));
    if (gap < 7 && !calm) shake = Math.max(shake, 5 - gap * 0.5);
  }

  function scatter(x, y, colors, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 20 + Math.random() * 70;
      bits.push({
        x: (x + 0.5) * TILE, y: (y + 0.5) * TILE, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 30,
        life: 0.4 + Math.random() * 0.4, color: colors[i % colors.length], size: 1 + (i % 3),
      });
    }
  }

  function happen(event) {
    const p = state.players.get(event.slot);
    const own = event.slot === mySlot();
    if (event.e === 'pick' && own) { sound.pick(); say([POWERUPS[event.kind], null]); }
    if (event.e === 'shield') { scatter(tileOf(p.x), tileOf(p.y), ['#ffffff', '#a9a3c9'], 12); if (own) sound.shield(); }
    if (event.e === 'collapse') { sound.boom(0.12); if (!calm) shake = 4; }
    if (event.e !== 'out') return;
    scatter(tileOf(p.x), tileOf(p.y), [colorOfSlot(event.slot), '#ffd23f', '#fff6e0'], 36);
    if (own) { sound.out(); watching = event.by !== null && event.by !== event.slot ? event.by : null; }
    if (event.by === null) say([nameOf(event.slot), event.slot], [' is out', null]);
    else if (event.by === event.slot) say([nameOf(event.slot), event.slot], [' blew themselves up', null]);
    else say([nameOf(event.by), event.by], [' got ', null], [nameOf(event.slot), event.slot]);
  }

  /** One line in the feed, made of [text, slot for the colour] pairs. */
  function say(...parts) {
    const line = document.createElement('div');
    for (const [text, slot] of parts) {
      const b = document.createElement('b');
      b.textContent = text;
      if (slot !== null) b.style.color = colorOfSlot(slot);
      line.append(b);
    }
    $('.feed').append(line);
    while ($('.feed').children.length > 4) $('.feed').firstChild.remove();
    setTimeout(() => line.remove(), 5000);
  }

  function finishRound({ result, scores, round }) {
    state.scores = scores;
    state.result = result;
    const winners = result.filter((r) => r.place === 1);
    const title = winners.length === 1 ? `${people.get(winners[0].id)?.name ?? 'Someone'} wins the round!` : 'Draw!';
    $('.result h2').textContent = title;
    $('.result tbody').replaceChildren(...result.map((r) => {
      const row = document.createElement('tr');
      if (r.id === me) row.className = 'me';
      for (const text of [r.place, people.get(r.id)?.name ?? 'Left', r.kills, `+${r.points}`, scores[r.id] ?? 0]) {
        const cell = document.createElement('td');
        cell.textContent = text;
        row.append(cell);
      }
      row.children[1].style.color = colorOfSlot(state.ids.indexOf(r.id));
      return row;
    }));
    // Let the last explosion be seen first. A late joiner gets the table at once.
    const shown = state;
    setTimeout(() => { if (state === shown) $('.result').hidden = false; }, round ? 0 : 900);
    if (winners.some((r) => r.id === me)) sound.win();
  }

  // --- heads-up display ----------------------------------------------------------------------

  const statCells = STATS.map(([kind, label]) => {
    const cell = document.createElement('span');
    cell.className = 'stat';
    cell.title = label;
    const number = document.createElement('span');
    cell.append(drawIcon(kind), number);
    $('.stats').append(cell);
    return { cell, number };
  });

  function updateHud() {
    const self = state.players.get(mySlot());
    const alive = [...state.players.values()].filter((p) => p.alive).length;
    $('.round').textContent = `Round ${state.round}/${state.rounds}`;
    $('.left').textContent = `${alive} left`;
    $('.stats').hidden = !self?.alive;
    if (self) {
      [self.bombs, self.range, self.speed, self.kick, self.shield].forEach((value, i) => {
        statCells[i].cell.classList.toggle('off', !value);
        statCells[i].number.textContent = typeof value === 'number' ? value : '';
      });
    }
    let text = '';
    let hint = '';
    if (state.phase === 'countdown') {
      const seconds = Math.ceil((COUNTDOWN - state.time) / TICK_RATE);
      text = String(seconds);
      hint = self ? 'Blow up crates, grab power-ups, be the last one standing' : 'You are in from the next round';
      if (seconds !== lastBeep) { lastBeep = seconds; sound.beep(false); }
    } else if (state.phase === 'playing') {
      if (state.time < TICK_RATE) text = 'Go!';
      else if (state.time > COLLAPSE_START - 60 && state.time < COLLAPSE_START + 20) [text, hint] = ['Cave-in!', 'Get to the middle'];
      else if (!self) hint = 'You are in from the next round';
      else if (!self.alive && state.time - (self.outAt ??= state.time) < 60) [text, hint] = ['Boom!', 'You are out. Arrows or a tap show other players'];
    }
    const big = $('.big');
    if (big.dataset.text !== text + hint) {
      big.dataset.text = text + hint;
      const small = document.createElement('small');
      small.textContent = hint;
      big.replaceChildren(text, small);
    }
  }

  function showMute() {
    $('.mute').textContent = sound.muted ? 'Sound off' : 'Sound on';
  }

  // --- input ---------------------------------------------------------------------------------

  let sentMove = '';
  function sendMove() {
    const move = held.slice(0, 2);
    if (move.join() === sentMove) return;
    sentMove = move.join();
    send({ move });
  }

  function hold(dir, down) {
    held = held.filter((d) => d !== dir);
    if (down) held.unshift(dir);
    if (down && state && !mine) watchNext(dir === 'left' || dir === 'up' ? -1 : 1);
    sendMove();
  }

  function dropBomb() {
    if (mine && state.phase === 'playing') send({ bomb: [tileOf(mine.x), tileOf(mine.y)] });
    else if (state && !mine) watchNext(1);
  }

  function watchNext(step) {
    const alive = [...state.players.values()].filter((p) => p.alive).map((p) => p.slot);
    if (alive.length) watching = alive[(alive.indexOf(watching) + step + alive.length) % alive.length];
  }

  const listen = (target, type, handler) => target.addEventListener(type, handler, { signal: off.signal });
  listen(window, 'keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    sound.unlock();
    const dir = KEYS[event.code];
    const bomb = event.code === 'Space' || event.code === 'Enter';
    if (!dir && !bomb && event.code !== 'KeyM') return;
    if (bomb && event.target.closest?.('button')) return;
    event.preventDefault();
    if (event.repeat) return;
    if (dir) hold(dir, true);
    else if (bomb) dropBomb();
    else { sound.toggle(); showMute(); }
  });
  listen(window, 'keyup', (event) => { if (KEYS[event.code]) hold(KEYS[event.code], false); });
  listen(window, 'blur', () => { held = []; sendMove(); });
  listen(window, 'pointerdown', (event) => {
    sound.unlock();
    if (event.pointerType === 'touch') box.classList.add('touching');
  });
  listen($('.mute'), 'click', () => { sound.toggle(); showMute(); $('.mute').blur(); });
  listen($('.scene'), 'click', () => { if (state && !mine) watchNext(1); });
  listen(box, 'contextmenu', (event) => event.preventDefault());
  listen($('.drop'), 'pointerdown', (event) => { event.preventDefault(); dropBomb(); });

  // The pad follows the thumb, so that one can change direction without lifting it.
  // Between two directions both count, the stronger one first.
  const pad = $('.pad');
  function steer(event) {
    const area = pad.getBoundingClientRect();
    const dx = event.clientX - area.left - area.width / 2;
    const dy = event.clientY - area.top - area.height / 2;
    const wanted = [[Math.abs(dx), dx > 0 ? 'right' : 'left'], [Math.abs(dy), dy > 0 ? 'down' : 'up']]
      .sort((a, b) => b[0] - a[0]);
    held = wanted.filter(([size], i) => size > 14 && (i === 0 || size > wanted[0][0] * 0.55)).map(([, dir]) => dir);
    markPad();
    sendMove();
  }
  const markPad = () => pad.querySelectorAll('i').forEach((arm) => arm.classList.toggle('on', held.includes(arm.classList[0])));
  listen(pad, 'pointerdown', (event) => {
    event.preventDefault();
    pad.setPointerCapture(event.pointerId);
    steer(event);
    if (state && !mine) watchNext(1);
  });
  listen(pad, 'pointermove', (event) => { if (pad.hasPointerCapture(event.pointerId)) steer(event); });
  for (const type of ['pointerup', 'pointercancel']) listen(pad, type, () => { held = []; markPad(); sendMove(); });

  // --- drawing -------------------------------------------------------------------------------

  function resize() {
    const density = window.devicePixelRatio || 1;
    const [w, h] = [box.clientWidth, box.clientHeight];
    if (!w || !h) return;
    // Whole-number zoom keeps the pixels square. Show about 13 × 11 tiles or more.
    const scale = Math.max(1, Math.floor(Math.min((w * density) / (13 * TILE), (h * density) / (11 * TILE), 4 * density)));
    size = { w: Math.ceil((w * density) / scale), h: Math.ceil((h * density) / scale), scale, density };
    const canvas = scene.canvas;
    canvas.width = size.w;
    canvas.height = size.h;
    canvas.style.width = `${(size.w * scale) / density}px`;
    canvas.style.height = `${(size.h * scale) / density}px`;
    names.canvas.width = Math.round(w * density);
    names.canvas.height = Math.round(h * density);
    if (state) {
      const zoom = w < 700 ? 2 : 4;
      Object.assign(map.canvas, { width: state.w, height: state.h });
      Object.assign(map.canvas.style, { width: `${state.w * zoom}px`, height: `${state.h * zoom}px` });
    }
  }

  function moveMine(now) {
    if (!mine) return;
    if (now - mine.due > 500) mine.due = now; // the tab was in the background
    while (mine.due <= now) {
      mine.due += TICK_MS;
      [mine.px, mine.py] = [mine.x, mine.y];
      const bombs = [...state.bombs.values()];
      const blocked = (x, y) => isSolid(tileAt(x, y)) || (!overlaps(mine, x, y) && bombs.some((b) => b.x === x && b.y === y));
      const moved = state.phase === 'playing' ? moveAny(mine, held.slice(0, 2), speedOf(state.players.get(mySlot()).speed), blocked) : null;
      mine.moving = moved !== null;
      mine.idle = moved ? 0 : mine.idle + 1;
      if (held.length && state.phase === 'playing') mine.dir = moved ?? held[0];
      mine.trail.push([mine.x, mine.y]);
      if (mine.trail.length > 14) mine.trail.shift();
    }
  }

  /** Where to draw a player, in tiles. */
  function placeOf(p, now) {
    if (p.slot === mySlot() && mine) {
      const part = 1 - Math.min(1, Math.max(0, (mine.due - now) / TICK_MS));
      return [(mine.px + (mine.x - mine.px) * part + mine.errX) / UNIT, (mine.py + (mine.y - mine.py) * part + mine.errY) / UNIT];
    }
    let before = history[0];
    let after = history[0];
    for (const entry of history) {
      after = entry;
      if (entry.n >= shownTick) break;
      before = entry;
    }
    const part = after.n === before.n ? 1 : Math.min(1, Math.max(0, (shownTick - before.n) / (after.n - before.n)));
    const [ax, ay] = before.at.get(p.slot);
    const [bx, by] = after.at.get(p.slot);
    return [(ax + (bx - ax) * part) / UNIT, (ay + (by - ay) * part) / UNIT];
  }

  function drawFlame(flame, now, left, top) {
    const life = (flame.until - now) / (FLAME * TICK_MS);
    const width = Math.round(Math.min(1, life * 2.2) * 7);
    const x = flame.x * TILE - left;
    const y = flame.y * TILE - top;
    const flicker = Math.floor(now / 50 + flame.x + flame.y) % 2;
    [[flame.color, 0], ['#ff7a1a', 2], ['#ffd23f', 4], ['#fff6e0', 5]].forEach(([color, inset]) => {
      const half = width - inset - (inset ? flicker : 0);
      if (half <= 0) return;
      const [up, right, down, leftEnd] = flame.ends.map((end) => (end ? 2 + inset : 0));
      scene.fillStyle = color;
      if (flame.across) scene.fillRect(x + leftEnd, y + 8 - half, TILE - leftEnd - right, half * 2);
      if (flame.down) scene.fillRect(x + 8 - half, y + up, half * 2, TILE - up - down);
    });
  }

  function draw(now) {
    frame = requestAnimationFrame(draw);
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    if (!state) return;

    shownTick += (dt * 1000) / TICK_MS;
    const target = ticks - DELAY;
    shownTick += Math.abs(target - shownTick) > 6 ? target - shownTick : (target - shownTick) * Math.min(1, dt * 4);
    moveMine(now);
    if (mine) {
      const fade = Math.exp(-dt * 14);
      mine.errX *= fade;
      mine.errY *= fade;
    }
    const places = new Map([...state.players.values()].map((p) => [p.slot, placeOf(p, now)]));

    // Follow our own player, then whoever we watch.
    const self = state.players.get(mySlot());
    if (!mine && !state.players.get(watching)?.alive) {
      const last = watching ?? self?.slot;
      const from = places.get(last) ?? [state.w / 2, state.h / 2];
      const gap = (p) => Math.hypot(places.get(p.slot)[0] - from[0], places.get(p.slot)[1] - from[1]);
      const next = [...state.players.values()].filter((p) => p.alive).sort((a, b) => gap(a) - gap(b))[0];
      // Stay at the explosion for a moment.
      if (next && (!self || state.time - (self.outAt ??= state.time) > 30)) watching = next.slot;
    }
    const [fx, fy] = places.get(mine ? self.slot : watching ?? self?.slot) ?? [state.w / 2, state.h / 2];
    const goal = { x: (fx + 0.5) * TILE, y: (fy + 0.5) * TILE };
    if (!camera) camera = goal;
    const pull = mine ? 1 : 1 - Math.exp(-dt * 6);
    camera = { x: camera.x + (goal.x - camera.x) * pull, y: camera.y + (goal.y - camera.y) * pull };
    const clampView = (centre, view, total) => (total <= view ? (total - view) / 2 : Math.min(Math.max(centre - view / 2, 0), total - view));
    const topBar = Math.min(size.h * 0.2, (60 * size.density) / size.scale); // the map may be pushed below the display
    let left = clampView(camera.x, size.w, state.w * TILE);
    let top = clampView(camera.y - topBar, size.h - topBar, state.h * TILE) - topBar;
    shake = Math.max(0, shake - dt * 14);
    left = Math.round(left + (Math.random() - 0.5) * shake);
    top = Math.round(top + (Math.random() - 0.5) * shake);

    scene.fillStyle = '#17131f';
    scene.fillRect(0, 0, size.w, size.h);
    const blink = Math.floor(now / 180) % 2 === 0;
    for (let y = Math.max(0, Math.floor(top / TILE)); y < state.h && y * TILE < top + size.h; y++) {
      for (let x = Math.max(0, Math.floor(left / TILE)); x < state.w && x * TILE < left + size.w; x++) {
        const tile = tileAt(x, y);
        const [sx, sy] = [x * TILE - left, y * TILE - top];
        if (!isSolid(tile)) {
          scene.drawImage(tiles.floor[(x + y) % 2], sx, sy);
          if (isSolid(tileAt(x, y - 1))) { scene.fillStyle = 'rgb(23 19 31 / .35)'; scene.fillRect(sx, sy, TILE, 3); }
          if (tile in POWERUPS) scene.drawImage(tiles[tile], sx, sy - (Math.floor(now / 300 + x) % 2));
        } else {
          scene.drawImage(tiles[tile], sx, sy);
        }
        if (state.warn && blink && ringOf(x, y, state.w, state.h) === state.warn) {
          scene.fillStyle = 'rgb(216 50 43 / .6)';
          scene.fillRect(sx, sy, TILE, TILE);
        }
      }
    }

    for (const bomb of state.bombs.values()) {
      const step = dt * 1000 / (2 * TICK_MS); // kicked bombs roll one tile in two ticks
      bomb.sx += Math.max(-step, Math.min(step, bomb.x - bomb.sx));
      bomb.sy += Math.max(-step, Math.min(step, bomb.y - bomb.sy));
      const rest = bomb.end - now;
      const glowing = Math.floor(rest / (rest < 700 ? 70 : 220)) % (rest < 700 ? 2 : 4) === 0;
      const [bx, by] = [Math.round(bomb.sx * TILE - left), Math.round(bomb.sy * TILE - top)];
      scene.drawImage(look(bomb.owner).keg[glowing ? 1 : 0], bx, by - 1);
      scene.fillStyle = blink ? '#ffd23f' : '#ff7a1a';
      scene.fillRect(bx + 10 + (blink ? 1 : 0), by - 2, 2, 2);
    }

    flames = flames.filter((f) => f.until > now);
    for (const flame of flames) drawFlame(flame, now, left, top);

    names.clearRect(0, 0, names.canvas.width, names.canvas.height);
    names.font = `bold ${Math.round(12 * size.density)}px ui-monospace, Menlo, Consolas, monospace`;
    names.textAlign = 'center';
    names.lineJoin = 'round';
    names.lineWidth = 4 * size.density;
    names.strokeStyle = '#17131f';
    const standing = [...state.players.values()].filter((p) => p.alive).sort((a, b) => places.get(a.slot)[1] - places.get(b.slot)[1]);
    for (const p of standing) {
      const own = p.slot === mySlot() && mine;
      const [x, y] = places.get(p.slot);
      const [sx, sy] = [Math.round(x * TILE - left), Math.round(y * TILE - top)];
      if (sx < -TILE || sy < -TILE || sx > size.w || sy > size.h + TILE) continue;
      const { dir, moving } = own ? mine : p;
      const step = moving ? 1 + (Math.floor(now / 110) % 2) : 0;
      scene.fillStyle = 'rgb(23 19 31 / .4)';
      scene.fillRect(sx + 3, sy + 12, 10, 3);
      if (!p.grace || blink) scene.drawImage(look(p.slot).player[dir][step], sx, sy - 3 - (step === 2 ? 1 : 0));
      if (p.shield) {
        scene.strokeStyle = blink ? '#fff6e0' : '#a9a3c9';
        scene.lineWidth = 1;
        scene.strokeRect(sx + 0.5, sy - 3.5, 15, 18);
      }
      if (own && state.phase === 'countdown' && blink) {
        scene.fillStyle = '#ffd23f';
        [[5, 1], [3, 2], [1, 3]].forEach(([width, row]) => scene.fillRect(sx + 8 - Math.ceil(width / 2), sy - 15 + row, width, 1));
      }
      const name = nameOf(p.slot);
      names.fillStyle = own ? '#ffd23f' : '#fff6e0';
      names.strokeText(name, (sx + 8) * size.scale, (sy - 5) * size.scale);
      names.fillText(name, (sx + 8) * size.scale, (sy - 5) * size.scale);
    }

    bits = bits.filter((b) => (b.life -= dt) > 0);
    for (const b of bits) {
      b.vy += 160 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      scene.fillStyle = b.color;
      scene.fillRect(Math.round(b.x - left), Math.round(b.y - top), b.size, b.size);
    }
    drawMap(places, blink);
  }

  const MAP_COLORS = { '#': '#6c6692', '%': '#98531f', X: '#5a3038', '.': '#2b7671' };
  function drawMap(places, blink) {
    for (let y = 0; y < state.h; y++) {
      for (let x = 0; x < state.w; x++) {
        const warned = state.warn && blink && ringOf(x, y, state.w, state.h) === state.warn;
        map.fillStyle = warned ? '#d8322b' : MAP_COLORS[tileAt(x, y)] ?? '#ffd23f';
        map.fillRect(x, y, 1, 1);
      }
    }
    for (const p of state.players.values()) {
      if (!p.alive || (p.slot === mySlot() && !blink)) continue;
      const [x, y] = places.get(p.slot);
      map.fillStyle = p.slot === mySlot() ? '#ffffff' : colorOfSlot(p.slot);
      map.fillRect(Math.round(x), Math.round(y), 1, 1);
    }
  }

  const observer = new ResizeObserver(resize);
  observer.observe(box);
  if (matchMedia('(pointer: coarse)').matches) box.classList.add('touching');
  showMute();
  frame = requestAnimationFrame(draw);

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
  about: 'Drop powder kegs, blow up crates for power-ups and be the last one standing. Move with the arrow keys or WASD, drop a keg with Space. On a phone, use the buttons on the screen.',
  scoring: '1 point for everyone you outlast, 2 for each knockout, 3 for winning a round.',
  options: [{ key: 'rounds', label: 'Rounds', values: [1, 3, 5] }],
  createView,
};
