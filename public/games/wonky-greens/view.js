import { colorOf } from '../../palette.js';
import { isMuted, setMuted, sounds } from '../comet-run/sound.js';
import { courses } from './courses.js';
import { createRenderer } from './render.js';
import { MOST_STROKES, nameFor } from './rules.js';
import { BALL, TICKS, canShoot, createBall, shoot, stepBalls, unpack } from './sim.js';
import { sound } from './sound.js';
import { styles } from './styles.js';

const TILT = 0.6;
const TILT_TALL = 0.4; // on a phone held upright there is no width to give away
const INTRO_TILT = 1.12;
const INTRO_MS = 1700;
const MOST_CATCH_UP = 30; // ticks the view computes at once when messages come late
const TRAIL = 16;
const SHOWN_AHEAD = 75; // ticks of a shot that are shown while aiming
const AFTER_BOUNCE = 14;
const TURN_SPEED = 1.9; // keyboard, radians a second
const CHARGE_MS = 1100;

const el = (tag, className = '', text = '') => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};
const strokesText = (n) => (n === 1 ? '1 stroke' : `${n} strokes`);

export const view = {
  about: 'Everyone putts at the same time, on courses where everything bounces: walls, bumpers, mills and other people’s balls.',
  scoring: 'Ten points for a hole in one, one less for every further stroke, and one extra for the first ball in.',
  options: [
    { key: 'holes', label: 'Holes', values: [3, 6, 9] },
    { key: 'seconds', label: 'Seconds per hole', values: [45, 60, 90] },
  ],
  createView,
};

