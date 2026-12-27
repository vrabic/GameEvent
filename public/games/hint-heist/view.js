import { avatarNode } from '../../party/avatars.js';
import { colorOf } from '../../palette.js';
import { isMuted, setMuted } from '../comet-run/sound.js';
import { CREW_ICONS, KIND_ICONS, icon } from './icons.js';
import { ALARM, CREWS, EMPTY, LOOT, MAX_CHAT, MAX_HINT, MAX_MEANT, WIN_BONUS, planOf, problemWith } from './rules.js';
import { createSound } from './sound.js';

// Loaded with this module, so the styles are there before the first vault.
const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('./style.css', import.meta.url);
document.head.append(styles);

const HOT_MS = 10_000;
const SUSPENSE_MS = 1100; // a box shakes before it opens
const FACES_ON_BOX = 4;
const KIND_NAMES = ['coins', 'gems', 'empty', 'alarm'];

export const view = {
  about: 'Two crews break into the same vault. In each crew one planner knows what is in the boxes and may say only one word per round. The others talk it over and pick the boxes. Beware of the alarm.',
  scoring: `One point for every box with your crew's loot that was opened, ${WIN_BONUS} more for winning a vault. Everybody in a crew gets the same.`,
  options: [
    { key: 'vaults', label: 'Vaults (about 10 minutes each)', values: [1, 2, 3, 4] },
    { key: 'seconds', label: 'Seconds to find a hint', values: [60, 90, 120] },
    { key: 'crews', label: 'Crews', values: ['mixed', 'by location'] },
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

const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
const boxesFor = (count) => `${count} ${count === 1 ? 'box' : 'boxes'}`;

// me is null on a big screen, which shows everything public but takes no input.
function createView({ root, me, room, send }) {
  let state = null; // the last public state
  let own = null; // what only the own crew sees; null on a big screen
  let plan = null; // what is in the boxes, for planners only
  let ends = 0; // when the phase is over, on this device's clock
  let opensAt = 0; // when the box that is being opened shows what is in it
  let suspense;
  const sound = createSound();
  const draft = new Set(); // the boxes a planner means with the next hint
  let refused = '';

  // ---- the parts of the page, built once so that nobody loses a half-written word

  const crewCards = CREWS.map(({ name }, i) => {
    const parts = { score: el('b', 'hi-score'), loot: el('div', 'hi-loot'), planner: el('small'), faces: el('div', 'hi-faces') };
    parts.pips = Array.from({ length: LOOT }, () => icon(KIND_ICONS[i]));
    parts.loot.append(...parts.pips);
    parts.loot.setAttribute('role', 'img');
    parts.you = el('span', 'hi-you', 'You');
    parts.node = el('section', `hi-crew crew${i}`, icon(CREW_ICONS[i]),
      el('div', 'hi-crew-text', el('div', 'hi-crew-name', el('strong', '', name), parts.you), parts.loot, parts.planner), parts.score, parts.faces);
    return parts;
  });

  const clock = el('b', 'hi-clock');
  clock.setAttribute('role', 'timer');
  const title = el('h1');
  const subtitle = el('p');
  const status = el('div', 'hi-status', title, subtitle);
  status.setAttribute('role', 'status');
  const pauseButton = button('', 'Pause', () => send({ pause: !state.paused }));
  const soundButton = button('hi-sound', '', () => { sound.unlock(); setMuted(!isMuted()); paint(); });
  const nextButton = button('', 'Go on', () => send({ next: true }));
  const doneButton = button('primary', '', () => send({ done: !own.done.includes(me) }));
  const passButton = button('', 'Let someone else plan', () => send({ plan: false }));
  const takeButton = button('primary', 'I want to plan', () => send({ plan: true }));

  const hintInput = el('input');
  hintInput.id = 'hi-hint';
  Object.assign(hintInput, { maxLength: MAX_HINT, autocomplete: 'off', placeholder: 'One word', spellcheck: false });
  hintInput.setAttribute('autocapitalize', 'off');
  const hintLabel = el('label', '', 'Your hint');
  hintLabel.htmlFor = hintInput.id;
  const hintSubmit = el('button', 'primary', 'Send');
  const hintNote = el('p', 'hi-note');
  hintNote.setAttribute('role', 'status');
  const hintForm = el('form', 'hi-form', hintLabel, el('div', 'hi-row', hintInput, hintSubmit), hintNote);
  hintInput.addEventListener('input', () => { refused = ''; paint(); });
  hintForm.addEventListener('submit', (event) => {
    event.preventDefault();
    refused = hintProblem() ?? '';
    if (!refused && canSend()) send({ hint: hintInput.value, meant: [...draft] });
    paint();
  });

  const hints = el('div', 'hi-hints');
  // On a phone the chat is further down, so its newest line also shows up here.
  const latest = button('hi-latest', '', () => chat.scrollIntoView({ block: 'center' }));
  latest.hidden = true;
  const desk = el('section', 'hi-desk', el('div', 'hi-top', clock, status, el('div', 'hi-buttons', takeButton, passButton, doneButton, nextButton), el('div', 'hi-tools', pauseButton, soundButton)), hints, hintForm, latest);

  const board = el('div', 'hi-board');
  const boxes = Array.from({ length: 24 }, (_, i) => createBox(i));
  board.append(...boxes.map((box) => box.node));
  const briefing = el('div', 'hi-briefing');

  const log = el('ol', 'hi-log');
  const logBlock = el('section', '', el('h2', '', 'Hints so far'), log);
  const lines = el('div', 'hi-lines');
  const sayInput = el('input');
  sayInput.id = 'hi-say';
  Object.assign(sayInput, { maxLength: MAX_CHAT, autocomplete: 'off', placeholder: 'Only your crew reads this' });
  const sayLabel = el('label', '', 'Crew chat');
  sayLabel.htmlFor = sayInput.id;
  const sayForm = el('form', 'hi-row', sayInput, el('button', '', 'Send'));
  sayForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!sayInput.value.trim()) return;
    send({ say: sayInput.value });
    sayInput.value = '';
  });
  const mute = el('p', 'hi-quiet', 'You know the plan, so you can read along but not write.');
  const chat = el('section', 'hi-chat', sayLabel, lines, sayForm, mute);
  const side = el('aside', 'hi-side', ...(me === null ? [logBlock] : [chat, logBlock]));
  const page = el('div', me === null ? 'hi hi-screen' : 'hi',
    el('div', 'hi-main', el('div', 'hi-crews', ...crewCards.map((c) => c.node)), desk, briefing, board), side);

  function createBox(i) {
    const word = el('b', 'hi-word');
    const kind = el('span', 'hi-kind');
    const order = el('span', 'hi-order');
    const warn = el('span', 'hi-warn');
    const faces = el('span', 'hi-faces');
    const inside = el('span', 'hi-inside');
    const door = el('span', 'hi-door', kind, word, faces, order, warn);
    const node = me === null ? el('div', 'hi-box', inside, door) : button('hi-box', '', () => onBox(i));
    if (me !== null) node.append(inside, door);
    return { node, word, kind, order, warn, faces, inside, shown: null, marked: null };
  }

  // ---- who is who

  const person = (id) => room.players.find((p) => p.id === id);
  const nameOf = (id) => (id === me ? 'You' : person(id)?.name ?? 'Someone who left');
  const faceOf = (id) => {
    const p = person(id);
    if (!p) return '';
    const face = avatarNode(p.avatar, colorOf(p.color));
    face.title = p.name;
    return face;
  };
  const isPlanner = () => own !== null && state.crews[own.crew].planner === me;
  const knows = () => own !== null && own.knows.includes(me);
  const canSend = () => state.phase === 'hint' && !state.paused && isPlanner() && !state.crews[own.crew].ready;
  const mine = () => own.picks[me] ?? [];
  const inSuspense = () => state.phase === 'open' && state.opening && performance.now() < opensAt;

  function hintProblem() {
    if (!draft.size) return 'First tap the boxes you mean.';
    return problemWith(hintInput.value, state.boxes.filter((box) => !box.open).map((box) => box.word));
  }

  // ---- what people do

  function onBox(i) {
    sound.unlock();
    if (!state || state.paused || state.boxes[i].open || state.phase === 'over' || state.phase === 'intro') return;
    if (knows()) {
      if (!isPlanner() || !plan || plan.kinds[i] !== own.crew) return;
      if (state.phase === 'hint' && state.crews[own.crew].ready) return;
      if (draft.has(i)) draft.delete(i);
      else if (draft.size < MAX_MEANT) draft.add(i);
      refused = '';
    } else if (state.phase === 'hint') {
      if (own.warnings[me] === i) delete own.warnings[me];
      else own.warnings[me] = i; // shown at once, the server confirms it
      send({ warn: i });
    } else if (state.phase === 'guess') {
      own.picks[me] = mine().includes(i) ? mine().filter((b) => b !== i) : [...mine(), i].slice(-own.limit);
      send({ pick: i });
    }
    sound.tap();
    paint();
  }

  // ---- messages

  function onMessage(message) {
    if (message.k === 'state') {
      if (message.vault !== state?.vault) {
        plan = null;
        clearDraft();
        page.scrollTop = 0;
      }
      const isNewBox = message.opening && message.opening.box !== state?.opening?.box;
      if (state && message.phase !== state.phase) playChange(state.phase, message);
      state = message;
      ends = performance.now() + message.ms;
      if (isNewBox) {
        opensAt = performance.now() + SUSPENSE_MS;
        clearTimeout(suspense);
        suspense = setTimeout(() => { sound.opened(findOf(message.opening)); paint(); }, SUSPENSE_MS + 10);
        sound.suspense(SUSPENSE_MS / 1000);
      }
      for (const i of draft) if (state.boxes[i].open) draft.delete(i);
    } else if (message.k === 'crew') own = message;
    else if (message.k === 'plan') {
      plan = message;
      if (message.hint && state.phase === 'hint') clearDraft();
    } else if (message.k === 'chat') addLines(message);
    else if (message.k === 'note') refused = message.note;
    paint();
  }

  const findOf = ({ crew, kind }) => (kind === crew ? 'loot' : kind === ALARM ? 'alarm' : kind === EMPTY ? 'empty' : 'theirs');

  function playChange(before, { phase, result }) {
    if (phase === 'guess') sound.hint();
    if (before === 'guess') sound.timeUp();
    if (phase === 'over' && result.winners.length) sound.win();
  }

  function clearDraft() {
    draft.clear();
    hintInput.value = '';
    refused = '';
  }

  function addLines({ all, lines: next }) {
    if (all) lines.replaceChildren();
    // The newest line comes first, because the list is laid out from the bottom.
    for (const { from, text } of next) lines.prepend(el('p', from === me ? 'me' : '', faceOf(from), el('span', '', el('b', '', nameOf(from)), ` ${text}`)));
    while (lines.childElementCount > 40) lines.lastChild.remove();
    latest.hidden = !lines.childElementCount;
    if (lines.firstChild) latest.replaceChildren(...lines.firstChild.cloneNode(true).childNodes);
  }

  // ---- drawing

  function paint() {
    if (!state || (me !== null && !own)) return;
    const intro = state.phase === 'intro';
    board.hidden = intro;
    briefing.hidden = !intro;
    paintCrews();
    paintDesk();
    if (intro) paintBriefing();
    else paintBoxes();
    paintLog();
    if (me !== null) sayForm.hidden = !(mute.hidden = !knows() || state.phase === 'over');
    if (!page.isConnected) root.replaceChildren(page);
    tick();
  }

  function paintCrews() {
    crewCards.forEach((card, i) => {
      const crew = state.crews[i];
      const hidden = inSuspense() && state.opening.kind === i ? 1 : 0;
      const left = crew.left + hidden;
      setText(card.score, String(crew.score - hidden));
      card.score.setAttribute('aria-label', `${crew.score - hidden} points`);
      card.pips.forEach((pip, n) => pip.classList.toggle('in', n < LOOT - left));
      card.loot.setAttribute('aria-label', `${LOOT - left} of ${LOOT} ${CREWS[i].loot} found`);
      setText(card.planner, crew.planner === null ? 'No planner' : crew.planner === me ? 'You plan' : `${nameOf(crew.planner)} plans`);
      card.you.hidden = own?.crew !== i;
      card.node.classList.toggle('turn', state.phase === 'open' && state.opening?.crew === i);
      const done = own?.crew === i && state.phase === 'guess' ? own.done : [];
      replaceIfChanged(card.faces, JSON.stringify([crew.ids, crew.planner, done, crew.ids.map((id) => person(id)?.avatar)]), () => crew.ids.map((id) => {
        const face = faceOf(id);
        if (face) {
          face.classList.toggle('planner', id === crew.planner);
          face.classList.toggle('done', done.includes(id));
        }
        return face;
      }));
    });
  }

  function replaceIfChanged(node, key, build) {
    if (node.dataset.key === key) return;
    node.dataset.key = key;
    node.replaceChildren(...build());
  }

  function paintDesk() {
    const isHost = me !== null && room.host === me;
    const { phase, paused } = state;
    const crew = own && state.crews[own.crew];
    const [head, text] = paused ? ['Paused', isHost ? 'Everybody waits for you.' : `${nameOf(room.host)} continues the game.`] : describe();
    setText(title, head);
    setText(subtitle, text);
    replaceIfChanged(soundButton, String(isMuted()), () => [icon(isMuted() ? 'muted' : 'sound')]);
    soundButton.setAttribute('aria-label', isMuted() ? 'Sound on' : 'Sound off');
    pauseButton.hidden = !isHost;
    setText(pauseButton, paused ? 'Continue' : 'Pause');
    nextButton.hidden = !isHost || paused || (phase !== 'intro' && phase !== 'over');
    setText(nextButton, phase === 'intro' ? 'Start now' : 'Go on');
    passButton.hidden = !own || paused || phase !== 'intro' || !isPlanner() || crew.ids.length < 2;
    takeButton.hidden = !own || paused || phase !== 'intro' || isPlanner() || !person(crew.planner)?.bot;
    doneButton.hidden = !own || paused || phase !== 'guess' || knows();
    if (!doneButton.hidden) {
      const done = own.done.includes(me);
      setText(doneButton, done ? 'Ready' : 'I am ready');
      doneButton.classList.toggle('primary', !done);
      doneButton.setAttribute('aria-pressed', String(done));
    }

    const shown = state.crews.map((c, i) => ({ i, hint: c.hint ?? (own?.crew === i && phase === 'hint' ? hintOfOwn() : null) })).filter((c) => c.hint && phase !== 'over');
    if (own) shown.sort((a, b) => (b.i === own.crew) - (a.i === own.crew));
    hints.hidden = !shown.length;
    replaceIfChanged(hints, JSON.stringify(shown), () => shown.map(({ i, hint }) => el('div', `hi-hint crew${i}`,
      icon(CREW_ICONS[i]), el('strong', '', hint.word), el('span', '', el('i', '', 'for '), String(hint.count), el('i', '', hint.count === 1 ? ' box' : ' boxes')))));

    const plans = isPlanner() && plan && phase !== 'intro' && phase !== 'over' && !(phase === 'hint' && crew.ready);
    hintForm.hidden = !plans;
    if (!plans) return;
    setText(hintLabel, phase === 'hint' ? 'Your hint' : 'Prepare your next hint');
    hintSubmit.disabled = !canSend();
    const problem = hintInput.value.trim() && draft.size ? hintProblem() : null;
    const meant = [...draft].map((i) => state.boxes[i].word).join(', ');
    setText(hintNote, refused || problem || (draft.size ? `For ${boxesFor(draft.size)}: ${meant}` : `Tap the boxes you mean, up to ${MAX_MEANT}. Then write one word that fits them all.`));
    hintNote.classList.toggle('warn', Boolean(refused || problem));
  }

  // The planner sees the own hint while the other crew is still thinking.
  const hintOfOwn = () => (knows() && plan?.hint && state.crews[own.crew].ready ? { word: plan.hint.word, count: plan.hint.meant.length } : null);

  function describe() {
    const { phase, crews } = state;
    const crew = own && crews[own.crew];
    const round = `Round ${state.round} of ${state.rounds}`;
    const vault = state.vaults > 1 ? `Vault ${state.vault + 1} of ${state.vaults}` : 'The vault';
    if (phase === 'intro') {
      if (!own) return [vault, 'The crews are getting ready.'];
      return isPlanner() ? [`${vault}: you are the planner`, `You will see where the ${CREWS[own.crew].loot} are.`]
        : [`${vault}: you open boxes`, `${nameOf(crew.planner)} is your planner and gives you hints.`];
    }
    if (phase === 'hint') {
      const waiting = CREWS.filter((_, i) => !crews[i].ready && crews[i].planner !== null).map((c) => c.name);
      if (!own) return [round, waiting.length === 2 ? 'Both planners are looking for a hint.' : `Waiting for a hint for the ${waiting[0] ?? 'crews'}.`];
      if (knows()) return isPlanner() && !crew.ready ? [round, `Find one word for several boxes with ${CREWS[own.crew].loot}. Avoid the alarm.`]
        : [round, waiting.length ? `Waiting for the hint for the ${waiting[0]}.` : 'Here we go.'];
      return [round, 'While the planners think: tap the box where you expect the alarm. Your crew sees it.'];
    }
    if (phase === 'guess') {
      if (!own) return [round, 'Both crews are picking their boxes.'];
      if (knows()) return [round, 'Your crew is picking. The numbers show what it will open.'];
      return crew.hint ? [`Pick up to ${boxesFor(own.limit)}`, 'Boxes with a number will be opened, in this order. Most votes go first.']
        : ['No hint this time', 'You may still open one box.'];
    }
    if (phase === 'open') {
      if (!state.opening) return ['Time is up', 'The crews open their boxes in turn.'];
      const { crew: i, box, kind } = state.opening;
      const { word } = state.boxes[box];
      const { name } = CREWS[i];
      if (inSuspense()) return [`The ${name} open ${word}`, 'What is in it?'];
      if (kind === i) return [`${word}: ${CREWS[i].loot} for the ${name}`, crews[i].left ? 'Well done.' : 'That was the last one they needed.'];
      if (kind === EMPTY) return [`${word}: empty`, `The ${name} have to stop for this round.`];
      if (kind === ALARM) return [`${word}: the alarm`, `The ${name} have lost this vault.`];
      return [`${word}: ${CREWS[kind].loot} for the ${CREWS[kind].name}`, `The ${name} opened it for them and have to stop for this round.`];
    }
    const { why, winners, by, warned } = state.result;
    const head = winners.length === 2 ? 'Both crews win this vault' : winners.length ? `The ${CREWS[winners[0]].name} win this vault` : 'Nobody wins this vault';
    const reason = why === 'alarm' ? `The ${CREWS[by].name} set off the alarm.` : why === 'loot' ? 'All their loot is out.'
      : winners.length ? 'The time ran out, and they have found more.' : 'The time ran out, and both have found the same.';
    const smelled = warned.map(nameOf);
    const praise = smelled.length ? ` Expected the alarm there: ${smelled.length > 4 ? `${smelled.slice(0, 3).join(', ')} and ${smelled.length - 3} more` : smelled.join(', ')}.` : '';
    return [head, reason + praise];
  }

  function paintBriefing() {
    const crew = own && state.crews[own.crew];
    replaceIfChanged(briefing, JSON.stringify([state.crews.map((c) => [c.ids, c.planner]), room.players.map((p) => [p.name, p.avatar])]), () => {
      const loot = own ? CREWS[own.crew].loot : 'loot';
      const rules = !own || !isPlanner() ? [
        [own ? KIND_ICONS[own.crew] : 'coin', own ? `Your crew needs the ${loot}, ${LOOT} boxes of the 24.` : `Each crew needs ${LOOT} of the 24 boxes: coins for the Foxes, gems for the Owls.`],
        [own ? CREW_ICONS[own.crew] : 'fox', 'The planner says one word per round and how many boxes it fits.'],
        ['empty', 'Pick boxes together. A wrong box ends your round.'],
        ['alarm', 'One box hides the alarm. Whoever opens it loses the vault.'],
      ] : [
        [KIND_ICONS[own.crew], `Your crew needs the ${loot}. Only you will see where they are.`],
        [CREW_ICONS[own.crew], 'Each round you tap the boxes you mean and send one word that fits them.'],
        ['empty', 'Say nothing else, not even in the call. A wrong box ends the round for your crew.'],
        ['alarm', 'One box hides the alarm. Whoever opens it loses the vault.'],
      ];
      return [
        el('ul', 'hi-rules', ...rules.map(([name, text]) => el('li', '', icon(name), el('span', '', text)))),
        ...CREWS.map(({ name }, i) => el('section', `hi-roster crew${i}`, el('h2', '', icon(CREW_ICONS[i]), name),
          el('ul', '', ...[...state.crews[i].ids].sort((a, b) => (b === state.crews[i].planner) - (a === state.crews[i].planner))
            .map((id) => el('li', id === me ? 'me' : '', faceOf(id), el('span', '', nameOf(id)), id === state.crews[i].planner ? el('small', '', 'Planner') : ''))))),
      ];
    });
    briefing.classList.toggle('plans', Boolean(crew) && isPlanner());
  }

  function paintBoxes() {
    const guessing = own && state.phase === 'guess';
    const order = guessing ? planOf(Object.values(own.picks), own.limit) : [];
    const meant = plan && isPlanner() ? draft : new Set();
    const said = new Set(plan?.hint?.meant ?? []);
    boxes.forEach((box, i) => {
      const { word, open, kind: known } = state.boxes[i];
      const shaking = inSuspense() && state.opening.box === i;
      const isOpen = open && !shaking;
      const kind = isOpen || state.phase === 'over' ? known : plan?.kinds[i];
      const pickers = guessing ? Object.keys(own.picks).map(Number).filter((id) => own.picks[id].includes(i)) : [];
      const warnings = own && !open ? Object.values(own.warnings).filter((b) => b === i).length : 0;
      const isMine = guessing ? mine().includes(i) : meant.has(i);
      setText(box.word, word);
      box.word.style.setProperty('--length', Math.max(6, word.length));
      if (box.shown !== kind) {
        box.shown = kind;
        box.kind.replaceChildren(...(kind === undefined ? [] : [icon(KIND_ICONS[kind])]));
        box.inside.replaceChildren(...(kind === undefined ? [] : [icon(KIND_ICONS[kind])]), el('small', '', word));
      }
      box.node.className = ['hi-box', kind !== undefined && `kind${kind}`, isOpen && 'open', shaking && 'shaking', isMine && 'mine', state.phase === 'over' && !isOpen && 'left',
        guessing && knows() && said.has(i) && !open && 'said', state.opening?.box === i && !shaking && 'now', order.includes(i) && 'next'].filter(Boolean).join(' ');
      setText(box.order, order.includes(i) ? String(order.indexOf(i) + 1) : meant.has(i) ? '✓' : '');
      setText(box.warn, warnings ? (warnings > 1 ? `! ${warnings}` : '!') : '');
      replaceIfChanged(box.faces, JSON.stringify(pickers), () => [...pickers.slice(0, FACES_ON_BOX).map(faceOf), pickers.length > FACES_ON_BOX ? `+${pickers.length - FACES_ON_BOX}` : '']);
      if (me === null) return;
      box.node.setAttribute('aria-pressed', String(isMine));
      box.node.setAttribute('aria-label', [word, kind !== undefined && KIND_NAMES[kind], isOpen && 'open', pickers.length && `${pickers.length} votes`, warnings && 'alarm expected here'].filter(Boolean).join(', '));
      box.node.disabled = isOpen;
    });
    board.classList.toggle('plain', !guessing && !plan);
  }

  function paintLog() {
    logBlock.hidden = !state.log.length;
    replaceIfChanged(log, JSON.stringify([state.log, own?.crew]), () => [...state.log].reverse().map(({ crew, word, count, meant }) => el('li', `crew${crew}`,
      icon(CREW_ICONS[crew]), el('span', '', el('b', '', word), ` ${count}`, meant ? el('small', '', meant.map((i) => state.boxes[i].word).join(', ')) : ''))));
  }

  function tick() {
    if (!state) return;
    const left = state.paused ? state.ms : Math.max(0, ends - performance.now());
    const timed = state.phase !== 'open';
    if (timed) setText(clock, String(Math.ceil(left / 1000)));
    else replaceIfChanged(clock, String(state.opening?.crew), () => (state.opening ? [icon(CREW_ICONS[state.opening.crew])] : []));
    if (timed) delete clock.dataset.key;
    clock.style.setProperty('--left', timed ? (left / state.total).toFixed(3) : '1');
    // Once both hints are in, the rest of the time is only a short breath.
    const working = state.phase === 'guess' || (state.phase === 'hint' && !state.crews.every((crew) => crew.ready));
    page.classList.toggle('hot', working && !state.paused && left <= HOT_MS);
    if (state.paused || !(working || state.phase === 'intro')) sound.rest();
    else sound.run(`${state.vault} ${state.round} ${state.phase}`, left, state.total, working);
  }
  const timer = setInterval(tick, 200);

  return {
    onMessage,
    onRoom(next) {
      room = next;
      paint();
    },
    destroy() {
      clearInterval(timer);
      clearTimeout(suspense);
      sound.close();
    },
  };
}
