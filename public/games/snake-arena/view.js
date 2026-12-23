import { colorOf } from '../../palette.js';
import { createModel, applyDelta } from './model.js';
import { styles } from './styles.js';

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
const CRASH_NOTE_MS = 2500;

// The room's colours, with bands from the 13th seat on: easier to tell apart.
const skin = (seat) => ({ color: colorOf(seat), banded: seat % 24 >= 12 });
const sides = new Map(); // the darker underside of every colour
function sideOf(hex) {
  if (!sides.has(hex)) {
    const [r, g, b] = [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) / 2));
    sides.set(hex, `rgb(${r} ${g} ${b})`);
  }
  return sides.get(hex);
}

const ordinal = (n) => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return n + (teen ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th');
};
const points = (n) => `${n} ${n === 1 ? 'point' : 'points'}`;

export const view = {
  about: 'Everyone shares one arena. Collect orbs to grow and make the others run into you. The host decides what a crash means, or leaves it to chance: you are out and the last snake wins the round, or you come back three seconds later.',
  scoring: 'With knockout rounds: one point for every snake you outlast, one more if it crashed into you, three for the last snake. With comebacks: one point for an orb, five for a golden one, five when someone crashes into you.',
  options: [
    { key: 'crash', label: 'If you crash', values: ['Random', 'You are out', 'You come back'] },
    { key: 'minutes', label: 'Minutes', values: [2, 3, 5] },
  ],
  createView,
};

