// Everything around the games: name and code, the lobby, the final ranking.
import { connect, offline } from './net.js';
import { colorOf } from './palette.js';
import { createParty } from './party/lobby.js';

const $ = (id) => document.getElementById(id);
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

// Storage can be blocked; the page has to work without it.
const store = (area) => ({
  get(key) { try { return window[area].getItem(key); } catch { return null; } },
  set(key, value) { try { window[area].setItem(key, value); } catch { /* not kept */ } },
  remove(key) { try { window[area].removeItem(key); } catch { /* nothing to do */ } },
});
const device = store('localStorage'); // the nickname
const tab = store('sessionStorage'); // the seat, so that two tabs are two players

let me = null;
let room = null;
let match = null; // { view, waiting: messages that came before the view was loaded }
const loaded = new Map(); // game id => its view module
let wantedBots = 0;
const previewed = offline ? document.documentElement.dataset.game : undefined; // the one game a preview is about

const coverOf = (id) => new URL(`./games/${id}/cover.jpg`, import.meta.url).href;
function showCover(img, id) {
  img.onload = () => { img.hidden = false; };
  img.onerror = () => { img.hidden = true; }; // a game without a picture shows its name only
  if (img.src !== coverOf(id)) img.src = coverOf(id);
}

const party = createParty({ colorOf, send: (message) => line.send(message), me: () => me, onSecondClick, device, avatar: { get: () => device.get('avatar'), set: (value) => device.set('avatar', value) } });

const line = connect({
  onOpen() {
    notice('');
    const code = tab.get('room');
    if (code) line.send({ t: 'join', code, token: tab.get('token'), name: device.get('name') || 'Player' });
    else show('home');
  },
  onLost() { if (room) notice('Connection lost. Trying to get you back in.'); else if ($('home').hidden) show('home'); },
  onMessage(message) { handlers[message.t]?.(message); },
});

const handlers = {
  joined({ you, token, code }) {
    me = you;
    endMatch(); // after a reconnect the game sends its full state again
    if (!offline) tab.set('room', code);
    tab.set('token', token);
    if (!offline) history.replaceState(null, '', `#${code}`);
    if (offline) line.send({ t: 'bots', count: 7 });
  },
  room(next) {
    room = next;
    if (room.playing) match?.view?.onRoom(room);
    else { endMatch(); drawLobby(); }
    if (match) drawMatchBar();
    show(room.playing ? 'match' : 'lobby');
    party.update(room);
    loadView(room.game).then(() => { if (!room?.playing) drawLobby(); });
  },
  game(message) {
    if (!match) startMatch();
    if (match.view) match.view.onMessage(message);
    else match.waiting.push(message);
  },
  teams({ teams }) { party.setTeams(teams); },
  react({ from, reaction }) { party.showReaction(from, reaction); },
  error({ code, message }) {
    if (offline && code === 'no-room') message = 'This preview has no other rooms. Open a new one.';
    else if (code === 'no-room' && tab.get('token')) message = 'That room is closed. Open a new one or enter another code.';
    if (!room || code === 'no-room' || code === 'full') { forgetSeat(); show('home'); $('enter-error').textContent = message; }
    else notice(message, 5000);
  },
  left() { forgetSeat(); show('home'); },
  replaced() { forgetSeat(); show('home'); $('enter-error').textContent = 'You continued in another window.'; },
};

function forgetSeat() {
  endMatch();
  me = room = null;
  party.update(null);
  tab.remove('room');
  tab.remove('token');
}

function show(id) {
  if (id !== 'lobby') $('games').close();
  for (const main of document.querySelectorAll('main')) main.hidden = main.id !== id;
}

let noticeTimer;
function notice(text, ms) {
  clearTimeout(noticeTimer);
  $('notice').textContent = text;
  $('notice').hidden = !text;
  if (ms) noticeTimer = setTimeout(() => notice(''), ms);
}

// ---- name and code

