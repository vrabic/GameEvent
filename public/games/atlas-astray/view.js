import { avatarNode } from '../../party/avatars.js';
import { colorOf } from '../../palette.js';
import { isMuted, setMuted } from '../comet-run/sound.js';
import { createMap } from './map.js';
import { createSound } from './sound.js';

// Loaded with this module, so the styles are there before the first question.
const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('./style.css', import.meta.url);
document.head.append(styles);

const COUNTDOWN_MS = 10_000;
const HOT_MS = 5000;
const QUARTER_MS = 250; // the countdown sounds in quarters of a second
const AHEAD_MS = 120; // and is handed to the audio clock this early, so it runs evenly
const SEND_LAST_MS = 600; // a pin that is still being dragged counts where it is then
const KEY_STEP = 12; // pixels per press of an arrow key
// The reveal, in milliseconds from its start.
const DROP_ALL = 1300;
const ANSWER_AT = 1700;
const LINES_AT = 2000;
const LINES_MS = 700;
const CLOSE_UP_AT = 3000;

export const view = {
  about: 'A place is named, and everyone drops a pin on the map where they think it is. Drag and zoom the map to aim well, then lock your pin in. The closer you are, the more points you get.',
  scoring: 'Up to 100 points for a pin close to the place, and 50 more for the closest one. The last place counts double.',
  options: [
    { key: 'map', label: 'Map', values: ['Europe', 'World', 'Both'] },
    { key: 'rounds', label: 'Places', values: [5, 8, 12] },
    { key: 'seconds', label: 'Seconds per place', values: [20, 30, 45] },
  ],
  createView,
};

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function button(className, text, onClick) {
  const node = el('button', className, text);
  node.type = 'button';
  node.addEventListener('click', () => { onClick(); node.blur(); });
  return node;
}

const number = new Intl.NumberFormat('en-GB');
const kmText = (km) => (km === 0 ? 'Right on it' : `${number.format(km)} km`);

