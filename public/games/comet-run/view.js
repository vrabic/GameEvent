import { colorOf } from '../../palette.js';
import { Playback } from './playback.js';
import { isMuted, setMuted, sounds } from './sound.js';

const KEYS = {
  ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3,
  KeyW: 0, KeyD: 1, KeyS: 2, KeyA: 3,
};
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const BOOST_TICKS = 14;
const SWIPE_PX = 16;
const READABLE_CELL = 5; // CSS pixels; below this the camera follows the player
const CLOSE_CELL = 9;
const FADE_MS = 700;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export const view = {
  about: 'Steer your comet and leave a trail of light. Hit a trail or the wall and you are out. The last comet flying wins the round. Arrow keys or WASD steer, the space bar boosts three times per round. On a phone, swipe.',
  scoring: 'One point for every comet you outlast, plus two for winning the round.',
  options: [{ key: 'rounds', label: 'Rounds', values: [3, 5, 10] }],
  createView,
};

const STYLE = `
.cr { display: flex; height: 100%; }
.cr-field { position: relative; flex: 1; touch-action: none; user-select: none; -webkit-user-select: none; overflow: hidden; }
.cr-field canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.cr-message { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 6px; padding: 16px; text-align: center; pointer-events: none; text-shadow: 0 2px 14px #0c1350, 0 0 4px #0c1350; }
.cr-message b { font-size: clamp(40px, 8vw, 104px); font-weight: 850; font-stretch: 114%; line-height: 1; }
.cr-message span { font-size: clamp(18px, 2.2vw, 26px); font-weight: 650; }
.cr-status { position: absolute; left: 12px; bottom: 10px; display: flex; flex-wrap: wrap; gap: 4px 18px; font-weight: 700; pointer-events: none; text-shadow: 0 0 4px #0c1350, 0 0 4px #0c1350; }
.cr-boost { position: absolute; right: 16px; bottom: 16px; width: 92px; height: 92px; border-radius: 50%; border: 0; background: var(--pink); color: var(--ink); font-weight: 800; display: none; }
@media (pointer: coarse) { .cr-boost { display: block; } }
.cr-side { flex: 0 0 232px; padding: 12px; overflow-y: auto; background: var(--deep); display: flex; flex-direction: column; gap: 10px; }
.cr-side ol { margin: 0; padding: 0; list-style: none; display: grid; gap: 3px; }
.cr-side li { display: flex; gap: 8px; padding: 3px 8px; border-inline-start: 12px solid var(--seat); font-size: 16px; font-weight: 650; }
.cr-side li.out { opacity: .55; }
.cr-side li.me { background: var(--cobalt); }
.cr-side li span:first-child { flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.cr-side li span:last-child { font-variant-numeric: tabular-nums; font-weight: 800; }
.cr-side button { min-height: 44px; margin-top: auto; font-size: 16px; }
@media (max-width: 820px) { .cr-side { display: none; } }
`;