// The picture's walls: the same drawing in layers, one above the other.
const layer = $('board').firstElementChild;
for (let i = 1; i <= 8; i++) {
  const copy = layer.cloneNode(true);
  copy.style.setProperty('--i', i);
  $('board').append(copy);
}

$('nickname').value = device.get('name') ?? '';
$('code').value = /^#[a-z]{4}$/i.test(location.hash) ? location.hash.slice(1).toUpperCase() : '';
if (offline) {
  $('nickname').value ||= 'Player 1';
  $('intro').textContent += ' This preview runs on your device only: open a new room and play against bots.';
}
if (previewed) {
  $('with-code').hidden = true;
  $('intro').textContent = 'This preview runs on your device only, so your opponents are bots.';
  $('create').textContent = 'Try it against bots';
  $('create').className = 'primary';
  $('title').textContent = document.documentElement.dataset.title;
  $('board').hidden = true;
  showCover($('shot'), previewed);
}

function enter(message) {
  const name = $('nickname').value.trim();
  if (!name) { $('enter-error').textContent = 'Enter a nickname first.'; $('nickname').focus(); return; }
  $('enter-error').textContent = '';
  device.set('name', name);
  line.send({ ...message, name, avatar: party.avatar() });
}

$('enter').addEventListener('submit', (event) => {
  event.preventDefault();
  if (previewed) return enter({ t: 'create' });
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 4) { $('enter-error').textContent = 'The room code has four letters.'; $('code').focus(); return; }
  enter({ t: 'join', code });
});
$('create').addEventListener('click', () => enter({ t: 'create' }));

// ---- lobby

function loadView(id) {
  if (!loaded.has(id)) {
    loaded.set(id, null);
    return import(`./games/${id}/view.js`).then(
      ({ view }) => { loaded.set(id, view); },
      (error) => { loaded.delete(id); console.error(error); notice('This game could not be loaded. Reload the page.'); },
    );
  }
  return Promise.resolve();
}

function drawLobby() {
  const isHost = room.host === me;
  const game = room.games.find((g) => g.id === room.game);
  const view = loaded.get(room.game);
  const people = room.players.filter((p) => !p.bot);
  const bots = room.players.length - people.length;
  wantedBots = bots;

  $('code-block').hidden = Boolean(previewed);
  $('copy-link').hidden = offline; // nobody else could open it
  $('room-code').textContent = room.code;
  $('game-title').textContent = game.title;
  showCover($('game-cover'), game.id);
  $('change-game').hidden = !isHost || room.games.length < 2;
  if (!isHost) $('games').close();
  $('about').textContent = view?.about ?? '';

  $('options').replaceChildren(...(view?.options ?? []).map(({ key, label, values }) => {
    const field = el('fieldset');
    const choices = el('div', 'choices');
    for (const value of values) {
      const button = el('button', '', String(value));
      button.type = 'button';
      button.disabled = !isHost;
      button.setAttribute('aria-pressed', String(room.options[key] === value));
      button.addEventListener('click', () => line.send({ t: 'options', options: { ...room.options, [key]: value } }));
      choices.append(button);
    }
    field.append(el('legend', '', label), choices);
    return field;
  }));

  $('bots-block').hidden = !game.bots;
  $('bots').textContent = bots;
  $('fewer').disabled = !isHost || bots === 0;
  $('more').disabled = !isHost || room.players.length >= room.max;

  const ready = people.filter((p) => p.online).length + (game.bots ? bots : 0);
  const missing = game.minPlayers - ready;
  const hostName = room.players.find((p) => p.id === room.host)?.name;
  $('start').hidden = !isHost;
  $('start').disabled = missing > 0;
  $('start').textContent = room.result ? 'Play again' : 'Start the game';
  $('start-hint').textContent = !isHost ? `${hostName ?? 'The host'} starts the game.`
    : missing > 0 ? `${game.title} needs at least ${game.minPlayers} players.${game.bots ? ' Add a bot to try it alone.' : ''}` : '';

  $('headcount').textContent = people.length === 1 ? '1 player is in' : `${people.length} players are in`;

  drawResult(view);
}

