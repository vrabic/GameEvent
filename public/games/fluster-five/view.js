import { AVATARS, avatarNode } from '../../party/avatars.js';
import { colorOf } from '../../palette.js';
import { Attempt, TASKS, textOf } from './tasks.js';
import { SCENES } from './scenes.js';
import { createSound } from './sound.js';
import { css } from './style.js';

const SEGMENTS = 24;
const COMEBACK = 4;

const KEYS_HINT = {
  tap: ['Tap anywhere', 'Click, or press space'],
  hold: ['Hold your finger down', 'Hold the mouse button or space'],
  sides: ['Tap left or right', 'Arrow keys, or click left and right'],
  arrows: ['Tap the arrows', 'Arrow keys, or click'],
  choice: ['Tap it', 'Click, or press its number'],
  letters: ['Tap them', 'Click, or type them'],
};
const DIRECTION = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3, KeyW: 0, KeyD: 1, KeyS: 2, KeyA: 3 };

const el = (tag, className = '', text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
function cells(max, on, className = '') {
  const row = el('span', `ff-cells ${className}`);
  for (let i = 0; i < max; i++) row.append(el('i', i < on ? 'on' : ''));
  return row;
}

export const view = {
  about: 'A new mini task about every five seconds, the same for everybody. Fail and you lose a life. It gets faster.',
  scoring: 'The score is the task you made it to. Lives left at the end count extra.',
  options: [
    { key: 'lives', label: 'Lives', values: [1, 3, 5] },
    { key: 'pace', label: 'Pace', values: ['Relaxed', 'Normal', 'Frantic'] },
  ],
  createView,
};

function createView({ root, me, room, send }) {
  const watching = me === null;
  const sound = createSound();
  const touch = matchMedia('(hover: none)').matches;
  const style = el('style');
  style.textContent = css;

  const top = el('div', 'ff-top');
  const status = el('span', 'ff-note');
  const mine = el('span');
  const mute = el('button', '', sound.muted ? 'Sound on' : 'Sound off');
  mute.type = 'button';
  mute.addEventListener('click', () => { sound.unlock(); sound.toggle(); mute.textContent = sound.muted ? 'Sound on' : 'Sound off'; mute.blur(); });
  top.append(mine, status, mute);

  const stage = el('div', 'ff-stage');
  const crowd = el('div', 'ff-crowd');
  const sides = [el('div', 'ff-side'), el('div', 'ff-side')];
  crowd.append(...sides);
  const page = el('div', 'ff');
  page.append(top, stage, crowd);
  root.replaceChildren(style, page);

  let task = null; // the message that announced it
  let zero = 0; // when it starts or started, on this page's clock
  let attempt = null;
  let scene = null;
  let segments = [];
  let time = null;
  let decided = false; // the own outcome has been shown
  let result = null;
  let ticked = 0;
  let seats = new Map(); // id => { lives, streak, back }
  let done = new Map(); // id => 1 or 0, in this task
  let holding = false;
  let frame = 0;

  const clock = () => Math.round(performance.now() - zero);
  const playing = () => task !== null && scene !== null && result === null && !watching && attempt.outcome === null;
  const nameOf = (id) => (id === me ? 'You' : room.players.find((p) => p.id === id)?.name ?? 'Somebody');

  // ---- doing something

  function act(value) {
    if (!playing()) return false;
    const at = clock();
    if (at >= task.play) return false;
    send({ n: task.n, v: value, at });
    attempt.act(value, at);
    sound.press();
    return true;
  }

  function tile(value, content = '', className = '', label = '') {
    const node = el('button', `ff-tile ${className}`);
    node.type = 'button';
    node.tabIndex = -1;
    if (label) node.setAttribute('aria-label', label);
    node.innerHTML = content; // constants and numbers from the rules
    if (TASKS[task.id].input === 'choice') node.append(el('kbd', '', value + 1));
    node.dataset.value = value;
    return node;
  }
  const press = (node) => {
    const value = Number(node.dataset.value);
    if (act(value) && attempt.outcome === false && attempt.task.input === 'choice') node.classList.add('picked');
  };

  function pointerDown(event) {
    sound.unlock();
    if (event.button > 0 || !playing()) return;
    event.preventDefault();
    const { input } = attempt.task;
    const node = event.target.closest('.ff-tile');
    if (node) press(node);
    else if (input === 'tap') act(1);
    else if (input === 'hold') { if (!holding) { holding = true; act(1); } }
    else if (input === 'sides') {
      const { left, width } = stage.getBoundingClientRect();
      act(event.clientX < left + width / 2 ? -1 : 1);
    }
  }
  function release() {
    if (!holding) return;
    holding = false;
    if (task && attempt?.task.input === 'hold') act(0);
  }
  // Screen readers and the like click without a pointer.
  function click(event) {
    const node = event.target.closest('.ff-tile');
    if (event.detail === 0 && node) press(node);
  }

  const isPress = (event) => event.code === 'Space' || event.code === 'Enter';
  function keyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || watching) return;
    if (event.target.closest?.('button, input, dialog') && !stage.contains(event.target)) return;
    sound.unlock();
    if (isPress(event) || event.code.startsWith('Arrow')) event.preventDefault();
    if (event.repeat || !playing()) return;
    const { input } = attempt.task;
    if (input === 'tap' && (isPress(event) || event.code === 'ArrowUp')) act(1);
    else if (input === 'hold' && isPress(event)) { if (!holding) { holding = true; act(1); } }
    else if (input === 'sides' && [1, 3].includes(DIRECTION[event.code])) act(DIRECTION[event.code] === 1 ? 1 : -1);
    else if (input === 'arrows' && event.code in DIRECTION) act(DIRECTION[event.code]);
    else if (input === 'choice' || input === 'letters') {
      const value = input === 'letters' ? task.p.letters.indexOf(event.key.toUpperCase()) : Number(event.key) - 1;
      const node = stage.querySelector(`.ff-tile[data-value="${value}"]`);
      if (node) press(node);
    }
  }
  const keyUp = (event) => { if (isPress(event)) release(); };

  stage.addEventListener('pointerdown', pointerDown);
  stage.addEventListener('click', click);
  stage.addEventListener('contextmenu', (event) => event.preventDefault()); // a long press on a phone
  const listeners = [['pointerup', release], ['pointercancel', release], ['blur', release], ['keydown', keyDown], ['keyup', keyUp]];
  for (const [type, listener] of listeners) window.addEventListener(type, listener);

  // ---- the stage

  function announce() {
    const { say, how, input } = TASKS[task.id];
    const card = el('div', 'ff-card');
    if (task.faster) card.append(el('p', 'ff-faster', 'Faster now'));
    card.append(el('h2', '', textOf(say, task.p)), el('p', '', textOf(how, task.p)));
    if (!watching) card.append(el('p', 'ff-keys', task.id === 'hands-off' ? 'Do nothing' : KEYS_HINT[input][touch ? 0 : 1]));
    stage.className = 'ff-stage';
    stage.replaceChildren(card);
    if (task.faster) sound.faster(); else sound.command();
  }

  function begin() {
    const { say, input } = TASKS[task.id];
    time = el('div', 'ff-time');
    segments = Array.from({ length: SEGMENTS }, () => el('i', 'on'));
    time.append(...segments);
    const box = el('div', 'ff-box');
    stage.replaceChildren(time, el('div', 'ff-say', textOf(say, task.p)), box);
    const player = room.players.find((p) => p.id === me) ?? room.players[0];
    box.style.setProperty('--a', colorOf(player?.color ?? 0));
    scene = SCENES[task.id]({ box, p: task.p, tile, watching, face: (AVATARS[player?.avatar] ?? AVATARS[0]).art });
    if (input === 'sides' && !watching) {
      const row = el('div', 'ff-sides');
      const arrow = '<svg viewBox="0 0 100 100" class="ff-shape" aria-hidden="true"><path d="M50 12L86 52H64V88H36V52H14z"/></svg>';
      for (const [value, label] of [[-1, 'Left'], [1, 'Right']]) {
        const node = tile(value, arrow, '', label);
        node.style.setProperty('--turn', `${value * 90}deg`);
        row.append(node);
      }
      box.append(row);
    }
    ticked = 0;
    sound.go();
  }

  function verdict(title, more, lost) {
    stage.querySelector('.ff-verdict')?.remove();
    const node = el('div', `ff-verdict${lost ? ' lost' : ''}`, title);
    node.setAttribute('role', 'status');
    if (more) node.append(el('small', '', more));
    stage.append(node);
  }

  function showOwn(won) {
    if (decided) return;
    decided = true;
    stage.classList.add(won ? 'won' : 'lost');
    verdict(won ? 'Got it' : 'Missed', '', !won);
    if (won) sound.won(); else sound.lost();
    done.set(me, Number(won));
    drawChip(me);
  }

  function draw() {
    frame = requestAnimationFrame(draw);
    if (!task || result?.over) return;
    const at = clock();
    if (at < 0) return;
    if (!scene) begin();
    if (!watching && result === null) {
      if (at < task.play) attempt.advance(at); else attempt.end();
      if (attempt.outcome !== null) showOwn(attempt.outcome);
    }
    const left = Math.max(0, 1 - at / task.play);
    segments.forEach((node, i) => node.classList.toggle('on', i < left * SEGMENTS));
    time.classList.toggle('short', left < 0.3);
    const beat = Math.floor((1 - left) * 8);
    if (beat > ticked && left > 0 && !decided) { ticked = beat; sound.tick(left < 0.3); }
    scene.draw(at, attempt);
  }

  // ---- the people

  const chips = new Map(); // id => node
  function drawCrowd() {
    const players = room.players.filter((p) => seats.has(p.id));
    crowd.style.setProperty('--cols', players.length > 16 ? 10 : 8);
    chips.clear();
    const nodes = players.map((p) => {
      const node = el('div', 'ff-chip');
      node.append(avatarNode(p.avatar, colorOf(p.color)), el('b', '', p.name), el('span'), el('em'));
      node.title = p.name;
      chips.set(p.id, node);
      drawChip(p.id);
      return node;
    });
    const half = Math.ceil(nodes.length / 2);
    sides[0].replaceChildren(...nodes.slice(0, half));
    sides[1].replaceChildren(...nodes.slice(half));
  }
  function drawChip(id) {
    const node = chips.get(id);
    const seat = seats.get(id);
    if (!node || !seat) return;
    const online = room.players.find((p) => p.id === id)?.online;
    node.className = ['ff-chip', id === me && 'me', !seat.lives && 'out', !online && 'away',
      done.has(id) && (done.get(id) ? 'won' : 'lost')].filter(Boolean).join(' ');
    node.children[2].replaceWith(cells(task.max, seat.lives));
  }

  function drawTop() {
    const alive = [...seats.values()].filter((s) => s.lives > 0).length;
    const own = seats.get(me);
    const still = `${alive} of ${seats.size} still in`;
    mine.replaceChildren();
    if (!own) status.textContent = `Task ${task.n}, ${still}`;
    else if (own.lives > 0) {
      const row = cells(Math.max(task.max, own.lives), own.lives);
      row.setAttribute('role', 'img');
      row.setAttribute('aria-label', `${own.lives} lives left`);
      mine.append(row);
      status.textContent = seats.size > 1 ? `Task ${task.n}, ${still}` : `Task ${task.n}`;
    } else if (own.back) status.textContent = `Out, but keep playing for fun. ${still}`;
    else {
      mine.append(cells(COMEBACK, own.streak, 'blue'));
      status.textContent = `You are out. ${COMEBACK} in a row bring you back.`;
    }
  }

  const readSeats = (list) => new Map(list.map(([id, lives, streak, back]) => [id, { lives, streak, back }]));

  // ---- messages

  const messages = {
    task(message) {
      task = message;
      zero = performance.now() - (message.clock ?? -message.ready);
      seats = readSeats(message.seats);
      done = new Map(message.done ?? []);
      attempt = new Attempt(message.id, message.p, message.play);
      for (const [value, at] of message.log ?? []) attempt.act(value, at); // after a reload
      scene = result = null;
      decided = holding = false;
      drawCrowd();
      drawTop();
      if (clock() < 0) announce(); else { stage.className = 'ff-stage'; begin(); }
    },

    done(message) {
      for (const [id, won] of message.done) {
        if (id === me) continue; // the own outcome is shown right away
        done.set(id, won);
        drawChip(id);
      }
    },

    result(message) {
      if (!task) return;
      if (!scene) begin();
      const before = seats.get(me);
      seats = readSeats(message.seats);
      result = message;
      const passed = new Set(message.passed);
      done = new Map([...seats.keys()].map((id) => [id, Number(passed.has(id))]));
      drawCrowd();
      drawTop();
      if (message.over) return final();

      const own = seats.get(me);
      const won = passed.has(me);
      const names = (ids) => {
        const shown = ids.slice(0, 3).map(nameOf);
        const rest = ids.length - shown.length;
        return [...shown, ...(rest ? [`${rest} more`] : [])].join(', ').replace(/, ([^,]*)$/, ' and $1');
      };
      const news = [];
      const others = (ids) => ids.filter((id) => id !== me);
      const out = others(message.out);
      const back = others(message.back);
      if (message.draw) news.push('Nobody still in managed it, so no lives are lost.');
      if (out.length) news.push(`${names(out)} ${out.length > 1 ? 'are' : 'is'} out.`);
      if (back.length) news.push(`${names(back)} ${back.length > 1 ? 'are' : 'is'} back.`);
      const count = `${passed.size} of ${seats.size} got it`;
      stage.classList.remove('won', 'lost');
      if (!own) return verdict(count, news.join(' '), false);
      stage.classList.add(won ? 'won' : 'lost');
      if (!news.length && seats.size > 1) news.push(`${count}.`);
      let title = won ? 'Got it' : 'Missed';
      if (message.back.includes(me)) { title = 'You are back in'; sound.back(); }
      else if (message.out.includes(me)) { title = 'You are out'; sound.out(); }
      else if (!won && own.lives < before?.lives) title = own.lives === 1 ? 'One life left' : `${own.lives} lives left`;
      decided = true;
      verdict(title, news.join(' '), !won);
    },
  };

  function final() {
    const best = Math.max(...[...seats.values()].map((s) => s.lives));
    const winners = [...seats].filter(([, s]) => best > 0 && s.lives === best).map(([id]) => id);
    const card = el('div', 'ff-card');
    const alone = seats.size === 1;
    card.append(
      el('h2', '', alone ? `Task ${task.n}` : winners.length === 1 ? `${nameOf(winners[0])} made it` : winners.length ? `${winners.length} made it` : 'All out'),
      el('p', '', alone ? 'That is how far you got.' : winners.length === 1 ? `Last one standing after ${task.n} tasks.` : `After ${task.n} tasks.`),
    );
    stage.className = 'ff-stage won';
    stage.replaceChildren(card);
    sound.over();
  }

  frame = requestAnimationFrame(draw);
  return {
    onMessage(message) { messages[message.k]?.(message); },
    onRoom(next) { room = next; if (task) drawCrowd(); },
    destroy() {
      cancelAnimationFrame(frame);
      for (const [type, listener] of listeners) window.removeEventListener(type, listener);
      sound.close();
    },
  };
}
