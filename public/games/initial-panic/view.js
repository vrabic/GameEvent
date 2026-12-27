import { avatarNode } from '../../party/avatars.js';
import { colorOf } from '../../palette.js';
import { createFlap } from './flap.js';
import { MAX_LENGTH, fits, tidy } from './letters.js';
import { createSound } from './sound.js';

// Loaded with this module, so the styles are there before the first letter.
const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('./style.css', import.meta.url);
document.head.append(styles);

const HOT_MS = 10_000;
const TYPING_MS = 350; // an answer is sent once the typing pauses this long
const LAST_CALL_MS = 500; // what is in the fields shortly before the end counts
const ROLL_MS = 2000;
const FACES = 4; // on one answer, before the rest becomes a number

export const view = {
  about: 'City, country, river: one letter for everyone, and the clock is running. Then you go through the answers together and strike out what should not count. You can answer in any language.',
  scoring: '10 points for an answer nobody else has, 5 for a shared one, 20 if you are the only one with an answer.',
  options: [
    { key: 'rounds', label: 'Rounds', values: [2, 3, 4, 6] },
    { key: 'categories', label: 'Categories', values: [4, 5, 6] },
    { key: 'seconds', label: 'Seconds to write', values: [60, 90, 120] },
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
  node.addEventListener('click', onClick);
  return node;
}

// me is null on a big screen, which shows everything but takes no input.
function createView({ root, me, room, send }) {
  const stage = el('div', me === null ? 'ip ip-screen' : 'ip');
  const glow = el('div', 'ip-glow');
  root.replaceChildren(stage, glow);

  let state = null; // the last full state from the server
  let own = { answers: [], no: [] };
  let ends = 0; // when the phase is over, on this device's clock
  let paint = () => {}; // brings the current page up to date
  let form = null; // the fields while writing
  let rolling = null;

  // These stay in place from page to page.
  const letter = createFlap('ip-letter');
  const digits = [createFlap('ip-digit'), createFlap('ip-digit'), createFlap('ip-digit')];
  const clock = el('div', 'ip-clock', ...digits.map((digit) => digit.node));
  clock.setAttribute('role', 'timer');
  const title = el('h1');
  const hint = el('p');
  const bar = el('div', 'ip-bar');
  const head = el('div', 'ip-head', letter.node, el('div', 'ip-title', title, hint), clock, bar);
  const status = el('div');
  const pauseNote = el('span');
  pauseNote.setAttribute('role', 'status');
  const pauseButton = button('', '', () => send({ pause: !state.paused }));
  const nextButton = button('', 'Continue', () => send({ next: true }));
  const sound = createSound(stage);
  const soundButton = button('', '', () => { sound.toggle(); tick(); });
  sound.ignore(soundButton);
  const line = el('div', 'ip-line', status, el('div', 'ip-pause', pauseNote, nextButton, soundButton, pauseButton));
  const body = el('div', 'ip-body');
  stage.append(head, el('div', 'ip-page', line, body));

  const isHost = () => me !== null && room.host === me;
  const person = (id) => room.players.find((p) => p.id === id);
  const nameOf = (id) => (id === me ? 'You' : person(id)?.name ?? 'Someone who left');

  function face(id) {
    const p = person(id);
    if (!p) return el('span');
    const node = avatarNode(p.avatar, colorOf(p.color));
    node.title = p.name;
    return node;
  }

  function onMessage(message) {
    if (message.k === 'state') {
      const newRound = message.round !== state?.round;
      const before = state;
      const newPage = newRound || message.phase !== state.phase || message.category !== state.category;
      state = message;
      ends = performance.now() + message.ms;
      if (newRound) own = { answers: [], no: [] };
      if (newPage) {
        // The answers stay where they are when the points come up.
        if (state.phase !== 'score') stage.scrollTop = 0;
        form = null;
        if (state.phase === 'judge') own.no = [];
        paint = pages[state.phase]();
      }
      if (before) sing(before, newPage);
    } else if (message.k === 'filled') state.filled = message.filled;
    else if (message.k === 'votes') {
      const outs = countOut();
      Object.assign(state, message, { k: 'state' });
      if (countOut() > outs) sound.struck();
    }
    else if (message.k === 'own') {
      own = message;
      form?.restore();
    }
    update();
  }

  const countOut = () => state.list.filter((_, i) => state.no[i] >= state.need[i]).length;

  // What a change of the state sounds like. Not called after a reload.
  function sing(before, newPage) {
    if (state.phase === 'write' && before.phase === 'write' && before.stopped === null && state.stopped !== null) sound.alarm();
    if (!newPage) return;
    if (before.phase === 'write') sound.timeUp();
    if (state.phase === 'board') sound.fanfare();
    if (state.phase !== 'score') return;
    const mine = state.list.findIndex((entry) => entry.by.includes(me));
    if (me === null || state.worth[mine] > 0) sound.scored();
    else sound.nothing();
  }

  function update() {
    if (!state) return;
    status.replaceChildren(el('b', '', `Round ${state.round + 1} of ${state.rounds}`), me === null ? '' : `. You have ${state.scores[me] ?? 0} points.`);
    pauseButton.hidden = !isHost();
    pauseButton.textContent = state.paused ? 'Go on' : 'Pause';
    nextButton.hidden = !isHost() || state.paused || !['judge', 'score', 'board'].includes(state.phase);
    pauseNote.textContent = !state.paused ? '' : isHost() ? 'Paused' : `Paused. ${nameOf(room.host)} continues the game.`;
    paint();
    tick();
  }

  function say(headline, text) {
    title.textContent = headline;
    hint.textContent = text;
  }

  const pages = {
    letter() {
      say(state.round ? 'Next letter' : 'Get ready', 'One answer for each of these, in any language.');
      const list = el('ul', 'ip-topics', ...state.categories.map(({ label }) => el('li', '', label)));
      list.style.setProperty('--roll', `${ROLL_MS}ms`);
      body.replaceChildren(list);
      roll();
      return () => {};
    },

    write() {
      land();
      say(`Everything with ${state.letter}`, me === null ? 'Everyone is writing.' : 'Any language counts. Call stop when you are done.');
      const people = el('div', 'ip-crowd');
      const count = el('p');
      const paintPeople = () => {
        const total = state.categories.length;
        const full = room.players.filter((p) => state.filled[p.id] === total).length;
        count.textContent = state.stopped === null ? `${full} of ${room.players.length} have everything`
          : `${nameOf(state.stopped)} called stop. Last seconds.`;
        count.classList.toggle('warn', state.stopped !== null);
        people.replaceChildren(...room.players.map((p) => {
          const node = face(p.id);
          const share = (state.filled[p.id] ?? 0) / total;
          node.style.setProperty('--share', share);
          node.title = `${p.name}: ${state.filled[p.id] ?? 0} of ${total}`;
          return node;
        }));
      };
      count.setAttribute('role', 'status');
      const crowd = el('div', 'ip-people', count, people);
      if (me === null) {
        body.replaceChildren(el('ul', 'ip-topics still', ...state.categories.map(({ label }) => el('li', '', label))), crowd);
        return paintPeople;
      }
      form = createForm();
      body.replaceChildren(form.node, crowd);
      if (matchMedia('(pointer: fine)').matches) form.focus();
      return () => {
        form.paint();
        paintPeople();
      };
    },

    judge: () => answers(false),
    score: () => answers(true),

    board() {
      say('Standings', state.round === state.rounds - 2 ? 'One more letter to go.' : 'The next letter is on its way.');
      const table = el('ol', 'ip-rows');
      body.replaceChildren(table);
      return () => {
        const scoreOf = (p) => state.scores[p.id] ?? 0;
        const people = [...room.players].sort((a, b) => scoreOf(b) - scoreOf(a));
        table.replaceChildren(...people.map((p) => el('li', p.id === me ? 'me' : '',
          el('b', 'rank', String(1 + people.filter((o) => scoreOf(o) > scoreOf(p)).length)),
          face(p.id), el('span', 'name', p.name),
          el('span', '', state.gained[p.id] ? `+${state.gained[p.id]}` : ''), el('b', 'score', String(scoreOf(p))))));
      };
    },
  };

  // ---- writing

  function createForm() {
    const { round, categories } = state;
    const pending = new Map(); // field => timer
    const heard = new Set(); // fields that made their sound
    const sendNow = (i) => {
      clearTimeout(pending.get(i));
      if (pending.delete(i)) send({ round, i, text: fields[i].input.value });
    };
    const isGood = (i) => fits(fields[i].input.value, state.letter, categories[i].anyWord);
    const fields = categories.map(({ label, hint: extra }, i) => {
      const input = el('input');
      Object.assign(input, { id: `ip-${i}`, maxLength: MAX_LENGTH, autocomplete: 'off', spellcheck: false, enterKeyHint: i < categories.length - 1 ? 'next' : 'done' });
      input.setAttribute('autocorrect', 'off');
      input.setAttribute('autocapitalize', 'sentences');
      const note = el('small', '', extra ?? '');
      note.id = `ip-note-${i}`;
      input.setAttribute('aria-describedby', note.id);
      const name = el('label', '', label);
      name.htmlFor = input.id;
      input.addEventListener('input', () => {
        own.answers[i] = input.value;
        clearTimeout(pending.get(i));
        pending.set(i, setTimeout(() => sendNow(i), TYPING_MS));
        paintForm();
      });
      input.addEventListener('blur', () => {
        sendNow(i);
        if (!form) return; // the time is up
        paintForm();
        if (isGood(i) && !heard.has(i)) sound.good();
        if (isGood(i)) heard.add(i);
      });
      return { input, note, extra: extra ?? '', node: el('div', 'ip-field', name, input, note) };
    });
    const stop = button('primary', 'Stop, I have everything', () => {
      fields.forEach((_, i) => sendNow(i));
      send({ stop: true });
    });
    const node = el('form', 'ip-form', el('div', 'ip-fields', ...fields.map((field) => field.node)), stop);
    node.addEventListener('submit', (event) => event.preventDefault());
    // Enter leads to the next field without an answer, and to the button after the last.
    node.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing || event.target.tagName !== 'INPUT') return;
      event.preventDefault();
      const at = fields.findIndex(({ input }) => input === event.target);
      const order = [...fields.keys()].map((n) => (at + 1 + n) % fields.length);
      const next = order.find((i) => i !== at && !isGood(i));
      if (next !== undefined) fields[next].input.focus();
      else if (isGood(at)) stop.focus();
    });
    function paintForm() {
      fields.forEach(({ input, note, extra }, i) => {
        const text = tidy(input.value);
        const good = isGood(i);
        // While somebody types the first letters, nothing is wrong yet.
        const wrong = !good && text.length > 1;
        input.disabled = state.paused;
        input.classList.toggle('good', good);
        input.classList.toggle('wrong', wrong);
        note.classList.toggle('warn', wrong);
        note.textContent = wrong ? `Does not start with ${state.letter}` : extra;
      });
      const all = fields.every((_, i) => isGood(i));
      stop.disabled = !all || state.paused || state.stopped !== null;
      stop.textContent = state.stopped === me ? 'You called stop' : 'Stop, I have everything';
    }
    return {
      node,
      paint: paintForm,
      focus: () => fields[0].input.focus(),
      flush: () => fields.forEach((_, i) => sendNow(i)),
      cancel: () => { for (const timer of pending.values()) clearTimeout(timer); },
      restore: () => fields.forEach(({ input }, i) => { if (!input.value) input.value = own.answers[i] ?? ''; }),
    };
  }

  // ---- judging

  function answers(scored) {
    land();
    const { category, round, list } = state;
    const others = room.players.filter((p) => !p.bot && p.id !== me).length;
    say(`${state.categories[category].label} with ${state.letter}`, !list.length ? 'Nobody found one.'
      : scored ? 'This is what it brings.'
        : me === null ? 'Everyone taps what should not count.'
          : others ? 'Tap what should not count. Enough objections strike it out.' : 'Tap what should not count.');
    const cards = list.map(({ texts, by, mapped }, i) => {
      const mine = by.includes(me);
      const names = by.length > 2 ? `${nameOf(mine ? me : by[0])} and ${by.length - 1} others` : by.map(nameOf).join(' and ');
      const points = el('b', 'ip-points');
      const votes = el('span', 'ip-votes');
      const card = me === null || scored ? el('div', 'ip-card') : button('ip-card', '', () => {
        if (state.phase !== 'judge' || state.paused || mine) return;
        const no = !own.no.includes(i);
        own = { ...own, no: no ? [...own.no, i] : own.no.filter((n) => n !== i) }; // shown at once, the server confirms it
        send({ round, category, i, no });
        paint();
      });
      const order = [...by].sort((a, b) => (b === me) - (a === me));
      const faces = el('span', 'ip-faces', ...order.slice(0, FACES).map(face), by.length > FACES ? `+${by.length - FACES}` : '');
      faces.setAttribute('aria-hidden', 'true');
      card.append(el('strong', '', texts.join(' / ')), el('span', 'ip-by', faces, el('span', 'who', names)), votes, points);
      if (mapped) card.append(el('span', 'ip-map', 'On the map'));
      if (mine) card.classList.add('mine');
      return { card, votes, points, mine };
    });
    const ready = button('primary', '', () => send({ round, category, ready: true }));
    const progress = el('p');
    const steps = el('ol', 'ip-steps', ...state.categories.map(({ label }, i) => {
      const step = el('li', i < category ? 'past' : i === category ? 'now' : '', label);
      if (i === category) step.setAttribute('aria-current', 'step');
      return step;
    }));
    const foot = el('div', 'ip-foot', ...(me === null || scored ? [] : [ready]), progress);
    foot.hidden = scored || !list.length;
    body.replaceChildren(steps, el('ul', cards.length > 10 ? 'ip-answers many' : 'ip-answers', ...cards.map(({ card }) => el('li', '', card))), foot);
    return () => {
      cards.forEach(({ card, votes, points, mine }, i) => {
        const out = state.no[i] >= state.need[i];
        const objected = own.no.includes(i);
        card.classList.toggle('out', out);
        card.classList.toggle('objected', objected);
        votes.hidden = scored || !(state.no[i] || objected);
        votes.textContent = out ? 'Struck out' : `${Math.max(state.no[i], Number(objected))} of ${state.need[i]} against`;
        points.hidden = !scored;
        points.textContent = scored && state.worth[i] ? `+${state.worth[i]}` : '0';
        if (me === null || scored) return;
        card.disabled = mine || state.paused;
        card.setAttribute('aria-pressed', String(objected));
      });
      const people = room.players.filter((p) => !p.bot);
      const done = people.filter((p) => state.ready.includes(p.id));
      const mine = state.ready.includes(me);
      ready.disabled = mine || state.paused;
      ready.textContent = mine ? 'Waiting for the others' : 'The rest is fine';
      progress.textContent = people.length > 1 ? `${done.length} of ${people.length} are through` : '';
    };
  }

  // ---- letter and clock

  function roll() {
    clearTimeout(rolling);
    const goal = state.letter;
    if (state.total - state.ms > ROLL_MS || matchMedia('(prefers-reduced-motion: reduce)').matches) return land();
    const begin = performance.now();
    const turn = () => {
      const passed = performance.now() - begin;
      if (passed >= ROLL_MS) {
        sound.letter();
        return land();
      }
      let next = letter.text;
      while (next === letter.text || next === goal) next = String.fromCharCode(65 + Math.floor(Math.random() * 26));
      letter.set(next, 90);
      sound.flap(passed / ROLL_MS);
      rolling = setTimeout(turn, 90 + 170 * (passed / ROLL_MS) ** 3);
    };
    turn();
  }

  function land() {
    clearTimeout(rolling);
    rolling = null;
    if (letter.text !== state.letter) letter.set(state.letter, 260);
    if (state.phase === 'letter') title.textContent = `The letter is ${state.letter}`;
  }

  function tick() {
    if (!state) return;
    const left = state.paused ? state.ms : Math.max(0, ends - performance.now());
    const mode = { write: state.stopped === null || state.stopped === undefined ? 'write' : 'stop', judge: 'judge', score: 'calm', board: 'calm' }[state.phase];
    sound.play(state.paused || !mode ? null : [state.round, state.phase, state.category, mode].join(' '), mode, left / 1000, state.total / 1000);
    const label = sound.on ? 'Sound off' : 'Sound on';
    if (soundButton.textContent !== label) soundButton.textContent = label;
    const timed = state.phase === 'write' || state.phase === 'judge';
    clock.classList.toggle('off', !timed);
    const hot = state.phase === 'write' && left <= HOT_MS;
    head.classList.toggle('hot', hot);
    glow.classList.toggle('on', hot && !state.paused);
    glow.style.setProperty('--tension', hot ? (1 - left / HOT_MS).toFixed(2) : 0);
    bar.style.setProperty('--left', timed ? Math.min(1, left / state.total).toFixed(3) : 0);
    const text = String(Math.ceil(left / 1000)).padStart(3, ' ');
    digits.forEach((digit, i) => {
      digit.node.hidden = i === 0 && state.total < 100_000;
      digit.set(timed ? text[i].trim() : '', 220);
    });
    if (timed) clock.setAttribute('aria-label', `${text.trim()} seconds left`);
    if (form && !state.paused && left < LAST_CALL_MS) form.flush();
  }
  const timer = setInterval(tick, 100);

  return {
    onMessage,
    onRoom(next) {
      room = next;
      update();
    },
    destroy() {
      clearInterval(timer);
      sound.stop();
      clearTimeout(rolling);
      form?.cancel();
    },
  };
}
