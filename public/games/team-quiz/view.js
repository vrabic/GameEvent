import { avatarNode } from '../../party/avatars.js';
import { colorOf } from '../../palette.js';
import { createSound } from './sound.js';

// Loaded with this module, so the styles are there before the first question.
const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('./style.css', import.meta.url);
document.head.append(styles);

const SEGMENTS = 30;
const HOT_SECONDS = 5;
const CHECK = '<svg role="img" aria-label="Correct answer" width="30" height="30" viewBox="0 0 32 32"><path d="M5 17l8 8L27 8" fill="none" stroke="#151a1e" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const PODIUM = [ // second, first, third
  { place: 1, h: '82px', front: 'linear-gradient(#0090c2, #00526f)', on: '#fff', lid: '#8fd6ee', halo: 'rgba(0,122,165,.55)' },
  { place: 0, h: '122px', front: 'linear-gradient(#f18243, #a9552a)', on: '#151a1e', lid: '#f8d2b0', halo: 'rgba(241,130,67,.6)' },
  { place: 2, h: '56px', front: 'linear-gradient(#5b6570, #333942)', on: '#fff', lid: '#c5cacb', halo: 'rgba(197,202,203,.25)' },
];

export const view = {
  about: 'Everyone answers the same question at the same time. You can change your answer until the clock stops, but then the time of the change counts. Each joker works once: 50:50 takes away two wrong answers, Ask the team shows what the others picked so far. The quiz goes on by itself, and the host can pause it at any time.',
  scoring: 'The faster your right answer, the more points: all points of the round at the start, half of them in the last second. The time of your last change counts. Later rounds are harder and worth more.',
  options: [
    { key: 'rounds', label: 'Questions', values: [6, 10, 15] },
    { key: 'seconds', label: 'Seconds per question', values: [15, 30, 45] },
    { key: 'questions', label: 'Where questions come from', values: ['Ours first', 'Only trivia'] },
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
  const stage = el('div', me === null ? 'tq tq-screen' : 'tq');
  root.replaceChildren(stage);

  let state = null; // the last full state from the server
  let own = { pick: null, hidden: [], fifty: false, ask: false, team: null };
  let ends = 0; // when the phase is over, on this device's clock
  let shown = null; // the parts of the screen that change during a round

  // The pause button of the host, and the note everybody sees during a pause.
  // It moves along from screen to screen.
  const pauseButton = button('tq-button', '', () => send({ pause: !state.paused }));
  const pauseNote = el('span');
  pauseNote.setAttribute('role', 'status');
  const sound = createSound(stage);
  const soundButton = button('tq-button', '', () => { sound.toggle(); tick(); });
  sound.ignore(soundButton);
  const pause = el('div', 'tq-pause', pauseNote, soundButton, pauseButton);

  function paintPause() {
    const isHost = me !== null && room.host === me;
    pauseButton.hidden = !isHost;
    pauseButton.textContent = state.paused ? 'Continue' : 'Pause';
    pauseButton.classList.toggle('main', state.paused);
    const host = room.players.find((p) => p.id === room.host)?.name ?? 'The host';
    pauseNote.textContent = !state.paused ? '' : isHost ? 'Paused' : `Paused. ${host} continues the quiz.`;
  }

  function onMessage(message) {
    if (message.k === 'state') {
      const newRound = message.round !== state?.round;
      const samePhase = !newRound && message.phase === state.phase;
      const before = state?.phase;
      state = message;
      ends = performance.now() + message.ms;
      if (newRound) own = { ...own, pick: null, hidden: [], team: null };
      paintPause();
      if (before === 'question' && state.phase === 'reveal') sound.reveal(me === null || own.pick === null ? null : own.pick === state.right);
      if (before === 'reveal' && state.phase === 'final') sound.fanfare();
      if (state.phase === 'board' || state.phase === 'final') {
        if (samePhase) return;
        drawBoard();
        stage.scrollTop = 0;
      } else {
        if (newRound || !shown) drawRound();
        paint();
      }
    } else if (message.k === 'answered') {
      state.answered = message.ids;
      paint();
    } else if (message.k === 'own') {
      const { pick, hidden, fifty, ask, team = own.team } = message;
      own = { pick, hidden, fifty, ask, team };
      paint();
    }
  }

  function onRoom(next) {
    room = next;
    if (!state) return;
    paintPause();
    if (shown) paint();
    else drawBoard();
  }

  // ---- question and reveal

  function drawRound() {
    const clock = createClock();
    const verdict = el('p', 'tq-verdict');
    verdict.setAttribute('role', 'status');
    const score = el('b');
    const ladder = el('ol', 'tq-ladder', ...state.ladder.map((points, i) => el('li', i < state.round ? 'done' : i === state.round ? 'now' : '', String(points))));
    ladder.setAttribute('aria-label', 'Most points per round');
    const answers = state.answers.map((text, n) => {
      const node = button('tq-answer', '', () => pick(n));
      node.innerHTML = CHECK; // a constant; the answer itself is added as text
      node.prepend(el('i', '', 'ABCD'[n]), el('span', '', text));
      node.append(el('small'));
      return node;
    });
    const fifty = button('tq-button', '50:50', () => send({ joker: 'fifty' }));
    const ask = button('tq-button', 'Ask the team', () => send({ joker: 'ask' }));
    const now = button('tq-button main', 'Show the answer now', () => send({ show: true }));
    const jokers = el('div', 'tq-jokers', ...(me === null ? [] : [fifty, ask, now]));
    const crowdText = el('p');
    const crowd = el('div');
    crowd.setAttribute('aria-hidden', 'true');

    const level = state.level[0].toUpperCase() + state.level.slice(1);
    const about = [state.cat, level, state.by && `a question from ${state.by}`].filter(Boolean).join(', ');
    stage.replaceChildren(el('div', 'tq-play',
      el('div', '',
        el('div', 'tq-line', el('div', 'tq-about', el('b', '', `Round ${state.round + 1} of ${state.ladder.length}`), `: ${about}`), el('div', '', 'Your points ', score), pause),
        ladder),
      el('div', state.q.length > 80 ? 'tq-ask long' : 'tq-ask',
        el('div', '', el('div', 'tq-title', el('h1', '', state.q)), verdict),
        clock.node),
      el('div', 'tq-answers', ...answers),
      el('div', 'tq-foot', jokers, el('div', 'tq-crowd', crowdText, crowd))));
    score.parentNode.hidden = me === null;
    stage.scrollTop = 0;
    shown = { clock, verdict, score, answers, fifty, ask, now, jokers, crowdText, crowd };
  }

  function paint() {
    if (!shown) return;
    const asking = state.phase === 'question';
    const { answers, fifty, ask, now } = shown;
    const counts = asking ? own.team : state.counts;
    answers.forEach((node, n) => {
      const mine = own.pick === n;
      const cut = asking && own.hidden.includes(n);
      node.disabled = !asking || cut || me === null || state.paused;
      node.setAttribute('aria-pressed', String(mine));
      node.classList.toggle('cut', cut);
      node.classList.toggle('right', !asking && n === state.right);
      node.lastChild.textContent = counts && !cut ? `${counts[n]} picked` : mine ? 'Your answer' : '';
    });

    const people = room.players;
    const others = state.answered.filter((id) => id !== me).length;
    fifty.disabled = own.fifty || state.paused;
    fifty.textContent = own.fifty ? '50:50 used' : '50:50';
    ask.disabled = own.ask || state.paused || others < Math.max(1, Math.min(3, people.length - 1));
    ask.textContent = own.ask ? 'Team asked' : 'Ask the team';
    shown.jokers.hidden = !asking;
    const active = people.filter((p) => p.online);
    now.hidden = me === null || state.paused || room.host !== me || !active.every((p) => state.answered.includes(p.id));

    const inside = asking ? state.answered : Object.keys(state.gains).map(Number);
    const count = people.filter((p) => inside.includes(p.id)).length;
    shown.crowdText.textContent = asking ? `${count} of ${people.length} have answered`
      : count === 0 ? 'Nobody had it right' : `${count} of ${people.length} had it right`;
    shown.crowd.replaceChildren(...people.map((p) => {
      const face = avatarNode(p.avatar, colorOf(p.color));
      face.classList.toggle('in', inside.includes(p.id));
      return face;
    }));
    shown.score.textContent = state.scores[me] ?? 0;
    shown.verdict.textContent = asking ? '' : verdictText();
    tick();
  }

  function verdictText() {
    const answer = `The answer is ${state.answers[state.right]}.`;
    if (me === null) return answer;
    if (own.pick === null) return `Time is up. ${answer}`;
    return own.pick === state.right ? `Right, ${state.gains[me]} points for you.` : `Not this time. ${answer}`;
  }

  function pick(n) {
    if (me === null || state?.phase !== 'question' || state.paused || own.hidden.includes(n) || own.pick === n) return;
    own.pick = n; // shown at once, the server confirms it
    paint();
    send({ pick: n });
  }

  function tick() {
    if (!state) return;
    const left = state.paused ? state.ms : Math.max(0, ends - performance.now());
    sound.play(state.paused ? null : `${state.round} ${state.phase}`, left / 1000, state.phase === 'question' ? state.total : 0);
    const label = sound.on ? 'Sound off' : 'Sound on';
    if (soundButton.textContent !== label) soundButton.textContent = label;
    if (!shown) return;
    if (state.phase !== 'question') return shown.clock.set('Time', 0, false);
    const seconds = Math.ceil(left / 1000);
    shown.clock.set(String(seconds), Math.ceil((left / 1000 / state.total) * SEGMENTS), seconds <= HOT_SECONDS);
  }
  const timer = setInterval(tick, 100);

  function onKey(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const n = Math.max('abcd'.indexOf(event.key.toLowerCase()), '1234'.indexOf(event.key));
    if (n >= 0 && event.key.length === 1) pick(n);
  }
  addEventListener('keydown', onKey);

  // ---- standings between rounds and at the end

  function drawBoard() {
    shown = null;
    const final = state.phase === 'final';
    const scoreOf = (p) => state.scores[p.id] ?? 0;
    const rows = room.players.map((p) => ({ name: p.name, me: p.id === me, score: scoreOf(p), gain: state.gains[p.id] ?? 0 }))
      .sort((a, b) => b.score - a.score)
      .map((r, _, all) => ({ ...r, rank: 1 + all.filter((o) => o.score > r.score).length }));
    const best = rows.filter((r) => r.rank === 1);
    const mine = rows.find((r) => r.me);
    const next = state.ladder[state.round + 1];
    const title = !final ? `Standings after round ${state.round + 1}`
      : best.length > 3 ? `${best.length} players share the win` : best.length > 1 ? `${new Intl.ListFormat('en-GB').format(best.map((r) => r.name))} share the win`
        : mine?.rank === 1 ? 'You win the quiz' : `${best[0].name} wins the quiz`;
    const sub = [mine && `You are in place ${mine.rank} of ${rows.length}.`, !final && `The next question is worth up to ${next} points.`].filter(Boolean).join(' ');

    const list = final ? rows.slice(3) : rows;
    const board = el('div', 'tq-board', el('div', 'tq-head', el('div', '', el('div', 'tq-title', el('h1', '', title)), el('p', '', sub)), pause));
    if (final) board.append(drawPodium(rows));
    const table = el('ol', 'tq-rows', ...list.map((r) => el('li', r.me ? 'me' : '',
      el('b', 'rank', String(r.rank)), el('span', '', r.name), el('small', '', r.gain ? `+${r.gain}` : ''), el('b', 'score', String(r.score)))));
    table.style.setProperty('--half', Math.max(1, Math.ceil(list.length / 2)));
    if (list.length) board.append(table);
    if (final) board.append(credit());
    stage.replaceChildren(board);
  }

  function drawPodium(rows) {
    return el('div', 'tq-podium', ...PODIUM.map(({ place, ...look }) => {
      const r = rows[place];
      if (!r) return el('div');
      const node = el('div', '', el('b', '', r.name), el('span', '', `${r.score} points`), el('div', 'lid'), el('div', 'block', String(r.rank)));
      for (const [key, value] of Object.entries(look)) node.style.setProperty(`--${key}`, value);
      return node;
    }));
  }

  return {
    onMessage,
    onRoom,
    destroy() {
      clearInterval(timer);
      removeEventListener('keydown', onKey);
      sound.stop();
    },
  };
}

function credit() {
  const source = el('a', '', 'Open Trivia Database');
  source.href = 'https://opentdb.com';
  const licence = el('a', '', 'CC BY-SA 4.0');
  licence.href = 'https://creativecommons.org/licenses/by-sa/4.0/';
  for (const link of [source, licence]) { link.target = '_blank'; link.rel = 'noopener'; }
  return el('p', 'tq-credit', 'Trivia questions come from the ', source, ', licensed under ', licence, '.');
}

function createClock() {
  const segments = Array.from({ length: SEGMENTS }, (_, i) => {
    const segment = el('i');
    segment.style.transform = `rotateY(${(i * 360) / SEGMENTS}deg) translateZ(var(--r))`;
    return segment;
  });
  const number = el('div', 'tq-number');
  // The number comes after the ring, so the far side of the ring never covers it.
  const node = el('div', 'tq-holo', el('div', 'tq-disc'), el('div', 'tq-lamp'), el('div', 'tq-beam'), el('div', 'tq-ring', ...segments), number);
  node.setAttribute('role', 'timer');
  return {
    node,
    set(text, lit, hot) {
      if (number.textContent !== text) number.textContent = text;
      number.classList.toggle('text', !/^\d/.test(text));
      node.classList.toggle('hot', hot);
      segments.forEach((segment, i) => segment.classList.toggle('on', i < lit));
    },
  };
}
