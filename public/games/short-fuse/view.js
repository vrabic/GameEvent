import {
  COLLAPSE_START, COUNTDOWN, DIR_NAMES, FLAG, FLAME, FUSE, POWERUPS, TICK_RATE, UNIT,
  isSolid, moveAny, overlaps, ringOf, speedOf, tileOf,
} from './rules.js';
import { DARK, SPRITE_HEIGHT, drawIcon, drawLook, drawTiles } from './sprites.js';
import { createSound } from './sound.js';
import { colorOf } from '../../palette.js';

const BAR = 66; // room for the display at the top, in CSS pixels
const TICK_MS = 1000 / TICK_RATE;
const DELAY = 2; // others are shown this many ticks late, so that they move smoothly
const KEYS = {
  ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down', ArrowLeft: 'left',
  KeyW: 'up', KeyD: 'right', KeyS: 'down', KeyA: 'left',
};

const HTML = `
<style>
.sf { position: absolute; inset: 0; overflow: hidden; background: #0f1317; color: #fff; user-select: none; -webkit-user-select: none;
  touch-action: none; font: 600 16px/1.3 "Albert Sans", Archivo, Arial, sans-serif; font-variant-numeric: tabular-nums; }
.sf .scene { position: absolute; inset: 0; width: 100%; height: 100%; }
.sf .glass { background: linear-gradient(135deg, rgb(51 57 66 / .93), rgb(21 26 30 / .88)); border: 1px solid rgb(255 255 255 / .24);
  border-radius: 14px; box-shadow: inset 0 1px 0 rgb(255 255 255 / .2), 0 4px 0 #0b3a4b, 0 10px 24px rgb(0 0 0 / .35); }
.sf .top { position: absolute; top: 10px; left: max(10px, env(safe-area-inset-left)); right: max(10px, env(safe-area-inset-right)); display: flex; gap: 10px; pointer-events: none; }
.sf .top > * { padding: 4px 14px; min-height: 44px; display: flex; align-items: center; gap: 14px; white-space: nowrap; }
.sf .left-count { color: #f8d2b0; }
.sf .stat { display: flex; align-items: center; gap: 4px; }
.sf .stat canvas { width: 24px; height: 24px; }
.sf .stat.off { opacity: .3; }
.sf .mute { margin-left: auto; color: #fff; font: inherit; pointer-events: auto; }
.sf .feed { position: absolute; left: 14px; top: 70px; display: grid; gap: 3px; pointer-events: none; font-size: 15px; text-shadow: 0 0 4px #0f1317, 0 1px 3px #0f1317; }
.sf .feed b { font-weight: 600; }
.sf .map { position: absolute; right: 14px; bottom: 72px; pointer-events: none; image-rendering: pixelated; border-radius: 6px; padding: 0; }
.sf .big { position: absolute; left: 0; right: 0; top: 22%; padding: 0 16px; text-align: center; font-size: clamp(44px, 9vw, 96px); line-height: 1; pointer-events: none;
  text-shadow: 0 1px 0 #f8d2b0, 0 2px 0 #f18243, 0 3px 0 #d9753c, 0 4px 0 #a9552a, 0 10px 30px rgb(0 0 0 / .7), 0 0 40px rgb(241 130 67 / .6); }
.sf .big small { display: block; margin-top: 14px; font-size: clamp(16px, 2.2vw, 22px); line-height: 1.3; text-shadow: 0 0 6px #0f1317, 0 0 6px #0f1317, 0 0 12px #0f1317; }
.sf .result { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(520px, calc(100% - 28px)); max-height: calc(100% - 28px);
  overflow: auto; padding: 20px 24px; border-radius: 22px; touch-action: pan-y; }
.sf .result h2 { width: fit-content; margin: 0 0 14px; padding: 0 14px 8px 0; border-bottom: 2px solid #f18243; font-size: 26px; font-weight: 600; line-height: 1.15; overflow-wrap: anywhere; }
.sf table { width: 100%; border-collapse: collapse; }
.sf th, .sf td { padding: 3px 6px; text-align: right; font-weight: 600; }
.sf th { color: #c5cacb; font-weight: 400; }
.sf th:nth-child(2), .sf td:nth-child(2) { text-align: left; width: 60%; overflow-wrap: anywhere; }
.sf tr.me td { background: rgb(241 130 67 / .28); }
.sf .touch { display: none; }
.sf.touching .touch { display: block; }
.sf .pad { position: absolute; left: max(14px, env(safe-area-inset-left)); bottom: max(18px, env(safe-area-inset-bottom)); width: 162px; height: 162px; opacity: .85; }
.sf .pad i { position: absolute; width: 54px; height: 54px; display: grid; place-items: center; }
.sf .pad i::after { content: ""; border: 9px solid transparent; border-bottom: 13px solid #fff; border-top: 0; }
.sf .pad .right::after { rotate: 90deg; } .sf .pad .down::after { rotate: 180deg; } .sf .pad .left::after { rotate: 270deg; }
.sf .pad i.on { background: #f18243; }
.sf .pad .up { left: 54px; top: 0; } .sf .pad .left { left: 0; top: 54px; } .sf .pad .right { right: 0; top: 54px; } .sf .pad .down { left: 54px; bottom: 0; }
.sf .drop { position: absolute; right: max(20px, env(safe-area-inset-right)); bottom: calc(72px + env(safe-area-inset-bottom)); width: 108px; height: 108px; padding: 0;
  border: 1px solid #f8d2b0; border-radius: 50%; background: linear-gradient(135deg, #f49b67, #f18243 50%, #d9753c); color: #151a1e; font: inherit; font-size: 19px;
  box-shadow: 0 6px 0 #a9552a, 0 0 30px rgb(241 130 67 / .45); opacity: .92; touch-action: none; }
.sf .drop:active { translate: 0 4px; box-shadow: 0 2px 0 #a9552a; }
.sf.touching .map { bottom: auto; top: 68px; }
.sf.whole .map, .sf.whole .touch, .sf.whole .stats, .sf.whole .mute { display: none; }
@media (max-width: 600px) { .sf .top { gap: 6px; font-size: 14px; } .sf .top > * { padding: 2px 9px; gap: 8px; } .sf .round { display: none; } .sf .stat { gap: 1px; } .sf .stat canvas { width: 17px; height: 17px; } }
</style>
<canvas class="scene"></canvas>
<div class="top">
  <div class="glass"><span class="round"></span><span class="left-count"></span></div>
  <div class="glass stats"></div>
  <button class="glass mute" type="button"></button>
</div>
<div class="feed"></div>
<canvas class="map glass"></canvas>
<div class="big" role="status"></div>
<div class="touch"><div class="pad"><i class="up glass"></i><i class="left glass"></i><i class="right glass"></i><i class="down glass"></i></div>
<button class="drop" type="button">Bomb</button></div>
<div class="result glass" hidden><h2></h2><table><thead><tr><th>#</th><th>Player</th><th>KOs</th><th>Points</th><th>Total</th></tr></thead><tbody></tbody></table></div>`;

