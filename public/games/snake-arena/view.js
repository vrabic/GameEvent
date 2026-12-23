import { createModel, applyDelta } from './model.js';
import { styles } from './styles.js';

const HUES = ['#ffd23e', '#4cc4ff', '#ff6f5e', '#a8e838', '#ff94d0', '#b394ff', '#ff9a3c', '#3fe0c5', '#f8f8f0', '#e0489c', '#6c88ff', '#d8a070'];
const KEYS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
};
const FACING = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const SMALLEST_CELL = 11; // below this the camera zooms in and follows you
const FOLLOW_CELL = 18;
const PX = 8; // the arena is drawn like old sprites: 8 x 8 pixels per cell
const SPRITE = [
  '....gg..',
  '...sg...',
  '.rrsrrr.',
  'rwrrrrrd',
  'rwrrrrrd',
  'rrrrrrrd',
  '.rrrrrd.',
  '..rddd..',
];
const APPLE = { r: '#ff4d4d', d: '#b3242f', w: '#ffd9d0', s: '#8a5a34', g: '#7fd650' };
const GOLDEN = { r: '#ffd23e', d: '#d08a1c', w: '#ffffff', s: '#8a5a34', g: '#7fd650' };
const SWIPE = 22;
const BURST_MS = 450;
const POPUP_MS = 900;

// Twelve colours, then the same twelve with bands: 24 snakes to tell apart.
const skin = (color) => ({ color: HUES[color % HUES.length], banded: Math.floor(color / HUES.length) % 2 === 1 });

const ordinal = (n) => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return n + (teen ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th');
};
const points = (n) => `${n} ${n === 1 ? 'point' : 'points'}`;

export const view = {
  about: 'Everyone shares one garden. Eat apples to grow and make the others run into you. If you crash, you are back three seconds later.',
  scoring: 'One point for an apple, five for a golden apple and five when someone crashes into you.',
  options: [{ key: 'minutes', label: 'Minutes', values: [2, 3, 5] }],
  createView,
};

