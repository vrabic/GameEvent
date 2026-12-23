import { colorOf } from '../../palette.js';
import { createSound } from './sound.js';

const DELAY_MS = 100; // the picture runs this far behind, so movement stays smooth
const SEND_EVERY_MS = 60;
const SPORE_RADIUS = 62;
const HIDING_RADIUS = 85; // cells smaller than this pass underneath spores
const RESPAWN_S = 3;
const BOARD_SPACE = 328; // kept free for the ranking on a big screen
const MIN_SPLIT_MASS = 30;
const KEYS = {
  ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
};
const CRUMBS = ['#ffb27a', '#8fdcf5', '#f8d2b0', '#7cf0c4', '#ff8fb0'];

const CSS = `
.petri { position: absolute; inset: 0; overflow: hidden; color: #fff; font-size: 15px; line-height: 1.45; font-weight: 400; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
  background: radial-gradient(60% 70% at 84% 24%, rgba(241,130,67,.22), rgba(241,130,67,0)), radial-gradient(70% 80% at 8% 96%, rgba(0,122,165,.42), rgba(0,122,165,0)), #0f1317; }
.petri [hidden] { display: none; }
.petri canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: crosshair; }
.petri .panel { position: absolute; pointer-events: none; border: 1px solid rgba(255,255,255,.24); border-radius: 18px;
  background: linear-gradient(135deg, rgba(56,70,82,.88), rgba(24,32,39,.84));
  box-shadow: inset 0 1px 0 rgba(255,255,255,.35), 0 5px 0 -1px rgba(10,60,80,.9), 0 16px 28px rgba(0,0,0,.4); }
.petri .time { top: 14px; left: 50%; transform: translateX(-50%); padding: 2px 20px 6px; font-size: 34px; line-height: 1.2; font-weight: 600; font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 0 #f8d2b0, 0 2px 0 #f18243, 0 3px 0 #a9552a, 0 0 20px rgba(241,130,67,.7); }
.petri .time.last { background: #a8341f; }
.petri .leaders { top: 14px; right: 14px; width: 224px; margin: 0; padding: 8px; list-style: none; box-sizing: border-box; }
.petri .leaders li { display: flex; gap: 8px; align-items: center; padding: 3px 10px; border-radius: 10px; }
.petri .leaders li.me { background: linear-gradient(100deg, #f8d2b0, #f18243); color: #151a1e; font-weight: 600; }
.petri .leaders .rank { width: 1.3em; font-weight: 600; font-variant-numeric: tabular-nums; }
.petri .leaders .dot { flex: none; width: 12px; height: 12px; border-radius: 50%; box-shadow: inset -2px -2px 3px rgba(0,0,0,.4), inset 1px 1px 2px rgba(255,255,255,.7); }
.petri .leaders .name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.petri .leaders .score { font-weight: 600; font-variant-numeric: tabular-nums; }
.petri .size { left: 14px; bottom: 18px; padding: 8px 18px 10px; }
.petri .size b { display: block; font-size: 34px; line-height: 1.1; font-weight: 600; font-variant-numeric: tabular-nums; }
.petri .note { left: 50%; top: 24%; transform: translate(-50%, -50%); padding: 14px 24px; width: max-content; max-width: min(84%, 460px); box-sizing: border-box; text-align: center; font-size: 17px; text-wrap: balance; }
.petri .note b { display: block; font-size: 32px; line-height: 1.2; font-weight: 600; overflow-wrap: anywhere; }
.petri .note.count b { font-size: 76px; line-height: 1.1; margin-bottom: 8px; text-shadow: 0 1px 0 #f8d2b0, 0 3px 0 #f18243, 0 6px 0 #a9552a, -5px 0 14px rgba(0,160,215,.75), 5px 0 26px rgba(241,130,67,.8); }
.petri .note:empty { display: none; }
.petri button { font: inherit; font-weight: 600; cursor: pointer; }
.petri button:focus-visible { outline: 3px solid #f8d2b0; outline-offset: 3px; }
.petri .sound { position: absolute; top: 14px; left: 14px; min-height: 44px; padding: 0 16px; border: 1px solid rgba(255,255,255,.4); border-radius: 14px; background: rgba(24,32,39,.84); color: #fff; }
/* The portal keeps its reactions button in the corner below this one. */
.petri .split { position: absolute; right: 14px; bottom: 74px; width: 104px; height: 104px; border: 0; border-radius: 50%; color: #151a1e; font-size: 20px; touch-action: none; display: none;
  background: radial-gradient(circle at 35% 25%, #f8e4c9, #f18243 60%); box-shadow: 0 8px 0 #a9552a, 0 0 36px rgba(241,130,67,.55); }
.petri .split:active { transform: translateY(6px); box-shadow: 0 2px 0 #a9552a, 0 0 36px rgba(241,130,67,.55); }
.petri.touch .split { display: block; }
.petri.watching .sound, .petri.watching .size, .petri.watching .split { display: none; }
.petri.watching .leaders { width: 300px; font-size: 19px; }
.petri.watching .time { left: 14px; transform: none; font-size: 48px; }
.petri.watching .note { left: 14px; top: auto; bottom: 18px; transform: none; max-width: 30%; }
@media (max-width: 640px) {
  .petri .leaders { width: 172px; font-size: 13px; padding: 5px; }
  .petri .leaders li { padding: 2px 7px; gap: 6px; }
  .petri .time { left: 14px; transform: none; font-size: 26px; padding: 2px 14px 5px; }
  .petri .sound { top: 72px; }
  .petri .note { top: 35%; }
}
@media (max-height: 500px) {
  .petri:not(.watching) .leaders { width: 168px; font-size: 13px; padding: 4px; }
  .petri:not(.watching) .leaders li { padding: 1px 8px; }
  .petri:not(.watching) .leaders li:nth-child(n+4):not(.me) { display: none; }
  .petri .time { font-size: 24px; }
  .petri .note { top: auto; bottom: 14px; transform: translateX(-50%); padding: 8px 18px; font-size: 15px; max-width: 46%; }
  .petri .note b { font-size: 22px; }
  .petri .note.count b { font-size: 40px; margin: 0; }
  .petri .size { padding: 4px 14px 6px; }
  .petri .size b { font-size: 26px; }
  .petri .split { width: 84px; height: 84px; bottom: 70px; }
}
`;