// me is null on the big screen: it shows the whole arena and steers nothing.
function createView({ root, me, room, send }) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  root.innerHTML = `
    <style>${styles}</style>
    <div class="snake">
      <div class="snake-hud">
        <p class="snake-clock"></p><p class="snake-mine"></p><p class="snake-place"></p><p class="snake-status"></p>
      </div>
      <div class="snake-stage">
        <canvas></canvas>
        <div class="snake-message" role="status" hidden></div>
      </div>
      <ol class="snake-board"></ol>
    </div>`;
  const $ = (name) => root.querySelector(name);
  const [clock, mine, place, status, stage, canvas, message, board] = [
    '.snake-clock', '.snake-mine', '.snake-place', '.snake-status', '.snake-stage', 'canvas', '.snake-message', '.snake-board'].map($);
  const ctx = canvas.getContext('2d');

  let people = new Map();
  let model = null;
  let before = new Map(); // where each head and tail was one tick ago
  let tickedAt = 0;
  let heading = null; // my latest key, so the eyes react before the server does
  let crash = null; // { text, at } while I am out
  let watching = null; // whose snake the camera follows while I am out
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
      ground = camera = heading = crash = watching = null;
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
      watching = by;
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
    if (left === null) clock.textContent = 'Get ready';
    else if (model.knockout && left === 0) clock.textContent = 'Last round';
    else clock.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    clock.toggleAttribute('data-hurry', left !== null && left <= 15);

    const ranking = model.standings ?? [...model.snakes.values()].sort((a, b) => b.score - a.score);
    const myIndex = ranking.findIndex((s) => s.id === me);
    if (myIndex >= 0) {
      const score = ranking[myIndex].score;
      const rank = 1 + ranking.findIndex((s) => s.score === score);
      mine.textContent = points(score);
      place.textContent = score ? `${ordinal(rank)} of ${ranking.length}` : '';
    }
    showStatus();
    showBoard(ranking);
    showMessage(ranking);
  }

  const isIn = (id) => Boolean(model.snakes.get(id)?.body.length);

  // Knockout only: who is still in, and what the walls are doing.
  function showStatus() {
    if (!model.knockout) return;
    const count = [...model.snakes.keys()].filter(isIn).length;
    const parts = [`Round ${model.round}`];
    if (model.phase === 'playing') {
      if (me !== null && !isIn(me)) parts.push(crash ? 'You are out' : 'You join next round');
      parts.push(`${count} left`);
      if (model.inset) parts.push('Walls closing in');
    }
    status.textContent = parts.join(' · ');
    status.toggleAttribute('data-alert', model.phase === 'playing' && model.inset > 0);
  }

  function row(s, rank) {
    const li = document.createElement('li');
    li.className = 'snake-row';
    li.toggleAttribute('data-me', s.id === me);
    li.toggleAttribute('data-away', people.get(s.id)?.online === false);
    li.toggleAttribute('data-out', model.knockout && model.phase === 'playing' && !isIn(s.id));
    const swatch = document.createElement('i');
    const { color, banded } = skinOf(s.id);
    swatch.className = 'snake-skin';
    swatch.style.background = banded ? `linear-gradient(90deg, ${color} 35%, #1b2329 35% 65%, ${color} 65%)` : color;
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
    const key = ranking.map((s) => `${s.id}:${s.score}:${isIn(s.id)}`).join();
    if (key === boardKey) return;
    boardKey = key;
    board.replaceChildren(...ranking.map((s, i) => row(s, i + 1)));
  }

  function showMessage(ranking) {
    let title = '';
    let text = '';
    if (model.phase === 'countdown') {
      title = String(Math.max(1, model.secondsLeft));
      if (me === null) text = 'Get ready';
      else text = matchMedia('(pointer: coarse)').matches ? 'Swipe to steer' : 'Steer with the arrow keys or WASD';
      text = `${model.knockout ? 'One crash and you are out' : 'Crash and you come back'}. ${text}.`;
    } else if (model.phase === 'over' && model.knockout) {
      if (model.winner === null) title = 'Nobody survived';
      else title = model.winner === me ? 'You win the round' : `${nameOf(model.winner)} wins the round`;
      text = model.secondsLeft > 0 ? 'Next round in a moment' : 'That was the last round';
    } else if (model.phase === 'over') {
      const top = ranking.filter((s) => s.score === ranking[0]?.score);
      title = "Time's up";
      if (top.length === 1) text = top[0].id === me ? 'You win!' : `${nameOf(top[0].id)} wins`;
      else text = "It's a tie";
    } else if (crash && model.knockout) {
      if (performance.now() - crash.at < CRASH_NOTE_MS) [title, text] = [crash.text, 'You are out'];
    } else if (crash) {
      const seconds = Math.ceil(model.respawnSeconds - (performance.now() - crash.at) / 1000);
      title = crash.text;
      text = seconds > 0 ? `Back in ${seconds}` : 'Back in a moment';
    }
    const key = title + text;
    if (key === messageKey) return;
    messageKey = key;
    message.hidden = !title;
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

  // In a knockout, follow another snake once I am out: whoever stopped me, then the leader.
  function watch() {
    if (!model.knockout) return null;
    if (!isIn(watching)) {
      const living = [...model.snakes.values()].filter((s) => s.body.length);
      watching = living.sort((a, b) => b.body.length - a.body.length)[0]?.id ?? null;
    }
    return watching;
  }

  // Shows the whole arena if it fits, otherwise the part around my snake.
  function look(w, h, t) {
    const fit = Math.min(w / (model.width + 0.8), h / (model.height + 1.2));
    if (fit >= SMALLEST_CELL || me === null) {
      return { cell: fit, x: (w - fit * model.width) / 2, y: Math.min(fit * 0.4, h - fit * model.height) };
    }
    const cell = FOLLOW_CELL;
    const followed = model.snakes.get(isIn(me) ? me : watch());
    const target = followed ? headOf(followed, t) : camera ?? [model.width / 2, model.height / 2];
    camera = camera ? between(camera, target, calm.matches ? 1 : 0.18) : target;
    const slide = (size, cells, center) => {
      const full = cells * cell;
      return full <= size ? (size - full) / 2 : Math.min(0, Math.max(size - full, size / 2 - center * cell));
    };
    return { cell, x: slide(w, model.width, camera[0]), y: slide(h, model.height, camera[1]) };
  }

  // The floor never changes, so it is painted once per size.
  function drawGround(scale) {
    const { width, height } = model;
    if (ground?.scale !== scale) {
      const image = document.createElement('canvas');
      image.width = Math.ceil(width * scale);
      image.height = Math.ceil(height * scale);
      const g = image.getContext('2d');
      g.scale(scale, scale);
      g.fillStyle = '#121b21';
      g.fillRect(0, 0, width, height);
      const light = (x, y, r, color) => {
        const glow = g.createRadialGradient(x, y, 0, x, y, r);
        glow.addColorStop(0, color);
        glow.addColorStop(1, color.slice(0, 7) + '00');
        g.fillStyle = glow;
        g.fillRect(0, 0, width, height);
      };
      light(width * 0.12, height, width * 0.6, '#007aa570');
      light(width * 0.9, 0, width * 0.45, '#f1824338');
      g.strokeStyle = '#7fd4f0';
      for (const [every, alpha] of [[1, 0.07], [5, 0.13]]) {
        g.globalAlpha = alpha;
        g.lineWidth = every === 1 ? 0.05 : 0.07;
        g.beginPath();
        for (let x = every; x < width; x += every) { g.moveTo(x, 0); g.lineTo(x, height); }
        for (let y = every; y < height; y += every) { g.moveTo(0, y); g.lineTo(width, y); }
        g.stroke();
      }
      ground = { scale, image };
    }
    ctx.fillStyle = '#0a3c50'; // the slab's front edge gives the arena depth
    ctx.fillRect(-0.12, height, width + 0.24, 0.55);
    ctx.drawImage(ground.image, 0, 0, ground.image.width / scale, ground.image.height / scale);
    // Closed walls stay visible as a dark, warm rim around what is left.
    const inset = Math.min(model.inset, width / 2, height / 2);
    if (inset) {
      ctx.fillStyle = '#2a120bd9';
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.rect(inset, inset, width - 2 * inset, height - 2 * inset);
      ctx.fill('evenodd');
    }
    ctx.lineJoin = 'round';
    const wall = inset ? ['#f1824333', '#f1824366', '#ffd9c2'] : ['#45c1f526', '#45c1f54d', '#bfeeff'];
    [0.7, 0.36, 0.14].forEach((w, i) => {
      ctx.strokeStyle = wall[i];
      ctx.lineWidth = w;
      ctx.strokeRect(inset, inset, width - 2 * inset, height - 2 * inset);
    });
  }

  function drawFood(at, kind, now) {
    const [x, y] = xy(at);
    const golden = kind === 'golden';
    const float = calm.matches ? 0 : Math.sin(now / 320 + at) * 0.06;
    const r = golden ? 0.5 : 0.34;
    const top = y - 0.1 + float;
    circle(x, y + 0.34, r * 0.8, '#00000059');
    circle(x, top, r * 2, golden ? '#ffd54a2e' : '#f1824329');
    circle(x, top + 0.08, r, golden ? '#b9821a' : '#a9471d');
    circle(x, top, r * 0.94, golden ? '#ffd54a' : '#f18243');
    circle(x - r * 0.3, top - r * 0.34, r * 0.3, '#ffffffd9');
    if (golden) {
      ctx.strokeStyle = '#fff2c4';
      ctx.lineWidth = 0.07;
      ctx.beginPath();
      ctx.ellipse(x, top, 0.85, 0.28, -0.35, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function circle(x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const headOf = (s, t) => {
    const was = before.get(s.id);
    return was ? between(xy(was.head), xy(s.body[0]), t) : xy(s.body[0]);
  };

  function tracePath(s, t, lift) {
    const was = before.get(s.id);
    const to = ([x, y]) => ctx.lineTo(x, y + lift);
    ctx.beginPath();
    to(headOf(s, t));
    for (const cell of s.body.slice(1)) to(xy(cell));
    if (was && was.tail !== s.body.at(-1)) to(between(xy(was.tail), xy(s.body.at(-1)), t));
  }

  // A tube lit from above: shadow, glow, dark underside, colour, shine.
  function drawSnake(s, t) {
    const { color, banded } = skinOf(s.id);
    const mine = s.id === me;
    const layer = (width, lift, style) => {
      tracePath(s, t, lift);
      ctx.lineWidth = width;
      ctx.strokeStyle = style;
      ctx.stroke();
    };
    ctx.lineJoin = ctx.lineCap = 'round';
    layer(0.8, 0.36, '#00000066');
    layer(mine ? 1.7 : 1.3, 0, `${color}${mine ? '40' : '26'}`);
    if (mine) layer(1.06, 0.04, '#ffffff');
    layer(0.78, 0.12, sideOf(color));
    layer(0.72, -0.04, color);
    if (banded) {
      ctx.lineCap = 'butt';
      ctx.setLineDash([0.4, 0.8]);
      ctx.lineDashOffset = -0.8;
      layer(0.72, -0.04, '#151a1ed9');
      ctx.setLineDash([]);
      ctx.lineCap = 'round';
    }
    layer(0.13, -0.22, '#ffffff8c');
    drawHead(s, t, color);
  }

  function drawHead(s, t, color) {
    const [x, y] = headOf(s, t);
    const [hx, hy] = xy(s.body[0]);
    const [nx, ny] = xy(s.body[1]);
    const [dx, dy] = s.id === me && heading ? FACING[heading] : [hx - nx, hy - ny];
    circle(x, y + 0.12, 0.52, sideOf(color));
    circle(x, y - 0.04, 0.5, color);
    circle(x - 0.14, y - 0.24, 0.14, '#ffffff8c');
    for (const side of [-1, 1]) {
      const ex = x + dx * 0.16 - dy * 0.24 * side;
      const ey = y - 0.04 + dy * 0.16 + dx * 0.24 * side;
      circle(ex, ey, 0.2, '#ffffff');
      circle(ex + dx * 0.07, ey + dy * 0.07, 0.11, '#0b1013');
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
    ctx.font = `700 ${px / cell}px 'Albert Sans', system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5 / cell;
    ctx.strokeStyle = '#0f1317d9';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  const offScreen = (x, y) => {
    const m = ctx.getTransform();
    const [sx, sy] = [m.a * x + m.e, m.d * y + m.f];
    return sx < 0 || sy < 0 || sx > canvas.width || sy > canvas.height;
  };

  function drawName(s, t, cell) {
    const [x, y] = headOf(s, t);
    const isMe = s.id === me;
    if (offScreen(x, y)) return;
    const above = y > 2 ? y - 0.95 : y + 1.7;
    ctx.globalAlpha = isMe ? 1 : 0.85;
    label(isMe ? 'You' : nameOf(s.id), Math.min(model.width - 1.5, Math.max(1.5, x)), above, isMe ? 15 : 12, cell, isMe ? '#ffffff' : skinOf(s.id).color);
    ctx.globalAlpha = 1;
  }

  function drawPopup({ text, cell: at }, t, cell) {
    const [x, y] = xy(at);
    ctx.globalAlpha = Math.min(1, 2 - t * 2);
    label(text, x + 1.2, y - 0.3 - (calm.matches ? 0 : t * 1.6), 18, cell, '#ffb487');
    ctx.globalAlpha = 1;
  }

  // ---- steering ----

  function steer(dir) {
    if (me === null || model?.phase === 'over') return;
    heading = dir;
    send({ dir });
  }

  function onKey(event) {
    const dir = KEYS[event.code];
    if (!dir || me === null || event.ctrlKey || event.metaKey || event.altKey) return;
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