function createView({ root, me, room, send }) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  root.innerHTML = `
    <style>${styles}</style>
    <div class="snake">
      <div class="snake-hud">
        <p class="snake-clock"></p><p class="snake-mine"></p><p class="snake-place"></p>
      </div>
      <div class="snake-stage">
        <canvas></canvas>
        <div class="snake-message" role="status" hidden></div>
      </div>
      <ol class="snake-board"></ol>
    </div>`;
  const $ = (name) => root.querySelector(name);
  const [clock, mine, place, stage, canvas, message, board] = [
    '.snake-clock', '.snake-mine', '.snake-place', '.snake-stage', 'canvas', '.snake-message', '.snake-board'].map($);
  const ctx = canvas.getContext('2d');

  let people = new Map();
  let model = null;
  let before = new Map(); // where each head and tail was one tick ago
  let tickedAt = 0;
  let heading = null; // my latest key, so the eyes react before the server does
  let crash = null; // { text, at } while I am out
  let effects = [];
  let camera = null;
  let ground = null;
  const art = document.createElement('canvas');
  const g = art.getContext('2d');
  let messageKey = '';
  let boardKey = '';
  let frame = 0;

  // ---- messages from the game ----

  function onMessage(msg) {
    if (msg.k === 'sync') {
      model = createModel(msg);
      before = new Map();
      ground = camera = heading = crash = null;
      effects = [];
    } else if (msg.k === 'tick' && model) {
      const was = model.snakes.get(me)?.score ?? 0;
      before = new Map([...model.snakes.values()].filter((s) => s.body.length)
        .map((s) => [s.id, { head: s.body[0], tail: s.body.at(-1), body: s.body.slice() }]));
      noticeCrashes(msg.crashed ?? []);
      applyDelta(model, msg);
      const gained = (model.snakes.get(me)?.score ?? 0) - was;
      const at = model.snakes.get(me)?.body[0] ?? before.get(me)?.head;
      if (gained > 0 && at !== undefined) effects.push({ text: `+${gained}`, cell: at, from: performance.now() });
      for (const [id] of msg.spawned ?? []) {
        before.delete(id);
        if (id === me) crash = heading = null;
      }
    }
    tickedAt = performance.now();
    refresh();
  }

  function noticeCrashes(crashes) {
    for (const { id, how, by } of crashes) {
      const body = before.get(id)?.body;
      if (body && !calm.matches) effects.push({ body, color: skinOf(id).color, from: performance.now() });
      if (id !== me) continue;
      const text = {
        wall: 'You hit the wall',
        self: 'You bit yourself',
        'head-on': 'Head-on crash',
        snake: `You ran into ${nameOf(by)}`,
      }[how];
      crash = { text, at: performance.now() };
    }
  }

  function onRoom(next) {
    people = new Map(next.players.map((p) => [p.id, p]));
    boardKey = '';
    refresh();
  }
  const nameOf = (id) => people.get(id)?.name ?? 'someone';
  const skinOf = (id) => skin(people.get(id)?.color ?? 0);

  // ---- text around the arena ----

  function refresh() {
    if (!model) return;
    const left = model.phase === 'countdown' ? null : model.secondsLeft;
    clock.textContent = left === null ? 'Get ready' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    clock.toggleAttribute('data-hurry', left !== null && left <= 15);

    const ranking = model.standings ?? [...model.snakes.values()].sort((a, b) => b.score - a.score);
    const myIndex = ranking.findIndex((s) => s.id === me);
    if (myIndex >= 0) {
      const score = ranking[myIndex].score;
      const rank = 1 + ranking.findIndex((s) => s.score === score);
      mine.textContent = points(score);
      place.textContent = score ? `${ordinal(rank)} of ${ranking.length}` : '';
    }
    showBoard(ranking);
    showMessage(ranking);
  }

  function row(s, rank) {
    const li = document.createElement('li');
    li.className = 'snake-row';
    li.toggleAttribute('data-me', s.id === me);
    li.toggleAttribute('data-away', people.get(s.id)?.online === false);
    const swatch = document.createElement('i');
    const { color, banded } = skinOf(s.id);
    swatch.className = 'snake-skin';
    swatch.style.background = banded ? `linear-gradient(90deg, ${color} 35%, #0b0d12 35% 65%, ${color} 65%)` : color;
    const cells = [rank, nameOf(s.id), s.score].map((text) => {
      const span = document.createElement('span');
      span.textContent = text;
      return span;
    });
    cells[1].className = 'snake-name';
    li.append(cells[0], swatch, cells[1], cells[2]);
    return li;
  }

  function showBoard(ranking) {
    const key = ranking.map((s) => `${s.id}:${s.score}`).join();
    if (key === boardKey) return;
    boardKey = key;
    board.replaceChildren(...ranking.map((s, i) => row(s, i + 1)));
  }

  function showMessage(ranking) {
    let title = '';
    let text = '';
    if (model.phase === 'countdown') {
      title = String(Math.max(1, model.secondsLeft));
      text = matchMedia('(pointer: coarse)').matches ? 'Swipe to steer' : 'Steer with the arrow keys or WASD';
    } else if (model.phase === 'over') {
      const top = ranking.filter((s) => s.score === ranking[0]?.score);
      title = "Time's up";
      if (top.length === 1) text = top[0].id === me ? 'You win!' : `${nameOf(top[0].id)} wins`;
      else text = "It's a tie";
    } else if (crash) {
      const seconds = Math.ceil(model.respawnSeconds - (performance.now() - crash.at) / 1000);
      title = crash.text;
      text = seconds > 0 ? `Back in ${seconds}` : 'Back in a moment';
    }
    const key = title + text;
    if (key === messageKey) return;
    messageKey = key;
    message.hidden = !title;
    message.toggleAttribute('data-over', model.phase === 'over');
    const strong = document.createElement('strong');
    const span = document.createElement('span');
    strong.textContent = title;
    span.textContent = text;
    message.replaceChildren(strong, span);
    if (model.phase === 'over') {
      const list = document.createElement('ol');
      list.append(...ranking.slice(0, 3).map((s, i) => row(s, i + 1)));
      message.append(list);
    }
  }

  // ---- drawing ----

  // Everything in the arena is made of whole pixels. The picture is built at
  // the next whole multiple of its size and only then fitted to the screen, so
  // all pixels stay equally large.

  const xy = (cell) => [(cell % model.width) * PX + PX / 2, Math.floor(cell / model.width) * PX + PX / 2];
  const between = (a, b, t) => [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t)];

  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (!model) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(stage.clientWidth * ratio);
    const h = Math.round(stage.clientHeight * ratio);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });

    const t = model.phase === 'playing' ? Math.min(1, (now - tickedAt) / model.tickMs) : 1;
    const { x, y, across, down, scale, zoom } = look(w, h, ratio, t);
    if (art.width !== across * zoom || art.height !== down * zoom) {
      Object.assign(art, { width: across * zoom, height: down * zoom });
    }
    g.setTransform(zoom, 0, 0, zoom, -x * zoom, -y * zoom);
    drawGround();
    for (const [at, kind] of model.food) drawFood(at, kind, now);
    const snakes = [...model.snakes.values()].filter((s) => s.body.length);
    snakes.sort((a, b) => (a.id === me) - (b.id === me)); // mine on top
    for (const s of snakes) drawSnake(s, t);
    effects = effects.filter((e) => now - e.from < (e.text ? POPUP_MS : BURST_MS));
    for (const e of effects) if (e.body) drawBurst(e, (now - e.from) / BURST_MS);

    const left = Math.floor((w - across * scale) / 2);
    const top = Math.floor((h - down * scale) / 2);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = scale !== zoom;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(art, left, top, across * scale, down * scale);

    // Text goes on top at full resolution, so small names stay readable.
    const at = ([ax, ay]) => [left + (ax - x) * scale, top + (ay - y) * scale];
    for (const s of snakes) drawName(s, at(headOf(s, t)), ratio, scale, w, top);
    for (const e of effects) if (e.text) drawPopup(e, at(xy(e.cell)), (now - e.from) / POPUP_MS, ratio);
  }

  // Which part of the arena to show, in arena pixels: all of it if it fits,
  // otherwise the part around my snake. The wall adds half a cell all round.
  function look(w, h, ratio, t) {
    const wall = PX / 2;
    const fullW = model.width * PX + 2 * wall;
    const fullH = model.height * PX + 2 * wall;
    const fit = Math.min(w / fullW, h / fullH);
    if (fit * PX >= SMALLEST_CELL * ratio) {
      return { x: -wall, y: -wall, across: fullW, down: fullH, scale: fit, zoom: Math.min(4, Math.ceil(fit)) };
    }
    const zoom = Math.max(1, Math.round((FOLLOW_CELL * ratio) / PX));
    const mySnake = model.snakes.get(me);
    const target = mySnake?.body.length ? headOf(mySnake, t) : camera ?? [fullW / 2, fullH / 2];
    const ease = calm.matches || !camera ? 1 : 0.18;
    camera = camera ? camera.map((c, i) => c + (target[i] - c) * ease) : [...target];
    const span = (size, full, center) => {
      const shown = Math.min(full, Math.ceil(size / zoom));
      return [Math.round(Math.max(-wall, Math.min(full - wall - shown, center - shown / 2))), shown];
    };
    const [x, across] = span(w, fullW, camera[0]);
    const [y, down] = span(h, fullH, camera[1]);
    return { x, y, across, down, scale: zoom, zoom };
  }

  // Lawn and brick wall never change, so they are painted once.
  function drawGround() {
    const wall = PX / 2;
    if (!ground) {
      const { width, height } = model;
      ground = document.createElement('canvas');
      ground.width = width * PX + 2 * wall;
      ground.height = height * PX + 2 * wall;
      const p = ground.getContext('2d');
      p.fillStyle = '#7a2b22';
      p.fillRect(0, 0, ground.width, ground.height);
      p.fillStyle = '#c8553d';
      for (let y = 0; y < ground.height; y += 4) {
        for (let x = (y / 4) % 2 ? -4 : 0; x < ground.width; x += 8) p.fillRect(x, y, 7, 3);
      }
      p.translate(wall, wall);
      p.fillStyle = '#14301f';
      p.fillRect(0, 0, width * PX, height * PX);
      p.fillStyle = '#173724';
      for (let y = 0; y < height; y++) for (let x = y % 2; x < width; x += 2) p.fillRect(x * PX, y * PX, PX, PX);
      p.fillStyle = '#28573a'; // tufts of grass, always in the same places
      for (let cell = 0; cell < width * height; cell++) {
        const n = (cell * 7919 + 13) % 101;
        if (n > 5) continue;
        const [x, y] = [(cell % width) * PX + n, Math.floor(cell / width) * PX + 3];
        p.fillRect(x, y, 1, 2);
        p.fillRect(x + 1, y + 1, 1, 2);
        p.fillRect(x + 2, y, 1, 2);
      }
    }
    g.imageSmoothingEnabled = false;
    g.drawImage(ground, -wall, -wall);
  }

  function drawFood(at, kind, now) {
    const [cx, cy] = xy(at);
    const golden = kind === 'golden';
    const bob = golden && !calm.matches && Math.floor(now / 250) % 2 ? 1 : 0;
    const colors = golden ? GOLDEN : APPLE;
    SPRITE.forEach((line, y) => [...line].forEach((key, x) => {
      if (key === '.') return;
      g.fillStyle = colors[key];
      g.fillRect(cx - PX / 2 + x, cy - PX / 2 + y - bob, 1, 1);
    }));
  }

  const headOf = (s, t) => {
    const was = before.get(s.id);
    return was ? between(xy(was.head), xy(s.body[0]), t) : xy(s.body[0]);
  };

  // The middle of each body part, head first, sliding along the snake's path.
  function partsOf(s, t) {
    const was = before.get(s.id);
    return s.body.map((cell, i) => {
      const from = was ? s.body[i + 1] ?? was.tail : cell;
      return between(xy(from), xy(cell), t);
    });
  }

  function drawSnake(s, t) {
    const { color, banded } = skinOf(s.id);
    const mine = s.id === me;
    const parts = partsOf(s, t);
    // Corners: between two parts the body follows the cell they share.
    const bends = s.body.slice(1).map(xy);
    const line = parts.flatMap((part, i) => (i < bends.length ? [part, bends[i]] : [part]));
    const trace = (half, fill) => {
      g.fillStyle = fill;
      for (let i = 1; i < line.length; i++) {
        const [ax, ay] = line[i - 1];
        const [bx, by] = line[i];
        g.fillRect(Math.min(ax, bx) - half, Math.min(ay, by) - half, Math.abs(ax - bx) + 2 * half, Math.abs(ay - by) + 2 * half);
      }
    };
    trace(4, mine ? '#ffffff' : '#0b0d12');
    trace(3, color);
    parts.forEach(([x, y], i) => {
      if (i === 0) return;
      if (banded && i % 2) {
        g.fillStyle = '#0b0d12';
        g.fillRect(x - 2, y - 2, 4, 4);
      } else {
        g.fillStyle = '#ffffff88';
        g.fillRect(x - 2, y - 2, 2, 1);
      }
    });
    drawHead(s, parts[0], color, mine);
  }

  function drawHead(s, [x, y], color, mine) {
    const a = xy(s.body[0]);
    const b = xy(s.body[1]);
    const [dx, dy] = mine && heading ? FACING[heading] : [Math.sign(a[0] - b[0]), Math.sign(a[1] - b[1])];
    g.fillStyle = mine ? '#ffffff' : '#0b0d12';
    g.fillRect(x - 5, y - 4, 10, 8);
    g.fillRect(x - 4, y - 5, 8, 10);
    g.fillStyle = color;
    g.fillRect(x - 4, y - 4, 8, 8);
    // Two 3 x 3 eyes; the pupils sit on the side the snake is heading for.
    for (const side of [-1, 0]) {
      const ex = dx ? x - 1 : x + side * 4 + (side ? 0 : 1);
      const ey = dy ? y - 1 : y + side * 4 + (side ? 0 : 1);
      g.fillStyle = '#ffffff';
      g.fillRect(ex, ey, 3, 3);
      g.fillStyle = '#0b0d12';
      g.fillRect(dx > 0 || !dx ? ex + 1 : ex, dy > 0 || !dy ? ey + 1 : ey, 2, 2);
    }
  }

  function drawBurst({ body, color }, t) {
    const far = Math.round(t * 3) * 4; // jumps in a few steps, like old explosions
    const size = t < 0.4 ? 4 : t < 0.75 ? 3 : 2;
    body.forEach((cell, i) => {
      const [x, y] = xy(cell);
      g.fillStyle = i % 2 ? '#ffffff' : color;
      const [dx, dy] = [[1, 1], [-1, 1], [1, -1], [-1, -1]][i % 4];
      g.fillRect(x + dx * far - 2, y + dy * far - 2, size, size);
    });
  }

  function label(text, x, y, size, ratio, color) {
    ctx.font = `${size * ratio}px 'Snake Pixel', monospace`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'miter';
    ctx.lineWidth = 4 * ratio;
    ctx.strokeStyle = '#0b0d12';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function drawName(s, [x, y], ratio, scale, w, top) {
    if (x < 0 || y < 0 || x > w || y > canvas.height) return;
    const mine = s.id === me;
    const text = mine ? 'YOU' : nameOf(s.id);
    const half = (text.length * 8 * ratio) / 2 + 4 * ratio;
    const above = y - top > 22 * ratio;
    label(text, Math.max(half, Math.min(w - half, x)), above ? y - 7 * scale : y + 7 * scale + 8 * ratio, 8, ratio, mine ? '#ffffff' : skinOf(s.id).color);
  }

  function drawPopup({ text }, [x, y], t, ratio) {
    const rise = calm.matches ? 0 : Math.round(t * 4) * 6;
    label(text, x + 22 * ratio, y - (4 + rise) * ratio, 12, ratio, '#ffd23e');
  }

  // ---- steering ----

  function steer(dir) {
    if (model?.phase === 'over') return;
    heading = dir;
    send({ dir });
  }

  function onKey(event) {
    const dir = KEYS[event.code];
    if (!dir || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest?.('input, textarea, select')) return;
    event.preventDefault();
    if (!event.repeat) steer(dir);
  }

  // A swipe counts as soon as it is long enough, without lifting the finger.
  let touch = null;
  const onDown = (event) => { touch = [event.clientX, event.clientY]; };
  const onUp = () => { touch = null; };
  function onMove(event) {
    if (!touch) return;
    const dx = event.clientX - touch[0];
    const dy = event.clientY - touch[1];
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
    if (Math.abs(dx) > Math.abs(dy)) steer(dx > 0 ? 'right' : 'left');
    else steer(dy > 0 ? 'down' : 'up');
    touch = [event.clientX, event.clientY];
  }

  addEventListener('keydown', onKey);
  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);
  onRoom(room);
  frame = requestAnimationFrame(draw);

  return {
    onMessage,
    onRoom,
    destroy() {
      cancelAnimationFrame(frame);
      removeEventListener('keydown', onKey);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
      root.replaceChildren();
    },
  };
}