export const view = {
  about: 'Steer a cell through the dish. Eat crumbs and smaller cells to grow, and stay away from anyone bigger. If you get eaten, you start again small.',
  scoring: 'Your score is the biggest size you reached.',
  options: [{ key: 'minutes', label: 'Minutes', values: [2, 4, 6] }],
  createView,
};

function element(tag, className, parent) {
  const el = document.createElement(tag);
  el.className = className;
  parent.append(el);
  return el;
}

function createView({ root, me, room, send }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  const box = document.createElement('div');
  const watching = me === null; // a big screen: the whole dish, no controls
  box.className = watching ? 'petri watching' : 'petri';
  root.append(style, box);
  const canvas = element('canvas', '', box);
  canvas.setAttribute('aria-label', 'The dish');
  const ctx = canvas.getContext('2d');
  const font = getComputedStyle(box).fontFamily;
  const timeEl = element('div', 'panel time', box);
  const boardEl = element('ol', 'panel leaders', box);
  const sizeEl = element('div', 'panel size', box);
  const sizeValue = element('b', '', sizeEl);
  const sizeBest = element('span', '', sizeEl);
  const noteEl = element('div', 'panel note', box);
  noteEl.setAttribute('role', 'status');
  const splitButton = element('button', 'split', box);
  splitButton.type = 'button';
  splitButton.textContent = 'Split';
  const sound = createSound();
  const soundButton = element('button', 'sound', box);
  soundButton.type = 'button';
  const labelSound = () => { soundButton.textContent = sound.muted ? 'Sound off' : 'Sound on'; };
  labelSound();
  soundButton.addEventListener('click', () => { sound.toggle(); labelSound(); soundButton.blur(); });
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  let people = new Map(room.players.map((p) => [p.id, p]));
  let step = 50;
  let radius = 1000;
  let phase = 'countdown';
  let phaseEnds = 0;
  let food = [];
  let spores = [];
  let foodQueue = []; // changes held back until the picture catches up
  let frames = []; // the latest cell positions, oldest first
  let clock = null; // local time minus server time
  let board = [];
  let camera = { x: 0, y: 0, view: 480 };
  let out = null; // { by, until } while waiting to come back
  let hintUntil = 0;
  let news = null; // { text, until }, on big screens only
  let width = 0;
  let height = 0;
  let scale = 1;
  let request = 0;
  let mass = 0; // own size, to notice when it jumps
  let popups = []; // numbers that float up after eating someone
  let lastBeep = 0;

  const nameOf = (id) => people.get(id)?.name ?? 'Someone';
  const colorFor = (id) => colorOf(people.get(id)?.color ?? 0);

  // ---- messages

  const handlers = {
    sync(m) {
      step = m.step;
      radius = m.radius;
      setPhase(m.phase, m.ms);
      food = [];
      for (let i = 0; i < m.food.length; i += 2) food.push(m.food[i] === null ? null : { x: m.food[i], y: m.food[i + 1] });
      spores = [];
      for (let i = 0; i < m.spores.length; i += 2) spores.push({ x: m.spores[i], y: m.spores[i + 1] });
      foodQueue = [];
      frames = [];
      clock = null;
      out = null;
      hintUntil = performance.now() + (m.phase === 'countdown' ? m.ms : 0) + 5000;
      showBoard(m.board);
    },
    go(m) { setPhase('playing', m.ms); },
    food(m) { foodQueue.push({ at: performance.now() + DELAY_MS, m }); },
    cells(m) {
      const now = performance.now();
      const cells = new Map();
      for (let i = 0; i < m.c.length; i += 6) {
        const [id, owner, x, y, r, shield] = m.c.slice(i, i + 6);
        cells.set(id, { id, owner, x, y, r, shield });
      }
      if (frames.length && m.n <= frames.at(-1).n) frames.pop();
      noticeGrowth(cells, now);
      frames.push({ n: m.n, x: m.x, y: m.y, view: m.v, cells });
      if (frames.length > 20) frames.shift();
      // Follow the quickest messages, and only slowly give in to late ones.
      const offset = now - m.n * step;
      clock = clock === null || offset < clock ? offset : clock + (offset - clock) * 0.02;
    },
    board(m) {
      if (phase === 'playing') phaseEnds = performance.now() + m.ms;
      showBoard(m.board);
    },
    eaten(m) {
      if (watching) news = { text: `${nameOf(m.by)} ate ${nameOf(m.id)}`, until: performance.now() + 3000 };
      if (m.id === me) out = { by: m.by, until: performance.now() + RESPAWN_S * 1000 };
      if (m.id === me) sound.eaten();
    },
    over(m) {
      setPhase('over', 0);
      out = null;
      showBoard(m.board);
    },
  };

  function setPhase(name, ms) {
    phase = name;
    phaseEnds = performance.now() + ms;
  }

  // Crumbs add one at a time, so a jump means that somebody was eaten.
  function noticeGrowth(cells, now) {
    let total = 0;
    let biggest = null;
    for (const c of cells.values()) {
      if (c.owner !== me) continue;
      total += (c.r / 9) ** 2; // the server sends radii: 9 times the root of the mass
      if (!biggest || c.r > biggest.r) biggest = c;
    }
    const gained = total - mass;
    if (mass && gained > Math.max(9, mass * 0.05)) {
      popups.push({ x: biggest.x, y: biggest.y - biggest.r, text: `+${Math.round(gained)}`, at: now + DELAY_MS });
      sound.ate();
    }
    mass = total;
  }

  function isMine(f) {
    for (const c of frames.at(-1)?.cells.values() ?? []) {
      if (c.owner === me && Math.hypot(c.x - f.x, c.y - f.y) < c.r + 30) return true;
    }
    return false;
  }

  function applyFood(m) {
    for (let i = 0; i < (m.add?.length ?? 0); i += 3) food[m.add[i]] = { x: m.add[i + 1], y: m.add[i + 2] };
    for (const slot of m.del ?? []) {
      if (food[slot] && isMine(food[slot])) sound.crumb();
      food[slot] = null;
    }
    for (let i = 0; i < (m.sp?.length ?? 0); i += 3) spores[m.sp[i]] = { x: m.sp[i + 1], y: m.sp[i + 2] };
  }

  // ---- panels

  function showBoard(entries) {
    board = entries;
    const mine = board.findIndex(([id]) => id === me);
    const shown = board.slice(0, watching ? 12 : 5).map((entry, i) => [i, entry]);
    if (mine >= 5) shown.push([mine, board[mine]]);
    boardEl.replaceChildren(...shown.map(([rank, [id, best]]) => {
      const li = document.createElement('li');
      if (id === me) li.className = 'me';
      element('span', 'rank', li).textContent = rank + 1;
      element('span', 'dot', li).style.background = colorFor(id);
      element('span', 'name', li).textContent = nameOf(id);
      element('span', 'score', li).textContent = best;
      return li;
    }));
    sizeEl.hidden = mine < 0;
    if (mine >= 0) {
      sizeValue.textContent = board[mine][2];
      sizeBest.textContent = `Best: ${board[mine][1]}`;
    }
  }

  let noteText = '';
  function showNote(title, text = '') {
    const key = `${title}\n${text}`;
    if (key === noteText) return;
    noteText = key;
    noteEl.replaceChildren();
    if (title) element('b', '', noteEl).textContent = title;
    if (text) element('span', '', noteEl).textContent = text;
  }

  function updatePanels(now) {
    const left = Math.max(0, Math.ceil((phaseEnds - now) / 1000));
    const time = phase === 'playing' ? left : 0;
    timeEl.hidden = phase === 'countdown';
    timeEl.textContent = `${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}`;
    timeEl.classList.toggle('last', phase === 'playing' && left <= 10);

    noteEl.classList.toggle('count', phase === 'countdown');
    if (phase === 'countdown' && left !== lastBeep && left > 0 && left <= 3) { lastBeep = left; sound.beep(false); }
    if (phase === 'playing' && lastBeep) { lastBeep = 0; sound.beep(true); }

    const how = watching ? '' : box.classList.contains('touch')
      ? 'Drag to steer. Split launches half of you forward.'
      : 'Steer with the mouse or WASD. Click or press space to split.';
    if (phase === 'countdown') showNote(String(Math.max(1, left)), how);
    else if (phase === 'over') showNote('Time is up', board.length ? `${nameOf(board[0][0])} grew the biggest: ${board[0][1]}` : '');
    else if (out && now < out.until) showNote(`${nameOf(out.by)} ate you`, `Back in ${Math.ceil((out.until - now) / 1000)}`);
    else if (news && now < news.until) showNote('', news.text);
    else if (now < hintUntil) showNote('', how);
    else showNote('');
  }

  // ---- steering

  const held = new Set();
  let pointer = null; // in CSS pixels, null until first used
  let steering = 'pointer';
  let lastSent = { x: 0, y: 0 };

  function currentAim() {
    if (steering === 'keys') {
      let x = 0;
      let y = 0;
      for (const code of held) { x += KEYS[code][0]; y += KEYS[code][1]; }
      const length = Math.hypot(x, y) || 1;
      return { x: Math.round((x / length) * 2000), y: Math.round((y / length) * 2000) };
    }
    if (!pointer) return { x: 0, y: 0 };
    return { x: Math.round((pointer.x - width / 2) / scale), y: Math.round((pointer.y - height / 2) / scale) };
  }

  function sendAim() {
    if (watching) return;
    const aim = currentAim();
    const moved = Math.hypot(aim.x - lastSent.x, aim.y - lastSent.y);
    const stopped = !aim.x && !aim.y && moved > 0;
    if (!stopped && moved < 4) return;
    lastSent = aim;
    send(aim);
  }

  function split() {
    if (watching || phase !== 'playing') return;
    sendAim(); // so the halves fly where the player points right now
    send({ split: true });
    if (mass >= MIN_SPLIT_MASS) sound.split();
  }

  function place(event) {
    const rect = canvas.getBoundingClientRect();
    pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    steering = 'pointer';
  }

  canvas.addEventListener('pointermove', (event) => { if (event.isPrimary) place(event); });
  canvas.addEventListener('pointerdown', (event) => {
    box.classList.toggle('touch', event.pointerType === 'touch');
    if (!event.isPrimary) return;
    place(event);
    if (event.pointerType !== 'touch' && event.button === 0) split();
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  splitButton.addEventListener('pointerdown', (event) => { event.preventDefault(); split(); });
  if (matchMedia('(pointer: coarse)').matches) box.classList.add('touch');

  box.addEventListener('pointerdown', sound.unlock, true);

  function onKeyDown(event) {
    sound.unlock();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, select')) return;
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) split();
    } else if (KEYS[event.code]) {
      event.preventDefault();
      held.add(event.code);
      steering = 'keys';
    }
  }
  const onKeyUp = (event) => held.delete(event.code);
  const onBlur = () => held.clear();
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  const sending = setInterval(sendAim, SEND_EVERY_MS);

  // ---- drawing

  function resize() {
    width = box.clientWidth;
    height = box.clientHeight;
    const density = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * density));
    canvas.height = Math.max(1, Math.round(height * density));
  }
  const observer = new ResizeObserver(resize);
  observer.observe(box);
  resize();

  // Shaded shapes are painted once and then only scaled, which stays smooth
  // with a hundred cells on a phone.
  const sprites = new Map();
  function sprite(key, size, paint) {
    let image = sprites.get(key);
    if (image) return image;
    image = document.createElement('canvas');
    image.width = image.height = size;
    const g = image.getContext('2d');
    g.translate(size / 2, size / 2);
    paint(g);
    sprites.set(key, image);
    return image;
  }

  function ball(g, r, fill) {
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  }

  function fade(g, from, to, stops) {
    const gradient = g.createRadialGradient(...from, ...to);
    for (const [at, color] of stops) gradient.addColorStop(at, color);
    return gradient;
  }

  // A glass bead of radius 200, lit from the top left.
  const CELL_SPRITE = 480;
  const cellSprite = (color) => sprite(`cell ${color}`, CELL_SPRITE, (g) => {
    ball(g, 200, color);
    ball(g, 200, fade(g, [-50, -70, 20], [0, 0, 200], [[0, 'rgba(255,255,255,.35)'], [0.45, 'rgba(255,255,255,0)'], [0.72, 'rgba(8,14,20,.12)'], [1, 'rgba(8,14,20,.62)']]));
    // Light collects at the lower rim, as in a glass bead.
    g.globalCompositeOperation = 'source-atop';
    ball(g, 200, fade(g, [40, 120, 0], [40, 120, 130], [[0, 'rgba(255,255,255,.38)'], [1, 'rgba(255,255,255,0)']]));
    g.globalCompositeOperation = 'source-over';
    g.lineWidth = 7;
    g.strokeStyle = 'rgba(255,255,255,.55)';
    g.beginPath();
    g.arc(0, 0, 196, 0, Math.PI * 2);
    g.stroke();
    g.save();
    g.translate(-74, -108);
    g.rotate(-0.6);
    g.scale(1, 0.5);
    ball(g, 62, fade(g, [0, 0, 0], [0, 0, 62], [[0, 'rgba(255,255,255,.95)'], [0.5, 'rgba(255,255,255,.7)'], [1, 'rgba(255,255,255,0)']]));
    g.restore();
  });

  const glowSprite = (color) => sprite(`glow ${color}`, 128, (g) => {
    ball(g, 64, fade(g, [0, 0, 0], [0, 0, 64], [[0, color], [0.35, color], [1, 'rgba(0,0,0,0)']]));
  });

  const crumbSprite = (color) => sprite(`crumb ${color}`, 64, (g) => {
    g.globalAlpha = 0.35;
    ball(g, 30, fade(g, [0, 0, 6], [0, 0, 30], [[0, color], [1, 'rgba(0,0,0,0)']]));
    g.globalAlpha = 1;
    ball(g, 13, color);
    ball(g, 13, fade(g, [-4, -5, 1], [0, 0, 13], [[0, 'rgba(255,255,255,.9)'], [0.5, 'rgba(255,255,255,0)'], [1, 'rgba(0,0,0,.4)']]));
  });

  // A spiked mine of radius 100 with a hot core.
  const sporeSprite = () => sprite('spore', 300, (g) => {
    ball(g, 148, fade(g, [0, 0, 70], [0, 0, 148], [[0, 'rgba(255,90,60,.5)'], [1, 'rgba(255,90,60,0)']]));
    const spikes = 16;
    for (const [inner, outer, color] of [[80, 122, '#a8341f'], [74, 114, '#ff6a4d']]) {
      g.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const angle = (i / (spikes * 2)) * Math.PI * 2;
        const at = i % 2 ? inner : outer;
        g.lineTo(Math.cos(angle) * at, Math.sin(angle) * at);
      }
      g.closePath();
      g.lineJoin = 'round';
      g.fillStyle = color;
      g.fill();
    }
    ball(g, 78, '#2a1512');
    ball(g, 78, fade(g, [-22, -30, 5], [0, 0, 78], [[0, 'rgba(255,255,255,.35)'], [0.6, 'rgba(255,255,255,0)'], [1, 'rgba(0,0,0,.5)']]));
    ball(g, 32, fade(g, [0, 0, 0], [0, 0, 32], [[0, '#fff1d8'], [0.5, '#ff9a5c'], [1, 'rgba(255,90,60,0)']]));
  });

  /** The cells at the moment being shown, between two received frames. */
  function cellsNow(now) {
    if (!frames.length) return [];
    const tick = (now - clock - DELAY_MS) / step;
    while (frames.length > 2 && frames[1].n <= tick) frames.shift();
    const a = frames[0];
    const b = frames[1] ?? a;
    const t = b === a ? 1 : Math.max(0, Math.min(1, (tick - a.n) / (b.n - a.n)));
    const mix = (from, to) => from + (to - from) * t;
    camera = { x: mix(a.x, b.x), y: mix(a.y, b.y), view: mix(a.view, b.view) };
    const cells = [];
    for (const cell of (t < 1 ? a : b).cells.values()) {
      const from = a.cells.get(cell.id) ?? cell;
      const to = b.cells.get(cell.id) ?? cell;
      cells.push({ ...cell, x: mix(from.x, to.x), y: mix(from.y, to.y), r: mix(from.r, to.r), dx: to.x - from.x, dy: to.y - from.y });
    }
    return cells.sort((p, q) => p.r - q.r);
  }

  function draw(now) {
    request = requestAnimationFrame(draw);
    while (foodQueue.length && foodQueue[0].at <= now) applyFood(foodQueue.shift().m);
    updatePanels(now);
    const cells = cellsNow(now);

    // The same area is visible on every screen shape, so nobody sees more.
    const aspect = Math.max(1 / 2.6, Math.min(2.6, width / height || 1));
    scale = watching
      ? Math.min(width - BOARD_SPACE, height) / (2 * (radius + 60))
      : Math.max(width / Math.sqrt(aspect), height * Math.sqrt(aspect)) / (2 * camera.view);
    const density = canvas.width / (width || 1);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const zoom = scale * density;
    ctx.setTransform(zoom, 0, 0, zoom, ((watching ? width - BOARD_SPACE : width) / 2) * density - camera.x * zoom, canvas.height / 2 - camera.y * zoom);

    drawDish();
    drawFood();
    const time = calm.matches ? 0 : now / 1000;
    for (const cell of cells) if (cell.r < HIDING_RADIUS) drawCell(cell, time);
    for (const spore of spores) drawSpore(spore, time);
    for (const cell of cells) if (cell.r >= HIDING_RADIUS) drawCell(cell, time);
    const biggest = new Map(cells.map((cell) => [cell.owner, cell])); // sorted by size, so the last one stays
    for (const cell of cells) drawName(cell, biggest.get(cell.owner) === cell);
    drawPopups(now);
    if (!watching) drawMap(density);
  }

  function circle(x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }

  // A projected plate: raised rim, rings and spokes of light.
  function drawDish() {
    circle(0, 26, radius + 30);
    ctx.fillStyle = '#0a3c50';
    ctx.fill();
    circle(0, 0, radius + 30);
    ctx.fillStyle = '#1b7391';
    ctx.fill();
    circle(0, 0, radius);
    ctx.fillStyle = fade(ctx, [0, 0, 0], [0, 0, radius], [[0, '#17303c'], [0.75, '#10212b'], [1, '#0d2a38']]);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(90, 190, 225, 0.2)';
    for (let r = 200; r < radius; r += 200) { circle(0, 0, r); ctx.stroke(); }
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2;
      const inner = i % 6 === 0 ? 0 : i % 2 === 0 ? 400 : 1000;
      if (inner >= radius) continue;
      ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
      ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    ctx.stroke();
    for (const [w, color] of [[40, 'rgba(90,190,225,.12)'], [18, 'rgba(90,190,225,.25)'], [5, '#8fdcf5']]) {
      circle(0, 0, radius);
      ctx.lineWidth = w;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  }

  function inSight(p, margin) {
    return Math.abs(p.x - camera.x) < width / scale / 2 + margin && Math.abs(p.y - camera.y) < height / scale / 2 + margin;
  }

  // Draws a sprite so that `half` dish units reach from its middle to its edge.
  function stamp(image, x, y, half) {
    ctx.drawImage(image, x - half, y - half, half * 2, half * 2);
  }

  function drawFood() {
    CRUMBS.forEach((color, kind) => {
      const image = crumbSprite(color);
      const half = 24 + kind * 1.5;
      for (let slot = kind; slot < food.length; slot += CRUMBS.length) {
        const f = food[slot];
        if (f && inSight(f, 30)) stamp(image, f.x, f.y, half);
      }
    });
  }

  function drawSpore(spore, time) {
    if (!inSight(spore, SPORE_RADIUS * 1.6)) return;
    ctx.save();
    ctx.translate(spore.x, spore.y);
    ctx.rotate(time * 0.15 + spore.x);
    stamp(sporeSprite(), 0, 0, SPORE_RADIUS * 1.5);
    ctx.restore();
  }

  function drawCell(cell, time) {
    const { x, y, r, id, owner } = cell;
    if (!inSight(cell, r * 1.5)) return;
    const color = colorFor(owner);
    ctx.globalAlpha = 0.4;
    stamp(glowSprite(owner === me ? '#ffd9b8' : color), x, y + r * 0.1, r * (owner === me ? 1.75 : 1.5));
    ctx.globalAlpha = 1;

    // Stretches a little in the direction it moves, and breathes.
    const speed = Math.hypot(cell.dx, cell.dy);
    const stretch = Math.min(0.09, speed * 0.004) + Math.sin(time * 2.4 + id) * 0.012;
    const heading = speed > 0.5 ? Math.atan2(cell.dy, cell.dx) : 0;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(heading);
    ctx.scale(1 + stretch, 1 - stretch);
    ctx.rotate(-heading);
    stamp(cellSprite(color), 0, 0, (r * CELL_SPRITE) / 400);
    if (owner === me) {
      circle(0, 0, r + 5);
      ctx.lineWidth = Math.max(4, 2.5 / scale);
      ctx.strokeStyle = '#fff';
      ctx.stroke();
    }
    ctx.restore();
    if (cell.shield) {
      circle(x, y, r + 18);
      ctx.setLineDash([14, 10]);
      ctx.lineDashOffset = -time * 40;
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#8fdcf5';
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function label(text, x, y, size) {
    ctx.font = `600 ${size}px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.22;
    ctx.strokeStyle = 'rgba(12, 18, 23, 0.85)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = '#fff';
    ctx.fillText(text, x, y);
  }

  // Inside the cell if it fits, otherwise below the player's biggest one.
  function drawName(cell, isBiggest) {
    const { x, y, r } = cell;
    if (!inSight(cell, r)) return;
    const name = nameOf(cell.owner);
    ctx.font = `600 100px ${font}`;
    const perPixel = (ctx.measureText(name).width || 1) / 100;
    const smallest = 13 / scale;
    const fitting = Math.min(r * 0.42, (r * 1.6) / perPixel);
    if (fitting >= smallest) label(name, x, y, fitting);
    else if (isBiggest) label(name, x, y + r + smallest, smallest);
  }

  function drawPopups(now) {
    popups = popups.filter((p) => now - p.at < 1100);
    for (const p of popups) {
      const age = (now - p.at) / 1100;
      if (age < 0) continue;
      ctx.globalAlpha = Math.min(1, (1 - age) * 2);
      label(p.text, p.x, p.y - (age * 60) / scale, 30 / scale);
    }
    ctx.globalAlpha = 1;
  }

  // Where in the dish am I? Only shows yourself and the spores.
  function drawMap(density) {
    const size = width < 640 ? 34 : 48;
    ctx.setTransform(density, 0, 0, density, (14 + size) * density, (height - 122 - size) * density);
    circle(0, 4, size);
    ctx.fillStyle = '#0a3c50';
    ctx.fill();
    circle(0, 0, size);
    ctx.fillStyle = 'rgba(24, 38, 47, 0.95)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#8fdcf5';
    ctx.stroke();
    const shrink = (size - 5) / radius;
    ctx.fillStyle = '#ff6a4d';
    for (const s of spores) { circle(s.x * shrink, s.y * shrink, 1.7); ctx.fill(); }
    circle(camera.x * shrink, camera.y * shrink, 4.5);
    ctx.fillStyle = '#fff';
    ctx.fill();
  }

  request = requestAnimationFrame(draw);

  return {
    onMessage(message) { handlers[message.k]?.(message); },
    onRoom(next) {
      people = new Map(next.players.map((p) => [p.id, p]));
      showBoard(board);
    },
    destroy() {
      cancelAnimationFrame(request);
      clearInterval(sending);
      observer.disconnect();
      sound.close();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      style.remove();
      box.remove();
    },
  };
}