// Without a player (me is null) this is the big screen: no aiming, no "you".
function createView({ root, me, room, send }) {
  const bigScreen = me === null;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touch = matchMedia('(pointer: coarse)').matches;
  const stage = el('div', 'golf');
  if (bigScreen) stage.dataset.big = '';
  const canvas = el('canvas');
  const ctx = canvas.getContext('2d');

  const holePanel = el('div', 'golf-panel golf-hole');
  const holeCount = el('small');
  const holeName = el('b');
  const title = el('div');
  title.append(holeCount, holeName);
  const strokesBox = el('div', 'golf-strokes');
  const strokesCount = el('b');
  strokesBox.append(strokesCount, el('small', '', 'strokes'));
  strokesBox.hidden = bigScreen;
  holePanel.append(title, strokesBox);
  const clockPanel = el('div', 'golf-panel golf-clock');
  const board = el('ol', 'golf-panel golf-board');
  const tip = el('div', 'golf-panel golf-tip');
  const soundButton = el('button', 'golf-panel golf-sound');
  soundButton.type = 'button';
  const banner = el('div', 'golf-banner');
  const bannerTitle = el('strong');
  const bannerText = el('span');
  banner.append(bannerTitle, bannerText);
  const results = el('div', 'golf-results');
  results.hidden = true;
  stage.append(el('style', '', styles), canvas, holePanel, clockPanel, board, tip, soundButton, banner, results);
  root.append(stage);

  const showSound = () => { soundButton.textContent = isMuted() ? 'Sound off' : 'Sound on'; };
  soundButton.addEventListener('click', () => { setMuted(!isMuted()); showSound(); soundButton.blur(); });
  showSound();

  // ---- state of the hole

  let hole = null; // the last sync message
  let course = null;
  let scene = null;
  let phase = 'waiting';
  let endsAt = 0;
  let introAt = 0;
  let seats = []; // { id, strokes, done, place }
  let mine = -1;
  let truth = []; // the balls as the server last described them
  let balls = []; // the same, moved on to now
  let before = []; // one tick earlier
  let extras = []; // per ball: slip, trail, dots, sink
  let tick = 0;
  let clock = 0; // the same as tick, with fractions
  let scores = {};
  let particles = [];
  let labels = [];
  let notice = null;
  let lastSecond = 0;
  let shotAt = 0;
  let people = new Map();

  function onRoom(next) { people = new Map(next.players.map((p) => [p.id, p])); }
  onRoom(room);
  const nameOf = (id) => people.get(id)?.name ?? 'Gone';
  const paintOf = (id) => colorOf(people.get(id)?.color ?? 0);
  const near = (i) => (i === mine ? 1 : bigScreen ? 0.5 : 0.22);
  const say = (big, small, ms) => { notice = { big, small, until: performance.now() + ms }; };

  const freshExtras = () => ({
    slipX: 0, slipY: 0, trail: [], sink: 0,
    dots: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
  });

  function onMessage(m) {
    if (m.k === 'sync') return startHole(m);
    if (!hole) return;
    if (m.k === 's') correct(m);
    else if (m.k === 'go') {
      phase = 'play';
      endsAt = performance.now() + m.ms;
      say('Go', '', 800);
      sounds.go();
    } else if (m.k === 'left') endsAt = performance.now() + m.ms;
    else if (m.k === 'stroke') {
      seats[m.i].strokes = m.s;
      if (m.why === 'wet') label(m.i, '+1 stroke', '#8fdcf5');
      else sound.putt(0.5, near(m.i));
    } else if (m.k === 'done') {
      const seat = seats[m.i];
      Object.assign(seat, { done: true, strokes: m.s, place: m.place });
      if (m.place) {
        const text = nameFor(m.s, course.par);
        burst(course.hole.x, course.hole.y, paintOf(seat.id), m.s === 1 ? 60 : 24, 260);
        label(m.i, m.s === 1 ? `${nameOf(seat.id)}: hole in one` : m.i === mine ? text : strokesText(m.s), m.s === 1 ? '#f8d2b0' : '#fff', course.hole);
        if (m.s === 1) sound.ace(); else sound.sunk(near(m.i));
        if (m.i === mine) say(text, m.place === 1 ? 'First ball in, one point extra' : strokesText(m.s), 3200);
      } else {
        truth[m.i].gone = true;
        balls[m.i].gone = true;
        if (m.i === mine) say('', `${MOST_STROKES} strokes, that is the limit. Next hole, new luck.`, 4500);
      }
      dropAim(m.i);
    } else if (m.k === 'join') {
      seats.push({ id: m.id, strokes: 0, done: false, place: 0 });
      for (const list of [truth, balls, before]) list.push(createBall(course));
      extras.push(freshExtras());
    } else if (m.k === 'over') {
      phase = 'results';
      scores = m.scores;
      aim = null;
      showResults(m.table);
    }
  }

  function startHole(m) {
    hole = m;
    if (!scene || course !== courses[m.course]) {
      course = courses[m.course];
      scene = createRenderer(course, m.course);
    }
    phase = m.phase;
    endsAt = performance.now() + m.ms;
    introAt = phase === 'intro' && !calm ? performance.now() : -Infinity;
    seats = m.seats.map(([id, strokes, done, place]) => ({ id, strokes, done: Boolean(done), place }));
    mine = seats.findIndex((s) => s.id === me);
    scores = m.scores;
    truth = unpack(m.balls).map(([, b]) => b);
    extras = truth.map(freshExtras);
    balls = truth.map((b) => ({ ...b }));
    before = truth.map((b) => ({ ...b }));
    tick = clock = m.n;
    aim = null;
    keyAim = null;
    particles = [];
    labels = [];
    notice = null;
    results.hidden = true;
    if (phase === 'results' && m.table) showResults(m.table);
    else if (!bigScreen && mine < 0) say('', 'You are in from the next hole on.', 6000);
    resize();
    updatePanels();
  }

  // Take the server's word for all balls and compute the way from that moment
  // to now. What still differs from the picture is blended away, not jumped.
  function correct({ n, b }) {
    for (const [i, ball] of unpack(b)) {
      if (!truth[i]) continue;
      if (!canShoot(ball)) { ball.homeX = truth[i].homeX; ball.homeY = truth[i].homeY; }
      truth[i] = ball;
    }
    const shown = balls;
    balls = truth.map((ball) => ({ ...ball }));
    if (n > tick || tick - n > MOST_CATCH_UP) { tick = n; clock = n; }
    else if (tick - n > 1) clock = Math.max(tick - 1, clock - 0.15); // a little slower, to stay close to the server
    for (let t = n; t < tick; t++) stepBalls(course, balls, t);
    before = balls.map((ball) => ({ ...ball }));
    balls.forEach((ball, i) => {
      const extra = extras[i];
      extra.slipX += shown[i].x - ball.x;
      extra.slipY += shown[i].y - ball.y;
      if (Math.hypot(extra.slipX, extra.slipY) > 240) extra.slipX = extra.slipY = 0;
    });
  }

  // ---- one tick, and what can be seen and heard of it

  function step() {
    before = balls.map((b) => ({ ...b }));
    stepBalls(course, balls, tick++, (kind, ball, value) => {
      const i = balls.indexOf(ball);
      const loud = near(i);
      if (kind === 'knock') { sound.knock(value, loud); if (value > 250) burst(ball.x, ball.y, '#fff', 4, 120); }
      else if (kind === 'click') sound.click(loud);
      else if (kind === 'bumper') { scene.flash(value); sound.bumper(loud); burst(ball.x, ball.y, '#f8d2b0', 8, 220); }
      else if (kind === 'portal') { sound.portal(loud); burst(ball.x, ball.y, '#c9b3ff', 12, 160); }
      else if (kind === 'splash') { sound.splash(loud); burst(ball.x, ball.y, '#8fdcf5', 22, 210); }
    });
    balls.forEach((ball, i) => {
      const extra = extras[i];
      const dx = ball.x - before[i].x;
      const dy = ball.y - before[i].y;
      const way = Math.hypot(dx, dy);
      if (way > 60) { extra.trail = []; return; } // through a portal or out of the water
      if (way > 3) extra.trail.push([before[i].x, before[i].y]); else extra.trail.shift();
      if (extra.trail.length > TRAIL) extra.trail.shift();
      if (way > 0.01) extra.dots = extra.dots.map((d) => rolled(d, dx / way, dy / way, way / BALL));
    });
  }

  function burst(x, y, color, count, speed) {
    if (calm) return;
    for (let n = 0; n < count && particles.length < 260; n++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      particles.push({ x, y, z: 12, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 90 + Math.random() * 190, color, left: 0.7, size: 2.5 + Math.random() * 3 });
    }
  }
  function label(i, text, color, at = balls[i]) {
    const { x, y } = at;
    const under = labels.filter((l) => l.x === x && l.y === y && l.age < 0.8).length;
    labels.push({ x, y, text, color, age: 0, row: under % 4 });
  }

  // ---- aiming: pull anywhere and let go, or arrow keys and the space bar

  let aim = null; // { id, fromX, fromY, x, y } in canvas pixels
  let keyAim = null; // { a, since }: since is set while the space bar is held
  const held = new Set();

  const mayAim = () => phase === 'play' && mine >= 0 && !seats[mine].done && seats[mine].strokes < MOST_STROKES && !balls[mine].gone && !balls[mine].wet;
  const ready = () => mayAim() && canShoot(balls[mine]) && performance.now() - shotAt > 450;
  function dropAim(i) { if (i === mine) { aim = null; keyAim = null; } }

  function fire({ a, p }) {
    if (!ready()) return;
    shotAt = performance.now();
    send({ a, p });
    sound.putt(p, 1);
  }

  const point = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * ratio, y: (e.clientY - r.top) * ratio }; };
  function pulled() {
    if (!aim) return null;
    const far = Math.hypot(aim.x - aim.fromX, aim.y - aim.fromY) / ratio;
    if (far < 14) return null;
    const most = Math.max(110, Math.min(230, Math.min(stage.clientWidth, stage.clientHeight) * 0.36));
    const [x0, y0] = scene.camera.ground(aim.fromX, aim.fromY);
    const [x1, y1] = scene.camera.ground(aim.x, aim.y);
    return { a: Math.atan2(y0 - y1, x0 - x1), p: Math.min(1, Math.max(0.03, (far - 14) / (most - 14))) };
  }
  function charged(now) {
    if (!keyAim) return null;
    if (!keyAim.since) return { a: keyAim.a, p: 0 };
    const t = ((now - keyAim.since) / CHARGE_MS) % 2; // up and down again until it is let go
    return { a: keyAim.a, p: Math.max(0.03, t < 1 ? t : 2 - t) };
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!mayAim() || aim || e.button > 0) return;
    const { x, y } = point(e);
    aim = { id: e.pointerId, fromX: x, fromY: y, x, y };
    keyAim = null;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ }
  });
  canvas.addEventListener('pointermove', (e) => { if (aim?.id === e.pointerId) Object.assign(aim, point(e)); });
  canvas.addEventListener('pointerup', (e) => {
    if (aim?.id !== e.pointerId) return;
    Object.assign(aim, point(e));
    const shot = pulled();
    if (shot && ready()) fire(shot);
    aim = null;
  });
  canvas.addEventListener('pointercancel', () => { aim = null; });

  const KEYS = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };
  function onKey(e) {
    if (bigScreen || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea, select, dialog')) return;
    if (e.code === 'Escape' && e.type === 'keydown') { aim = null; if (keyAim) keyAim.since = 0; return; }
    if (!(e.code in KEYS) && e.code !== 'Space') return;
    e.preventDefault();
    if (e.type === 'keyup') {
      held.delete(e.code);
      if (e.code !== 'Space' || !keyAim?.since) return;
      const shot = charged(performance.now());
      keyAim.since = 0;
      fire(shot);
      return;
    }
    if (!mayAim()) return;
    if (!keyAim) {
      const ball = balls[mine];
      keyAim = { a: Math.atan2(course.hole.y - ball.y, course.hole.x - ball.x), since: 0 };
    }
    if (e.code === 'Space') { if (!e.repeat) keyAim.since = performance.now(); } else held.add(e.code);
  }
  const letGo = () => { held.clear(); aim = null; if (keyAim) keyAim.since = 0; };
  addEventListener('keydown', onKey);
  addEventListener('keyup', onKey);
  addEventListener('blur', letGo);

  // The first stretch of the way, up to shortly after the first bounce.
  function wayOf({ a, p }) {
    const ball = { ...balls[mine] };
    const way = [];
    let rest = SHOWN_AHEAD;
    shoot(ball, a, p);
    for (let t = 0; rest-- > 0 && !ball.sunk && !ball.wet; t++) {
      stepBalls(course, [ball], tick + t, (kind) => { if (kind === 'knock' || kind === 'bumper') rest = Math.min(rest, AFTER_BOUNCE); });
      way.push([ball.x, ball.y]);
      if (canShoot(ball)) break;
    }
    return way;
  }

  function drawAim(c, shot) {
    const ball = balls[mine];
    const [x, y, s] = scene.see(ball.x, ball.y, BALL);
    const clear = ready();
    const color = shot.p > 0.8 ? '#ff6a4d' : shot.p > 0.45 ? '#f18243' : '#8fdcf5';
    c.globalAlpha = clear ? 1 : 0.35;
    c.lineCap = 'round';
    if (shot.p) {
      const way = wayOf(shot);
      let gone = 0;
      let last = [ball.x, ball.y];
      c.fillStyle = '#fff';
      way.forEach(([wx, wy], i) => {
        gone += Math.hypot(wx - last[0], wy - last[1]);
        last = [wx, wy];
        if (gone < 26) return;
        gone = 0;
        const [px, py, size] = scene.see(wx, wy, 4);
        c.globalAlpha = (clear ? 1 : 0.35) * (1 - (i / way.length) * 0.75);
        c.beginPath();
        c.arc(px, py, Math.max(2 * ratio, 5 * size), 0, 7);
        c.fill();
      });
      c.globalAlpha = clear ? 1 : 0.35;
    }
    const line = (from, to, width, paint) => {
      const [ax, ay] = scene.see(ball.x + Math.cos(shot.a) * from, ball.y + Math.sin(shot.a) * from, 4);
      const [bx, by] = scene.see(ball.x + Math.cos(shot.a) * to, ball.y + Math.sin(shot.a) * to, 4);
      c.strokeStyle = paint;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(ax, ay);
      c.lineTo(bx, by);
      c.stroke();
    };
    if (shot.p) line(-20, -24 - shot.p * 110, 7 * s + ratio, color);
    else line(24, 100, 5 * s + ratio, '#fff');
    const ring = Math.max(30 * s, 20 * ratio);
    c.lineWidth = Math.max(6 * s, 4 * ratio);
    c.strokeStyle = 'rgb(15 19 23 / .7)';
    c.beginPath();
    c.arc(x, y, ring, 0, 7);
    c.stroke();
    if (shot.p) {
      c.strokeStyle = color;
      c.beginPath();
      c.arc(x, y, ring, -Math.PI / 2, -Math.PI / 2 + shot.p * Math.PI * 2);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  // ---- drawing

  let ratio = 1;
  let rect = { x: 0, y: 0, w: 1, h: 1 };
  let framed = false; // is the backdrop painted for the current camera?
  function resize() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    ratio = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * ratio)) canvas.width = Math.round(w * ratio);
    if (canvas.height !== Math.round(h * ratio)) canvas.height = Math.round(h * ratio);
    const tall = h > w;
    const low = !tall && h < 480;
    stage.toggleAttribute('data-tall', tall);
    stage.toggleAttribute('data-low', low);
    const wide = !tall && !low && w >= 900;
    const free = tall ? { l: 10, r: 10, t: 74, b: 72 } : low ? { l: 156, r: 14, t: 8, b: 8 } : { l: 16, r: wide ? (bigScreen ? 300 : 246) : 16, t: 88, b: 70 };
    rect = { x: free.l * ratio, y: free.t * ratio, w: (w - free.l - free.r) * ratio, h: (h - free.t - free.b) * ratio };
    board.hidden = !wide;
    framed = false;
  }
  const resizes = new ResizeObserver(resize);
  resizes.observe(stage);

  function draw(now, dt) {
    const flying = Math.min(1, (now - introAt) / INTRO_MS);
    if (flying < 1 || !framed) {
      const tilt = rect.h > rect.w ? TILT_TALL : TILT;
      scene.camera.aim(rect, tilt + (INTRO_TILT - tilt) * (1 - flying) ** 3);
      scene.refresh(canvas.width, canvas.height);
      framed = flying >= 1;
    }
    const part = Math.min(1, clock - tick + 1);
    const fade = Math.exp(-dt * 13);
    const shown = [];
    balls.forEach((ball, i) => {
      const extra = extras[i];
      extra.slipX *= fade;
      extra.slipY *= fade;
      extra.sink = ball.sunk ? Math.min(1, extra.sink + dt * 4) : 0;
      if (ball.gone || ball.wet || extra.sink >= 1) return;
      const from = Math.hypot(ball.x - before[i].x, ball.y - before[i].y) > 60 ? ball : before[i];
      // On the tee they all lie in the same place: show only a few.
      const waiting = !ball.solid && ball.x === course.tee.x && ball.y === course.tee.y;
      if (waiting && i !== mine && (mine >= 0 || shown.some((s) => s.waiting)) && (mine < 0 || (balls[mine].x === ball.x && balls[mine].y === ball.y))) return;
      shown.push({
        i, waiting, trail: extra.trail, dots: extra.dots, sink: extra.sink, color: paintOf(seats[i].id),
        x: from.x + (ball.x - from.x) * part + extra.slipX,
        y: from.y + (ball.y - from.y) * part + extra.slipY,
      });
    });
    shown.sort((a, b) => (a.i === mine) - (b.i === mine));

    const shot = mayAim() ? pulled() ?? charged(now) : null;
    scene.draw(ctx, {
      tick: clock, dt, balls: shown,
      overGround(c) {
        if (shot) drawAim(c, shot);
        else if (ready()) drawReady(c, now);
      },
    });
    drawParticles(dt);
    drawNames(shown, now);
    drawLabels(dt);
  }

  function drawReady(c, now) {
    const [x, y, s] = scene.see(balls[mine].x, balls[mine].y);
    const t = calm ? 0.4 : (now / 1100) % 1;
    c.strokeStyle = `rgb(241 130 67 / ${1 - t})`;
    c.lineWidth = 3 * ratio;
    c.beginPath();
    c.arc(x, y, (BALL * s) + (6 + t * 18) * ratio, 0, 7);
    c.stroke();
  }

  function drawParticles(dt) {
    particles = particles.filter((p) => (p.left -= dt) > 0);
    for (const p of particles) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= 520 * dt;
      if (p.z < 2) { p.z = 2; p.vz *= -0.5; }
      const [x, y, s] = scene.see(p.x, p.y, p.z);
      ctx.globalAlpha = Math.min(1, p.left * 2.5);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(x, y, p.size * s, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function write(text, x, y, size, color) {
    ctx.font = `600 ${Math.round(size * ratio)}px 'Albert Sans', Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.28 * ratio;
    ctx.strokeStyle = 'rgb(15 19 23 / .8)';
    const half = ctx.measureText(text).width / 2 + 4 * ratio;
    const inside = Math.max(half, Math.min(canvas.width - half, x));
    ctx.strokeText(text, inside, y);
    ctx.fillStyle = color;
    ctx.fillText(text, inside, y);
  }

  function drawNames(shown, now) {
    const small = Math.min(stage.clientWidth, stage.clientHeight) < 480;
    for (const b of shown) {
      if (b.sink || (b.waiting && b.i !== mine)) continue;
      const [x, y, s] = scene.see(b.x, b.y, BALL * 2);
      if (b.i === mine) {
        const tip = y - (5 + (calm ? 0 : Math.sin(now / 180) * 3)) * ratio;
        ctx.fillStyle = '#f18243';
        ctx.strokeStyle = 'rgb(15 19 23 / .8)';
        ctx.lineWidth = 3 * ratio;
        ctx.beginPath();
        ctx.moveTo(x, tip);
        ctx.lineTo(x - 7 * ratio, tip - 11 * ratio);
        ctx.lineTo(x + 7 * ratio, tip - 11 * ratio);
        ctx.closePath();
        ctx.stroke();
        ctx.fill();
      } else if (!small || !canShoot(balls[b.i])) {
        ctx.globalAlpha = canShoot(balls[b.i]) ? 0.6 : 1;
        write(nameOf(seats[b.i].id), x, y - 5 * s, bigScreen ? 16 : small ? 11 : 13, '#fff');
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawLabels(dt) {
    labels = labels.filter((l) => (l.age += dt) < 1.8);
    for (const l of labels) {
      const [x, y] = scene.see(l.x, l.y, 60);
      ctx.globalAlpha = Math.min(1, (1.8 - l.age) * 2);
      write(l.text, x, y - (l.age * 34 + l.row * 22) * ratio, bigScreen ? 26 : 19, l.color);
    }
    ctx.globalAlpha = 1;
  }

  // ---- panels

  const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

  function updateBanner(now) {
    let big = '';
    let small = '';
    if (phase === 'intro') { big = course.name; small = `Par ${course.par}. ${course.hint}`; }
    else if (phase === 'play' && notice && notice.until > now) ({ big, small } = notice);
    setText(bannerTitle, big);
    setText(bannerText, small);

    const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
    clockPanel.hidden = phase === 'results';
    setText(clockPanel, phase === 'play' ? `${left}` : `${hole ? 'Ready' : ''}`);
    const late = phase === 'play' && left <= 10;
    clockPanel.toggleAttribute('data-late', late);
    if (phase === 'play' && left !== lastSecond && left > 0 && left <= 5 && mayAim()) sounds.count();
    lastSecond = left;
    stage.toggleAttribute('data-play', mayAim());
  }

  function dotOf(id) {
    const node = el('i', 'dot');
    node.style.background = paintOf(id);
    return node;
  }

  function tipNow() {
    if (bigScreen || mine < 0 || phase === 'results') return '';
    if (phase === 'play' && seats[mine].done) return seats[mine].place ? 'You are in. Watch the others.' : 'Watch the others finish.';
    if (hole.hole > 1 || seats[mine].strokes > 1) return '';
    return touch ? 'Pull back anywhere, let go to putt.' : 'Pull back anywhere with the mouse and let go. Or turn with the arrow keys and hold Space.';
  }

  function updatePanels() {
    if (!hole) return;
    setText(holeCount, `Hole ${hole.hole} of ${hole.holes}, par ${course.par}`);
    setText(holeName, course.name);
    strokesBox.hidden = mine < 0;
    if (mine >= 0) setText(strokesCount, String(seats[mine].strokes));
    setText(tip, tipNow());
    if (board.hidden) return;
    const playing = seats.map((s, i) => ({ ...s, i })).filter((s) => !balls[s.i].gone || s.done);
    playing.sort((a, b) => (scores[b.id] ?? 0) - (scores[a.id] ?? 0) || a.i - b.i);
    const most = Math.max(3, Math.min(20, Math.floor((stage.clientHeight - 130) / (bigScreen ? 30 : 25))));
    const rows = playing.slice(0, most);
    const own = playing.find((s) => s.i === mine);
    if (own && !rows.includes(own)) rows[rows.length - 1] = own;
    board.replaceChildren(...rows.map((s) => {
      const row = el('li');
      if (s.i === mine) row.dataset.me = '';
      const state = s.done ? (s.place ? `in ${s.strokes}` : 'out') : s.strokes ? String(s.strokes) : '';
      row.append(dotOf(s.id), el('span', 'name', nameOf(s.id)), el('span', 'state', state), el('span', '', String(scores[s.id] ?? 0)));
      return row;
    }));
  }

  function showResults(table) {
    const rank = (points) => 1 + table.filter((r) => r.points > points).length;
    const head = el('li', 'head');
    head.append(...['', '', '', 'Strokes', 'Points', 'Total'].map((t) => el('span', '', t)));
    const list = el('ol', 'golf-table');
    if (table.length > 10) list.dataset.wide = '';
    list.append(head, ...table.map(({ id, strokes, place, points }) => {
      const row = el('li');
      if (id === me) row.dataset.me = '';
      row.append(
        el('span', '', String(rank(points))), dotOf(id), el('span', 'name', nameOf(id)),
        el('span', '', place ? (strokes === 1 ? 'hole in one' : String(strokes)) : 'not in'), el('span', '', `+${points}`), el('span', '', String(scores[id] ?? 0)),
      );
      return row;
    }));
    const card = el('div', 'golf-panel golf-card');
    const first = table.find((r) => r.place === 1);
    card.append(
      el('h2', '', course.name),
      el('p', '', `${first ? `${nameOf(first.id)} was in first. ` : 'Nobody made it. '}${hole.hole >= hole.holes ? 'That was the last hole.' : `Hole ${hole.hole} of ${hole.holes}, par ${course.par}.`}`),
      list,
    );
    results.replaceChildren(card);
    results.hidden = false;
  }

  // ---- the loop

  let last = performance.now();
  let nextPanels = 0;
  let frame = requestAnimationFrame(function loop(now) {
    frame = requestAnimationFrame(loop);
    const dt = Math.min(0.25, Math.max(0, now - last) / 1000);
    last = now;
    if (!hole) return;
    if (phase !== 'results') {
      clock += dt * TICKS;
      while (tick < clock) step();
    }
    if (keyAim) for (const key of held) keyAim.a += KEYS[key] * TURN_SPEED * dt * (keyAim.since ? 0.4 : 1);
    draw(now, dt);
    updateBanner(now);
    if (now > nextPanels) { nextPanels = now + 200; updatePanels(); }
  });

  return {
    onMessage,
    onRoom,
    destroy() {
      cancelAnimationFrame(frame);
      resizes.disconnect();
      removeEventListener('keydown', onKey);
      removeEventListener('keyup', onKey);
      removeEventListener('blur', letGo);
      stage.remove();
    },
  };
}

// Turns a point on a ball that rolls by `angle` towards (dx, dy).
function rolled([x, y, z], dx, dy, angle) {
  const along = x * dx + y * dy;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const next = along * cos + z * sin;
  return [x + dx * (next - along), y + dy * (next - along), z * cos - along * sin];
}
