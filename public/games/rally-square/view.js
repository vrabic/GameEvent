import { PADDLE_SPEED, TEAMS, clampPaddle, moveBall } from './rules.js';
import { createCourt } from './court.js';
import { createSound } from './sound.js';
import { COLORS, css } from './style.js';

const KEY_SPEED = 800; // units per second, reached after a short run-up
const SEND_EVERY_MS = 33;
const MAX_LEAD = 0.2; // never predict further ahead than this, in seconds
const LEFT = ['ArrowLeft', 'ArrowUp', 'KeyA'];
const RIGHT = ['ArrowRight', 'ArrowDown', 'KeyD'];

export const view = {
  about: 'Team Pong on a square court. Defend your side together and send the ball past the others. '
    + 'Where it meets your paddle decides where it goes.',
  scoring: 'Everyone gets the points of their team.',
  options: [
    { key: 'minutes', label: 'Minutes', values: [2, 3, 5] },
    { key: 'teams', label: 'Teams', values: ['auto', 2, 4] },
  ],
  createView,
};

// me is null on a big screen, which only watches.
function createView({ root, me, room, send }) {
  const el = (tag, className, parent, text = '') => {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    parent?.append(node);
    return node;
  };
  const page = el('div', 'rs');
  el('style', '', page, css);
  const courtBox = el('div', 'rs-court', page);
  const court = createCourt(courtBox.appendChild(document.createElement('canvas')));
  const say = el('div', 'rs-say rs-glass', courtBox);
  say.setAttribute('role', 'status');
  const panel = el('div', 'rs-side', page);
  const clock = el('div', 'rs-clock', panel);
  const teams = el('div', 'rs-teams', panel);
  const soundButton = el('button', 'rs-sound', panel);
  soundButton.type = 'button';
  soundButton.hidden = me === null; // nobody clicks on a big screen
  root.append(page);

  const sound = createSound();
  let state = null; // last sync
  let paddles = []; // { id, side, row, length, saves, u, to }
  let balls = []; // predicted; ox and oy fade out the difference to the last prediction
  let seconds = 0;
  let flash = null;
  let target = null; // where the own paddle is heading, null before the first input
  let overtimeNote = 0; // timer that hides the note again
  let run = 0; // how long an arrow key has been held
  const held = new Set();

  // ---- keeping up with the server

  let lead = 0.05; // measured delay from an input to the update that includes it
  let sentAt = -Infinity;
  let lastSent = null;
  let counter = 0;
  const waiting = new Map(); // input number -> time sent
  const mine = () => paddles.find((p) => p.id === me);

  function sendTarget(now) {
    if (target === null || now - sentAt < SEND_EVERY_MS) return;
    const to = Math.round(target);
    if (to === lastSent) return;
    counter = (counter + 1) % 100;
    waiting.set(counter, now);
    send({ to, n: counter });
    sentAt = now;
    lastSent = to;
  }

  function measureDelay(n) {
    const sent = waiting.get(n);
    if (sent === undefined) return;
    const delay = (performance.now() - sent) / 1000;
    lead += (Math.min(MAX_LEAD, delay) - lead) * 0.1;
    for (const key of waiting.keys()) { // everything up to n is answered
      waiting.delete(key);
      if (key === n) break;
    }
  }

  function onSync(message) {
    const before = new Map(paddles.map((p) => [p.id, p]));
    const first = !state;
    const phaseChanged = state?.phase !== message.phase;
    state = message;
    seconds = message.clock;
    paddles = message.paddles.map((p) => {
      const old = before.get(p.id);
      return old?.side === p.side ? { ...p, u: old.u, to: p.u } : { ...p, to: p.u };
    });
    const own = mine();
    if (own && before.get(me)?.side !== own.side) target = lastSent = null;
    if (own && target !== null) target = clampPaddle(target, own.length, state.court.corner);
    if (message.goal) {
      flash = { side: message.goal.side, until: performance.now() + 900 };
      sound.goal(own ? message.goal.scorers.includes(own.side) : true);
    }
    if (message.phase !== 'play') balls = [];
    if (phaseChanged && message.phase === 'play' && !first) sound.go();
    showTeams();
    showMessage();
  }

  function onUpdate(message) {
    if (!state) return;
    seconds = message.c;
    message.p.forEach((u, i) => { if (paddles[i]) paddles[i].to = u; });
    const own = paddles.findIndex((p) => p.id === me);
    if (own >= 0) measureDelay(message.n[own]);

    const shown = new Map(balls.map((b) => [b.id, b]));
    balls = message.b.map(([id, x, y, vx, vy, last, wait]) => {
      const ball = { id, x, y, vx, vy, last, wait, ox: 0, oy: 0, gone: false };
      advance(ball, own >= 0 ? lead : 0);
      const old = shown.get(id);
      if (!old) return ball;
      const ox = old.x + old.ox - ball.x;
      const oy = old.y + old.oy - ball.y;
      if (Math.hypot(ox, oy) < 160) Object.assign(ball, { ox, oy });
      if (old.server !== last && last !== null) sound.hit(paddles[own]?.side === last);
      return ball;
    });
    message.b.forEach((b, i) => { balls[i].server = b[5]; });
  }

  // The same rules as on the server, so a returned ball turns around at once
  // instead of after a trip to the server and back.
  function advance(ball, dt) {
    if (ball.wait > 0) { ball.wait = Math.max(0, ball.wait - dt); return; }
    if (!ball.gone) ball.gone = moveBall(ball, dt, paddles, state.court).out !== null;
    else { ball.x += ball.vx * dt; ball.y += ball.vy * dt; }
  }

  // ---- every frame

  let frame = requestAnimationFrame(function loop(now) {
    frame = requestAnimationFrame(loop);
    if (!state) return;
    const dt = Math.min(0.1, (now - (loop.last ?? now)) / 1000);
    loop.last = now;
    steer(dt);
    sendTarget(now);
    for (const p of paddles) {
      if (p.id === me && target !== null) {
        const reach = PADDLE_SPEED * dt;
        p.u += Math.max(-reach, Math.min(reach, target - p.u));
      } else {
        p.u += (p.to - p.u) * (1 - Math.exp(-dt * 25));
      }
    }
    const fade = Math.exp(-dt * 12);
    for (const ball of balls) {
      advance(ball, dt);
      ball.ox *= fade;
      ball.oy *= fade;
    }
    const own = mine();
    if (flash && now > flash.until) flash = null;
    court.draw({
      court: state.court,
      scores: state.scores,
      paddles,
      balls: balls.map((b) => ({ ...b, x: b.x + b.ox, y: b.y + b.oy })),
      me,
      view: own?.side ?? 0,
      flash: flash && { side: flash.side, left: Math.max(0, Math.min(1, (flash.until - now) / 900)) },
    });
    showClock();
  });

  function steer(dt) {
    const own = mine();
    const direction = [...held].reduce((sum, code) => sum + (RIGHT.includes(code) ? 1 : -1), 0);
    if (!own || !direction) { run = 0; return; }
    run += dt;
    const speed = KEY_SPEED * Math.min(1, 0.35 + run * 4);
    target = clampPaddle((target ?? own.u) + Math.sign(direction) * speed * dt, own.length, state.court.corner);
  }

  // ---- words around the court

  let players = new Map();
  function setPlayers(next) {
    players = new Map(next.players.map((p) => [p.id, p]));
    if (state) showTeams();
  }

  function showTeams() {
    const own = mine();
    const order = [...state.court.sides].sort((a, b) => state.scores[b] - state.scores[a] || a - b);
    teams.replaceChildren(...order.map((side) => {
      const team = el('section', 'rs-team rs-glass');
      team.style.setProperty('--team', COLORS[side]);
      team.classList.toggle('mine', own?.side === side);
      const title = el('h2', '', team);
      el('span', '', title, TEAMS[side]);
      el('span', '', title, state.scores[side]);
      const list = el('ul', '', team);
      for (const p of paddles.filter((other) => other.side === side)) {
        const player = players.get(p.id);
        const item = el('li', p === own ? 'me' : '', list, p.standIn ? 'Stand-in bot' : player?.name ?? '');
        if (player && !player.online) item.classList.add('off');
      }
      return team;
    }));
  }

  let noted = false;
  let shownClock = '';
  function showClock() {
    const whole = Math.ceil(seconds);
    const text = state.phase === 'countdown' ? 'Ready'
      : state.phase === 'over' ? 'The end'
        : state.golden ? 'Overtime'
          : `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
    const key = state.phase === 'countdown' ? `${text}${whole}` : text;
    if (key === shownClock) return;
    shownClock = key;
    clock.textContent = text;
    clock.classList.toggle('words', !/\d/.test(text));
    if (state.phase === 'countdown') { showMessage(); sound.count(); }
  }

  function showMessage() {
    const own = mine();
    const lines = []; // [element, class, text]
    if (state.phase === 'countdown') {
      lines.push(['b', '', own ? `You play for ${TEAMS[own.side]}` : 'Get ready']);
      if (own) lines.push(['span', '', 'Your side is at the front. Move with mouse, finger or arrow keys.']);
      lines.push(['span', 'rs-count', Math.max(1, Math.ceil(seconds))]);
    } else if (state.phase === 'over') {
      const points = state.scores[state.winner];
      lines.push(['b', '', `${TEAMS[state.winner]} wins`], ['span', '', points === 1 ? 'with 1 point' : `with ${points} points`]);
    }
    clearTimeout(overtimeNote);
    if (state.phase === 'play' && state.golden && !noted) {
      noted = true;
      lines.push(['b', '', 'Overtime'], ['span', '', 'It is a tie. The first team to lead wins.']);
      overtimeNote = setTimeout(() => say.replaceChildren(), 3000);
    }
    say.replaceChildren(...lines.map(([tag, className, text]) => el(tag, className, null, text)));
  }

  // ---- input

  function onPointer(event) {
    const own = mine();
    if (!own || event.target.closest('button')) return;
    target = clampPaddle(court.wallPosition(event.clientX, own.row), own.length, state.court.corner);
  }

  function onKey(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (!LEFT.includes(event.code) && !RIGHT.includes(event.code)) return;
    event.preventDefault();
    if (event.type === 'keydown') held.add(event.code);
    else held.delete(event.code);
  }
  const letGo = () => held.clear();
  const showSound = () => { soundButton.textContent = sound.muted ? 'Sound off' : 'Sound on'; };
  soundButton.addEventListener('click', () => { sound.toggle(); showSound(); soundButton.blur(); });
  page.addEventListener('pointermove', onPointer);
  page.addEventListener('pointerdown', onPointer);
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  window.addEventListener('blur', letGo);
  const sizes = new ResizeObserver(() => court.resize(courtBox.clientWidth, courtBox.clientHeight));
  sizes.observe(courtBox);
  showSound();
  setPlayers(room);

  return {
    onMessage(message) {
      if (message.k === 'sync') onSync(message);
      else if (message.k === 'u') onUpdate(message);
    },
    onRoom: setPlayers,
    destroy() {
      cancelAnimationFrame(frame);
      clearTimeout(overtimeNote);
      sizes.disconnect();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', letGo);
      sound.close();
      page.remove();
    },
  };
}
