import { avatarNode } from '../../party/avatars.js';
import { colorOf } from '../../palette.js';

// Loaded with this module, so the styles are there before the first question.
const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('./style.css', import.meta.url);
document.head.append(styles);

const MAX_LENGTH = 40;
const HOT_MS = 5000;
const SEND_DRAFT_MS = 900; // what is in the field shortly before the end counts
const NOTES = {
  true: 'That is the real answer. Keep it to yourself and invent something false.',
  tries: 'That was your last change in this round.',
};

export const view = {
  about: 'An odd question comes up, and everyone invents a false answer that sounds real. Then you look for the true one among all the answers. Mislead the others and do not fall for their ideas.',
  scoring: '100 points for finding the truth, 50 for every person who believes your bluff. The last round counts double.',
  options: [
    { key: 'rounds', label: 'Questions', values: [4, 6, 8, 10] },
    { key: 'seconds', label: 'Seconds to write', values: [45, 60, 90] },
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
  const stage = el('div', me === null ? 'hh hh-screen' : 'hh');
  root.replaceChildren(stage);

  let state = null; // the last full state from the server
  let own = { bluff: null, mine: null, vote: null };
  let ends = 0; // when the phase is over, on this device's clock
  let paint = () => {}; // brings the current page up to date
  let draft = null; // the text field while it is open
  let draftSent = false;

  // These move along from page to page.
  const seal = createSeal();
  const status = el('div');
  const pauseNote = el('span');
  pauseNote.setAttribute('role', 'status');
  const pauseButton = button('', '', () => send({ pause: !state.paused }));
  const nextButton = button('', 'Continue', () => send({ next: true }));
  const line = el('div', 'hh-line', status, el('div', 'hh-pause', pauseNote, nextButton, pauseButton));

  function paintLine() {
    const isHost = me !== null && room.host === me;
    const last = state.round === state.rounds - 1;
    status.replaceChildren(el('b', '', `Question ${state.round + 1} of ${state.rounds}`), last ? ', counts double' : '',
      ...(me === null ? [] : [`. You have ${state.scores[me] ?? 0} points.`]));
    pauseButton.hidden = !isHost;
    pauseButton.textContent = state.paused ? 'Go on' : 'Pause';
    nextButton.hidden = !isHost || state.paused || !['truth', 'board'].includes(state.phase);
    pauseNote.textContent = !state.paused ? '' : isHost ? 'Paused' : `Paused. ${nameOf(room.host)} continues the game.`;
  }

  const person = (id) => room.players.find((p) => p.id === id);
  const nameOf = (id) => (id === me ? 'you' : person(id)?.name ?? 'someone who left');
  function namesOf(ids, max = 5) {
    const sorted = [...ids].sort((a, b) => (b === me) - (a === me)).map(nameOf);
    const shown = sorted.length > max ? [...sorted.slice(0, max - 1), `${sorted.length - max + 1} others`] : sorted;
    return new Intl.ListFormat('en-GB').format(shown);
  }
  const capital = (text) => text[0].toUpperCase() + text.slice(1);
  const faces = (ids) => el('div', 'hh-faces', ...ids.map(person).filter(Boolean).map((p) => {
    const face = avatarNode(p.avatar, colorOf(p.color));
    face.title = p.name;
    return face;
  }));

  function onMessage(message) {
    if (message.k === 'state') {
      const newRound = message.round !== state?.round;
      // Each false answer is a page of its own while they are revealed.
      const newPage = newRound || message.phase !== state.phase || String(message.beat) !== String(state.beat);
      state = message;
      ends = performance.now() + message.ms;
      if (newRound) own = { bluff: null, mine: null, vote: null };
      if (newPage) {
        draft = null;
        paint = pages[state.phase]();
        if (state.phase !== 'reveal') stage.scrollTop = 0;
      }
    } else if (message.k === 'done') state.done = message.ids;
    else if (message.k === 'own') own = message;
    else if (message.k === 'note') return draft?.note(NOTES[message.note], true);
    update();
  }

  function update() {
    if (!state) return;
    paintLine();
    paint();
    tick();
  }

  const page = (...content) => stage.replaceChildren(el('div', 'hh-page', line, ...content));

  function question(text, small = false) {
    return el('div', small ? 'hh-ask small' : 'hh-ask', el('div', '', el('h1', '', state.q), ...(text ? [el('p', '', text)] : [])), seal.node);
  }

  function crowd() {
    const text = el('p');
    const people = el('div', 'hh-faces');
    people.setAttribute('aria-hidden', 'true');
    return {
      node: el('div', 'hh-crowd', text, people),
      paint(what) {
        const done = room.players.filter((p) => state.done.includes(p.id));
        text.textContent = `${done.length} of ${room.players.length} have ${what}`;
        people.replaceChildren(...room.players.map((p) => {
          const face = avatarNode(p.avatar, colorOf(p.color));
          face.title = p.name;
          face.classList.toggle('in', done.includes(p));
          return face;
        }));
      },
    };
  }

  const pages = {
    write() {
      const people = crowd();
      if (me === null) {
        page(question('Everyone is inventing a false answer right now.'), people.node);
        return () => people.paint('written a bluff');
      }
      const input = el('input');
      input.id = 'hh-bluff';
      input.maxLength = MAX_LENGTH;
      input.autocomplete = 'off';
      input.placeholder = 'Something false, but believable';
      const label = el('label', '', 'Your bluff');
      label.htmlFor = input.id;
      const submit = el('button', 'primary', 'Hand it in');
      const note = el('p', 'hh-note');
      note.setAttribute('role', 'status');
      const form = el('form', 'hh-write', label, el('div', 'hh-row', input, submit), note);
      const say = (text, warn = false) => {
        note.textContent = text;
        note.classList.toggle('warn', warn);
      };
      const handIn = () => { if (input.value.trim()) send({ bluff: input.value }); };
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        handIn();
      });
      page(question(), form, people.node);
      if (matchMedia('(pointer: fine)').matches) input.focus();
      draft = { note: say, handIn, input };
      draftSent = false;
      let known = null;
      return () => {
        input.disabled = submit.disabled = state.paused;
        submit.textContent = own.bluff ? 'Change it' : 'Hand it in';
        if (own.bluff !== known) {
          known = own.bluff;
          if (!input.value) input.value = known;
          say(`Handed in: ${known}. You can still change it.`);
        } else if (!note.textContent) say('Short answers look most real. The others will see it without your name.');
        people.paint('written a bluff');
      };
    },

    vote() {
      const people = crowd();
      const cards = state.list.map((text, i) => {
        const small = el('small');
        const card = me === null ? el('div', 'hh-card', el('span', '', text), small)
          : button('hh-card', '', () => {
            if (state.phase !== 'vote' || state.paused || own.vote === i || own.mine === i) return;
            own = { ...own, vote: i }; // shown at once, the server confirms it
            update();
            send({ vote: i });
          });
        if (me !== null) card.append(el('span', '', text), small);
        return { card, small };
      });
      page(question(me === null ? 'Which of these is the truth?' : 'Which of these is the truth? You can change your choice until the time is up.'), grid(cards), people.node);
      return () => {
        cards.forEach(({ card, small }, i) => {
          card.classList.toggle('own', own.mine === i);
          card.classList.toggle('picked', own.vote === i);
          small.hidden = own.mine !== i && own.vote !== i;
          small.textContent = own.mine === i ? 'Your bluff' : 'Your choice';
          if (me === null) return;
          card.disabled = own.mine === i || state.paused;
          card.setAttribute('aria-pressed', String(own.vote === i));
        });
        people.paint('chosen');
      };
    },

    reveal() {
      const spots = state.beat.map((i) => state.shown.find((s) => s.i === i));
      const text = spots.length > 1 ? `${spots.length} bluffs that fooled someone` : state.list[spots[0].i];
      const detail = spots.length > 1 ? spots.map((s) => `${state.list[s.i]} (${author(s)})`).join(', ')
        : `${capital(author(spots[0]))} made this up. It fooled ${namesOf(spots[0].fooled)}.`;
      page(question('', true), spot('Hoax', text, detail), exposed());
      return () => {};
    },

    truth() {
      const { found, gained, truth } = state;
      const who = found.length ? `Found by ${namesOf(found)}.` : 'Nobody found it.';
      const points = gained[me] ? ` You get ${gained[me]} points.` : '';
      page(question('', true), spot('Honest', state.list[truth], who + points, state.fact), exposed());
      return () => {};
    },

    board() {
      const table = el('ol', 'hh-rows');
      page(el('div', 'hh-ask small hh-board', el('div', '', el('h1', '', 'Standings'), el('p', '', state.round === state.rounds - 2 ? 'The last question counts double.' : 'The next question is on its way.')), seal.node), table);
      return () => {
        const scoreOf = (p) => state.scores[p.id] ?? 0;
        const people = [...room.players].sort((a, b) => scoreOf(b) - scoreOf(a));
        table.replaceChildren(...people.map((p) => el('li', p.id === me ? 'me' : '',
          el('b', 'rank', String(1 + people.filter((o) => scoreOf(o) > scoreOf(p)).length)),
          avatarNode(p.avatar, colorOf(p.color)), el('span', 'name', p.name),
          el('span', '', state.gained[p.id] ? `+${state.gained[p.id]}` : ''), el('b', 'score', String(scoreOf(p))))));
      };
    },
  };

  const author = ({ by, house }) => (house ? 'the game' : namesOf(by));

  function grid(cards) {
    return el('ul', cards.length > 12 ? 'hh-answers many' : 'hh-answers', ...cards.map(({ card }) => el('li', '', card)));
  }

  function spot(stamp, text, ...details) {
    const node = el('div', stamp === 'Honest' ? 'hh-spot true' : 'hh-spot', el('div', '', el('strong', '', text), ...details.map((d) => el('p', '', d))), el('span', 'hh-stamp', stamp));
    node.setAttribute('role', 'status');
    return node;
  }

  // All answers, with what is known about each so far.
  function exposed() {
    return grid(state.list.map((text, i) => {
      const known = state.shown.find((s) => s.i === i);
      const isTruth = state.truth === i;
      const card = el('div', 'hh-card', el('span', '', text));
      if (isTruth) card.classList.add('true');
      if (known) card.classList.add('hoax');
      if (state.beat?.includes(i)) card.classList.add('now');
      if (known) card.append(el('small', '', `By ${author(known)}`));
      if (own.vote === i) card.append(el('small', '', 'Your choice'));
      const believers = isTruth ? state.found : known?.fooled ?? [];
      if (believers.length) card.append(faces(believers));
      return { card };
    }));
  }

  function tick() {
    if (!state) return;
    const left = state.paused ? state.ms : Math.max(0, ends - performance.now());
    const timed = state.phase === 'write' || state.phase === 'vote';
    if (!timed) seal.set({ reveal: 'Hoax', truth: 'Honest', board: 'Next' }[state.phase], 0, false);
    else seal.set(String(Math.ceil(left / 1000)), left / state.total, left <= HOT_MS);
    if (draft && !state.paused && !draftSent && left < SEND_DRAFT_MS) {
      draftSent = true;
      if (draft.input.value.trim() !== own.bluff) draft.handIn();
    }
  }
  const timer = setInterval(tick, 100);

  return {
    onMessage,
    onRoom(next) {
      room = next;
      update();
    },
    destroy() { clearInterval(timer); },
  };
}

function createSeal() {
  // The outline of the seal: a circle with a wavy edge.
  const points = Array.from({ length: 180 }, (_, i) => {
    const angle = (i / 180) * 2 * Math.PI;
    const r = 47.5 + 2.5 * Math.cos(angle * 20);
    return `${(50 + r * Math.cos(angle)).toFixed(2)}% ${(50 + r * Math.sin(angle)).toFixed(2)}%`;
  });
  const text = el('b');
  const edges = [4, 3, 2, 1].map((n) => {
    const edge = el('i', 'edge');
    edge.style.setProperty('--n', n);
    return edge;
  });
  const node = el('div', 'hh-seal', el('div', '', ...edges, el('i', 'face'), el('i', 'time'), el('i', 'core'), text));
  node.style.setProperty('--scallop', `polygon(${points.join(',')})`);
  node.setAttribute('role', 'timer');
  return {
    node,
    set(label, left, hot) {
      if (text.textContent !== label) text.textContent = label;
      text.classList.toggle('word', !/^\d/.test(label));
      node.classList.toggle('hot', hot);
      node.style.setProperty('--left', left.toFixed(3));
    },
  };
}
