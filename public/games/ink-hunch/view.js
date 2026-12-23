import { colorOf } from '../../palette.js';
import { COLORS, HEIGHT, PENS, Raster, WIDTH } from './raster.js';
import { style } from './style.js';

const FLUSH_MS = 50; // strokes travel in batches, well below the message limit
const MAX_BATCH = 200; // numbers per message, to stay under 2 KB
const BLOCKS = 30; // the clock is a row of blocks
const FILL = PENS.length; // the tool after the pens
const RGB = COLORS.map(([, hex]) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
const MAX_LINES = 120;

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export const view = {
  about: 'One of you draws a secret word, everyone else types guesses. Everybody gets a turn with the pen.',
  scoring: 'A right guess earns 40 to 100 points, the faster the better. The artist earns up to 100, depending on how many people guess it.',
  options: [
    { key: 'turns', label: 'Drawings per person', values: [1, 2, 3] },
    { key: 'seconds', label: 'Seconds to draw', values: [45, 60, 90] },
  ],
  createView,
};

function createView({ root, me, room: firstRoom, send }) {
  let room = firstRoom;
  let state = null;
  let secret = {}; // the choices or the word, if this player may know them
  let endsAt = 0;
  let phaseSeconds = 60;
  let litBlocks = -1;
  let color = 0;
  let tool = 1; // a pen, or FILL

  const game = el('div', me === null ? 'ink-hunch ih-big' : 'ink-hunch');
  const top = el('div', 'ih-top');
  const status = el('p', 'ih-status');
  const word = el('div', 'ih-word');
  const round = el('p', 'ih-round');
  top.append(status, word, round);

  const people = el('ul', 'ih-roster');
  people.setAttribute('aria-label', 'Players');
  const crew = el('section', 'ih-crew ih-window');
  crew.append(el('h2', '', 'Players'), people);

  const stage = el('div', 'ih-stage');
  const board = el('div', 'ih-board ih-window');
  const clock = el('div', 'ih-clock');
  const blocks = el('div', 'ih-blocks');
  const seconds = el('b');
  blocks.append(...Array.from({ length: BLOCKS }, () => el('i')));
  clock.append(blocks, seconds);
  const paper = el('div', 'ih-sheet');
  const canvas = el('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'The drawing');
  const card = el('div', 'ih-card');
  const answer = el('div', 'ih-answer');
  paper.append(canvas, card, answer);
  board.append(clock, paper);
  const tools = el('div', 'ih-tools');
  stage.append(board, tools);

  const talk = el('section', 'ih-talk ih-window');
  const lines = el('ul', 'ih-lines');
  lines.setAttribute('aria-label', 'Guesses');
  lines.setAttribute('aria-live', 'polite');
  const form = el('form');
  const input = el('input');
  Object.assign(input, { type: 'text', id: 'ink-hunch-guess', maxLength: 40, autocomplete: 'off', enterKeyHint: 'send' });
  input.setAttribute('autocapitalize', 'off');
  input.setAttribute('aria-label', 'Your guess');
  form.append(input, el('button', '', 'Guess'));
  talk.append(el('h2', '', 'Guesses'), lines, form);

  game.append(top, crew, stage, talk);
  root.append(el('style', '', style), game);

  const sheet = new Raster();
  const context = canvas.getContext('2d');
  const image = context.createImageData(WIDTH, HEIGHT);
  let dirty = true;
  const change = (message) => { sheet.apply(message); dirty = true; };

  function paint() {
    dirty = false;
    sheet.pixels.forEach((c, i) => {
      const [r, g, b] = RGB[c];
      image.data[i * 4] = r;
      image.data[i * 4 + 1] = g;
      image.data[i * 4 + 2] = b;
      image.data[i * 4 + 3] = 255;
    });
    context.putImageData(image, 0, 0);
  }

  const player = (id) => room.players.find((p) => p.id === id);
  const nameOf = (id) => player(id)?.name ?? 'Someone who left';
  // On a big screen, me is null: nobody plays there.
  const isDrawer = () => me !== null && state?.drawer === me;
  const canDraw = () => state?.phase === 'draw' && isDrawer();

  // ---- tools

  const colorButtons = COLORS.map(([name, value], i) => {
    const button = toolButton('ih-color', name, () => { color = i; showTools(); });
    const blob = el('span', 'ih-blob');
    blob.style.background = value;
    button.append(blob);
    return button;
  });
  const penButtons = PENS.map(([name], i) => {
    const button = toolButton('ih-pen', `${name} pen`, () => { tool = i; showTools(); });
    const blob = el('span', 'ih-blob');
    blob.style.width = blob.style.height = `${[4, 10, 18, 28][i]}px`;
    button.append(blob);
    return button;
  });
  const fill = toolButton('ih-text', 'Fill an area', () => { tool = FILL; showTools(); });
  fill.textContent = 'Fill';
  const undo = toolButton('ih-text', 'Undo', () => operate('undo'));
  undo.textContent = 'Undo';
  const wipe = toolButton('ih-text', 'Clear sheet', () => operate('wipe'));
  wipe.textContent = 'Clear';
  const colors = el('div', 'ih-colors');
  colors.append(...colorButtons);
  const pens = el('div', 'ih-pens');
  pens.append(...penButtons, fill, undo, wipe);
  tools.append(colors, pens);

  function toolButton(className, label, onClick) {
    const button = el('button', className);
    button.type = 'button';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', onClick);
    return button;
  }

  function showTools() {
    colorButtons.forEach((b, i) => b.setAttribute('aria-pressed', i === color));
    penButtons.forEach((b, i) => b.setAttribute('aria-pressed', i === tool));
    fill.setAttribute('aria-pressed', tool === FILL);
  }
  showTools();

  // ---- drawing: shown at once here, sent to the others in batches

  let pointer = null;
  let last = null;
  let pen = null; // color and pen of the current stroke
  let started = false; // whether the server knows the current stroke
  let batch = [];

  function flush() {
    while (batch.length) {
      const p = batch.splice(0, MAX_BATCH);
      send(started ? { op: 'more', p } : { op: 'start', ...pen, p });
      started = true;
    }
  }
  const flushTimer = setInterval(flush, FLUSH_MS);

  function pointAt(event) {
    const box = canvas.getBoundingClientRect();
    const at = (value, max) => Math.max(0, Math.min(max - 1, Math.floor(value * max)));
    return [at((event.clientX - box.left) / box.width, WIDTH), at((event.clientY - box.top) / box.height, HEIGHT)];
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (!canDraw() || pointer !== null || event.button !== 0) return;
    event.preventDefault();
    const at = pointAt(event);
    if (tool === FILL) {
      if (sheet.pixels[at[1] * WIDTH + at[0]] === color) return;
      const message = { op: 'fill', c: color, fill: at };
      change(message);
      send(message);
      return;
    }
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    last = at;
    pen = { c: color, w: tool };
    started = false;
    batch = [...last];
    change({ op: 'start', ...pen, p: last });
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointer) return;
    const fresh = [];
    const events = event.getCoalescedEvents?.() ?? [];
    for (const e of events.length ? events : [event]) {
      const point = pointAt(e);
      if (point[0] === last[0] && point[1] === last[1]) continue;
      last = point;
      fresh.push(...point);
    }
    if (!fresh.length) return;
    batch.push(...fresh);
    change({ op: 'more', p: fresh });
  });
  const lift = (event) => { if (event.pointerId === pointer) endStroke(); };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);

  function endStroke() {
    flush();
    pointer = null;
  }

  function operate(op) {
    if (!canDraw() || !sheet.strokes.length) return;
    if (op === 'wipe' && sheet.strokes.at(-1).wipe) return;
    endStroke();
    change({ op });
    send({ op });
  }

  function onKey(event) {
    if (!canDraw() || event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    operate('undo');
  }
  window.addEventListener('keydown', onKey);

  // ---- guessing

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const guess = input.value.trim();
    if (guess) send({ guess });
    input.value = '';
    input.focus();
  });

  function addLine(className, ...parts) {
    const atEnd = lines.scrollHeight - lines.scrollTop - lines.clientHeight < 40;
    const line = el('li', className);
    line.append(...parts);
    lines.append(line);
    while (lines.children.length > MAX_LINES) lines.firstChild.remove();
    if (atEnd) lines.scrollTop = lines.scrollHeight;
  }

  // ---- showing the state

  function onState(next) {
    const newPhase = next.phase !== state?.phase || next.drawer !== state?.drawer;
    state = next;
    if (state.phase !== 'draw') secret = {};
    endsAt = performance.now() + state.ms;
    if (state.ink) {
      pointer = null;
      batch = [];
      sheet.replace(state.ink);
      dirty = true;
    }
    show();
    if (newPhase) onPhase();
  }

  function onPhase() {
    phaseSeconds = { draw: state.seconds, choose: 15, reveal: 6 }[state.phase] ?? 60;
    if (state.phase !== 'draw') { pointer = null; batch = []; }
    if (state.phase === 'choose') {
      addLine('ih-turn', isDrawer() ? 'Your turn to draw' : `${nameOf(state.drawer)} draws next`);
    }
    if (state.phase === 'reveal') addLine('ih-turn', `The word was “${state.word}”`);
    // No jumping keyboards on phones: focus only where a mouse is used.
    if (state.phase === 'draw' && !form.hidden && matchMedia('(pointer: fine)').matches) input.focus();
  }

  function show() {
    const drawing = isDrawer();
    const knows = drawing || state.solved.includes(me);
    const { phase } = state;
    stage.classList.toggle('ih-drawer', drawing && phase === 'draw');
    tools.hidden = !(drawing && phase === 'draw');
    status.textContent = {
      alone: 'Waiting for company',
      choose: drawing ? 'Pick what you will draw' : `${nameOf(state.drawer)} is picking a word`,
      draw: drawing ? 'Draw this, no letters or numbers' : knows ? 'You got it' : `What is ${nameOf(state.drawer)} drawing?`,
      reveal: 'Time to look at it together',
    }[phase];
    round.textContent = state.turns > 1 ? `Round ${state.turn} of ${state.turns}` : '';

    const letters = secret.word ?? state.word ?? '';
    word.replaceChildren(...letters.split(' ').filter(Boolean).map((part) => {
      const group = el('span');
      group.append(...[...part].map((letter) => letter === '_' ? el('i') : el('i', 'ih-shown', letter)));
      return group;
    }));
    word.setAttribute('role', 'img');
    word.setAttribute('aria-label', letters.replaceAll('_', 'blank '));

    card.hidden = phase === 'draw' || phase === 'reveal';
    if (!card.hidden) showCard(drawing);
    answer.hidden = phase !== 'reveal';
    if (!answer.hidden) {
      const count = state.solved.length;
      const mine = state.gained[me] ?? 0;
      answer.textContent = `${count === 0 ? 'Nobody' : count === 1 ? 'One person' : `${count} people`} guessed it. `
        + (me === null ? '' : mine ? `You earn ${mine} points.` : 'No points for you this time.');
    }
    input.disabled = phase !== 'draw' || drawing;
    form.hidden = me === null || (drawing && phase !== 'reveal');
    input.placeholder = phase !== 'draw' ? 'Wait a moment' : knows ? 'Chat with those who know' : 'Type your guess';
    form.lastChild.textContent = knows ? 'Send' : 'Guess';
    showPeople();
  }

  function showCard(drawing) {
    const key = `${state.phase} ${state.drawer} ${secret.choices}`;
    if (card.dataset.key === key) return;
    card.dataset.key = key;
    const text = el('p', '', state.phase === 'alone'
      ? 'This game needs at least two people. It goes on as soon as somebody joins.'
      : drawing ? 'Which one will you draw?' : 'The sheet is still empty. Sharpen your eyes.');
    card.replaceChildren(text);
    if (!secret.choices) return;
    const choices = el('div', 'ih-picks');
    for (const choice of secret.choices) {
      const button = el('button', '', choice);
      button.type = 'button';
      button.addEventListener('click', () => send({ choose: choice }));
      choices.append(button);
    }
    card.append(choices);
  }

  function showPeople() {
    const score = (p) => state.scores[p.id] ?? 0;
    const ranked = [...room.players].sort((a, b) => score(b) - score(a));
    people.replaceChildren(...ranked.map((p) => {
      const solved = state.solved.includes(p.id);
      const drawing = state.drawer === p.id;
      const row = el('li', drawing ? 'ih-drawing' : solved ? 'ih-solved' : '');
      if (!p.online) row.classList.add('ih-away');
      const dot = el('span', 'ih-dot');
      dot.style.background = colorOf(p.color);
      row.append(dot, el('span', 'ih-name', p.id === me ? `${p.name} (you)` : p.name), el('b', '', score(p)));
      const gained = state.gained?.[p.id];
      const tag = !p.online ? 'offline' : gained ? `+${gained}` : drawing ? 'drawing' : solved ? 'got it' : '';
      if (tag) row.append(el('span', 'ih-tag', tag));
      return row;
    }));
  }

  let frame = requestAnimationFrame(function tick() {
    frame = requestAnimationFrame(tick);
    if (dirty) paint();
    if (!state) return;
    const left = Math.max(0, endsAt - performance.now()) / 1000;
    const lit = Math.ceil((left / phaseSeconds) * BLOCKS);
    if (lit !== litBlocks) {
      litBlocks = lit;
      [...blocks.children].forEach((block, i) => block.classList.toggle('ih-on', i < lit));
    }
    const text = String(Math.ceil(left));
    if (seconds.textContent !== text) seconds.textContent = text;
    clock.classList.toggle('ih-late', state.phase === 'draw' && left <= 10);
  });

  return {
    onMessage(message) {
      switch (message.k) {
        case 'state': return onState(message);
        case 'secret':
          secret = message;
          if (state) show();
          return;
        case 'ink':
          // The drawer has already drawn it.
          if (!isDrawer()) change(message);
          return;
        case 'say': {
          const who = message.by === me ? 'You' : nameOf(message.by);
          if (message.solved) addLine('ih-solved', `${who} got it`);
          else addLine(message.inside ? 'ih-inside' : '', el('b', '', `${who}: `), message.text);
          return;
        }
        case 'note':
          addLine('ih-note', {
            close: `“${message.text}” is very close`,
            slow: 'One guess at a time, please.',
            full: 'The sheet is full. Undo or clear something to go on.',
          }[message.note]);
      }
    },
    onRoom(next) {
      room = next;
      if (state) show();
    },
    destroy() {
      cancelAnimationFrame(frame);
      clearInterval(flushTimer);
      window.removeEventListener('keydown', onKey);
    },
  };
}