const STATS = [['b', 'Bombs'], ['f', 'Blast'], ['s', 'Speed'], ['k', 'Kick'], ['h', 'Shield']];
const playerOf = ([slot, x, y, dir, flags, bombs, range, speed, kills]) => ({
  slot, x, y, dir: DIR_NAMES[dir], bombs, range, speed, kills,
  alive: Boolean(flags & FLAG.alive), kick: Boolean(flags & FLAG.kick), shield: Boolean(flags & FLAG.shield),
  grace: Boolean(flags & FLAG.grace), moving: Boolean(flags & FLAG.moving),
});

/** Without `me` this is the big screen: the whole arena, nothing to control. */
function createView({ root, me, room, send }) {
  const watchOnly = me === null;
  const box = document.createElement('div');
  box.className = watchOnly ? 'sf whole' : 'sf';
  box.innerHTML = HTML;
  root.append(box);
  const $ = (selector) => box.querySelector(selector);
  const scene = $('.scene').getContext('2d');
  const map = $('.map').getContext('2d');
  const sound = createSound();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let tiles = null; // sprites for the current zoom
  let looks = new Map(); // colour → sprites in that colour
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
  let outSince = null; // when we went out, in ticks
  let held = [];
  let lastBeep = null;
  let frame = 0;
  let lastFrame = performance.now();
  let size = { w: 0, h: 0, tile: 0, density: 1 };

  const personOf = (slot) => people.get(state.ids[slot]);
  const nameOf = (slot) => personOf(slot)?.name ?? 'Someone';
  const colorOfSlot = (slot) => {
    state.colors[slot] = personOf(slot) ? colorOf(personOf(slot).color) : state.colors[slot] ?? '#c5cacb';
    return state.colors[slot];
  };
  const look = (slot) => {
    const color = colorOfSlot(slot);
    if (!looks.has(color)) looks.set(color, drawLook(size.tile, color));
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
    camera = watching = lastBeep = outSince = null;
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
      if (state.grid[i] === '%' && tile !== 'X') scatter(i % state.w, Math.floor(i / state.w), ['#d9753c', '#a9552a', '#f49b67'], 7);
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

  /**
   * Compares our own movement with the server's. It is fine if the server is where we were a moment ago, or
   * slightly past it: a turn arrives late there, and then it takes over our position.
   */
  function correct() {
    const self = state.players.get(mySlot());
    if (!mine || !self) return;
    if (!self.alive) { mine = null; return; }
    const known = mine.trail.some(([x, y]) => Math.abs(x - self.x) + Math.abs(y - self.y) < 900);
    const settled = mine.idle > 8 && !self.moving && (mine.x !== self.x || mine.y !== self.y);
    if (known && !settled) return;
    mine.errX += mine.x - self.x;
    mine.errY += mine.y - self.y;
    Object.assign(mine, { x: self.x, y: self.y, px: self.x, py: self.y, trail: [[self.x, self.y]] });
  }

  function blast([owner, x, y, ...indexes]) {
    const reached = new Set(indexes);
    const until = performance.now() + FLAME * TICK_MS;
    for (const i of indexes) {
      const [fx, fy] = [i % state.w, Math.floor(i / state.w)];
      flames.push({
        x: fx, y: fy, owner, until,
        across: fy === y, down: fx === x,
        ends: [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => !reached.has((fy + dy) * state.w + fx + dx)),
      });
    }
    const gap = camera ? Math.hypot(x - camera.x, y - camera.y) : 99;
    sound.boom(Math.max(0.015, 0.16 - gap * 0.012));
    if (gap < 7 && !calm) shake = Math.max(shake, 0.2 - gap * 0.02);
  }

  function scatter(x, y, colors, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.5 + Math.random() * 5;
      bits.push({
        x: x + 0.5, y: y + 0.3, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 2,
        life: 0.4 + Math.random() * 0.4, color: colors[i % colors.length], size: 0.06 + (i % 3) * 0.04,
      });
    }
  }

  function happen(event) {
    const p = state.players.get(event.slot);
    const own = event.slot === mySlot();
    if (event.e === 'pick' && own) { sound.pick(); say([POWERUPS[event.kind], null]); }
    if (event.e === 'shield') { scatter(tileOf(p.x), tileOf(p.y), ['#ffffff', '#8fdcf5'], 14); if (own) sound.shield(); }
    if (event.e === 'collapse') { sound.boom(0.12); if (!calm) shake = 0.15; }
    if (event.e !== 'out') return;
    scatter(tileOf(p.x), tileOf(p.y), [colorOfSlot(event.slot), '#f8d2b0', '#ffffff'], 36);
    if (own) { sound.out(); outSince = state.time; watching = event.by !== null && event.by !== event.slot ? event.by : null; }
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
    const title = winners.length === 1 ? `${people.get(winners[0].id)?.name ?? 'Someone'} wins the round` : 'Nobody is left. It is a draw';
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
    cell.append(drawIcon(kind, 48), number);
    $('.stats').append(cell);
    return { cell, number };
  });

  function updateHud() {
    const self = state.players.get(mySlot());
    const alive = [...state.players.values()].filter((p) => p.alive).length;
    $('.round').textContent = `Round ${state.round}/${state.rounds}`;
    $('.left-count').textContent = `${alive} left`;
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
      hint = self || watchOnly ? 'Blow up crates, grab power-ups, be the last one standing' : 'You are in from the next round';
      if (seconds !== lastBeep) { lastBeep = seconds; sound.beep(false); }
    } else if (state.phase === 'playing') {
      if (state.time < TICK_RATE) text = 'Go';
      else if (state.time > COLLAPSE_START - 60 && state.time < COLLAPSE_START + 20) [text, hint] = ['Cave-in', 'Get to the middle'];
      else if (!self && !watchOnly) hint = 'You are in from the next round';
      else if (self && !self.alive && outSince !== null && state.time - outSince < 60) [text, hint] = ['Boom', 'You are out. Use the arrows or tap to watch others'];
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
    if (watchOnly) return;
    const move = held.slice(0, 2);
    if (move.join() === sentMove) return;
    sentMove = move.join();
    send(mine ? { move, at: [mine.x, mine.y] } : { move });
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
    if (watchOnly) return;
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
    const density = Math.min(2, window.devicePixelRatio || 1);
    const [w, h] = [box.clientWidth, box.clientHeight];
    if (!w || !h) return;
    // Show at least about 11 × 9 tiles, so that everybody sees a bomb's whole reach.
    const tile = watchOnly && state
      ? Math.floor(Math.min(w / state.w, (h - BAR) / state.h) * density)
      : Math.round(Math.max(24, Math.min(w / 11, h / 9, 68)) * density);
    if (tile !== size.tile) {
      tiles = drawTiles(tile);
      looks = new Map();
    }
    size = { w: Math.round(w * density), h: Math.round(h * density), tile, density };
    Object.assign(scene.canvas, { width: size.w, height: size.h });
    if (state) {
      const zoom = w < 700 || h < 500 ? 2 : 4;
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
    const { tile } = size;
    const life = (flame.until - now) / (FLAME * TICK_MS);
    const width = Math.min(1, life * 2) * (0.9 + 0.1 * Math.sin(now / 25 + flame.x * 2 + flame.y));
    const [x, y] = [(flame.x - left) * tile, (flame.y - top) * tile];
    const { color, glow } = look(flame.owner);
    scene.drawImage(glow, x - tile * 0.5, y - tile * (0.5 + 2 * (SPRITE_HEIGHT - 1)), tile * 2, tile * 2 * SPRITE_HEIGHT);
    for (const [paint, share] of [[color, 0.4], ['#f8d2b0', 0.26], ['#ffffff', 0.14]]) {
      const half = share * width;
      const [up, right, down, leftEnd] = flame.ends.map((end) => (end ? 0.12 + (0.4 - share) : 0));
      const corner = (first, second) => (first || second ? half * tile : 0);
      scene.fillStyle = paint;
      scene.beginPath();
      if (flame.across) {
        const [l, r] = [corner(leftEnd), corner(right)];
        scene.roundRect(x + leftEnd * tile, y + (0.5 - half) * tile, (1 - leftEnd - right) * tile, half * 2 * tile, [l, r, r, l]);
      }
      if (flame.down) {
        const [t, b] = [corner(up), corner(down)];
        scene.roundRect(x + (0.5 - half) * tile, y + up * tile, half * 2 * tile, (1 - up - down) * tile, [t, t, b, b]);
      }
      scene.fill();
    }
  }

  /** The ring under a bomb goes out with its fuse, like the clock in the quiz. */
  function drawFuse(bomb, now, x, y) {
    const { tile } = size;
    const rest = Math.max(0, (bomb.end - now) / (FUSE * TICK_MS));
    const segments = 12;
    scene.lineWidth = tile * 0.07;
    for (let i = 0; i < segments; i++) {
      const lit = i < rest * segments;
      scene.strokeStyle = !lit ? 'rgb(90 190 225 / .18)' : rest < 0.3 ? '#ff6a4d' : '#8fdcf5';
      scene.beginPath();
      const from = (i / segments) * Math.PI * 2 - Math.PI / 2;
      scene.ellipse(x + tile / 2, y + tile * 0.66, tile * 0.46, tile * 0.27, 0, from + 0.07, from + Math.PI * 2 / segments - 0.07);
      scene.stroke();
    }
  }

  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (!size.tile) return;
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
    if (!mine && !watchOnly && !state.players.get(watching)?.alive) {
      const last = watching ?? self?.slot;
      const from = places.get(last) ?? [state.w / 2, state.h / 2];
      const gap = (p) => Math.hypot(places.get(p.slot)[0] - from[0], places.get(p.slot)[1] - from[1]);
      const next = [...state.players.values()].filter((p) => p.alive).sort((a, b) => gap(a) - gap(b))[0];
      // Stay at the explosion for a moment.
      if (next && (outSince === null || state.time - outSince > 30 || state.phase !== 'playing')) watching = next.slot;
    }
    const [fx, fy] = places.get(mine ? self.slot : watching ?? self?.slot) ?? [state.w / 2, state.h / 2];
    const goal = { x: fx + 0.5, y: fy + 0.5 };
    if (!camera) camera = goal;
    const pull = mine ? 1 : 1 - Math.exp(-dt * 6);
    camera = { x: camera.x + (goal.x - camera.x) * pull, y: camera.y + (goal.y - camera.y) * pull };
    const { tile } = size;
    const [viewW, viewH] = [size.w / tile, size.h / tile];
    const clampView = (centre, view, total) => (total <= view ? (total - view) / 2 : Math.min(Math.max(centre - view / 2, 0), total - view));
    const bar = (BAR * size.density) / tile;
    shake = Math.max(0, shake - dt * 0.5);
    const snap = (value) => Math.round(value * tile) / tile; // whole pixels, or gaps show between the tiles
    const left = snap(clampView(camera.x, viewW, state.w) + (Math.random() - 0.5) * shake);
    const top = snap(clampView(camera.y - bar / 2, viewH - bar, state.h) - bar + (Math.random() - 0.5) * shake);
    const put = (image, x, y) => scene.drawImage(image, Math.round((x - left) * tile), Math.round((y - top - (SPRITE_HEIGHT - 1)) * tile));

    drawGround();
    const blink = Math.floor(now / 180) % 2 === 0;
    const rows = [Math.max(0, Math.floor(top)), Math.min(state.h - 1, Math.ceil(top + viewH))];
    const columns = [Math.max(0, Math.floor(left)), Math.min(state.w - 1, Math.ceil(left + viewW))];
    const eachColumn = (y, visit) => { for (let x = columns[0]; x <= columns[1]; x++) visit(x, y, tileAt(x, y)); };
    const warned = (x, y) => state.warn && blink && ringOf(x, y, state.w, state.h) === state.warn;

    for (let y = rows[0]; y <= rows[1]; y++) {
      eachColumn(y, (x, _, kind) => {
        if (isSolid(kind)) return;
        put(tiles.floor[(x + y) % 2], x, y);
        if (warned(x, y)) redden(x - left, y - top);
      });
    }
    flames = flames.filter((f) => f.until > now);

    // Bombs and players by row, so that walls in front cover their feet.
    const things = new Map();
    const place = (y, paint) => {
      const row = Math.ceil(y - 0.01);
      if (!things.has(row)) things.set(row, []);
      things.get(row).push([y, paint]);
    };
    for (const bomb of state.bombs.values()) {
      const step = (dt * 1000) / (2 * TICK_MS); // kicked bombs roll one tile in two ticks
      bomb.sx += Math.max(-step, Math.min(step, bomb.x - bomb.sx));
      bomb.sy += Math.max(-step, Math.min(step, bomb.y - bomb.sy));
      place(bomb.sy - 0.02, () => {
        const rest = bomb.end - now;
        drawFuse(bomb, now, (bomb.sx - left) * tile, (bomb.sy - top) * tile);
        put(look(bomb.owner).bomb[rest < 700 && Math.floor(rest / 90) % 2 === 0 ? 1 : 0], bomb.sx, bomb.sy + Math.sin(now / 120) * 0.02);
      });
    }
    const standing = [...state.players.values()].filter((p) => p.alive);
    for (const p of standing) {
      const [x, y] = places.get(p.slot);
      const { dir, moving } = p.slot === mySlot() && mine ? mine : p;
      place(y, () => {
        if (p.grace && blink) return;
        put(look(p.slot).player[dir][moving ? 1 + (Math.floor(now / 110) % 2) : 0], x, y);
        if (p.shield) drawShield(x - left, y - top, now);
      });
    }

    for (let y = rows[0]; y <= rows[1] + 1; y++) {
      if (y <= rows[1]) {
        eachColumn(y, (x, _, kind) => {
          if (isSolid(kind)) {
            put(tiles[kind], x, y);
            if (warned(x, y)) redden(x - left, y - top - 0.3);
          } else if (kind in POWERUPS) put(tiles[kind], x, y + Math.sin(now / 300 + x) * 0.04);
        });
      }
      for (const flame of flames) if (flame.y === y) drawFlame(flame, now, left, top);
      for (const [, paint] of (things.get(y) ?? []).sort((a, b) => a[0] - b[0])) paint();
    }

    bits = bits.filter((b) => (b.life -= dt) > 0);
    for (const b of bits) {
      b.vy += 11 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      scene.fillStyle = b.color;
      scene.fillRect((b.x - left) * tile, (b.y - top) * tile, b.size * tile, b.size * tile);
    }
    for (const p of standing) drawName(p, places.get(p.slot), left, top, now);
    drawMap(places, blink);
  }

  function drawGround() {
    const { w, h } = size;
    scene.fillStyle = DARK;
    scene.fillRect(0, 0, w, h);
    for (const [x, y, color] of [[w, 0, 'rgb(241 130 67 / .24)'], [0, h, 'rgb(0 122 165 / .42)']]) {
      const light = scene.createRadialGradient(x, y, 0, x, y, Math.max(w, h) * 0.6);
      light.addColorStop(0, color);
      light.addColorStop(1, 'rgb(15 19 23 / 0)');
      scene.fillStyle = light;
      scene.fillRect(0, 0, w, h);
    }
  }

  function redden(x, y) {
    scene.fillStyle = 'rgb(255 106 77 / .45)';
    scene.fillRect(x * size.tile, y * size.tile, size.tile, size.tile);
  }

  function drawShield(x, y, now) {
    const { tile } = size;
    scene.beginPath();
    scene.ellipse((x + 0.5) * tile, (y + 0.28) * tile, tile * 0.48, tile * 0.62, 0, 0, 7);
    scene.fillStyle = 'rgb(143 220 245 / .16)';
    scene.fill();
    scene.lineWidth = tile * 0.04;
    scene.strokeStyle = `rgb(143 220 245 / ${0.65 + 0.3 * Math.sin(now / 200)})`;
    scene.stroke();
  }

  function drawName(p, [px, py], left, top, now) {
    const { tile, density } = size;
    const own = p.slot === mySlot();
    const [x, y] = [(px - left + 0.5) * tile, (py - top - 0.52) * tile];
    scene.font = `600 ${13 * density}px "Albert Sans", Archivo, Arial, sans-serif`;
    scene.textAlign = 'center';
    scene.lineJoin = 'round';
    scene.lineWidth = 4 * density;
    scene.strokeStyle = 'rgb(15 19 23 / .85)';
    scene.fillStyle = own ? '#f49b67' : '#ffffff';
    scene.strokeText(nameOf(p.slot), x, y);
    scene.fillText(nameOf(p.slot), x, y);
    if (!own || state.phase !== 'countdown') return;
    const tip = y - 16 * density + Math.sin(now / 150) * 3 * density; // "this is you"
    scene.fillStyle = '#f18243';
    scene.beginPath();
    scene.moveTo(x, tip);
    scene.lineTo(x - 9 * density, tip - 13 * density);
    scene.lineTo(x + 9 * density, tip - 13 * density);
    scene.fill();
  }

  const MAP_COLORS = { '#': '#2f6b83', '%': '#a9552a', X: '#4a3338', '.': '#17242c' };
  function drawMap(places, blink) {
    for (let y = 0; y < state.h; y++) {
      for (let x = 0; x < state.w; x++) {
        const warned = state.warn && blink && ringOf(x, y, state.w, state.h) === state.warn;
        map.fillStyle = warned ? '#ff6a4d' : MAP_COLORS[tileAt(x, y)] ?? '#8fdcf5';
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
  about: 'Blow up crates, collect power-ups and be the last one standing. Move with the arrow keys or WASD, drop a bomb with the space bar. On a phone, use the buttons on the screen.',
  scoring: '1 point for everyone you outlast, 2 for each knockout, 3 for winning a round.',
  options: [{ key: 'rounds', label: 'Rounds', values: [1, 3, 5] }],
  createView,
};
