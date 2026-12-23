// The page for a projector or TV. It watches a room without being a player.
import { connect } from '../net.js';
import { colorOf } from '../palette.js';
import { createHolo } from './holo.js';
import { createPlayerWall } from './players.js';
import { HOW_POINTS_WORK, finaleView, listNames, podium, rankingList } from './ranking.js';
import { HOW_TEAMS_COUNT, teamRanking } from './teams.js';
import { createReactionLayer } from './reactions.js';
import { qrcode } from './vendor/qrcode.js';

const RESULT_MS = 14_000; // how long the result of a match stays up
const SWAP_MS = 12_000; // the lobby shows its pages in turn

const $ = (id) => document.getElementById(id);
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const scene = $('scene');
const wall = createPlayerWall({ colorOf });
const floats = createReactionLayer({ colorOf });
document.body.append(floats.root);

let code = /^#[a-z]{4}$/i.test(location.hash) ? location.hash.slice(1).toUpperCase() : '';
let room = null;
let match = null; // { id, view, waiting }
let resultUntil = 0;
let page = 0; // of the lobby: ranking, teams, players
let timer;

const line = connect({
  onOpen() { note(''); if (code) line.send({ t: 'screen', code }); else askForCode(); },
  onLost() { note('Connection lost. Trying again.'); },
  onMessage(message) { handlers[message.t]?.(message); },
});

const handlers = {
  watching() { endMatch(); room = null; },
  room(next) {
    const ended = room?.playing && !next.playing;
    if (next.playing || next.game !== room?.game) resultUntil = 0;
    if (ended) { endMatch(); page = 0; resultUntil = next.result?.length ? Date.now() + RESULT_MS : 0; }
    room = next;
    match?.view?.onRoom?.(room);
    if (room.playing && !match) startMatch();
    draw();
  },
  game(message) {
    if (!match) startMatch();
    if (match.view) match.view.onMessage(message);
    else match.waiting?.push(message);
  },
  react({ from, reaction }) { floats.show(room?.players.find((p) => p.id === from), reaction); },
  error({ message }) { askForCode(message); },
  left() { endMatch(); room = null; askForCode('That room is closed.'); },
};

// ---- the game itself

async function startMatch() {
  const game = room.games.find((g) => g.id === room.game);
  const current = { id: game.id, view: null, waiting: game.screen ? [] : null };
  match = current;
  if (!game.screen) return; // the scene shows the players and the ranking instead
  try {
    const { view } = await import(`../games/${game.id}/view.js`);
    if (match !== current) return;
    current.view = view.createView({ root: $('stage'), me: null, room, send() {} });
    for (const message of current.waiting) current.view.onMessage(message);
  } catch (error) {
    console.error(error);
    if (match !== current) return;
    current.view = null;
    $('stage').replaceChildren();
  }
  current.waiting = null;
  draw();
}

function endMatch() {
  match?.view?.destroy();
  match = null;
  $('stage').replaceChildren();
}

// ---- scenes

function draw() {
  clearTimeout(timer);
  if (!room) return;
  const onStage = Boolean(room.playing && match?.view);
  $('playing').hidden = !onStage;
  scene.hidden = onStage;
  const title = room.games.find((g) => g.id === room.game).title;
  $('playing-title').textContent = title;
  $('playing-join').textContent = `Join at ${place()} with ${room.code}`;
  if (onStage) return;
  const left = resultUntil - Date.now();
  if (room.finale) return scene.replaceChildren(finaleView(room.evening.ranking, { colorOf, contests: scoredContests() }));
  if (left > 0) {
    scene.replaceChildren(resultScene(title));
    timer = setTimeout(draw, left);
    return;
  }
  scene.replaceChildren(roomScene(title));
  if (room.evening.matches && room.players.length) timer = setTimeout(() => { page++; draw(); }, SWAP_MS);
}

const scoredContests = () => room.contests.filter((c) => c.on && c.standings.length);
const place = () => location.host + location.pathname.replace(/screen\.html$/, '').replace(/\/$/, '');
const joinLink = () => `${location.origin}${location.pathname.replace(/screen\.html$/, '')}#${room.code}`;