function drawResult(view) {
  const { result } = room;
  $('result').hidden = !result?.length;
  if (!result?.length) return;
  const best = result.filter((r) => r.score === result[0].score);
  $('result-title').textContent = best.length > 1 ? `${best.map((r) => r.name).join(' and ')} share the win`
    : best[0].id === me ? 'You win the match' : `${best[0].name} wins the match`;
  $('ranking').replaceChildren(...result.map((r) => {
    const item = el('li', r.id === me ? 'me' : '');
    item.style.setProperty('--seat', colorOf(r.color));
    const rank = 1 + result.filter((o) => o.score > r.score).length;
    item.append(el('span', 'rank', rank), el('span', 'name', r.name), el('span', 'score', r.score));
    return item;
  }));
  $('scoring').textContent = view?.scoring ?? '';
}

$('change-game').addEventListener('click', () => {
  $('game-list').replaceChildren(...room.games.map((g) => {
    const card = el('button', 'cover');
    const picture = el('img');
    card.type = 'button';
    card.setAttribute('aria-pressed', String(g.id === room.game));
    picture.alt = '';
    showCover(picture, g.id);
    card.append(picture, el('strong', '', g.title));
    card.addEventListener('click', () => {
      line.send({ t: 'pick', game: g.id });
      $('games').close();
    });
    return card;
  }));
  $('games').showModal();
});
$('close-games').addEventListener('click', () => $('games').close());
$('games').addEventListener('click', (event) => { if (event.target === $('games')) $('games').close(); }); // beside the window
$('fewer').addEventListener('click', () => line.send({ t: 'bots', count: --wantedBots }));
$('more').addEventListener('click', () => line.send({ t: 'bots', count: ++wantedBots }));
$('start').addEventListener('click', () => line.send({ t: 'start' }));
$('leave-lobby').addEventListener('click', () => line.send({ t: 'leave' }));
$('copy-link').addEventListener('click', async () => {
  const link = `${location.origin}${location.pathname}#${room.code}`;
  try {
    await navigator.clipboard.writeText(link);
    $('copy-link').textContent = 'Link copied';
  } catch {
    $('copy-link').textContent = link; // to copy by hand
  }
  setTimeout(() => { $('copy-link').textContent = 'Copy invite link'; }, 4000);
});

// ---- match

function startMatch() {
  const current = { view: null, waiting: [] };
  const id = room.game;
  match = current;
  show('match');
  drawMatchBar();
  document.activeElement?.blur?.(); // so the space bar does not press a button
  loadView(id);
  const begin = () => {
    if (match !== current) return;
    const view = loaded.get(id);
    if (!view) return loaded.has(id) && setTimeout(begin, 30);
    current.view = view.createView({
      root: $('stage'), me, room,
      send: (input) => line.send({ ...input, t: 'input' }),
    });
    for (const message of current.waiting) current.view.onMessage(message);
    current.waiting = [];
  };
  begin();
}

function endMatch() {
  match?.view?.destroy();
  match = null;
  $('stage').replaceChildren();
}

function drawMatchBar() {
  $('match-title').textContent = room.games.find((g) => g.id === room.game).title;
  $('match-code').textContent = offline ? 'Preview' : `Room ${room.code}`;
  $('stop').hidden = room.host !== me;
}

// Both cannot be taken back, so they ask for a second click.
function onSecondClick(button, question, act) {
  const label = button.textContent;
  let timer;
  const reset = () => { clearTimeout(timer); button.textContent = label; button.classList.remove('sure'); };
  button.addEventListener('click', () => {
    button.blur();
    if (button.classList.contains('sure')) { reset(); act(); return; }
    button.textContent = question;
    button.classList.add('sure');
    timer = setTimeout(reset, 3000);
  });
}
onSecondClick($('stop'), 'End for everyone?', () => line.send({ t: 'stop' }));
onSecondClick($('leave-match'), 'Really leave?', () => line.send({ t: 'leave' }));
