import { avatarNode } from '../../party/avatars.js';
import { colorOf } from '../../palette.js';
import { createSound } from '../team-quiz/sound.js';
import { format, inWords, parse } from './number.js';
import { createScale } from './scale.js';

// Loaded with this module, so the styles are there before the first question.
const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('./style.css', import.meta.url);
document.head.append(styles);

const HOT_MS = 5000;
const SCREEN_ROWS = 8; // a projector shows the best ones only, everybody is on the tape
const SEND_DRAFT_MS = 900; // what is in the field shortly before the end counts

export const view = {
  about: 'How many steps, how heavy, how far? Everyone estimates the same number at the same time. Then the measuring tape shows who came closest.',
  scoring: '100 points for the closest estimate, 60 and 40 for the next two, 20 for the rest of the better half. 50 extra for the exact number. The last question counts double.',
  options: [
    { key: 'rounds', label: 'Questions', values: [5, 8, 12] },
    { key: 'seconds', label: 'Seconds to answer', values: [20, 30, 45] },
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
  const stage = el('div', me === null ? 'gt gt-screen' : 'gt');
  root.replaceChildren(stage);

  let state = null; // the last full state from the server
  let guess = null; // the own estimate, as the server knows it
  let ends = 0; // when the phase is over, on this device's clock
  let paint = () => {}; // brings the current page up to date
  let draft = null; // the number field while it is open
  let draftSent = false;

  const person = (id) => room.players.find((p) => p.id === id);
  const face = (p) => {
    const node = avatarNode(p.avatar, colorOf(p.color));
    node.title = p.name;
    return node;
  };
  const write = (value) => format(value, !state.unit);
  const withUnit = (value) => (state.unit ? `${write(value)} ${state.unit}` : write(value));

  // These move along from page to page.
  const sound = createSound(stage);
  const scale = createScale({ me, person });
  const clock = createClock();
  const status = el('div');
  const pauseNote = el('span');
  pauseNote.setAttribute('role', 'status');
  const soundButton = button('', '', () => { sound.toggle(); tick(); });
  sound.ignore(soundButton);
  const pauseButton = button('', '', () => send({ pause: !state.paused }));
  const nextButton = button('', 'Continue', () => send({ next: true }));
  const line = el('div', 'gt-line', status, el('div', 'gt-buttons', pauseNote, nextButton, soundButton, pauseButton));

  function paintLine() {
    const isHost = me !== null && room.host === me;
    status.replaceChildren(el('b', '', `Question ${state.round + 1} of ${state.rounds}`), state.times > 1 ? ', counts double' : '',
      ...(me === null ? [] : [`. You have ${state.scores[me] ?? 0} points.`]));
    pauseButton.hidden = !isHost;
    pauseButton.textContent = state.paused ? 'Go on' : 'Pause';
    nextButton.hidden = !isHost || state.paused || !['truth', 'board'].includes(state.phase);
    pauseNote.textContent = !state.paused ? '' : isHost ? 'Paused' : `Paused. ${person(room.host)?.name ?? 'The host'} continues the game.`;
  }

  function onMessage(message) {
    if (message.k === 'state') {
      const newRound = message.round !== state?.round;
      const newPage = newRound || message.phase !== state.phase;
      state = message;
      ends = performance.now() + message.ms;
      if (newRound) {
        guess = null;
        scale.clear();
      }
      if (newPage) {
        draft = null;
        paint = pages[state.phase]();
        stage.scrollTop = 0;
        if (state.phase === 'truth') playResult();
      }
    } else if (message.k === 'done') state.done = message.ids;
    else if (message.k === 'own') guess = message.guess;
    update();
  }

  function playResult() {
    const mine = state.ranking.find((r) => r.id === me);
    sound.reveal(mine ? mine.points > 0 : null);
  }

  function update() {
    if (!state) return;
    paintLine();
    paint();
    tick();
  }

  const page = (...content) => stage.replaceChildren(el('div', 'gt-page', line, ...content));

  const pages = {
    guess() {
      const crowdText = el('p');
      const faces = el('div', 'gt-faces');
      faces.setAttribute('aria-hidden', 'true');
      const crowd = el('div', 'gt-crowd', crowdText, faces);
      const paintCrowd = () => {
        const done = room.players.filter((p) => state.done.includes(p.id));
        crowdText.textContent = `${done.length} of ${room.players.length} have an estimate`;
        faces.replaceChildren(...room.players.map((p) => {
          const node = face(p);
          node.classList.toggle('in', done.includes(p));
          return node;
        }));
      };
      const question = el('h1', '', state.q);
      if (me === null) {
        page(question, clock.node, crowd);
        return paintCrowd;
      }
      draft = createField();
      draftSent = false;
      page(question, clock.node, draft.node, crowd);
      if (matchMedia('(pointer: fine)').matches) draft.focus();
      return () => {
        draft.paint();
        paintCrowd();
      };
    },

    line() {
      const low = state.guesses[0][1];
      const high = state.guesses.at(-1)[1];
      page(el('h1', 'small', state.q),
        spot(low === high ? `Everyone says ${withUnit(low)}` : 'And the answer is …', low === high ? '' : `The estimates go from ${withUnit(low)} to ${withUnit(high)}.`),
        scale.node,
        ...(me === null ? [] : [rows(state.guesses.map(([id, value]) => ({ id, main: write(value) })))]));
      scale.show(state.guesses, undefined, !state.unit);
      return () => {};
    },

    truth() {
      const { answer, ranking, fact } = state;
      const winners = ranking.filter((r) => r.place === 1);
      const names = winners.map(({ id }) => (id === me ? 'You' : person(id)?.name ?? 'Someone who left'));
      const verb = names.length > 1 || names[0] === 'You' ? 'are' : 'is';
      const result = !winners.length ? 'Nobody gave an estimate.'
        : `${new Intl.ListFormat('en-GB').format(names)} ${verb} ${winners[0].off ? 'closest' : 'exactly right'}.`;
      const mine = ranking.find((r) => r.id === me);
      const own = mine?.off ? ` You are off by ${format(mine.off)}` : mine ? ' You' : '';
      const gain = !mine ? '' : `${mine.points ? `${mine.off ? ' and' : ''} get ${mine.points} points` : ''}.`;
      page(el('h1', 'small', state.q), spot(withUnit(answer), result + own + gain, fact.replace(/(\d) (?=\d{3})/g, '$1\u202f')), scale.node,
        rows((me === null ? ranking.slice(0, SCREEN_ROWS) : ranking).map(({ id, value, off, place, points }) => ({
          id, place, main: write(value), detail: off ? `off by ${format(off)}` : 'exact', points,
        }))));
      scale.show(ranking.map(({ id, value }) => [id, value]).sort((a, b) => a[1] - b[1]), answer, !state.unit);
      return () => {};
    },

    board() {
      const list = el('div');
      page(el('h1', '', 'Standings'), el('p', '', state.round === state.rounds - 2 ? 'The last question counts double.' : 'The next question is on its way.'), list);
      return () => {
        const gained = new Map(state.ranking.map((r) => [r.id, r.points]));
        const scoreOf = (p) => state.scores[p.id] ?? 0;
        const people = [...room.players].sort((a, b) => scoreOf(b) - scoreOf(a));
        list.replaceChildren(rows(people.map((p) => ({
          id: p.id, place: 1 + people.filter((o) => scoreOf(o) > scoreOf(p)).length, points: gained.get(p.id), main: String(scoreOf(p)),
        }))));
      };
    },
  };

  function spot(text, ...details) {
    const node = el('div', state.phase === 'truth' ? 'gt-spot solved' : 'gt-spot', el('strong', '', text),
      el('div', '', ...details.filter(Boolean).map((d) => el('p', '', d))));
    node.setAttribute('role', 'status');
    return node;
  }

  function rows(entries) {
    return el('ol', 'gt-rows', ...entries.filter(({ id }) => person(id)).map(({ id, place, main, detail, points }) => el('li', id === me ? 'me' : '',
      ...(place ? [el('b', 'place', String(place))] : []), face(person(id)),
      el('span', 'name', el('span', '', person(id).name), ...(detail ? [el('small', '', detail)] : [])),
      ...(points ? [el('span', 'plus', `+${points}`)] : []), el('b', 'main', main))));
  }

  // The field shows long numbers in groups while they are typed.
  function createField() {
    const input = el('input');
    input.id = 'gt-guess';
    input.inputMode = 'numeric';
    input.autocomplete = 'off';
    input.maxLength = 24;
    const label = el('label', '', state.unit ? 'Your estimate' : 'Your year');
    label.htmlFor = input.id;
    const note = el('p', 'gt-note');
    note.setAttribute('role', 'status');
    const submit = el('button', 'primary');
    const zeros = button('', '+ 000', () => {
      if (!parse(input.value)) return;
      input.value = `${input.value}000`;
      regroup();
      input.focus();
    });
    zeros.setAttribute('aria-label', 'Add three zeros');
    zeros.hidden = !state.unit;
    const unit = el('span', 'gt-unit', state.unit ?? '');
    const form = el('form', 'gt-field', label, el('div', 'gt-row', el('div', 'gt-number', input, unit), zeros, submit), note);

    function regroup() {
      const before = input.value.slice(0, input.selectionStart ?? undefined).replace(/\D/g, '').length;
      const value = parse(input.value);
      input.value = value === null ? '' : write(value);
      let caret = 0;
      for (let digits = 0; digits < before && caret < input.value.length; caret++) if (/\d/.test(input.value[caret])) digits++;
      input.setSelectionRange(caret, caret);
      paintField();
    }

    function paintField() {
      const value = parse(input.value);
      input.disabled = submit.disabled = zeros.disabled = state.paused;
      submit.textContent = guess === null ? 'Hand it in' : 'Change it';
      const words = value !== null && state.unit ? inWords(value) : null;
      note.textContent = guess !== null && value === guess ? `Handed in: ${withUnit(guess)}${words ? `, ${words}` : ''}. You can still change it.`
        : words ? `That is ${words}.` : 'Whole numbers only. The others see it when the time is up.';
      note.classList.toggle('in', guess !== null && value === guess);
    }

    const handIn = () => {
      const value = parse(input.value);
      if (value !== null && value !== guess) send({ guess: value });
    };
    input.addEventListener('input', regroup);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      handIn();
    });
    return {
      node: form,
      handIn,
      focus: () => input.focus(),
      paint() {
        if (guess !== null && !input.value) input.value = write(guess); // after a reload
        paintField();
      },
    };
  }

  function tick() {
    if (!state) return;
    const left = state.paused ? state.ms : Math.max(0, ends - performance.now());
    const guessing = state.phase === 'guess';
    if (guessing) clock.set(left, state.total);
    sound.play(state.paused ? null : `${state.round} ${guessing ? 'guess' : 'rest'}`, left / 1000, guessing ? state.total / 1000 : 0);
    const label = sound.on ? 'Sound off' : 'Sound on';
    if (soundButton.textContent !== label) soundButton.textContent = label;
    if (draft && !state.paused && !draftSent && left < SEND_DRAFT_MS) {
      draftSent = true;
      draft.handIn();
    }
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
      scale.destroy();
      sound.stop();
    },
  };
}

// A measuring tape that winds itself back into its case while the time runs.
function createClock() {
  const text = el('b');
  const housing = el('div', 'gt-case', ...[4, 3, 2, 1].map((n) => {
    const layer = el('i');
    layer.style.setProperty('--n', n);
    return layer;
  }), el('i', 'front'), text);
  const node = el('div', 'gt-clock', housing, el('div', 'gt-track', el('div', 'gt-strip')));
  node.setAttribute('role', 'timer');
  return {
    node,
    set(left, total) {
      const label = String(Math.ceil(left / 1000));
      if (text.textContent !== label) text.textContent = label;
      node.classList.toggle('hot', left <= HOT_MS);
      node.style.setProperty('--left', (left / total).toFixed(4));
      node.style.setProperty('--seconds', total / 1000);
    },
  };
}