let codeBlock;
function roomScene(title) {
  if (codeBlock?.code !== room.code) codeBlock = { code: room.code, node: joinBlock() }; // kept, so the ring turns smoothly
  const root = el('div', 'pt-room');
  const right = el('section', 'pt-now');
  const { matches, ranking } = room.evening;
  const contests = scoredContests();
  // All contests on one page if they fit, otherwise one page each.
  const rows = contests.reduce((sum, c) => sum + c.standings.length, 0);
  const groups = rows > 7 ? contests.map((c) => [c]) : contests.length ? [contests] : [];
  const pages = matches ? ['ranking', ...groups, 'players'] : ['players'];
  const shown = pages[page % pages.length];
  if (Array.isArray(shown)) {
    right.append(heading('Team ranking', HOW_TEAMS_COUNT), ...shown.map((c) => {
      const box = el('div', 'pt-contest');
      box.append(el('h2', '', c.title), teamRanking(c));
      return box;
    }));
  } else if (shown === 'ranking') {
    right.append(heading('Overall ranking', `After ${matches} ${matches === 1 ? 'match' : 'matches'}. ${HOW_POINTS_WORK}`), rankingList(ranking, { colorOf }));
  } else {
    const people = room.players.filter((p) => !p.bot).length;
    right.append(heading(people === 1 ? '1 player is in' : `${people} players are in`, `${room.playing ? 'Now playing' : 'Next game'}: ${title}`), wall.root);
    wall.update(room.players, { host: room.host, contests: room.contests.filter((c) => c.on) });
  }
  root.append(codeBlock.node, right);
  return root;
}

function heading(title, text) {
  const root = el('div', 'pt-heading');
  root.append(el('h1', '', title), el('p', '', text));
  return root;
}

function joinBlock() {
  const root = el('section', 'pt-join');
  const qr = qrcode(0, 'M');
  qr.addData(joinLink());
  qr.make();
  const n = qr.getModuleCount();
  let path = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `-4 -4 ${n + 8} ${n + 8}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'QR code that opens this room');
  svg.setAttribute('shape-rendering', 'crispEdges');
  const dots = document.createElementNS(NS, 'path');
  dots.setAttribute('d', path);
  svg.append(dots);
  const how = el('div', 'pt-how');
  how.append(el('p', '', 'Scan to join, or open'), el('b', '', place()), el('p', '', 'and enter the room code.'));
  const row = el('div', 'pt-scan');
  row.append(svg, how);
  root.append(createHolo(el('span', 'pt-code', room.code), `Room code ${room.code}`), row);
  return root;
}

function resultScene(title) {
  const best = room.result.filter((r) => r.place === 1).map((r) => r.name);
  const root = el('div', 'pt-result');
  root.append(
    heading(best.length > 1 ? `${listNames(best)} share the win` : `${best[0]} wins ${title}`, room.evening.ranking.length ? 'The overall ranking follows.' : ''),
    podium(room.result.map((r) => ({ ...r, text: r.bot ? `${r.score}` : `${r.score}, +${r.points} overall` })), { colorOf }),
  );
  return root;
}

function askForCode(problem) {
  clearTimeout(timer);
  $('playing').hidden = true;
  scene.hidden = false;
  const form = el('form', 'pt-ask');
  const label = el('label', '', 'Room code');
  const input = el('input');
  input.id = 'screen-code';
  label.htmlFor = input.id;
  input.maxLength = 4;
  input.autocomplete = 'off';
  input.value = code;
  const button = el('button', 'pt-primary', 'Show this room');
  const error = el('p', 'pt-error', problem ?? '');
  error.setAttribute('role', 'alert');
  form.append(el('h1', '', 'Big screen'), el('p', '', 'For the projector or TV. Everyone plays on their own phone or laptop.'), label, input, button, error);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    code = input.value.trim().toUpperCase();
    history.replaceState(null, '', `#${code}`);
    line.send({ t: 'screen', code });
  });
  scene.replaceChildren(form);
  input.focus();
}

function note(text) {
  $('note').textContent = text;
  $('note').hidden = !text;
}

// ---- keep the projector on, hide what only the person at the laptop needs

async function stayAwake() {
  try { await navigator.wakeLock?.request('screen'); } catch { /* not allowed, for example on low battery */ }
}
stayAwake();
document.addEventListener('visibilitychange', () => { if (!document.hidden) stayAwake(); });

$('fullscreen').hidden = !document.documentElement.requestFullscreen;
$('fullscreen').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen();
});
document.addEventListener('fullscreenchange', () => {
  $('fullscreen').textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen';
});
let idle;
const wake = () => {
  document.body.classList.remove('idle');
  clearTimeout(idle);
  idle = setTimeout(() => document.body.classList.add('idle'), 3000);
};
document.addEventListener('pointermove', wake);
document.addEventListener('keydown', wake);
wake();
