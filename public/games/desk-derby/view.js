import { colorOf } from '../../palette.js';
import { isMuted, setMuted, sounds } from '../comet-run/sound.js';
import { buildCar, buildThing, lineOf, paintTable } from './art.js';
import { createEngineSound } from './engine.js';
import { BRAKE, GAS, LEFT, NITRO, RESET, RIGHT, STEP_MS, stepWorld, unpack } from './sim.js';
import { styles } from './styles.js';
import { tracks } from './tracks.js';

const KEYS = {
  ArrowLeft: LEFT, KeyA: LEFT, ArrowRight: RIGHT, KeyD: RIGHT, ArrowUp: GAS, KeyW: GAS,
  ArrowDown: BRAKE, KeyS: BRAKE, Space: NITRO, KeyR: RESET,
};
const VIEW_WIDTH = 1250; // table units that fit across the window, or
const VIEW_HEIGHT = 780; // from top to bottom, whichever shows less
const VIEW_LEAST = 640; // but at least this much across, on a phone held upright
const EYE = 900; // height of the camera above the table; lower means more depth
const BIG_SCREEN_PANEL = 300; // CSS pixels beside the table, for the ranking
const MARKS_SCALE = 0.5;
const MAX_AHEAD = 30; // steps the view may run ahead of the server
const MAX_PARTICLES = 300;