// me is null on a big screen, which shows everything but takes no input.
function createView({ root, me, room, send }) {
  const sound = createSound();
  let state = null; // the last full state from the server
  let ends = 0; // when the phase is over, on this device's clock
  let own = { pin: null, locked: false };
  let unsent = false;
  let keyTimer = 0;
  let nextQuarter = Infinity;
  let stageOf = null; // how far the reveal has got on this screen
  const pins = new Map(); // player id or 'answer' => { node, place }

  // ---- the parts of the screen

  const canvas = el('canvas', 'aa-map');
  const pinLayer = el('div', 'aa-pins');
  const status = el('span');
  const soundButton = button('', '', () => { sound.unlock(); setMuted(!isMuted()); paint(); });
  const pauseButton = button('', '', () => send({ pause: !state.paused }));
  const nextButton = button('', 'Continue', () => send({ next: true }));
  const title = el('h1');
  const kind = el('p');
  const paused = el('p', 'aa-paused');
  paused.setAttribute('role', 'status');
  const time = el('b');
  const compass = el('div', 'aa-compass', el('div', '', el('i', 'edge'), el('i', 'ring'), el('i', 'dial'), el('i', 'needle'), time));
  compass.setAttribute('role', 'timer');
  const question = el('div', '', title, kind);
  question.setAttribute('aria-live', 'polite');
  const ask = el('div', 'aa-panel aa-ask', el('div', 'aa-line', status, nextButton, pauseButton, soundButton), el('div', 'aa-place', question, compass), paused);
  const hint = el('p');
  const lockButton = button('primary', 'Lock it in', lockIn);
  const foot = el('div', 'aa-panel aa-foot', hint);
  const zoom = el('div', 'aa-zoom', button('', '+', () => map.zoom(1.7)), button('', '−', () => map.zoom(1 / 1.7)));
  zoom.children[0].setAttribute('aria-label', 'Zoom in');
  zoom.children[1].setAttribute('aria-label', 'Zoom out');
  const result = el('div', 'aa-panel aa-result');
  result.hidden = true;
  const stage = el('div', me === null ? 'aa aa-watch' : 'aa', el('div', 'aa-sea'), canvas, pinLayer, ask, foot, result);
  if (me !== null) {
    foot.append(lockButton);
    stage.append(zoom);
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', 'Map. The arrow keys move your pin, plus and minus zoom, Enter locks the pin in.');
  }
  root.replaceChildren(stage);

  const touch = matchMedia('(pointer: coarse)').matches;
  const canAim = () => me !== null && state?.phase === 'guess' && !state.paused;

  const map = createMap(canvas, {
    onTap(lat, lon) {
      if (!canAim()) return;
      sound.unlock();
      sound.pin();
      setOwnPin([lat, lon], true);
      sendPin();
    },
    grab(x, y) {
      if (!canAim() || !own.pin) return null;
      const [px, py] = map.toScreen(...own.pin);
      const reach = touch ? 34 : 24;
      const near = Math.abs(x - px) < reach && y - py < reach / 2 && py - y < 66 + reach / 2;
      return near ? { x: px - x, y: py - y } : null;
    },
    onDrag(lat, lon, done) {
      if (!canAim()) return;
      setOwnPin([lat, lon]);
      pins.get(me).node.classList.toggle('dragged', !done);
      if (done) sendPin();
    },
    onMove: placePins,
  });

  // ---- people

  const person = (id) => room.players.find((p) => p.id === id);
  const nameOf = (id) => (id === me ? 'You' : person(id)?.name ?? 'Someone who left');
  const faceOf = (id) => {
    const p = person(id);
    return avatarNode(p?.avatar ?? 0, p ? colorOf(p.color) : '#c5cacb');
  };

  // ---- pins

  function placePins() {
    for (const { node, place } of pins.values()) {
      const [x, y] = map.toScreen(...place);
      node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }

  function addPin(id, place, { fall, tag } = {}) {
    pins.get(id)?.node.remove();
    const isAnswer = id === 'answer';
    const node = el('div', 'aa-pin', ...(isAnswer ? [el('i', 'ripple')] : []), el('div', '', isAnswer ? el('i', 'head') : faceOf(id), ...(tag ? [el('span', 'tag', tag)] : [])));
    node.classList.add(...[isAnswer && 'aa-answer', id === me && 'me', fall && 'fall'].filter(Boolean));
    if (!isAnswer) node.style.setProperty('--seat', colorOf(person(id)?.color ?? 0));
    if (id === me) node.style.zIndex = 900;
    pinLayer.append(node);
    pins.set(id, { node, place });
    placePins();
  }

  function clearPins() {
    pinLayer.replaceChildren();
    pins.clear();
  }

  function setOwnPin(place, fall = false) {
    own = { pin: place, locked: false };
    unsent = true;
    if (fall || !pins.has(me)) addPin(me, place, { fall });
    else { pins.get(me).place = place; placePins(); }
    paint();
  }

  function sendPin() {
    if (!unsent) return;
    clearTimeout(keyTimer);
    unsent = false;
    send({ pin: own.pin });
  }

  function lockIn() {
    if (!canAim() || !own.pin || own.locked) return;
    sound.unlock();
    sound.lock();
    clearTimeout(keyTimer);
    unsent = false;
    own = { ...own, locked: true }; // shown at once, the server confirms it
    send({ pin: own.pin, lock: true });
    paint();
  }

  function onKey(event) {
    if (event.key === '+' || event.key === '=') map.zoom(1.4);
    else if (event.key === '-') map.zoom(1 / 1.4);
    else if (event.key === 'Enter') lockIn();
    else {
      const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] ?? [];
      if (dx === undefined || !canAim()) return;
      const middle = map.middle();
      const [x, y] = own.pin ? map.toScreen(...own.pin) : [middle.x, middle.y];
      const step = event.shiftKey ? 2 : KEY_STEP;
      setOwnPin(own.pin ? map.toPlace(x + dx * step, y + dy * step) : map.toPlace(x, y));
      clearTimeout(keyTimer);
      keyTimer = setTimeout(sendPin, 250);
    }
    event.preventDefault();
  }
  canvas.addEventListener('keydown', onKey);

  // ---- what the server says

  function onMessage(message) {
    if (message.k === 'state') {
      const newRound = message.round !== state?.round;
      const newPhase = newRound || message.phase !== state.phase;
      const first = state === null;
      state = message;
      ends = performance.now() + message.ms;
      if (newRound) {
        own = { pin: null, locked: false };
        unsent = false;
        clearPins();
        map.setLines([]);
        map.drawLines(0);
      }
      if (newPhase) enterPhase(first);
    } else if (message.k === 'done') state.done = message.ids;
    else if (message.k === 'own') {
      // While a pin is being moved, this device knows better.
      if (!unsent && state?.phase === 'guess') {
        const known = String(own.pin) === String(message.pin);
        own = { pin: known ? own.pin : message.pin, locked: message.locked };
        if (own.pin && !pins.has(me)) addPin(me, own.pin);
      }
    }
    paint();
  }

  function enterPhase(first) {
    result.hidden = true;
    stageOf = null;
    stage.classList.remove('aa-tense');
    if (state.phase === 'guess') {
      title.textContent = state.name;
      kind.textContent = state.kind;
    } else {
      title.textContent = state.name;
      kind.textContent = `${state.kind}, ${state.answer.country}`;
    }
    paint();
    if (state.phase === 'guess') {
      nextQuarter = Infinity;
      measure();
      map.open(state.map, !first);
      sound.ask();
    } else if (state.phase === 'reveal') {
      clearPins();
      if (state.total - state.ms < 1000) sound.timeUp(); // not after a reload in the middle
      stageOf = { shown: 0, answer: false, closeUp: false, opened: state.total - state.ms > CLOSE_UP_AT };
      measure();
      map.fit([answerPlace(), ...state.guesses.map((g) => g.pin)]);
      map.setLines(state.guesses.map((g) => ({
        from: answerPlace(), to: g.pin, wide: g.closest || g.id === me,
        color: g.id === me ? '#ffffff' : g.closest ? '#f18243' : colorOf(person(g.id)?.color ?? 0),
      })));
    } else {
      showStandings();
      measure();
      if (!pins.size) showEverything();
    }
  }

  const answerPlace = () => [state.answer.lat, state.answer.lon];

  function showEverything() {
    for (const guess of state.guesses) addPin(guess.id, guess.pin);
    addPin('answer', answerPlace(), { tag: state.name });
    map.fit([answerPlace(), ...state.guesses.map((g) => g.pin)]);
  }

  // First all pins fall, then the answer, then the camera moves in on the best.
  function playReveal(at) {
    const { guesses } = state;
    const late = stageOf.opened;
    const due = late ? guesses.length : Math.min(guesses.length, Math.ceil((at / DROP_ALL) * guesses.length));
    for (; stageOf.shown < due; stageOf.shown++) {
      const guess = guesses[guesses.length - 1 - stageOf.shown]; // the best last
      const label = guess.closest || guess.id === me || (me === null && guesses.indexOf(guess) < 3);
      addPin(guess.id, guess.pin, { fall: !late, tag: label ? nameOf(guess.id) : null });
      if (guess.closest) pins.get(guess.id).node.style.zIndex = 800;
      if (!late) sound.drop(stageOf.shown);
    }
    if (at >= ANSWER_AT && !stageOf.answer) {
      stageOf.answer = true;
      addPin('answer', answerPlace(), { fall: !late, tag: state.name });
      if (!late) sound.found();
    }
    map.drawLines(Math.max(0, Math.min(1, (at - LINES_AT) / LINES_MS)));
    if (at >= CLOSE_UP_AT && !stageOf.closeUp) {
      stageOf.closeUp = true;
      showDistances();
      measure();
      map.fit([answerPlace(), ...guesses.slice(0, 3).map((g) => g.pin)], 14_000);
    }
  }

  function row(rank, id, ...cells) {
    return el('li', id === me ? 'me' : '', el('b', 'rank', String(rank)), faceOf(id), el('span', 'name', nameOf(id)), ...cells);
  }

  function showDistances() {
    const { guesses, answer } = state;
    const best = guesses.filter((g) => g.closest);
    const heading = !best.length ? 'Nobody placed a pin'
      : best.length > 1 ? `${best.length} people share the closest pin`
        : best[0].id === me ? 'Your pin is the closest' : `${nameOf(best[0].id)} is the closest`;
    result.replaceChildren(el('h2', '', heading), el('p', '', answer.fact), el('ol', '', ...guesses.map((g) => row(
      1 + guesses.filter((o) => o.km < g.km).length, g.id, el('span', '', kmText(g.km)), el('b', 'points', `+${g.points}`)))));
    result.hidden = false;
  }

  function showStandings() {
    const people = Object.keys(state.scores).map((key) => room.players.find((p) => String(p.id) === key)).filter(Boolean)
      .map(({ id }) => ({ id, score: state.scores[id] })).sort((a, b) => b.score - a.score);
    const gained = new Map(state.guesses.map((g) => [g.id, g.points]));
    result.replaceChildren(el('h2', '', 'Standings'), el('p', '', state.round === state.rounds - 2 ? 'The last place counts double.' : 'The next place is on its way.'),
      el('ol', '', ...people.map(({ id, score }) => row(
        1 + people.filter((o) => o.score > score).length, id, el('span', '', gained.get(id) ? `+${gained.get(id)}` : ''), el('b', 'points', String(score))))));
    result.hidden = false;
  }

  // ---- keeping the screen up to date

  function paint() {
    if (!state) return;
    const isHost = me !== null && room.host === me;
    const guessing = state.phase === 'guess';
    status.replaceChildren(el('b', '', `Place ${state.round + 1} of ${state.rounds}`), state.round === state.rounds - 1 ? ', counts double' : '');
    soundButton.textContent = isMuted() ? 'Sound on' : 'Sound off';
    pauseButton.hidden = !isHost;
    pauseButton.textContent = state.paused ? 'Go on' : 'Pause';
    nextButton.hidden = !isHost || state.paused || guessing;
    paused.hidden = !state.paused;
    paused.textContent = isHost ? 'Paused' : `Paused. ${nameOf(room.host)} continues the game.`;
    foot.hidden = zoom.hidden = !guessing;
    soundButton.hidden = !nextButton.hidden; // on a phone there is no room for three
    compass.hidden = !guessing;
    const ready = `${state.done.length} of ${room.players.length} are locked in.`;
    if (me === null) hint.textContent = ready;
    else {
      hint.textContent = own.locked ? `${ready} You can still move your pin.` : own.pin ? `${ready} ${touch ? 'Tap' : 'Click'} again or drag the pin to move it.`
        : touch ? 'Tap the map to drop your pin. Two fingers zoom.' : 'Click the map to drop your pin. The mouse wheel zooms.';
      lockButton.textContent = own.locked ? 'Locked in' : 'Lock it in';
      lockButton.disabled = !own.pin || own.locked || state.paused;
    }
  }

  // Tells the map which part of it the panels leave free.
  function measure() {
    const all = stage.getBoundingClientRect();
    if (!all.width) return;
    const card = ask.getBoundingClientRect();
    const wide = card.width < all.width * 0.7;
    // Beside the question while people look for the place or if the screen is low, else below it.
    const beside = wide && (state.phase === 'guess' || all.height < 480);
    const insets = { top: beside ? 0 : card.bottom - all.top, right: 0, bottom: 0, left: beside ? card.right - all.left : 0 };
    if (!foot.hidden) insets.bottom = all.bottom - foot.getBoundingClientRect().top;
    if (!result.hidden) {
      const box = result.getBoundingClientRect();
      if (wide) insets.right = all.right - box.left;
      else insets.bottom = all.bottom - box.top;
    }
    map.setInsets(insets);
  }
  const resized = new ResizeObserver(() => { if (state) measure(); });
  resized.observe(stage);

  function tick() {
    if (!state) return;
    const left = state.paused ? state.ms : Math.max(0, ends - performance.now());
    if (state.phase === 'reveal') return state.paused && stageOf.closeUp ? undefined : playReveal(state.total - left);
    if (state.phase !== 'guess') return;
    const seconds = Math.ceil(left / 1000);
    time.textContent = String(seconds);
    stage.style.setProperty('--tension', Math.max(0, 1 - left / COUNTDOWN_MS).toFixed(2));
    compass.style.setProperty('--left', (left / state.total).toFixed(3));
    compass.classList.toggle('hot', left <= HOT_MS);
    const tense = left <= COUNTDOWN_MS && left > 0 && !state.paused;
    stage.classList.toggle('aa-tense', tense);
    if (!state.paused) playCountdown(left);
    if (unsent && left < SEND_LAST_MS && canAim()) sendPin();
  }
  function playCountdown(left) {
    let n = Math.min(nextQuarter, COUNTDOWN_MS / QUARTER_MS, Math.floor(left / QUARTER_MS));
    for (; n > 0 && left - n * QUARTER_MS < AHEAD_MS; n--) {
      sound.countdown(n, COUNTDOWN_MS / QUARTER_MS, (left - n * QUARTER_MS) / 1000);
      nextQuarter = n - 1;
    }
  }
  const timer = setInterval(tick, 50);

  return {
    onMessage,
    onRoom(next) {
      room = next;
      paint();
    },
    destroy() {
      clearInterval(timer);
      clearTimeout(keyTimer);
      resized.disconnect();
      map.destroy();
      sound.close();
    },
  };
}
