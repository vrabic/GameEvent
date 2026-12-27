import { colorOf } from '../../palette.js';
import {
  PROP_BOX, TALL, TILT, createAlbum, drawFigure, drawMask, drawProp, paintGround, propLine,
} from './art.js';
import {
  CATCH_PAY, DIRECTIONS, ERRAND_MS, MISS_COST, PLACE_RADIUS, REACH, SPEED, STAND, STEP_MS, placeAt,
} from './rules.js';
import { createSound } from './sound.js';
import { CSS } from './style.js';

const DELAY_MS = 90; // the picture runs a little behind, so every turn is known in time
const HOLD_MS = 260; // a longer press steers instead of naming a target
const HIT_MS = 2600;
const MISS_MS = 2000;
const SMALLEST = 0.52; // below this the whole square no longer fits, and the picture follows
const FOLLOWING = 0.78;
const TAU = Math.PI * 2;
const KEYS = {
  ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
};

export const view = {
  about: 'You are one figure in a crowd of computer figures. Walk like they do, run secret errands, and unmask the other real players before they spot you.',
  scoring: `Errands bring 10 to 30 points, unmasking a player ${CATCH_PAY}. Accusing a computer figure costs ${MISS_COST}.`,
  options: [{ key: 'minutes', label: 'Minutes', values: [3, 4, 6] }],
  createView,
};

function add(parent, tag, className = '', text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}

