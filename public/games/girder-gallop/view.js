import { colorOf } from '../../palette.js';
import { isMuted, setMuted, sounds } from '../comet-run/sound.js';
import { buildCourse } from './course.js';
import { createScene } from './scene.js';
import {
  JUMP, LEFT, RIGHT, TICKS_PER_SECOND, createRunner, leftOf, step, topOf, unpackRunner,
} from './sim.js';
import { createSound } from './sound.js';
import { styles } from './styles.js';

const KEYS = {
  ArrowLeft: LEFT, KeyA: LEFT, ArrowRight: RIGHT, KeyD: RIGHT, ArrowUp: JUMP, KeyW: JUMP, Space: JUMP,
};
const TICK_MS = 1000 / TICKS_PER_SECOND;
const SEND_EVERY = 3; // ticks
const BEHIND = 9; // others are shown this many ticks late, so that they move smoothly
const HISTORY = 1024;
const LANES = 5;
const ROW = { top: -440, bottom: 130 }; // what a row of the big screen shows
const BIG_PANEL = 300; // CSS pixels for the ranking on the big screen
const MAX_PARTICLES = 200;

const el = (tag, className = '', text = '') => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};
const ordinal = (n) => (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th');
const clock = (n) => {
  const s = n / TICKS_PER_SECOND;
  return `${Math.floor(s / 60)}:${(Math.floor((s % 60) * 10) / 10).toFixed(1).padStart(4, '0')}`;
};
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

export const view = {
  about: 'Run and jump across a building site high above the city, all at the same time. Whoever falls starts again.',
  scoring: 'One point for every runner behind you, plus three, two and one for the podium of each race.',
  options: [
    { key: 'races', label: 'Races', values: [1, 3, 5] },
    { key: 'length', label: 'Sections per race', values: [4, 6, 8] },
    { key: 'fall', label: 'After a fall, back to the', values: ['Checkpoint', 'Start'] },
  ],
  createView,
};

// Without a player (me is null) this is the big screen: the whole course in
// rows below each other, no controls.
function createView({ root, me, room, send }) {
  const bigScreen = me === null;
  const touch = !bigScreen && matchMedia('(pointer: coarse)').matches;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stage = el('div', 'gallop');
  if (touch) stage.dataset.touch = '';
  if (bigScreen) stage.dataset.big = '';
  const canvas = el('canvas', 'gallop-view');
  const place = el('div', 'gallop-panel gallop-place');
  const rank = el('div', 'gallop-rank');
  const time = el('div', 'gallop-clock');
  place.append(rank, time);
  const way = el('div', 'gallop-way');
  const order = el('ol', 'gallop-panel gallop-order');
  const sound = el('button', 'gallop-panel gallop-sound');
  sound.type = 'button';
  const banner = el('div', 'gallop-banner');
  const bannerTitle = el('strong');
  const bannerText = el('span');
  banner.append(bannerTitle, bannerText);
  const results = el('div', 'gallop-results');
  results.hidden = true;
  stage.append(el('style', '', styles), canvas, place, way, order, sound, banner, results);
  root.append(stage);
  const ctx = canvas.getContext('2d');
  const effects = createSound();

  // ---- state of the race

  let race = null; // the last sync message
  let course = null;
  let scene = null;
  let phase = 'waiting';
  let countdownEnds = 0;
  let countdownFrom = 0;
  let closesAt = 0;
  let counted = 0;
  let seats = []; // { id, z, trail: positions from the server, gone, done }
  let mine = -1;
  let people = new Map();

  // The own runner lives in this browser's time and never waits for the server.
  let runner = null;
  let before = null; // where it was one tick earlier
  let tick = 0;
  let zero = 0; // moment of tick 0
  let sent = 0; // tick up to which the server knows the keys
  let sentKeys = 0;
  const history = new Uint8Array(HISTORY);
  let freshUntil = 0;

  // The others are shown in the server's time, a little late.
  let serverAhead = null; // server tick minus own clock, in ticks

  let particles = [];
  let camera = null;
  let shake = 0;
  let dots = [];

  function onRoom(next) { people = new Map(next.players.map((p) => [p.id, p])); }
  onRoom(room);
  const nameOf = (id) => people.get(id)?.name ?? 'Gone';
  const paintOf = (id) => colorOf(people.get(id)?.color ?? 0);
  const now = () => performance.now();
  const newSeat = (id, i) => ({ id, z: 12 + (i % LANES) * 17, trail: [], gone: false, done: 0 });

  function onMessage(m) {
    if (m.k === 'sync') startRace(m);
    if (!race) return;
    if (m.k === 'go') {
      phase = 'racing';
      begin(0);
      serverAhead = -now() / TICK_MS;
      say('Go', '', 800);
      sounds.go();
    } else if (m.k === 's') takeSnapshot(m);
    else if (m.k === 'fix') correct(m);
    else if (m.k === 'join') { if (!seats.some((s) => s.id === m.id)) { seats.push(newSeat(m.id, seats.length)); drawWay(); } }
    else if (m.k === 'gone') { seats[m.i].gone = true; drawWay(); }
    else if (m.k === 'home') {
      if (!closesAt) closesAt = now() + m.left;
      seats[m.i].done = m.n;
      if (m.i === mine) homecoming();
    } else if (m.k === 'over') {
      phase = 'results';
      showResults(m.table, m.scores, m.last);
    }
  }

  function startRace(m) {
    race = m;
    course = buildCourse(m.list, m.fromStart);
    scene = createScene(course);
    phase = m.phase;
    seats = m.seats.map(newSeat);
    mine = m.seats.indexOf(me);
    for (const [i, n] of m.home) seats[i].done = n;
    for (const i of m.gone) seats[i].gone = true;
    runner = mine < 0 ? null : m.you ? unpackRunner(m.you) : createRunner(course);
    before = runner && { ...runner };
    particles = [];
    camera = null;
    countdownFrom = now();
    countdownEnds = countdownFrom + m.ms;
    closesAt = m.home.length && phase === 'racing' ? now() + m.ms : 0;
    counted = 0;
    notice = null;
    results.hidden = true;
    serverAhead = m.n - now() / TICK_MS;
    keepTrails(m.n, m.runners);
    begin(m.at ?? m.n);
    drawWay();
    resize();
    if (phase === 'results' && m.over) showResults(m.over.table, m.scores, m.race >= m.races);
  }

  function begin(n) {
    tick = sent = n;
    sentKeys = 0;
    zero = now() - n * TICK_MS;
  }

  function takeSnapshot(m) {
    if (phase !== 'racing') return;
    const ahead = m.n - now() / TICK_MS;
    serverAhead += (ahead - serverAhead) * (Math.abs(ahead - serverAhead) > 30 ? 1 : 0.1);
    keepTrails(m.n, m.r);
    // Clocks drift. Ahead of the server is not allowed, far behind is no fun.
    const lead = tick - m.n;
    if (lead > 6) zero += (lead - 3) * TICK_MS * 0.15;
    else if (lead < -40) zero -= 8;
  }

  function keepTrails(n, list) {
    seats.forEach((seat, i) => {
      if (i * 3 >= list.length) return;
      const bits = list[i * 3 + 2];
      seat.trail.push({
        n, at: n - (bits >> 4), x: list[i * 3], y: list[i * 3 + 1],
        face: bits & 1 ? 1 : -1, ground: Boolean(bits & 2), dead: Boolean(bits & 4), stun: Boolean(bits & 8),
      });
      if (seat.trail.length > 12) seat.trail.shift();
    });
  }

  // Happens only when this browser fell far behind, for example in a hidden tab.
  function correct({ n, r }) {
    if (!runner) return;
    runner = unpackRunner(r);
    if (n >= tick || tick - n >= HISTORY) begin(n);
    else for (let t = n + 1; t <= tick; t++) step(course, runner, history[t % HISTORY], t);
    before = { ...runner };
  }

  // ---- controls

  let held = 0;
  let tapped = 0; // pressed and let go again between two ticks
  const press = (bit) => { held |= bit; tapped |= bit; };
  const letGo = () => { held = tapped = 0; };
  function onKey(event) {
    const bit = KEYS[event.code];
    if (!bit || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('input, textarea, select')) return;
    event.preventDefault();
    if (event.type === 'keyup') held &= ~bit; else if (!event.repeat) press(bit);
  }
  addEventListener('keydown', onKey);
  addEventListener('keyup', onKey);
  addEventListener('blur', letGo);

  function showSound() { setText(sound, isMuted() ? 'Sound off' : 'Sound on'); }
  sound.addEventListener('click', () => { setMuted(!isMuted()); showSound(); sound.blur(); });
  showSound();

  if (touch) {
    // One pad for both directions, so that a thumb can slide from one to the other.
    const steer = el('div', 'gallop-pad gallop-steer');
    const jump = el('div', 'gallop-pad gallop-jump');
    const arrow = (path) => { const s = el('span'); s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`; return s; };
    const left = arrow('M17 3v18L4 12z');
    const right = arrow('M7 3v18l13-9z');
    const up = el('span', '', 'Jump');
    steer.append(left, right);
    jump.append(up);
    const mark = () => { left.toggleAttribute('data-down', Boolean(held & LEFT)); right.toggleAttribute('data-down', Boolean(held & RIGHT)); up.toggleAttribute('data-down', Boolean(held & JUMP)); };
    let thumb = null;
    const aim = (e) => {
      const { left: x, width } = steer.getBoundingClientRect();
      const bit = e.clientX < x + width / 2 ? LEFT : RIGHT;
      if (!(held & bit)) { held &= ~(LEFT | RIGHT); press(bit); }
      mark();
    };
    steer.addEventListener('pointerdown', (e) => { e.preventDefault(); thumb = e.pointerId; steer.setPointerCapture(e.pointerId); aim(e); });
    steer.addEventListener('pointermove', (e) => { if (e.pointerId === thumb) aim(e); });
    for (const end of ['pointerup', 'pointercancel']) {
      steer.addEventListener(end, (e) => { if (e.pointerId === thumb) { thumb = null; held &= ~(LEFT | RIGHT); mark(); } });
    }
    // Everywhere on the right half counts as the jump button.
    const jumpers = new Set();
    stage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, .gallop-steer, .gallop-results')) return;
      if (e.clientX < stage.getBoundingClientRect().left + stage.clientWidth / 2) return;
      e.preventDefault();
      jumpers.add(e.pointerId);
      press(JUMP);
      mark();
    });
    const release = (e) => { if (jumpers.delete(e.pointerId) && !jumpers.size) { held &= ~JUMP; mark(); } };
    stage.addEventListener('pointerup', release);
    stage.addEventListener('pointercancel', release);
    stage.addEventListener('contextmenu', (e) => e.preventDefault());
    stage.append(steer, jump);
  }

  // ---- the own runner

  function tell() {
    if (tick <= sent) return;
    send({ n: tick, b: sentKeys, x: Math.round(runner.x * 10) / 10, y: Math.round(runner.y * 10) / 10 });
    sent = tick;
  }

  function moveOn(keys) {
    if (keys !== sentKeys) { tell(); sentKeys = keys; }
    before = { x: runner.x, y: runner.y, dead: runner.dead };
    tick++;
    history[tick % HISTORY] = keys;
    step(course, runner, keys, tick);
    if (tick - sent >= SEND_EVERY) tell();
    if (runner.event) react(runner.event);
  }

  function react(event) {
    if (event === 'done') { tell(); return; } // the server confirms with 'home'
    if (tick * TICK_MS < now() - zero - 500) return; // catching up after a pause
    effects[event]?.();
    if (event === 'jump' || event === 'land') burst(runner.x, runner.y, '#c5cacb', event === 'land' ? 7 : 4, 70);
    if (event === 'spring') burst(runner.x, runner.y, '#f8d2b0', 10, 160);
    if (event === 'hit') { shake = 14; burst(runner.x, runner.y - 25, '#ff6a4d', 14, 260); }
    if (event === 'fall') { shake = 8; burst(runner.x, Math.min(runner.y - 25, 200), paintOf(me), 18, 300); }
    if (event === 'back') { freshUntil = tick + 30; burst(runner.x, runner.y - 20, '#8fdcf5', 14, 180); }
    if (event === 'flag') { if (runner.flag < race.list.length) say('', course.names[runner.flag], 1400); burst(runner.x, -80, '#f18243', 16, 200); }
  }

  function homecoming() {
    const at = seats.filter((s) => s.done && s.done < seats[mine].done).length + 1;
    say(`${at}${ordinal(at)} place`, clock(seats[mine].done), 4000);
    effects.done();
    for (let i = 0; i < 60; i++) burst(course.finish + Math.random() * 130, -230, paintOf(seats[Math.floor(Math.random() * seats.length)].id), 1, 320, 1.4);
  }

  function burst(x, y, color, count, speed, life = 0.5) {
    for (let i = 0; i < count && particles.length < MAX_PARTICLES; i++) {
      const a = Math.random() * 7;
      const v = speed * (0.3 + Math.random() * 0.7);
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3, color, life, left: life, size: 2 + Math.random() * 4 });
    }
  }

  // ---- the others

  // Where a seat is at a moment of the server's time. Somebody on a moving
  // platform is shown on that platform, wherever it is on this screen.
  function whereIs(seat, i, at, world) {
    const { trail, z, id } = seat;
    if (!trail.length) return null;
    let to = trail.findIndex((p) => p.n >= at);
    if (to < 0) to = trail.length - 1;
    const b = trail[to];
    const a = trail[Math.max(0, to - 1)];
    const jumped = a.dead !== b.dead && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 60;
    const t = b.n === a.n || jumped ? 1 : Math.max(0, Math.min(1, (at - a.n) / (b.n - a.n)));
    const [ax, ay] = onPlatform(a, world);
    const [bx, by] = onPlatform(b, world);
    const p = people.get(id);
    return {
      x: ax + (bx - ax) * t, y: ay + (by - ay) * t, z,
      face: b.face, ground: b.ground && (a.ground || t > 0.5), stun: b.stun, hidden: b.dead,
      moving: Math.abs(b.x - a.x) > 6, vy: b.y - a.y,
      color: paintOf(id), avatar: p?.avatar ?? 0, name: nameOf(id), me: false,
    };
  }
  function onPlatform(p, world) {
    if (p.ground) {
      for (const i of course.near(p.x)) {
        const m = course.parts[i];
        if (m.k !== 'mover' || Math.abs(topOf(m, p.at) - p.y) > 2.5) continue;
        const left = leftOf(m, p.at);
        if (p.x > left - 15 && p.x < left + m.w + 15) return [p.x + leftOf(m, world) - left, topOf(m, world)];
      }
    }
    return [p.x, p.y];
  }

  // ---- drawing

  let ratio = 1;
  let rows = 1;
  function resize() {
    ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(stage.clientWidth * ratio));
    canvas.height = Math.max(1, Math.round(stage.clientHeight * ratio));
    if (!bigScreen || !course) return;
    const scaleFor = (n) => Math.min((canvas.width - BIG_PANEL * ratio) / ((course.right - course.left) / n), canvas.height / n / (ROW.bottom - ROW.top));
    rows = [1, 2, 3, 4, 5, 6].reduce((best, n) => (scaleFor(n) > scaleFor(best) ? n : best));
  }
  const resizes = new ResizeObserver(resize);
  resizes.observe(stage);

  function draw(part, dt) {
    const at = now() / TICK_MS + serverAhead - BEHIND;
    const live = phase === 'racing';
    const world = runner ? tick - 1 + part : live ? Math.max(0, at) : phase === 'countdown' ? 0 : race.n;
    const list = [];
    seats.forEach((seat, i) => {
      if (seat.gone) return;
      if (i === mine) return;
      const one = whereIs(seat, i, live ? at : Infinity, world);
      if (one) { seat.x = one.x; list.push(one); }
    });
    list.sort((a, b) => b.z - a.z);
    if (runner && !seats[mine].gone) {
      const leapt = runner.dead !== before.dead && Math.abs(runner.x - before.x) + Math.abs(runner.y - before.y) > 60;
      const t = leapt ? 1 : part;
      seats[mine].x = runner.x;
      list.push({
        x: before.x + (runner.x - before.x) * t, y: before.y + (runner.y - before.y) * t, z: 4,
        face: runner.face, ground: runner.ground >= 0, stun: runner.stun > 0, hidden: runner.dead > 0,
        moving: Math.abs(runner.vx) > 30, vy: runner.vy, fresh: tick < freshUntil && Math.floor(tick / 5) % 2 === 0,
        color: paintOf(me), avatar: people.get(me)?.avatar ?? 0, name: '', me: true,
      });
    }
    particles = particles.filter((p) => (p.left -= dt) > 0);
    for (const p of particles) { p.vy += 500 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (bigScreen) return drawRows(list, world);

    const { width: w, height: h } = canvas;
    const scale = Math.min(h / 640, w / (w > h ? 900 : 640));
    const seenW = w / scale;
    const self = list.at(-1)?.me ? list.at(-1) : null;
    const target = self ?? list.reduce((best, r) => (!best || r.x > best.x ? r : best), null) ?? { x: 0, y: 0 };
    const goal = {
      x: Math.min(course.right - seenW / 2 - 60, target.x + seenW * 0.16),
      y: Math.max(-330, Math.min(-60, target.y - 60)) - (touch && h > w ? 0 : 30),
    };
    if (!camera) camera = { ...goal };
    camera.x += (goal.x - camera.x) * (1 - Math.exp(-dt * (runner?.dead ? 4 : 14)));
    camera.y += (goal.y - camera.y) * (1 - Math.exp(-dt * 4));
    shake *= Math.exp(-dt * 10);
    const eye = { x: camera.x + (Math.random() - 0.5) * shake * !calm, y: camera.y + (Math.random() - 0.5) * shake * !calm };
    // Before the start the view flies along the course, from the end to the beginning.
    if (phase === 'countdown' && !calm) {
      const flown = Math.min(1, (now() - countdownFrom) / Math.max(1, countdownEnds - countdownFrom - 2800));
      const eased = flown * flown * (3 - 2 * flown);
      eye.x = course.finish * (1 - eased) + eye.x * eased;
    }
    // On a phone the thumbs need the lower part.
    const lower = touch ? (h > w ? 90 : 50) : 0;
    scene.draw(ctx, { x: 0, y: 0, w, h }, { x: eye.x, y: eye.y + lower }, scale, world, {
      runners: list, cracks: runner?.cracks, particles, flag: runner?.flag ?? -1, ratio, names: phase !== 'countdown',
    });
  }

  function drawRows(list, world) {
    const w = canvas.width - BIG_PANEL * ratio;
    const h = canvas.height / rows;
    if (w <= 0) return;
    const long = (course.right - course.left) / rows;
    const scale = Math.min(w / long, h / (ROW.bottom - ROW.top));
    for (let i = 0; i < rows; i++) {
      scene.draw(ctx, { x: 0, y: i * h, w, h: h - 4 * ratio }, { x: course.left + long * (i + 0.5), y: (ROW.top + ROW.bottom) / 2 }, scale, world, {
        runners: list, particles, ratio, names: phase !== 'countdown', sky: false, vanish: 4000,
      });
    }
  }

  // ---- panels

  let notice = null;
  function say(title, text, ms) { notice = { title, text, until: now() + ms }; }

  function bannerNow() {
    if (phase === 'countdown') {
      const left = Math.ceil((countdownEnds - now()) / 1000);
      if (left > 3) return { title: race.races > 1 ? `Race ${race.race} of ${race.races}` : 'Get ready', text: race.fromStart ? 'Whoever falls goes back to the start' : 'Whoever falls goes back to the last flag' };
      if (left !== counted && left > 0) { counted = left; sounds.count(); }
      return { title: String(Math.max(1, left)), text: bigScreen ? '' : touch ? 'Arrows to run, right half to jump. Hold to jump higher' : 'Arrow keys to run, Space to jump. Hold it to jump higher' };
    }
    if (phase !== 'racing') return null;
    if (notice && notice.until > now()) return notice;
    if (closesAt) return { title: '', text: `Race ends in ${Math.max(0, Math.ceil((closesAt - now()) / 1000))}` };
    return null;
  }
  function updateBanner() {
    const b = bannerNow();
    setText(bannerTitle, b?.title ?? '');
    setText(bannerText, b?.text ?? '');
  }

  const wayAt = (x) => `${Math.max(0, Math.min(1, (x - course.flags[0]) / (course.finish - course.flags[0]))) * 100}%`;
  function drawWay() {
    dots = seats.map((s, i) => {
      const dot = el('i');
      if (i === mine) dot.dataset.me = ''; else dot.style.background = paintOf(s.id);
      dot.hidden = s.gone;
      return dot;
    });
    const flags = [...course.flags.slice(1), course.finish].map((x) => { const f = el('i', 'flag'); f.style.left = wayAt(x); return f; });
    way.replaceChildren(...flags, ...dots);
  }

  function updatePanels() {
    if (!race) return;
    const ranking = seats.map((_, i) => i).filter((i) => !seats[i].gone)
      .sort((a, b) => (seats[a].done || Infinity) - (seats[b].done || Infinity) || (seats[b].x ?? 0) - (seats[a].x ?? 0));
    const at = ranking.indexOf(mine);
    place.hidden = at < 0;
    if (at >= 0) rank.replaceChildren(String(at + 1), el('small', '', `${ordinal(at + 1)} of ${ranking.length}`));
    seats.forEach((s, i) => { dots[i].style.left = wayAt(s.done ? course.finish : s.x ?? 0); });
    const shown = ranking.slice(0, bigScreen ? 14 : 5);
    if (at >= 5) shown.push(mine);
    order.replaceChildren(...shown.map((i) => {
      const row = el('li');
      if (i === mine) row.dataset.me = '';
      row.append(el('span', '', String(ranking.indexOf(i) + 1)), dotOf(seats[i].id), el('span', 'name', nameOf(seats[i].id)));
      return row;
    }));
  }

  function dotOf(id) {
    const node = el('i', 'dot');
    node.style.background = paintOf(id);
    return node;
  }

  function showResults(table, scores, last) {
    const lines = table.map(({ id, n, falls, points, place: at }) => {
      const row = el('li');
      if (id === me) row.dataset.me = '';
      row.append(
        el('span', '', String(at)), dotOf(id), el('span', 'name', nameOf(id)),
        el('span', '', n ? clock(n) : 'on site'), el('span', '', String(falls)), el('span', '', `+${points}`), el('span', '', String(scores[id] ?? 0)),
      );
      return row;
    });
    const head = el('li', 'head');
    head.append(...['', '', '', 'Time', 'Falls', 'Race', 'Total'].map((t) => el('span', '', t)));
    const list = el('ol', 'gallop-table');
    if (lines.length > 10) list.dataset.wide = '';
    list.append(head, ...lines);
    const card = el('div', 'gallop-panel gallop-card');
    card.append(
      el('h2', '', table[0]?.n ? `${nameOf(table[0].id)} is first` : 'Nobody made it'),
      el('p', '', last ? 'That was the last race.' : `Race ${race.race} of ${race.races}. The next course is harder.`),
      list,
    );
    results.replaceChildren(card);
    results.hidden = false;
  }

  // ---- the loop

  let last = now();
  let nextPanels = 0;
  let frame = requestAnimationFrame(function loop() {
    frame = requestAnimationFrame(loop);
    const time0 = now();
    const dt = Math.min(0.1, Math.max(0, time0 - last) / 1000);
    last = time0;
    if (!race) return;
    let part = 1;
    if (runner && phase === 'racing' && !seats[mine].gone) {
      const due = (time0 - zero) / TICK_MS;
      const away = due - tick > 40; // the tab was hidden: nobody held a key
      while (tick + 1 <= due) { moveOn(away ? 0 : held | tapped); tapped = 0; }
      part = Math.max(0, Math.min(1, due - tick));
      setText(time, clock(seats[mine].done || runner.done || tick));
    } else if (phase === 'countdown') setText(time, clock(0));
    draw(part, dt);
    updateBanner();
    if (time0 > nextPanels) { nextPanels = time0 + 200; updatePanels(); }
  });

  return {
    onMessage,
    onRoom,
    destroy() {
      cancelAnimationFrame(frame);
      effects.close();
      resizes.disconnect();
      removeEventListener('keydown', onKey);
      removeEventListener('keyup', onKey);
      removeEventListener('blur', letGo);
      stage.remove();
    },
  };
}