const el = (tag, className = '', text = '') => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};
const ordinal = (n) => (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th');
const seconds = (ms) => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(1).padStart(4, '0')}`;

export const view = {
  about: 'Race toy cars across the office furniture. Mind the coffee, bump the others off, and do not fall off the table.',
  scoring: 'One point for every car behind you, plus three, two and one for the podium of each race.',
  options: [
    { key: 'races', label: 'Races', values: [1, 3, 6] },
    { key: 'laps', label: 'Laps', values: [2, 3, 5] },
  ],
  createView,
};

// Without a player (me is null) this is the big screen that everyone looks at:
// the whole table, no controls.
function createView({ root, me, room, send }) {
  const bigScreen = me === null;
  const eye = bigScreen ? EYE * 3 : EYE; // it sees all of the table from further away
  const touch = !bigScreen && matchMedia('(pointer: coarse)').matches;
  const stage = el('div', 'derby');
  if (touch) stage.dataset.touch = '';
  if (bigScreen) stage.dataset.big = '';
  const canvas = el('canvas', 'derby-view');
  const place = el('div', 'derby-panel derby-place');
  const rank = el('div', 'derby-rank');
  const lap = el('div', 'derby-lap');
  const nitros = el('div', 'derby-nitros');
  nitros.append(el('i'), el('i'), el('i'));
  place.append(rank, lap, nitros);
  const order = el('ol', 'derby-panel derby-order');
  const mapPanel = el('div', 'derby-panel derby-map');
  const map = el('canvas');
  mapPanel.append(map);
  const sound = el('button', 'derby-panel derby-sound');
  sound.type = 'button';
  const banner = el('div', 'derby-banner');
  const results = el('div', 'derby-results');
  results.hidden = true;
  stage.append(el('style', '', styles), canvas, place, order, mapPanel, sound, banner, results);
  root.append(stage);
  const ctx = canvas.getContext('2d');
  const mapCtx = map.getContext('2d');

  // ---- state of the race

  let race = null; // the last sync message
  let track = null;
  let table = null; // painted table
  let marks = null; // tyre marks, on a layer of their own
  let things = [];
  let mapBase = null;
  let phase = 'waiting';
  let countdownEnds = 0;
  let closesAt = 0; // when the race ends for those still driving
  let finished = new Map(); // seat -> time
  let mine = -1;
  let cars = []; // where the cars are now, as far as this browser can tell
  let before = []; // the same, one step earlier
  let slips = []; // difference between what was shown and the corrected truth
  let pending = []; // own keys the server has not confirmed yet
  let confirmed = 0;
  let sequence = 0;
  let particles = [];
  let wrongWay = 0;
  let shake = 0;
  let boosting = 0;
  let counted = 0;
  let camera = null;
  const carArt = new Map();
  let people = new Map();

  function onRoom(next) {
    people = new Map(next.players.map((p) => [p.id, p]));
  }
  onRoom(room);
  const nameOf = (id) => people.get(id)?.name ?? 'Gone';
  const paintOf = (id) => colorOf(people.get(id)?.color ?? 0);
  function artOf(id) {
    const color = paintOf(id);
    if (!carArt.has(color)) carArt.set(color, buildCar(color));
    return carArt.get(color);
  }

  const poses = () => cars.map(({ x, y, a }) => ({ x, y, a }));
  const isHome = (seat) => finished.has(seat);
  function simulate(own) {
    before = poses();
    stepWorld(track, cars, (car, i) => (i === mine && !isHome(i) ? own : car.bits));
  }

  function onMessage(m) {
    if (m.k === 'sync') startRace(m);
    if (!race) return;
    if (m.k === 'go') {
      phase = 'racing';
      say('Go', '', 900);
      sounds.go();
    } else if (m.k === 'ack') {
      confirmed = m.q;
    } else if (m.k === 's') {
      correct(m.c);
    } else if (m.k === 'home') {
      if (!finished.size) closesAt = performance.now() + m.left;
      finished.set(m.i, m.ms);
      if (m.i === mine) say(`${finished.size}${ordinal(finished.size)} place`, seconds(m.ms), 4000);
      if (m.i === mine && finished.size <= 3) sounds.win();
    } else if (m.k === 'over') {
      phase = 'results';
      showResults(m.table, m.scores, m.last);
    }
  }

  function startRace(m) {
    if (track !== tracks[m.table]) {
      track = tracks[m.table];
      const detail = touch ? 1 : 1.5; // a picture above 16 million pixels fails on some devices
      table = paintTable(track, detail);
      things = track.solids.map((s) => buildThing(s, detail));
      marks = el('canvas');
      marks.width = track.w * MARKS_SCALE;
      marks.height = track.h * MARKS_SCALE;
      drawMapBase();
      resize();
    } else if (m.phase === 'countdown') {
      marks.getContext('2d').clearRect(0, 0, marks.width, marks.height);
    }
    race = m;
    phase = m.phase;
    mine = m.seats.indexOf(me);
    finished = new Map(m.finished);
    cars = unpack(m.cars);
    before = poses();
    slips = cars.map(() => ({ x: 0, y: 0, a: 0 }));
    pending = [];
    particles = [];
    camera = null;
    countdownEnds = performance.now() + m.ms;
    closesAt = finished.size && phase === 'racing' ? performance.now() + m.ms : 0;
    results.hidden = true;
    banner.hidden = false;
    notice = null;
    if (phase === 'results' && m.over) showResults(m.over.table, m.scores, m.race >= m.races);
    if (mine < 0 && !bigScreen && phase !== 'results') say('', 'This race is already running. You are in the next one.', 6000);
    updatePanels();
  }

  // Take the server's word for where everyone is, then replay the own keys it
  // has not seen yet. Whatever still differs is blended away, not jumped.
  function correct(packed) {
    if (phase !== 'racing') return;
    const shown = poses();
    cars = unpack(packed);
    before = poses();
    pending = mine < 0 ? [] : pending.filter((p) => p.s > confirmed);
    for (const p of pending) simulate(p.b);
    cars.forEach((car, i) => {
      const slip = slips[i];
      slip.x += shown[i].x - car.x;
      slip.y += shown[i].y - car.y;
      slip.a += turnBetween(car.a, shown[i].a);
      if (Math.hypot(slip.x, slip.y) > 160) slips[i] = { x: 0, y: 0, a: 0 };
    });
  }

  // ---- controls

  function showSound() { sound.textContent = isMuted() ? 'Sound off' : 'Sound on'; }
  sound.addEventListener('click', () => { setMuted(!isMuted()); showSound(); sound.blur(); });
  showSound();

  const engine = createEngineSound(bigScreen ? null : undefined);
  function hearEngines() {
    const car = cars[mine];
    if (!car || phase === 'results') return engine.silence();
    // On the grid the engine idles, and the gas makes it rev.
    if (phase === 'countdown') return engine.update({ ...car, a: 0, vy: 0, vx: held & GAS ? 110 : 0, bits: held }, [], GAS);
    engine.update(car, cars.filter((c) => c !== car), GAS);
  }
  const onVisibility = () => { if (document.hidden) engine.silence(); };
  document.addEventListener('visibilitychange', onVisibility);

  let held = touch ? GAS : 0;
  function onKey(event) {
    const bit = KEYS[event.code];
    if (!bit || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('input, textarea, select')) return;
    event.preventDefault();
    if (event.type === 'keydown') held |= bit; else held &= ~bit;
  }
  const letGo = () => { held = touch ? GAS : 0; };
  addEventListener('keydown', onKey);
  addEventListener('keyup', onKey);
  addEventListener('blur', letGo);
  if (touch) {
    const pads = el('div', 'derby-touch');
    for (const [label, name, bit] of [['', 'Steer left', LEFT], ['', 'Steer right', RIGHT], ['Brake', 'Brake', BRAKE], ['Nitro', 'Nitro', NITRO]]) {
      const button = el('button', '', label);
      button.type = 'button';
      button.setAttribute('aria-label', name);
      if (!label) button.innerHTML = `<svg viewBox="0 0 24 24"><path d="${bit === LEFT ? 'M17 3v18L4 12z' : 'M7 3v18l13-9z'}"/></svg>`;
      button.addEventListener('pointerdown', (e) => { e.preventDefault(); held |= bit; button.dataset.down = ''; });
      for (const end of ['pointerup', 'pointercancel', 'pointerleave']) {
        button.addEventListener(end, () => { held &= ~bit; delete button.dataset.down; });
      }
      pads.append(button);
    }
    stage.append(pads);
  }

  // ---- one step of the race, as often as on the server

  function step() {
    if (mine >= 0 && !cars[mine].gone) {
      pending.push({ s: ++sequence, b: held });
      send({ s: sequence, b: held });
      if (pending.length > MAX_AHEAD) pending.shift();
    }
    simulate(held);
    cars.forEach(leaveTraces);
    const car = cars[mine];
    if (!car) return;
    if (car.bump > 120) { shake = Math.min(12, car.bump / 30); sounds.crash(); }
    if (car.boost > boosting) sounds.boost();
    boosting = car.boost;
    const i = ((car.prog % track.n) + track.n) % track.n;
    const along = car.vx * Math.cos(track.angle[i]) + car.vy * Math.sin(track.angle[i]);
    wrongWay = along < -60 && !isHome(mine) ? wrongWay + 1 : 0;
  }

  function leaveTraces(car) {
    if (car.gone || car.fall) return;
    const cos = Math.cos(car.a);
    const sin = Math.sin(car.a);
    const sideways = Math.abs(car.vy * cos - car.vx * sin);
    const speed = Math.hypot(car.vx, car.vy);
    const backX = car.x - cos * 13;
    const backY = car.y - sin * 13;
    if (sideways > 125) {
      const pen = marks.getContext('2d');
      pen.strokeStyle = 'rgb(0 0 0 / .35)';
      pen.lineWidth = 4 * MARKS_SCALE;
      pen.beginPath();
      for (const side of [-8, 8]) {
        const x = backX - sin * side;
        const y = backY + cos * side;
        pen.moveTo(x * MARKS_SCALE, y * MARKS_SCALE);
        pen.lineTo((x - car.vx * 0.034) * MARKS_SCALE, (y - car.vy * 0.034) * MARKS_SCALE);
      }
      pen.stroke();
    }
    if (car.boost && Math.random() < 0.8) puff(backX, backY, Math.random() < 0.5 ? '#8fdcf5' : '#f18243', 0.3, -car.vx * 0.15, -car.vy * 0.15);
    else if (sideways > 110 && speed > 150 && Math.random() < 0.4) puff(backX, backY, '#c5cacb', 0.35);
    if (car.bump > 110) for (let n = 0; n < 6; n++) puff(car.x, car.y, '#f8d2b0', 0.35, (Math.random() - 0.5) * 320, (Math.random() - 0.5) * 320);
  }
  function puff(x, y, color, life, vx = (Math.random() - 0.5) * 40, vy = (Math.random() - 0.5) * 40) {
    if (particles.length < MAX_PARTICLES) particles.push({ x, y, vx, vy, color, life, left: life, size: 3 + Math.random() * 4 });
  }

  // ---- drawing

  let scale = 1; // canvas pixels per table unit
  let ratio = 1;
  function resize() {
    ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(stage.clientWidth * ratio));
    canvas.height = Math.max(1, Math.round(stage.clientHeight * ratio));
    scale = Math.min(Math.max(canvas.width / VIEW_WIDTH, canvas.height / VIEW_HEIGHT), canvas.width / VIEW_LEAST);
    if (bigScreen && track) scale = Math.min((canvas.width - BIG_SCREEN_PANEL * ratio) / (track.w + 160), canvas.height / (track.h + 160));
  }
  const resizes = new ResizeObserver(resize);
  resizes.observe(stage);
  resize();

  // Follow the own car; without one, or once it is home, follow the race.
  function watched() {
    if (mine >= 0 && !isHome(mine) && !cars[mine].gone) return mine;
    let best = -1;
    cars.forEach((c, i) => { if (!c.gone && !isHome(i) && (best < 0 || c.prog > cars[best].prog)) best = i; });
    return best >= 0 ? best : Math.max(0, mine);
  }

  function draw(part, dt) {
    const fade = Math.exp(-dt * 11);
    const shown = cars.map((car, i) => {
      const from = before[i];
      const slip = slips[i];
      slip.x *= fade; slip.y *= fade; slip.a *= fade;
      const jumped = Math.hypot(car.x - from.x, car.y - from.y) > 120;
      const t = jumped ? 1 : part;
      return {
        x: from.x + (car.x - from.x) * t + slip.x,
        y: from.y + (car.y - from.y) * t + slip.y,
        a: from.a + turnBetween(from.a, car.a) * t + slip.a,
      };
    });

    const target = watched();
    const { x: tx, y: ty } = shown[target];
    const aheadX = cars[target].vx * 0.28;
    const aheadY = cars[target].vy * 0.2;
    if (!camera || Math.hypot(camera.x - tx, camera.y - ty) > 1000) camera = { x: tx, y: ty, ax: aheadX, ay: aheadY };
    // The view leads the car a little, and that lead changes gently.
    const ease = 1 - Math.exp(-dt * 2.5);
    camera.ax += (aheadX - camera.ax) * ease;
    camera.ay += (aheadY - camera.ay) * ease;
    if (camera.target !== target) camera.glide = { x: camera.x - tx - camera.ax, y: camera.y - ty - camera.ay };
    camera.target = target;
    camera.glide.x *= 1 - ease;
    camera.glide.y *= 1 - ease;
    camera.x = tx + camera.ax + camera.glide.x;
    camera.y = ty + camera.ay + camera.glide.y;
    shake *= Math.exp(-dt * 12);
    const spare = 90; // how much of the void beyond the table may come into view
    const limit = (at, size, all) => (bigScreen || size > all + spare * 2 ? all / 2 : Math.max(size / 2 - spare, Math.min(all + spare - size / 2, at)));
    const eyeX = limit(camera.x, canvas.width / scale, track.w) + (Math.random() - 0.5) * shake;
    const eyeY = limit(camera.y, canvas.height / scale, track.h) + (Math.random() - 0.5) * shake;
    const midX = (canvas.width - (bigScreen ? BIG_SCREEN_PANEL * ratio : 0)) / 2;
    const midY = canvas.height / 2;
    // Everything is placed through this: a point at some height above the
    // table is nearer to the camera, so it moves outwards and grows.
    const put = (x, y, height = 0, angle = 0, size = 1) => {
      const f = (scale * eye) / (eye - height);
      const cos = Math.cos(angle) * f * size;
      const sin = Math.sin(angle) * f * size;
      ctx.setTransform(cos, sin, -sin, cos, midX + (x - eyeX) * f, midY + (y - eyeY) * f);
    };
    const inView = (x, y, reach) => Math.abs(x - eyeX) * scale < midX + reach * scale && Math.abs(y - eyeY) * scale < midY + reach * scale;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const now = performance.now();
    const visible = cars.map((_, i) => i).filter((i) => !cars[i].gone && inView(shown[i].x, shown[i].y, 80));

    // Whoever has fallen off tumbles past the table, so draw those first.
    // A reset, which also uses the fall timer, happens on the table.
    const depth = (i) => (cars[i].fall && (cars[i].x < 0 || cars[i].y < 0 || cars[i].x > track.w || cars[i].y > track.h) ? (31 - cars[i].fall) ** 2 * 1.6 : 0);
    for (const i of visible) if (depth(i)) drawCar(put, artOf(race.seats[i]), shown[i], 1, -depth(i));

    put(0, 0);
    ctx.drawImage(table, 0, 0, track.w, track.h);
    ctx.drawImage(marks, 0, 0, track.w, track.h);

    for (const i of visible) {
      if (depth(i)) continue;
      const flicker = cars[i].ghost || cars[i].fall;
      const faint = flicker && (isHome(i) || Math.floor(now / 90) % 2);
      drawCar(put, artOf(race.seats[i]), shown[i], faint ? 0.4 : 1, 0);
    }

    particles = particles.filter((p) => (p.left -= dt) > 0);
    for (const p of particles) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      const age = p.left / p.life;
      put(p.x, p.y, 8 + (1 - age) * 14);
      ctx.globalAlpha = age * 0.8;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.size * (1.6 - age * 0.6), 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Things lean away from the middle, so the far ones go first.
    const far = (s) => (s.x - eyeX) ** 2 + (s.y - eyeY) ** 2;
    things.filter((s) => inView(s.x, s.y, s.reach + 40)).sort((a, b) => far(b) - far(a)).forEach((s) => drawThing(put, s, Math.sqrt(far(s)) + s.reach));

    drawNames(visible.filter((i) => !cars[i].fall), shown, (x, y) => [midX + (x - eyeX) * scale, midY + (y - eyeY) * scale], now);
    drawMap();
  }

  function drawCar(put, art, { x, y, a }, alpha, height) {
    ctx.globalAlpha = alpha;
    if (!height) {
      put(x, y);
      ctx.drawImage(art.glow, -46, -46, 92, 92);
      put(x + 4, y + 6, 0, a);
      ctx.fillStyle = 'rgb(0 0 0 / .5)';
      ctx.fill(art.shadow);
    }
    for (const [z, color, paths] of art.layers) {
      put(x, y, height + z * 1.3, a, bigScreen ? 1.6 : 1.1);
      ctx.fillStyle = color;
      for (const path of paths) ctx.fill(path);
    }
    ctx.globalAlpha = 1;
  }

  function drawThing(put, s, distance) {
    // Enough layers that the sides look closed.
    const lean = (distance * scale * s.height) / (eye - s.height);
    const most = s.shades.length - 1;
    const layers = Math.min(most, Math.max(s.tapered ? 14 : 3, Math.ceil(lean / 2)));
    ctx.globalAlpha = s.clear ? 0.2 : 1;
    for (let layer = 0; layer < layers; layer++) {
      const t = layer / layers;
      put(s.x, s.y, s.height * t, s.rot, s.taper(t));
      ctx.fillStyle = s.shades[Math.round(t * most)];
      ctx.fill(s.shape);
    }
    ctx.globalAlpha = s.clear ? 0.85 : 1;
    put(s.x, s.y, s.height, s.rot, s.taper(1));
    ctx.drawImage(s.face, -s.w / 2, -s.h / 2, s.w, s.h);
    ctx.globalAlpha = 1;
  }

  function drawNames(seats, shown, toScreen, now) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = `600 ${Math.round(13 * ratio)}px 'Albert Sans', Archivo, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4 * ratio;
    ctx.strokeStyle = 'rgb(15 19 23 / .8)';
    for (const i of seats) {
      const [x, y] = toScreen(shown[i].x, shown[i].y - (bigScreen ? 44 : 32));
      if (i === mine) {
        const tip = y + (4 + Math.sin(now / 180) * 3) * ratio;
        ctx.beginPath();
        ctx.moveTo(x, tip);
        ctx.lineTo(x - 9 * ratio, tip - 13 * ratio);
        ctx.lineTo(x + 9 * ratio, tip - 13 * ratio);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = '#f18243';
        ctx.fill();
        continue;
      }
      const name = nameOf(race.seats[i]);
      ctx.strokeText(name, x, y);
      ctx.fillStyle = '#fff';
      ctx.fillText(name, x, y);
    }
  }

  const MAP_SCALE = 0.056; // CSS pixels per table unit on the small map
  function drawMapBase() {
    const sharp = Math.min(2, devicePixelRatio || 1);
    map.width = track.w * MAP_SCALE * sharp;
    map.height = track.h * MAP_SCALE * sharp;
    map.style.width = `${track.w * MAP_SCALE}px`;
    mapBase = el('canvas');
    mapBase.width = map.width;
    mapBase.height = map.height;
    const base = mapBase.getContext('2d');
    base.lineJoin = 'round';
    base.lineWidth = 7 * sharp;
    base.strokeStyle = 'rgb(255 255 255 / .3)';
    base.stroke(lineOf(track, MAP_SCALE * sharp));
    base.fillStyle = '#fff';
    base.fillRect(track.x[0] * MAP_SCALE * sharp - sharp, track.y[0] * MAP_SCALE * sharp - 5 * sharp, 2 * sharp, 10 * sharp);
  }
  function drawMap() {
    const sharp = map.width / (track.w * MAP_SCALE);
    const dot = (car, size, color) => {
      mapCtx.fillStyle = color;
      mapCtx.beginPath();
      mapCtx.arc(car.x * MAP_SCALE * sharp, car.y * MAP_SCALE * sharp, size * sharp, 0, 7);
      mapCtx.fill();
    };
    mapCtx.clearRect(0, 0, map.width, map.height);
    mapCtx.drawImage(mapBase, 0, 0);
    cars.forEach((car, i) => { if (!car.gone && i !== mine) dot(car, 2.5, paintOf(race.seats[i])); });
    if (mine < 0 || cars[mine].gone) return;
    dot(cars[mine], 6, '#0f1317');
    dot(cars[mine], 4.5, '#f18243');
  }

  // ---- panels

  let notice = null;
  function say(title, text, ms) { notice = { title, text, until: performance.now() + ms }; }

  function bannerNow() {
    const now = performance.now();
    if (phase === 'countdown') {
      const left = Math.ceil((countdownEnds - now) / 1000);
      if (left > 3) return { title: track.name, text: `Race ${race.race} of ${race.races}` };
      if (left !== counted && left > 0) { counted = left; sounds.count(); }
      return { title: String(Math.max(1, left)), text: bigScreen || race.race > 1 ? '' : touch ? 'The gas is always on. You steer, brake and use nitro' : 'Arrow keys to drive, Space for nitro, R to get back on the track' };
    }
    if (phase !== 'racing') return null;
    const car = cars[mine];
    if (car && !isHome(mine)) {
      if (car.off) return { title: '', text: touch ? 'You missed a part of the lap' : 'You missed a part of the lap. Press R to go back' };
      if (wrongWay > 20) return { title: 'Turn around', text: '' };
    }
    if (notice && notice.until > now) return notice;
    if (closesAt) return { title: '', text: `Race ends in ${Math.max(0, Math.ceil((closesAt - now) / 1000))}` };
    return null;
  }

  const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const bannerTitle = el('strong');
  const bannerText = el('span');
  banner.append(bannerTitle, bannerText);
  function updateBanner() {
    const b = bannerNow();
    setText(bannerTitle, b?.title ?? '');
    setText(bannerText, b?.text ?? '');
  }

  function updatePanels() {
    if (!race) return;
    const home = [...finished.keys()];
    const rest = cars.map((_, i) => i).filter((i) => !finished.has(i)).sort((a, b) => cars[b].prog - cars[a].prog);
    const ranking = [...home, ...rest].filter((i) => !cars[i].gone);
    const at = ranking.indexOf(mine);
    place.hidden = at < 0;
    if (at >= 0) {
      const car = cars[mine];
      rank.replaceChildren(String(at + 1), el('small', '', `${ordinal(at + 1)} of ${ranking.length}`));
      const laps = Math.floor(car.prog / track.n) + 1;
      setText(lap, isHome(mine) ? 'Finished' : `Lap ${Math.max(1, Math.min(race.laps, laps))} of ${race.laps}`);
      [...nitros.children].forEach((n, i) => n.toggleAttribute('data-full', i < car.nitros));
    }
    const rows = ranking.slice(0, bigScreen ? 10 : 5);
    if (at >= 5) rows.push(mine);
    order.replaceChildren(...rows.map((i) => {
      const row = el('li');
      if (i === mine) row.dataset.me = '';
      row.append(el('span', '', String(ranking.indexOf(i) + 1)), dotOf(race.seats[i]), el('span', 'name', nameOf(race.seats[i])));
      return row;
    }));
  }

  function dotOf(id) {
    const node = el('i', 'dot');
    node.style.background = paintOf(id);
    return node;
  }

  function showResults(table, scores, last) {
    const rows = table.map(({ id, ms, points }, i) => {
      const row = el('li');
      if (id === me) row.dataset.me = '';
      row.append(
        el('span', '', String(i + 1)), dotOf(id), el('span', 'name', nameOf(id)),
        el('span', '', ms ? seconds(ms) : 'on track'), el('span', '', `+${points}`), el('span', '', String(scores[id] ?? 0)),
      );
      return row;
    });
    const head = el('li', 'head');
    head.append(...['', '', '', 'Time', 'Race', 'Total'].map((t) => el('span', '', t)));
    const list = el('ol', 'derby-table');
    if (rows.length > 10) list.dataset.wide = '';
    list.append(head, ...rows);
    const card = el('div', 'derby-panel derby-card');
    card.append(
      el('h2', '', track.name),
      el('p', '', last ? 'That was the last race.' : `Race ${race.race} of ${race.races}. The leader starts the next one from the back.`),
      list,
    );
    results.replaceChildren(card);
    results.hidden = false;
  }

  // ---- the loop

  let last = performance.now();
  let owed = 0;
  let nextPanels = 0;
  let nextSound = 0;
  let frame = requestAnimationFrame(function loop(now) {
    frame = requestAnimationFrame(loop);
    const dt = Math.min(0.25, Math.max(0, now - last) / 1000);
    last = now;
    if (!race) return;
    if (phase === 'racing') {
      owed = Math.min(owed + dt * 1000, STEP_MS * 5);
      while (owed >= STEP_MS) { owed -= STEP_MS; step(); }
    } else owed = 0;
    draw(phase === 'racing' ? owed / STEP_MS : 1, dt);
    updateBanner();
    if (now > nextSound) { nextSound = now + 30; hearEngines(); }
    if (now > nextPanels) { nextPanels = now + 200; updatePanels(); }
  });

  return {
    onMessage,
    onRoom,
    destroy() {
      cancelAnimationFrame(frame);
      engine.destroy();
      document.removeEventListener('visibilitychange', onVisibility);
      resizes.disconnect();
      removeEventListener('keydown', onKey);
      removeEventListener('keyup', onKey);
      removeEventListener('blur', letGo);
      stage.remove();
    },
  };
}

function turnBetween(from, to) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}