function createView({ root, me, room, send }) {
  root.innerHTML = `<style>${STYLE}</style>
    <div class="cr">
      <div class="cr-field">
        <canvas></canvas>
        <div class="cr-message" role="status"></div>
        <div class="cr-status"><span></span><span></span><span></span></div>
        <button class="cr-boost" type="button">Boost</button>
      </div>
      <aside class="cr-side"><strong></strong><ol></ol><button type="button"></button></aside>
    </div>`;
  const find = (selector) => root.querySelector(selector);
  const field = find('.cr-field');
  const canvas = find('canvas');
  const ctx = canvas.getContext('2d');
  const [aliveText, boostText, watchText] = find('.cr-status').children;
  const sideTitle = find('.cr-side strong');
  const list = find('.cr-side ol');
  const mute = find('.cr-side button');
  const messageBox = find('.cr-message');

  let players = new Map(room.players.map((p) => [p.id, p]));
  let round = null; // everything about the current round, see startRound
  let camera = null;
  let sparks = [];
  let shake = 0;
  let frame = 0;
  let lastFrame = performance.now();

  // ---- messages from the server

  function onMessage(message) {
    if (message.k === 'sync') startRound(message);
    else round?.playback.receive(message, performance.now());
  }

  function startRound(sync) {
    round = {
      ...sync,
      playback: new Playback(sync.step, sync.n),
      startsAt: performance.now() + sync.ms,
      counted: Infinity,
      fading: [],
      riders: sync.riders.map((r, index) => {
        const player = players.get(r.id);
        const { trail } = r;
        const corners = [];
        for (let i = 0; i < trail.length; i += 2) corners.push([trail[i], trail[i + 1]]);
        const head = corners.at(-1);
        return {
          ...r, index,
          name: player?.name ?? 'Gone',
          color: colorOf(player?.color ?? 7),
          corners, // the finished part of the trail
          path: head ? [head] : [], // the cells of the current tick; the head glides along them
          boostUntil: -1,
        };
      }),
    };
    round.mine = round.riders.find((r) => r.id === me) ?? null;
    camera = null;
    sparks = [];
    if (sync.over) showResult(sync.over);
    else say();
    drawSide();
  }

  function apply(message) {
    switch (message.k) {
      case 'go':
        round.phase = 'racing';
        say();
        sounds.go();
        break;
      case 'tick': applyTick(message); break;
      case 'boost': {
        const rider = round.riders[message.r];
        rider.charges = message.charges;
        rider.boostUntil = round.playback.tick + BOOST_TICKS;
        if (rider === round.mine) { sounds.boost(); drawStatus(); }
        break;
      }
      case 'over':
        round.phase = 'over';
        round.scores = message.scores;
        showResult(message);
        drawSide();
        break;
    }
  }

  function applyTick({ m, d, i }) {
    for (const r of round.riders) if (r.alive) finishPath(r);
    for (let k = 0; k < m.length; k += 3) round.riders[m[k]].path.push([m[k + 1], m[k + 2]]);
    if (i) round.inset = i;
    if (!d) return;
    for (const index of d) crash(round.riders[index]);
    drawSide();
  }

  // Adds the last tick's cells to the trail, keeping only its bends.
  function finishPath(r) {
    for (const cell of r.path.slice(1)) {
      const [a, b] = [r.corners.at(-2), r.corners.at(-1)];
      const straight = a && Math.sign(b[0] - a[0]) === cell[0] - b[0] && Math.sign(b[1] - a[1]) === cell[1] - b[1];
      if (straight) r.corners[r.corners.length - 1] = cell;
      else r.corners.push(cell);
      r.dir = DX.findIndex((dx, d) => dx === cell[0] - b[0] && DY[d] === cell[1] - b[1]);
    }
    r.path = [r.path.at(-1)];
  }

  function crash(r) {
    finishPath(r);
    r.alive = false;
    const [x, y] = r.corners.at(-1);
    round.fading.push({ corners: r.corners, color: r.color, since: performance.now() });
    if (!calm.matches) {
      for (let k = 0; k < 26; k++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 3 + Math.random() * 14;
        sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, color: r.color });
      }
    }
    if (r === round.mine) {
      shake = calm.matches ? 0 : 1;
      sounds.myCrash();
    } else sounds.crash();
  }

  // ---- text

  function say(big = '', small = '') {
    messageBox.replaceChildren();
    if (big) messageBox.append(Object.assign(document.createElement('b'), { textContent: big }));
    if (small) messageBox.append(Object.assign(document.createElement('span'), { textContent: small }));
    drawStatus();
  }

  function showResult({ winner, gained }) {
    const name = players.get(winner)?.name;
    const points = gained[me];
    const mine = points === undefined ? '' : points === 1 ? 'You get 1 point.' : `You get ${points} points.`;
    if (winner === me) sounds.win();
    say(winner === null ? 'Nobody made it' : winner === me ? 'You win!' : `${name ?? 'Somebody'} wins`,
      [mine, round.round < round.rounds ? 'Next round is coming up.' : 'That was the last round.'].filter(Boolean).join(' '));
  }

  function countDown(now) {
    const seconds = Math.max(1, Math.ceil((round.startsAt - now) / 1000));
    if (seconds === round.counted) return;
    round.counted = seconds;
    say(String(seconds), `Round ${round.round} of ${round.rounds}${round.mine ? '' : '. You ride from the next round on.'}`);
    sounds.count();
  }

  function drawStatus() {
    const alive = round.riders.filter((r) => r.alive).length;
    aliveText.textContent = `${alive} flying`;
    const { mine } = round;
    boostText.textContent = mine?.alive ? `Boosts: ${mine.charges}` : '';
    watchText.textContent = mine?.alive || round.phase === 'over' ? '' : 'You are watching';
    const button = find('.cr-boost');
    button.hidden = !mine?.alive;
    button.disabled = !mine?.charges;
  }

  function drawSide() {
    sideTitle.textContent = `Round ${round.round} of ${round.rounds}`;
    const riding = new Map(round.riders.map((r) => [r.id, r]));
    const rows = [...players.values()]
      .filter((p) => riding.has(p.id) || round.scores[p.id] !== undefined)
      .sort((a, b) => (round.scores[b.id] ?? 0) - (round.scores[a.id] ?? 0));
    list.replaceChildren(...rows.map((p) => {
      const item = document.createElement('li');
      item.className = `${riding.get(p.id)?.alive ? '' : 'out'} ${p.id === me ? 'me' : ''}`;
      item.style.setProperty('--seat', colorOf(p.color));
      for (const text of [p.name, round.scores[p.id] ?? 0]) {
        item.append(Object.assign(document.createElement('span'), { textContent: text }));
      }
      return item;
    }));
    drawStatus();
  }

  const labelMute = () => { mute.textContent = isMuted() ? 'Turn sound on' : 'Turn sound off'; };
  labelMute();

  // ---- drawing

  function draw(now) {
    frame = requestAnimationFrame(draw);
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    if (!round) return;
    if (round.phase === 'countdown') countDown(now);
    const progress = round.playback.advance(now, apply);

    const dpr = Math.min(devicePixelRatio || 1, 2);
    const width = field.clientWidth;
    const height = field.clientHeight;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    for (const r of round.riders) if (r.alive) r.head = along(r.path, progress);

    moveCamera(width, height, dt);
    const s = camera.cell * dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#070b33';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    shake = Math.max(0, shake - dt * 2.5);
    const wobble = () => (Math.random() - 0.5) * shake * 14 * dpr;
    // From here on one unit is one cell, and (0, 0) is the middle of the first cell.
    ctx.setTransform(s, 0, 0, s,
      canvas.width / 2 - (camera.x + 0.5) * s + s / 2 + wobble(),
      canvas.height / 2 - (camera.y + 0.5) * s + s / 2 + wobble());

    drawArena(now);
    drawTrails(now);
    drawHeads(now);
    drawSparks(dt);
    drawNames(dpr);
  }

  function along(path, progress) {
    const at = progress * (path.length - 1);
    const i = Math.min(Math.floor(at), path.length - 2);
    if (i < 0) return path[0];
    const [a, b] = [path[i], path[i + 1]];
    return [a[0] + (b[0] - a[0]) * (at - i), a[1] + (b[1] - a[1]) * (at - i)];
  }

  // The whole arena if it is readable, otherwise a window around the player.
  function moveCamera(width, height, dt) {
    const { w, h, mine } = round;
    const whole = Math.min(width / (w + 1), height / (h + 1));
    const follow = whole < READABLE_CELL && mine?.alive;
    const target = { cell: whole, x: w / 2, y: h / 2 };
    if (follow) {
      target.cell = CLOSE_CELL;
      const halfW = width / CLOSE_CELL / 2;
      const halfH = height / CLOSE_CELL / 2;
      const clamp = (v, half, size) => (half * 2 >= size + 2 ? size / 2 : Math.max(half - 1, Math.min(size + 1 - half, v)));
      target.x = clamp(mine.head[0] + 0.5, halfW, w);
      target.y = clamp(mine.head[1] + 0.5, halfH, h);
    }
    if (!camera) { camera = target; return; }
    // Follow at once; only the change between close and whole view glides.
    const ease = 1 - Math.exp(-dt * (follow && Math.abs(camera.cell - target.cell) < 0.1 ? 14 : 5));
    for (const key of ['cell', 'x', 'y']) camera[key] += (target[key] - camera[key]) * ease;
  }

  function drawArena(now) {
    const { w, h, inset } = round;
    ctx.fillStyle = '#c9301a';
    ctx.fillRect(-0.5, -0.5, w, h);
    ctx.fillStyle = '#0c1350';
    ctx.fillRect(inset - 0.5, inset - 0.5, w - inset * 2, h - inset * 2);
    ctx.save();
    ctx.beginPath();
    ctx.rect(inset - 0.5, inset - 0.5, w - inset * 2, h - inset * 2);
    ctx.clip();
    ctx.fillStyle = '#4a5bd0';
    for (let i = 0; i < w * h / 90; i++) { // fixed stars, spread by an irrational step
      const x = (i * 0.754877666 % 1) * w;
      const y = (i * 0.569840296 % 1) * h;
      const size = 0.12 + (i % 5) * 0.05;
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
    }
    ctx.restore();
    ctx.strokeStyle = inset && Math.floor(now / 250) % 2 && !calm.matches ? '#fff' : '#ffb3d9';
    ctx.lineWidth = 0.35;
    ctx.strokeRect(inset - 0.5, inset - 0.5, w - inset * 2, h - inset * 2);
  }

  function strokeTrail(corners, extra) {
    ctx.beginPath();
    ctx.moveTo(...corners[0]);
    for (const c of corners) ctx.lineTo(...c);
    for (const c of extra) ctx.lineTo(...c);
    ctx.stroke();
  }

  function drawTrails(now) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    round.fading = round.fading.filter((f) => now - f.since < FADE_MS);
    for (const f of round.fading) {
      ctx.globalAlpha = 1 - (now - f.since) / FADE_MS;
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 0.6 * ctx.globalAlpha;
      strokeTrail(f.corners, []);
    }
    for (const r of round.riders) {
      if (!r.alive) continue;
      // With a boost the head may already be past the first cell of this tick.
      const passed = r.path.length === 3 && Math.hypot(r.head[0] - r.path[0][0], r.head[1] - r.path[0][1]) >= 1 ? [r.path[1]] : [];
      const extra = [...passed, r.head];
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 1.15;
      strokeTrail(r.corners, extra);
      ctx.globalAlpha = 1;
      ctx.lineWidth = r === round.mine ? 0.72 : 0.58;
      strokeTrail(r.corners, extra);
    }
    ctx.globalAlpha = 1;
  }

  function circle([x, y], radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawHeads(now) {
    for (const r of round.riders) {
      if (!r.alive) continue;
      const boosting = round.playback.tick < r.boostUntil;
      ctx.globalAlpha = 0.3;
      circle(r.head, boosting ? 2.6 : 1.6, boosting ? '#fff' : r.color);
      ctx.globalAlpha = 1;
      circle(r.head, 0.95, r.color);
      circle(r.head, 0.5, '#fff');
      if (r !== round.mine) continue;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 0.28;
      ctx.beginPath();
      ctx.arc(...r.head, 1.9, 0, Math.PI * 2);
      ctx.stroke();
      if (round.phase !== 'countdown') continue;
      // Show the way before the start.
      const reach = 4 + (calm.matches ? 0 : Math.sin(now / 160) * 0.7);
      const [dx, dy] = [DX[r.dir], DY[r.dir]];
      const [x, y] = [r.head[0] + dx * reach, r.head[1] + dy * reach];
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(x + dx * 1.8, y + dy * 1.8);
      ctx.lineTo(x - dy * 1.3, y + dx * 1.3);
      ctx.lineTo(x + dy * 1.3, y - dx * 1.3);
      ctx.fill();
    }
  }

  function drawSparks(dt) {
    sparks = sparks.filter((p) => (p.life -= dt * 1.7) > 0);
    for (const p of sparks) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 0.25, p.y - 0.25, 0.5, 0.5);
    }
    ctx.globalAlpha = 1;
  }

  // Names before the start, and for everyone who is only watching.
  function drawNames(dpr) {
    if (round.phase === 'racing' && round.mine?.alive) return;
    const t = ctx.getTransform();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = `700 ${14 * dpr}px Archivo, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4 * dpr;
    ctx.strokeStyle = '#0c1350';
    for (const r of round.riders) {
      if (!r.alive) continue;
      const name = r === round.mine ? 'You' : r.name;
      const half = ctx.measureText(name).width / 2 + 4 * dpr;
      const x = Math.max(half, Math.min(canvas.width - half, t.a * r.head[0] + t.e));
      const y = t.d * (r.head[1] - 2.4) + t.f;
      ctx.strokeText(name, x, Math.max(16 * dpr, y));
      ctx.fillStyle = r.color;
      ctx.fillText(name, x, Math.max(16 * dpr, y));
    }
  }

  // ---- steering

  const canSteer = () => round?.mine?.alive && round.phase !== 'over';

  function steer(dir) {
    if (!canSteer()) return;
    send({ dir });
    sounds.turn();
    if (round.phase === 'countdown' && (dir - round.mine.dir) % 2) round.mine.dir = dir;
  }
  function boost() {
    if (canSteer() && round.phase === 'racing' && round.mine.charges > 0) send({ boost: true });
  }

  function onKey(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code in KEYS) {
      event.preventDefault();
      if (!event.repeat) steer(KEYS[event.code]);
    } else if (event.code === 'Space' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      if (!event.repeat) boost();
    }
  }

  // A swipe turns as soon as it is long enough; keep the finger down to go on.
  let swipe = null;
  const onDown = (event) => { if (event.target === canvas) swipe = { id: event.pointerId, x: event.clientX, y: event.clientY, dir: -1 }; };
  const onMove = (event) => {
    if (swipe?.id !== event.pointerId) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
    const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
    Object.assign(swipe, { x: event.clientX, y: event.clientY });
    if (dir !== swipe.dir) { swipe.dir = dir; steer(dir); }
  };
  const onUp = () => { swipe = null; };

  addEventListener('keydown', onKey);
  field.addEventListener('pointerdown', onDown);
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);
  find('.cr-boost').addEventListener('pointerdown', (event) => { event.preventDefault(); boost(); });
  mute.addEventListener('click', () => { setMuted(!isMuted()); labelMute(); mute.blur(); });
  frame = requestAnimationFrame(draw);

  return {
    onMessage,
    onRoom(next) {
      players = new Map(next.players.map((p) => [p.id, p]));
      if (round) drawSide();
    },
    destroy() {
      cancelAnimationFrame(frame);
      removeEventListener('keydown', onKey);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
    },
  };
}