function createView({ root, me, room, send }) {
  const watching = me === null;
  add(root, 'style').textContent = CSS;
  const page = add(root, 'div', `crowd${watching ? ' watching' : ''}`);
  const canvas = add(page, 'canvas', 'field');
  canvas.setAttribute('aria-label', 'The square and its crowd');
  const g = canvas.getContext('2d');
  const font = getComputedStyle(page).fontFamily;
  const top = add(page, 'div', 'top');
  const timeBox = add(top, 'div', 'panel pill time');
  const timeText = add(timeBox, 'b');
  const pointsBox = add(top, 'div', 'panel pill');
  const pointsText = add(pointsBox, 'b', '', '0');
  add(pointsBox, 'span', '', 'points');
  const soundButton = add(top, 'button', 'sound');
  const callBox = add(page, 'div', 'panel call');
  callBox.setAttribute('role', 'status');
  const callTitle = add(callBox, 'b');
  const callText = add(callBox, 'span');
  const feed = add(page, 'div', 'feed');
  const dock = add(page, 'div', 'dock');
  const errandBox = add(dock, 'div', 'panel errand');
  const errandPicture = add(errandBox, 'canvas');
  const errandWords = add(errandBox, 'div');
  const errandTitle = add(errandWords, 'b');
  const errandText = add(errandWords, 'span');
  const unmaskButton = add(dock, 'button', 'unmask');
  unmaskButton.type = soundButton.type = 'button';
  const outBox = add(page, 'div', 'panel out');
  const outTitle = add(outBox, 'b');
  const outText = add(outBox, 'span');
  const finalBox = add(page, 'div', 'panel final');
  const finalTitle = add(finalBox, 'b');
  const finalText = add(finalBox, 'span');
  const boardBox = add(page, 'div', 'panel board');
  const rules = add(page, 'div', 'panel rules');
  const rulesTitle = add(rules, 'h2');
  add(rulesTitle, 'span', '', watching ? 'Who is real?' : 'You wear the orange ring');
  const countText = add(rulesTitle, 'output');
  const touch = matchMedia('(pointer: coarse)').matches;
  const list = add(rules, 'ol');
  for (const [title, text] of [
    ['Blend in', `Computer figures stroll, stop and wait. Do the same. ${watching ? '' : touch ? 'Tap the ground to walk.' : 'Click the ground or use WASD to walk.'}`],
    ['Run your errands', 'Stand at the place you are told for 2 seconds. The longer nobody unmasks you, the more it pays.'],
    ['Unmask the others', `${touch ? 'Tap' : 'Click'} a figure close to you. A real player brings ${CATCH_PAY} points, a computer figure costs ${MISS_COST}.`],
  ]) {
    const item = add(list, 'li');
    add(item, 'b', '', title);
    add(item, 'span', '', text);
  }
  pointsBox.hidden = dock.hidden = soundButton.hidden = watching;
  boardBox.hidden = callBox.hidden = outBox.hidden = finalBox.hidden = true;

  const sound = createSound();
  const labelSound = () => { soundButton.textContent = sound.muted ? 'Sound off' : 'Sound on'; };
  labelSound();
  soundButton.addEventListener('click', () => { sound.toggle(); labelSound(); soundButton.blur(); });

  const album = createAlbum();
  let people = new Map(room.players.map((p) => [p.id, p]));
  const nameOf = (id) => people.get(id)?.name ?? 'Someone';
  const seatColor = (id) => colorOf(people.get(id)?.color ?? 0);

  let square = null;
  let ground = null; // { canvas, ratio }
  let figures = []; // { look, path: [{ n, x, y, d }], facing, gone, effect }
  let clock = null; // local time of step 0
  let phase = 'countdown';
  let phaseEnds = 0;
  let call = null; // { kind, place, from, until } in local time
  let mine = null; // what only this player is told
  let restEnds = 0;
  let outEnds = 0;
  let chosen = null; // index of the figure to unmask
  let chosenAt = 0;
  let stoodSince = null;
  let target = null; // where the last tap went
  let floats = []; // points that rise from the own figure
  let end = null;
  let lastBeep = 0;
  let camera = null; // { x, y, scale }

  // ---- messages

  const handlers = {
    sync(m) {
      square = m.square;
      ground = null;
      clock = performance.now() - m.n * STEP_MS;
      figures = m.figures.map(([x, y, d, look, gone]) => ({ look, path: [{ n: m.n, x, y, d }], facing: d === STAND ? 2 : d, gone: gone === 1, effect: null }));
      phase = m.phase;
      phaseEnds = performance.now() + m.ms;
      chosen = null;
      call = null;
      if (m.call) handlers.call(m.call);
      showBoard(m.board);
      if (m.end) reveal(m.end);
      camera = null;
    },
    go(m) { phase = 'playing'; phaseEnds = performance.now() + m.ms; sound.beep(true); },
    m({ n, f }) {
      followClock(n);
      for (let i = 0; i < f.length; i += 4) {
        const { path } = figures[f[i]];
        path.push({ n, x: f[i + 1], y: f[i + 2], d: f[i + 3] });
        if (path.length > 8) path.shift();
      }
    },
    new({ n, i, x, y, look }) {
      figures[i] = { look, path: [{ n, x, y, d: STAND }], facing: 2, gone: false, effect: null, since: performance.now() };
      if (chosen === i) chosen = null;
    },
    you(m) {
      const before = mine;
      mine = m;
      const now = performance.now();
      restEnds = now + m.rest;
      outEnds = m.figure === null ? now + m.out : 0;
      if (before?.figure !== m.figure) { stoodSince = null; target = null; chosen = null; }
      if (before?.errand !== m.errand) stoodSince = null;
      if (m.earned) floats.push({ text: m.earned > 0 ? `+${m.earned}` : `−${-m.earned}`, good: m.earned > 0, at: now });
      showErrand();
    },
    call(m) {
      const now = performance.now();
      call = { kind: m.kind, place: m.place, from: now + m.in, until: now + m.ms };
      if (m.kind === 'gather') sound.gather(); else sound.beep(false);
    },
    hit({ i, x, y, who, by, board }) {
      figures[i].path = [{ n: 0, x, y, d: STAND }];
      figures[i].effect = { kind: 'hit', who, at: performance.now() };
      if (chosen === i) chosen = null;
      news(`${by === me ? 'You' : nameOf(by)} unmasked ${who === me ? 'you' : nameOf(who)}`, by === me || who === me);
      sound.hit();
      showBoard(board);
    },
    miss({ i, by }) {
      figures[i].effect = { kind: 'miss', at: performance.now() };
      if (chosen === i) chosen = null;
      news(`${by === me ? 'You' : nameOf(by)} accused a computer figure`, by === me);
      sound.miss();
    },
    board({ board }) { showBoard(board); },
    over(m) {
      phase = 'over';
      call = null;
      figures.forEach((f, i) => { f.path = [{ n: 0, x: m.figures[i * 2], y: m.figures[i * 2 + 1], d: STAND }]; f.effect = null; });
      reveal(m.end);
      sound.end();
    },
  };

  // Follow the quickest messages, and only slowly give in to late ones.
  function followClock(n) {
    const start = performance.now() - n * STEP_MS;
    clock = clock === null || start < clock ? start : clock + (start - clock) * 0.02;
  }

  function reveal(list) {
    end = new Map(list.filter((e) => e.figure !== null).map((e) => [e.figure, e.id]));
    chosen = null;
    const best = list.filter((e) => e.points === list[0]?.points);
    finalTitle.textContent = 'The masks come off';
    finalText.textContent = best.length === 1
      ? `${best[0].id === me ? 'You win' : `${nameOf(best[0].id)} wins`} with ${best[0].points} points.`
      : `${best.map((e) => nameOf(e.id)).join(' and ')} share the win.`;
    const own = list.find((e) => e.id === me);
    if (own) finalText.textContent += ` You: ${own.errands} ${own.errands === 1 ? 'errand' : 'errands'}, ${own.catches} unmasked, caught ${own.caught} ${own.caught === 1 ? 'time' : 'times'}.`;
  }

  function news(text, about) {
    const line = add(feed, 'div', about ? 'mine' : '', text);
    while (feed.children.length > 3) feed.firstChild.remove();
    setTimeout(() => line.remove(), 5000);
  }

  function showBoard(board) {
    if (!watching) return;
    boardBox.replaceChildren();
    for (const [id, catches] of board.filter(([, n]) => n > 0).slice(0, 5)) {
      const entry = add(boardBox, 'span', '', nameOf(id));
      entry.style.setProperty('--seat', seatColor(id));
      add(entry, 'b', '', String(catches));
    }
  }

  let shownErrand = '';
  function showErrand() {
    pointsText.textContent = String(mine.points).replace('-', '−');
    if (mine.errand === null || !square) return;
    errandTitle.textContent = `Go to ${square.places[mine.errand].name}`;
    errandText.textContent = `Stand there for 2 seconds: +${mine.pay}`;
    if (shownErrand === mine.errand) return;
    shownErrand = mine.errand;
    errandPicture.width = errandPicture.height = 128;
    const p = errandPicture.getContext('2d');
    const size = 128 / PROP_BOX[3];
    p.scale(size, size);
    const small = createAlbum();
    small.resize(size);
    drawProp(p, small, mine.errand, -PROP_BOX[0], -PROP_BOX[1]);
  }

  // ---- where everybody is

  function placeOf(f, at) {
    let leg = f.path[0];
    for (const next of f.path) if (next.n <= at) leg = next;
    const steps = Math.max(0, at - leg.n) * SPEED;
    if (leg.d !== STAND) f.facing = leg.d;
    return { x: leg.x + DIRECTIONS[leg.d][0] * steps, y: leg.y + DIRECTIONS[leg.d][1] * steps, d: leg.d };
  }
  const stepNow = () => (performance.now() - DELAY_MS - clock) / STEP_MS;
  const ownFigure = () => (mine && mine.figure !== null ? figures[mine.figure] : null);
  const canChoose = (i) => i !== mine?.figure && !figures[i].gone && figures[i].effect?.kind !== 'hit';

  // ---- controls

  function unmask() {
    if (chosen === null || !inReach(chosen) || performance.now() < restEnds || phase !== 'playing') return;
    send({ unmask: chosen });
    restEnds = performance.now() + 800; // until the server answers
  }

  function inReach(i) {
    const own = ownFigure();
    if (!own) return false;
    const at = stepNow();
    const a = placeOf(own, at);
    const b = placeOf(figures[i], at);
    return Math.hypot(a.x - b.x, a.y - b.y) <= REACH;
  }

  const toSquare = (event) => {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left - camera.x) / camera.scale, y: (event.clientY - rect.top - camera.y) / camera.scale };
  };

  function figureAt(point) {
    const at = stepNow();
    let best = null;
    let nearest = 1;
    const slack = Math.max(1, 0.75 / camera.scale) * (touch ? 1.15 : 1);
    figures.forEach((f, i) => {
      if (!canChoose(i) || !inReach(i)) return;
      const p = placeOf(f, at);
      const off = Math.hypot((point.x - p.x) / (20 * slack), (point.y - (p.y * TILT - TALL * 0.48)) / (42 * slack));
      if (off < nearest) { nearest = off; best = i; }
    });
    return best;
  }

  let press = null; // { id, event, at, timer, steering }
  let heading = null; // direction last sent while steering

  function steer(d) {
    if (d === heading) return;
    heading = d;
    target = null;
    send({ d });
  }

  function steerTowards(point) {
    const own = ownFigure();
    if (!own) return;
    const p = placeOf(own, stepNow());
    const dx = point.x - p.x;
    const dy = point.y / TILT - p.y;
    if (Math.hypot(dx, dy) < 26) return;
    const angle = (Math.atan2(dy, dx) / (Math.PI / 4) + 8) % 8;
    // Keeps its direction near the border between two, so it does not flicker.
    if (heading !== null && heading !== STAND && Math.abs(((angle - heading + 12) % 8) - 4) < 0.68) return;
    steer(Math.round(angle) % 8);
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (watching || !camera || event.button !== 0 || press || !ownFigure() || phase !== 'playing') return;
    const point = toSquare(event);
    const hit = figureAt(point);
    if (hit !== null) {
      if (hit === chosen && performance.now() - chosenAt > 350) unmask();
      else if (hit !== chosen) { chosen = hit; chosenAt = performance.now(); }
      return;
    }
    canvas.setPointerCapture(event.pointerId);
    press = { id: event.pointerId, event, at: performance.now(), steering: false };
    press.timer = setInterval(() => {
      if (!press || performance.now() - press.at < HOLD_MS) return;
      press.steering = true;
      heading ??= STAND;
      steerTowards(toSquare(press.event));
    }, 60);
    target = { x: point.x, y: point.y / TILT, at: performance.now() };
    heading = null;
    send({ x: Math.round(target.x), y: Math.round(target.y) });
  });
  canvas.addEventListener('pointermove', (event) => { if (press?.id === event.pointerId) press.event = event; });
  function release(event) {
    if (!press || press.id !== event.pointerId) return;
    clearInterval(press.timer);
    if (press.steering && heading !== null && heading !== STAND) steer(STAND);
    heading = null;
    press = null;
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  unmaskButton.addEventListener('pointerdown', (event) => { event.preventDefault(); unmask(); });
  unmaskButton.addEventListener('click', (event) => { if (event.detail === 0) unmask(); }); // from the keyboard
  page.addEventListener('pointerdown', sound.unlock, true);

  const held = new Set();
  function steerByKeys() {
    if (!ownFigure() || phase !== 'playing') return;
    let x = 0;
    let y = 0;
    for (const code of held) { x += KEYS[code][0]; y += KEYS[code][1]; }
    const [sx, sy] = [Math.sign(x), Math.sign(y)];
    steer(DIRECTIONS.findIndex(([u, v]) => Math.sign(u) === sx && Math.sign(v) === sy));
    if (!held.size) heading = null;
  }
  function chooseNearest() {
    const own = ownFigure();
    if (!own) return;
    const at = stepNow();
    const from = placeOf(own, at);
    let nearest = Infinity;
    figures.forEach((f, i) => {
      if (!canChoose(i) || !inReach(i)) return;
      const p = placeOf(f, at);
      const far = Math.hypot(p.x - from.x, p.y - from.y);
      if (far < nearest) { nearest = far; chosen = i; }
    });
  }
  function onKeyDown(event) {
    sound.unlock();
    if (watching || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, select, button')) return;
    if (KEYS[event.code]) {
      event.preventDefault();
      if (event.repeat) return;
      held.add(event.code);
      steerByKeys();
    } else if (event.code === 'Space') {
      event.preventDefault();
      if (event.repeat) return;
      if (chosen !== null && inReach(chosen)) unmask(); else chooseNearest();
    }
  }
  const onKeyUp = (event) => { if (held.delete(event.code)) steerByKeys(); };
  const onBlur = () => { if (held.size) { held.clear(); steerByKeys(); } };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  // ---- the camera

  let width = 0;
  let height = 0;
  let density = 1;
  function resize() {
    width = page.clientWidth;
    height = page.clientHeight;
    density = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * density));
    canvas.height = Math.max(1, Math.round(height * density));
    camera = null;
  }
  const observer = new ResizeObserver(resize);
  observer.observe(page);
  resize();

  function aim(at) {
    const tall = height > 480;
    const narrow = width <= 560;
    const intro = phase === 'countdown';
    const roomLeft = intro && !narrow ? Math.min(watching ? 640 : 430, width * 0.45) : 0; // the rules stand there
    const above = tall ? 58 : 6;
    const below = watching ? 70 : intro ? (narrow ? 330 : 12) : tall ? (narrow ? 150 : 92) : 60;
    const w = width - roomLeft;
    const h = height - above - below;
    const deep = square.height * TILT + 14;
    const rise = 70; // figures and stalls at the far edge stick out
    const whole = Math.min(w / (square.width + 24), h / (deep + rise));
    const follow = !watching && phase !== 'over' && whole < SMALLEST;
    const scale = follow ? FOLLOWING : Math.min(whole, 1.25);
    let focus = { x: square.width / 2, y: (deep - rise) / 2 };
    const own = ownFigure();
    if (follow && own) { const p = placeOf(own, at); focus = { x: p.x, y: p.y * TILT - 20 }; }
    else if (follow && camera?.focus) focus = camera.focus;
    const keep = (value, size, from, to) => { // no more empty ground at the sides than needed
      const half = size / scale / 2;
      return to - from <= half * 2 ? (from + to) / 2 : Math.max(from + half, Math.min(to - half, value));
    };
    focus = { x: keep(focus.x, w, -14, square.width + 14), y: keep(focus.y, h, -rise, deep) };
    const next = { x: w / 2 - focus.x * scale, y: above + h / 2 - focus.y * scale, scale, focus };
    if (!camera) camera = next;
    else {
      const ease = 0.14;
      for (const key of ['x', 'y', 'scale']) camera[key] += (next[key] - camera[key]) * ease;
      camera.focus = next.focus;
    }
    const ratio = Math.min(3, Math.ceil(scale * density * 4) / 4);
    album.resize(ratio);
    if (!ground || ground.ratio !== Math.min(1.5, ratio)) ground = { ratio: Math.min(1.5, ratio), canvas: paintGround(square, Math.min(1.5, ratio), font) };
  }

  // ---- the picture

  function ring(x, y, r, color, line, dash = []) {
    g.beginPath();
    g.ellipse(x, y * TILT, r, r * TILT, 0, 0, TAU);
    g.setLineDash(dash);
    g.lineWidth = line;
    g.strokeStyle = color;
    g.stroke();
    g.setLineDash([]);
  }

  function tag(text, x, y, color, dark = true) {
    const size = Math.max(15, 13 / camera.scale);
    g.font = `600 ${size}px ${font}`;
    const wide = g.measureText(text).width + size * 1.1;
    const left = Math.max((8 - camera.x) / camera.scale, Math.min((width - 8 - camera.x) / camera.scale - wide, x - wide / 2));
    g.fillStyle = color;
    g.beginPath(); g.roundRect(left, y - size * 1.5, wide, size * 1.5, size * 0.5); g.fill();
    g.fillStyle = dark ? '#151a1e' : '#fff';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, left + wide / 2, y - size * 0.72);
    g.textBaseline = 'alphabetic';
  }

  function beam(x, y, color, strength) {
    const light = g.createLinearGradient(0, y - 190, 0, y);
    light.addColorStop(0, `${color}00`);
    light.addColorStop(1, color);
    g.globalAlpha = strength;
    g.fillStyle = light;
    g.beginPath(); g.moveTo(x - 34, y - 190); g.lineTo(x + 34, y - 190); g.lineTo(x + 22, y); g.ellipse(x, y, 22, 9, 0, 0, Math.PI); g.closePath(); g.fill();
    g.globalAlpha = 1;
  }

  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  function draw(now) {
    const at = stepNow();
    aim(at);
    g.setTransform(density, 0, 0, density, 0, 0);
    g.clearRect(0, 0, width, height);
    g.translate(camera.x, camera.y);
    g.scale(camera.scale, camera.scale);
    g.drawImage(ground.canvas, -20, -20, ground.canvas.width / ground.ratio, ground.canvas.height / ground.ratio);

    const pulse = calm.matches ? 0.5 : (Math.sin(now / 260) + 1) / 2;
    if (call?.kind === 'gather') {
      const p = square.places[call.place];
      ring(p.x, p.y, PLACE_RADIUS + 8 + pulse * 10, '#8fdcf5', 5);
    }
    const spots = figures.map((f) => placeOf(f, at));
    const own = ownFigure();
    const here = own ? spots[mine.figure] : null;
    if (here && phase !== 'over') {
      const goal = square.places[mine.errand];
      ring(goal.x, goal.y, PLACE_RADIUS - 6 - pulse * 8, '#f18243', 6);
      ring(here.x, here.y, REACH, 'rgba(143,220,245,.5)', 2, [10, 10]);
      ring(here.x, here.y, 27, '#f18243', 5);
      const there = placeAt(square, here.x, here.y) === mine.errand;
      const standing = there && here.d === STAND && phase === 'playing';
      stoodSince = standing ? stoodSince ?? now : null;
      if (standing) {
        g.beginPath();
        g.ellipse(here.x, here.y * TILT, 36, 36 * TILT, 0, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, (now - stoodSince) / ERRAND_MS));
        g.lineWidth = 7; g.strokeStyle = '#fff'; g.stroke();
      }
      if (target && now - target.at < 500) ring(target.x, target.y, 6 + (now - target.at) / 28, `rgba(248,210,176,${1 - (now - target.at) / 500})`, 4);
    }
    if (chosen !== null) ring(spots[chosen].x, spots[chosen].y, 27, inReach(chosen) ? '#fff' : 'rgba(255,255,255,.4)', 5);
    if (end) for (const [i, id] of end) { ring(spots[i].x, spots[i].y, 26, seatColor(id), 5); }

    const things = square.places.map((p, i) => ({ y: propLine(p), prop: i }));
    figures.forEach((f, i) => { if (!f.gone) things.push({ y: spots[i].y, figure: i }); });
    things.sort((a, b) => a.y - b.y);
    for (const { y, prop, figure } of things) {
      if (prop !== undefined) {
        const { x } = square.places[prop];
        const hides = here && !end && here.y < y && here.y > y - 190 && Math.abs(here.x - x) < 78;
        g.globalAlpha = hides ? 0.4 : 1; // never lose sight of the own figure
        drawProp(g, album, prop, x, y * TILT);
        g.globalAlpha = 1;
        continue;
      }
      drawOne(figure, spots[figure], at, now);
    }

    // on top of everything
    if (here && phase !== 'over') {
      const bob = calm.matches ? 0 : pulse * 5;
      const y = here.y * TILT - TALL - 16 - bob;
      g.beginPath(); g.moveTo(here.x, y + 10); g.lineTo(here.x - 10, y - 5); g.lineTo(here.x + 10, y - 5); g.closePath();
      g.fillStyle = '#f18243'; g.strokeStyle = '#151a1e'; g.lineWidth = 2; g.stroke(); g.fill();
      if (placeAt(square, here.x, here.y) !== mine.errand) { // an arrow shows the way to the errand
        const goal = square.places[mine.errand];
        const way = Math.atan2(goal.y - here.y, goal.x - here.x);
        g.save();
        g.translate(here.x + Math.cos(way) * 60, (here.y + Math.sin(way) * 60) * TILT);
        g.rotate(Math.atan2((goal.y - here.y) * TILT, goal.x - here.x));
        g.beginPath(); g.moveTo(17, 0); g.lineTo(-9, -12); g.lineTo(-3, 0); g.lineTo(-9, 12); g.closePath();
        g.stroke(); g.fill();
        g.restore();
      }
      floats = floats.filter((f) => now - f.at < 1500);
      for (const f of floats) {
        const t = (now - f.at) / 1500;
        g.globalAlpha = Math.min(1, 2 - t * 2);
        g.font = `600 34px ${font}`; g.textAlign = 'center';
        g.lineWidth = 6; g.strokeStyle = '#151a1e'; g.fillStyle = f.good ? '#f8d2b0' : '#ff6a4d';
        g.strokeText(f.text, here.x, y - 14 - t * 46); g.fillText(f.text, here.x, y - 14 - t * 46);
        g.globalAlpha = 1;
      }
    }
    figures.forEach((f, i) => drawEffect(f, spots[i], now));
    if (end) {
      for (const [i, id] of [...end].sort((a, b) => spots[a[0]].y - spots[b[0]].y)) {
        tag(id === me ? 'You' : nameOf(id), spots[i].x, spots[i].y * TILT - TALL - 10, seatColor(id));
      }
    }

    if (call?.kind === 'freeze' && now >= call.from) { // a cold light over everything
      g.setTransform(density, 0, 0, density, 0, 0);
      const cold = g.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.35, width / 2, height / 2, Math.max(width, height) * 0.7);
      cold.addColorStop(0, 'rgba(143,220,245,0)'); cold.addColorStop(1, 'rgba(143,220,245,.4)');
      g.fillStyle = cold;
      g.fillRect(0, 0, width, height);
    }
  }

  function drawOne(i, p, at, now) {
    const f = figures[i];
    const walks = p.d !== STAND;
    const beat = Math.floor(at / 3 + i * 1.7) % 4;
    const frame = walks ? [1, 0, 2, 0][beat] : 0;
    const y = p.y * TILT - (walks && frame === 0 ? 2 : 0);
    let x = p.x;
    let alpha = 1;
    if (f.since) alpha = Math.min(1, (now - f.since) / 500);
    if (f.effect?.kind === 'hit') alpha = Math.max(0, Math.min(1, (HIT_MS - (now - f.effect.at)) / 500));
    if (f.effect?.kind === 'miss' && now - f.effect.at < 600 && !calm.matches) x += Math.sin(now / 28) * 3;
    if (end && !end.has(i)) alpha = 0.35;
    if (f.effect?.kind === 'hit' && alpha > 0) beam(x, y, seatColor(f.effect.who), 0.75 * alpha);
    if (end?.has(i)) beam(x, y, seatColor(end.get(i)), 0.6);
    if (alpha <= 0) return;
    g.globalAlpha = alpha;
    drawFigure(g, album, f.look, f.effect || end ? 2 : f.facing, frame, x, y);
    g.globalAlpha = 1;
  }

  function drawEffect(f, p, now) {
    if (!f.effect) return;
    const age = now - f.effect.at;
    const y = p.y * TILT;
    if (f.effect.kind === 'hit') {
      if (age > HIT_MS) { f.gone = true; f.effect = null; return; }
      const t = age / HIT_MS;
      if (!calm.matches) { g.globalAlpha = 1 - t; drawMask(g, p.x + t * 70, y - 60 - Math.sin(Math.min(1, t * 1.4) * Math.PI) * 90, t * 7, 1.3); g.globalAlpha = 1; }
      tag(f.effect.who === me ? 'You' : nameOf(f.effect.who), p.x, y - TALL - 10, seatColor(f.effect.who));
    } else if (age > MISS_MS) f.effect = null;
    else tag('Computer', p.x, y - TALL - 10, '#454c56', false);
  }

  // ---- panels

  const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  function drawPanels(now) {
    const left = Math.max(0, Math.ceil((phaseEnds - now) / 1000));
    rules.hidden = phase !== 'countdown';
    timeBox.hidden = phase !== 'playing';
    set(countText, String(left));
    set(timeText, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    timeBox.classList.toggle('last', left <= 10);
    if (phase === 'countdown' && left <= 3 && left !== lastBeep) { lastBeep = left; if (left) sound.beep(false); }
    finalBox.hidden = phase !== 'over';
    if (watching) boardBox.hidden = phase !== 'playing' || !boardBox.children.length;

    if (call && now >= call.until) { if (call.kind === 'freeze') sound.thaw(); call = null; }
    callBox.hidden = !call;
    if (call) {
      const frozen = call.kind === 'freeze' && now >= call.from;
      if (frozen && !call.rung) { call.rung = true; sound.freeze(); }
      callBox.classList.toggle('now', frozen);
      set(callTitle, call.kind === 'gather' ? `Everybody to ${square.places[call.place].name}`
        : frozen ? 'Freeze' : `Everybody freeze in ${Math.ceil((call.from - now) / 1000)}`);
      set(callText, frozen ? 'Who is still walking?' : watching ? 'Computer figures obey.' : 'Computer figures obey. Better do the same.');
    }

    if (watching) return;
    const playing = phase === 'playing';
    const out = playing && mine !== null && mine.figure === null;
    dock.hidden = !playing || out || !mine;
    outBox.hidden = !out;
    if (out) {
      set(outTitle, mine.by ? `${nameOf(mine.by)} unmasked you` : 'Finding you a disguise');
      set(outText, `New disguise in ${Math.max(1, Math.ceil((outEnds - now) / 1000))}`);
    }
    if (dock.hidden) return;
    const rest = Math.ceil((restEnds - now) / 1000);
    const ready = chosen !== null && inReach(chosen) && rest <= 0;
    unmaskButton.classList.toggle('lit', ready);
    set(unmaskButton, ready ? 'Unmask' : rest > 0 ? `Unmask again in ${rest}` : chosen !== null ? 'Too far away' : `${touch ? 'Tap' : 'Click'} a figure near you`);
  }

  let request = requestAnimationFrame(function frame() {
    request = requestAnimationFrame(frame);
    if (!square || !width || !height) return;
    draw(performance.now());
    drawPanels(performance.now());
  });

  return {
    onMessage(message) { handlers[message.k]?.(message); },
    onRoom(next) { people = new Map(next.players.map((p) => [p.id, p])); },
    destroy() {
      cancelAnimationFrame(request);
      clearInterval(press?.timer);
      observer.disconnect();
      sound.close();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    },
  };
}
