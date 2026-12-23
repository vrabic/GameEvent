import { createModel, applyDelta } from './model.js';
import { styles } from './styles.js';

const HUES = ['#ffd54a', '#5ec8ff', '#ff7b6b', '#b8ee5a', '#ff9ad5', '#b9a2ff', '#ffa24d', '#55e6cd', '#ffffff', '#ec62ac', '#7f9bff', '#deb286'];
const KEYS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
};
const FACING = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const SMALLEST_CELL = 11; // below this the camera zooms in and follows you
const FOLLOW_CELL = 17;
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
    swatch.style.background = banded ? `linear-gradient(90deg, ${color} 35%, #17362e 35% 65%, ${color} 65%)` : color;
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

  const xy = (cell) => [cell % model.width + 0.5, Math.floor(cell / model.width) + 0.5];
  const between = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (!model) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    const t = model.phase === 'playing' ? Math.min(1, (now - tickedAt) / model.tickMs) : 1;
    const { cell, x, y } = look(w, h, t);

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(x, y);
    ctx.scale(cell, cell); // from here on, one unit is one cell
    drawGround(cell * ratio);
    for (const [at, kind] of model.food) drawFood(at, kind, now);
    const snakes = [...model.snakes.values()].filter((s) => s.body.length);
    snakes.sort((a, b) => (a.id === me) - (b.id === me)); // mine on top
    for (const s of snakes) drawSnake(s, t);
    effects = effects.filter((e) => now - e.from < (e.text ? POPUP_MS : BURST_MS));
    for (const e of effects) if (e.body) drawBurst(e, (now - e.from) / BURST_MS);
    for (const s of snakes) drawName(s, t, cell);
    for (const e of effects) if (e.text) drawPopup(e, (now - e.from) / POPUP_MS, cell);
  }

  // Shows the whole arena if it fits, otherwise the part around my snake.
  function look(w, h, t) {
    const fit = Math.min(w / model.width, h / model.height);
    if (fit >= SMALLEST_CELL) {
      return { cell: fit, x: (w - fit * model.width) / 2, y: (h - fit * model.height) / 2 };
    }
    const cell = FOLLOW_CELL;
    const mySnake = model.snakes.get(me);
    const target = mySnake?.body.length ? headOf(mySnake, t) : camera ?? [model.width / 2, model.height / 2];
    camera = camera ? between(camera, target, calm.matches ? 1 : 0.18) : target;
    const slide = (size, cells, center) => {
      const full = cells * cell;
      return full <= size ? (size - full) / 2 : Math.min(0, Math.max(size - full, size / 2 - center * cell));
    };
    return { cell, x: slide(w, model.width, camera[0]), y: slide(h, model.height, camera[1]) };
  }

  // The lawn never changes, so it is painted once per size.
  function drawGround(scale) {
    const { width, height } = model;
    if (ground?.scale !== scale) {
      const image = document.createElement('canvas');
      image.width = Math.ceil(width * scale);
      image.height = Math.ceil(height * scale);
      const g = image.getContext('2d');
      g.scale(scale, scale);
      g.fillStyle = '#1f5546';
      g.fillRect(0, 0, width, height);
      g.fillStyle = '#23604f';
      for (let y = 0; y < height; y++) for (let x = y % 2; x < width; x += 2) g.fillRect(x, y, 1, 1);
      ground = { scale, image };
    }
    ctx.drawImage(ground.image, 0, 0, ground.image.width / scale, ground.image.height / scale);
    ctx.strokeStyle = '#f6f3df';
    ctx.lineWidth = 0.16;
    ctx.strokeRect(0, 0, width, height);
  }

  function drawFood(at, kind, now) {
    const [x, y] = xy(at);
    const golden = kind === 'golden';
    const r = golden ? 0.5 + (calm.matches ? 0 : Math.sin(now / 180) * 0.06) : 0.36;
    ctx.fillStyle = golden ? '#ffd24a' : '#ff5a4a';
    ctx.beginPath();
    ctx.arc(x, y + 0.06, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff99';
    ctx.beginPath();
    ctx.arc(x - r * 0.35, y - r * 0.3, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8fe07a';
    ctx.beginPath();
    ctx.ellipse(x + 0.14, y - r - 0.02, 0.2, 0.1, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const headOf = (s, t) => {
    const was = before.get(s.id);
    return was ? between(xy(was.head), xy(s.body[0]), t) : xy(s.body[0]);
  };

  function tracePath(s, t) {
    const was = before.get(s.id);
    ctx.beginPath();
    ctx.moveTo(...headOf(s, t));
    for (const cell of s.body.slice(1)) ctx.lineTo(...xy(cell));
    if (was && was.tail !== s.body.at(-1)) ctx.lineTo(...between(xy(was.tail), xy(s.body.at(-1)), t));
  }

  function drawSnake(s, t) {
    const { color, banded } = skinOf(s.id);
    ctx.lineJoin = ctx.lineCap = 'round';
    tracePath(s, t);
    ctx.strokeStyle = s.id === me ? '#ffffff' : '#0e2b24';
    ctx.lineWidth = s.id === me ? 1.12 : 0.98;
    ctx.stroke();
    if (s.id === me) {
      ctx.strokeStyle = '#0e2b24';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.76;
    ctx.stroke();
    if (banded) {
      ctx.lineCap = 'butt';
      ctx.setLineDash([0.4, 0.8]);
      ctx.lineDashOffset = -0.8;
      ctx.strokeStyle = '#17362ecc';
      ctx.stroke();
      ctx.setLineDash([]);
    }
    drawHead(s, t, color);
  }

  function drawHead(s, t, color) {
    const [x, y] = headOf(s, t);
    const [hx, hy] = xy(s.body[0]);
    const [nx, ny] = xy(s.body[1]);
    const [dx, dy] = s.id === me && heading ? FACING[heading] : [hx - nx, hy - ny];
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 0.5, 0, Math.PI * 2);
    ctx.fill();
    for (const side of [-1, 1]) {
      const ex = x + dx * 0.14 - dy * 0.24 * side;
      const ey = y + dy * 0.14 + dx * 0.24 * side;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex, ey, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0b1f1a';
      ctx.beginPath();
      ctx.arc(ex + dx * 0.07, ey + dy * 0.07, 0.11, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBurst({ body, color }, t) {
    ctx.globalAlpha = 1 - t;
    ctx.fillStyle = color;
    body.forEach((cell, i) => {
      const [x, y] = xy(cell);
      const angle = i * 2.4;
      ctx.beginPath();
      ctx.arc(x + Math.cos(angle) * t * 1.4, y + Math.sin(angle) * t * 1.4, 0.38 * (1 - t * 0.6), 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  function label(text, x, y, px, cell, color) {
    ctx.font = `800 ${px / cell}px ui-rounded, "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5 / cell;
    ctx.strokeStyle = '#0e2b24';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function drawName(s, t, cell) {
    const [x, y] = headOf(s, t);
    const isMe = s.id === me;
    const above = y > 2 ? y - 0.95 : y + 1.7;
    ctx.globalAlpha = isMe ? 1 : 0.85;
    label(isMe ? 'You' : nameOf(s.id), Math.min(model.width - 1.5, Math.max(1.5, x)), above, isMe ? 15 : 12, cell, isMe ? '#ffffff' : skinOf(s.id).color);
    ctx.globalAlpha = 1;
  }

  function drawPopup({ text, cell: at }, t, cell) {
    const [x, y] = xy(at);
    ctx.globalAlpha = Math.min(1, 2 - t * 2);
    label(text, x + 1.2, y - 0.3 - (calm.matches ? 0 : t * 1.6), 18, cell, '#ffd24a');
    ctx.globalAlpha = 1;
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
