import test from 'node:test';
import assert from 'node:assert/strict';
import { InkHunch } from '../src/games/ink-hunch/game.js';
import { judge, mask } from '../src/games/ink-hunch/guess.js';
import * as rules from '../src/games/ink-hunch/picture.js';
import * as screen from '../public/games/ink-hunch/raster.js';
import { drawings } from '../src/games/ink-hunch/drawings.js';
import { planDrawing } from '../src/games/ink-hunch/bots.js';
import { words } from '../src/games/ink-hunch/words.js';

const { Picture, WIDTH } = rules;
const { Raster } = screen;

// A match with a record of every message each player received.
function match(count, options = {}, bots = []) {
  const m = { here: Array.from({ length: count }, (_, i) => i + 1), inbox: new Map(), screens: ['screen-1'], standings: null };
  const deliver = (id, message) => {
    if (!m.inbox.has(id)) m.inbox.set(id, []);
    if (m.here.includes(id) || m.screens.includes(id)) m.inbox.get(id).push(structuredClone(message));
  };
  m.game = new InkHunch({
    players: () => m.here.map((id) => ({ id, name: `P${id}`, color: id, bot: bots.includes(id) })),
    options: { ...InkHunch.defaults, ...options },
    broadcast: (message) => [...m.here, ...m.screens].forEach((id) => deliver(id, message)),
    sendTo: deliver,
    finish: (standings) => { m.standings = standings; },
  });
  m.steps = (n) => { for (let i = 0; i < n && !m.standings; i++) m.game.step(); };
  m.until = (phase) => { for (let i = 0; i < 5000 && m.game.phase !== phase; i++) m.game.step(); };
  m.state = (id) => m.inbox.get(id).findLast((x) => x.k === 'state');
  m.known = (id) => m.inbox.get(id).findLast((x) => x.k === 'secret' && x.word)?.word;
  m.choose = (word) => {
    m.game.choices[0] = word;
    m.game.onInput(m.game.drawer, { choose: word });
  };
  return m;
}

// Everything the messages say, without the names of their fields: "drawer" is also a word to draw.
function told(messages) {
  const values = (x) => (x && typeof x === 'object' ? Object.values(x).flatMap(values) : [x]);
  return values(messages).join('\n');
}

test('words are distinct and drawable by the rules', () => {
  assert.ok(words.length > 250);
  assert.equal(new Set(words).size, words.length);
  for (const word of words) assert.match(word, /^[a-z]+( [a-z]+)*$/);
});

test('guesses are judged kindly, and near misses are not made public', () => {
  for (const g of ['Ice Cream', 'icecream', 'ice-cream', 'an ice cream', 'is it ICE CREAM?', ' ice  cream! ']) {
    assert.equal(judge(g, 'ice cream'), 'right', g);
  }
  for (const g of ['ice crem', 'icecreams', 'ice craem', 'icecreamcone']) assert.equal(judge(g, 'ice cream'), 'close', g);
  assert.equal(judge('cart', 'car'), 'wrong');
  assert.equal(judge('ants', 'ant'), 'close');
  assert.equal(judge('!!!', 'ant'), 'wrong');
  assert.equal(judge('café', 'cafe'), 'right');
});

test('a masked word keeps spaces and shown letters', () => {
  assert.equal(mask('hot dog', new Set([1])), '_o_ ___');
});

test('only those entitled to it ever receive the word', () => {
  const m = match(4);
  const drawer = m.game.drawer;
  assert.equal(m.inbox.get(drawer).at(-1).choices.length, 3);
  m.game.onScreenConnected('screen-1');
  const secrets = [...m.game.choices, 'lighthouse'];
  m.choose('lighthouse');
  assert.equal(m.known(drawer), 'lighthouse');
  m.game.onInput(2, { guess: 'lighthouse' });
  m.game.onInput(2, { guess: 'ha, a lighthouse' }); // chat among those who know
  m.game.onInput(3, { guess: 'lighthose' }); // near miss
  m.game.onPlayerConnected(4);
  m.steps(595);
  assert.equal(m.game.phase, 'draw');
  assert.equal(m.known(2), 'lighthouse');
  m.game.onPlayerConnected(2); // a reload
  assert.equal(m.inbox.get(2).at(-1).word, 'lighthouse');
  for (const id of [4, 'screen-1']) {
    const seen = told(m.inbox.get(id));
    for (const secret of secrets) assert.ok(!seen.includes(secret), secret);
    assert.ok(!seen.includes('lighthose'));
  }
  assert.ok(!told(m.inbox.get(3)).includes('lighthouse'));
  // Hints have come, but never the whole word.
  assert.equal(m.state(4).word.replaceAll('_', '').length, 3);
  m.until('reveal');
  assert.equal(m.state(4).word, 'lighthouse');
});

test('faster guesses earn more, the drawer earns by share', () => {
  const m = match(5);
  m.choose('camel');
  m.game.onInput(2, { guess: 'camel' });
  m.steps(300);
  m.game.onInput(3, { guess: 'camel' });
  m.game.onInput(3, { guess: 'camel' }); // counts once
  m.until('reveal');
  assert.deepEqual(m.state(4).gained, { 1: 50, 2: 100, 3: 70 });
  assert.deepEqual(m.state(4).scores, { 1: 50, 2: 100, 3: 70, 4: 0, 5: 0 });
});

test('the turn ends early when everyone has it', () => {
  const m = match(3);
  m.choose('camel');
  m.game.onInput(2, { guess: 'camel' });
  m.game.onInput(3, { guess: 'camel' });
  m.steps(1);
  assert.equal(m.game.phase, 'reveal');
});

test('the drawer cannot give the word away in the guess list', () => {
  const m = match(3);
  m.choose('camel');
  m.game.onInput(1, { guess: 'it is a camel' });
  assert.ok(!m.inbox.get(2).some((x) => x.k === 'say'));
  assert.equal(m.game.solved.size, 0);
});

test('everybody draws the agreed number of times', () => {
  const m = match(20, { turns: 2, seconds: 45 });
  const drawers = [];
  while (!m.standings) {
    if (m.game.phase === 'choose') drawers.push(m.game.drawer);
    const phase = m.game.phase;
    while (!m.standings && m.game.phase === phase) m.game.step();
  }
  const order = Array.from({ length: 20 }, (_, i) => i + 1);
  assert.deepEqual(drawers, [...order, ...order]);
  assert.equal(m.standings.length, 20);
});

test('a latecomer sees the drawing so far and draws only from now on', () => {
  const m = match(2, { turns: 3 });
  for (let i = 0; i < 4; i++) { m.until('reveal'); m.until('choose'); }
  assert.equal(m.game.turn, 3);
  m.choose('camel');
  m.game.onInput(m.game.drawer, { op: 'start', c: 0, w: 1, p: [5, 5] });
  m.here.push(3);
  m.game.onPlayerConnected(3);
  assert.deepEqual(m.state(3).ink, [{ c: 0, w: 1, p: [5, 5] }]);
  assert.equal(m.state(3).word, '_____');
  let turns = 0;
  while (!m.standings) {
    const { drawer } = m.game;
    m.steps(1);
    if (m.game.drawer !== drawer && m.game.drawer === 3) turns++;
  }
  assert.equal(turns, 1);
});

test('a drawer may reload, but not stay away', () => {
  const m = match(3);
  m.choose('camel');
  m.here = [2, 3];
  m.steps(50);
  assert.equal(m.game.phase, 'draw');
  m.here = [1, 2, 3];
  m.steps(50);
  m.here = [2, 3];
  m.steps(82);
  assert.equal(m.game.phase, 'reveal');
});

test('the result lists those who are only disconnected, but not those who left', () => {
  const m = match(4, { seconds: 45 });
  m.here = [1, 2];
  m.game.onPlayerRemoved(4);
  m.steps(5000);
  assert.deepEqual(m.standings.map((s) => s.id).sort(), [1, 2, 3]);
});

test('a person left alone waits a minute, then the match ends', () => {
  const m = match(2);
  m.choose('camel');
  m.here = [2];
  m.game.onPlayerRemoved(1);
  m.until('alone');
  m.steps(10);
  assert.equal(m.standings, null);
  m.steps(600);
  assert.equal(m.standings.length, 1);
});

test('only the drawer draws, and guessing in bursts is slowed down', () => {
  const m = match(3);
  m.choose('camel');
  m.game.onInput(2, { op: 'start', c: 0, w: 1, p: [5, 5] });
  assert.equal(m.game.picture.strokes.length, 0);
  for (let i = 0; i < 10; i++) m.game.onInput(2, { guess: `try ${i}` });
  assert.equal(m.inbox.get(3).filter((x) => x.k === 'say').length, 4);
  assert.equal(m.inbox.get(2).at(-1).note, 'slow');
  m.steps(10);
  m.game.onInput(2, { guess: 'camel' });
  assert.ok(m.game.solved.has(2));
});

test('the picture checks what it is given', () => {
  const picture = new Picture();
  const bad = [
    { op: 'more', p: [1, 1] }, { op: 'undo' }, { op: 'wipe' }, { op: 'x' },
    { op: 'start', c: 99, w: 0, p: [1, 1] }, { op: 'start', c: 0, w: '1', p: [1, 1] },
    { op: 'start', c: 0, w: 0, p: [1] }, { op: 'start', c: 0, w: 0, p: [WIDTH, 1] },
    { op: 'start', c: 0, w: 0, p: [1.5, 1] }, { op: 'start', c: 0, w: 0, p: 'ab' }, { op: 'start', c: 0, w: 0 },
    { op: 'fill', c: 0 }, { op: 'fill', c: 0, fill: [1, 1, 2, 2] }, { op: 'fill', c: 12, fill: [1, 1] },
  ];
  for (const input of bad) assert.equal(picture.apply(input), null, JSON.stringify(input));
  picture.apply({ op: 'start', c: 0, w: 0, p: [1, 1] });
  picture.apply({ op: 'more', p: [2, 2] });
  picture.apply({ op: 'wipe' });
  assert.equal(picture.apply({ op: 'more', p: [2, 2] }), null);
  picture.apply({ op: 'undo' });
  assert.deepEqual(picture.strokes, [{ c: 0, w: 0, p: [1, 1, 2, 2] }]);
  const long = Array(1000).fill(3);
  let result;
  for (let i = 0; i < 50; i++) result = picture.apply({ op: 'more', p: long });
  assert.equal(result, 'full');
  picture.apply({ op: 'undo' });
  assert.ok(picture.apply({ op: 'start', c: 0, w: 0, p: long }).op);
});

test('odd input and options do no harm', () => {
  const m = match(2);
  for (const input of [{}, { guess: 5 }, { guess: '' }, { choose: 'nothing' }, { choose: {} }, { op: 'start' }]) {
    m.game.onInput(1, input);
    m.game.onInput(2, input);
  }
  assert.equal(m.game.phase, 'choose');
  assert.deepEqual(InkHunch.cleanOptions(null), InkHunch.defaults);
  assert.deepEqual(InkHunch.cleanOptions({ turns: 2, seconds: 7 }), { turns: 2, seconds: 60 });
});

test('server and screen agree on the sheet, colors and pens', () => {
  assert.equal(screen.WIDTH, rules.WIDTH);
  assert.equal(screen.HEIGHT, rules.HEIGHT);
  assert.equal(screen.COLORS.length, rules.COLORS);
  assert.equal(screen.PENS.length, rules.PENS);
});

test('live drawing, and catching up from the stored strokes, give the same pixels', () => {
  const picture = new Picture();
  const live = new Raster();
  const at = (x, y) => live.pixels[y * WIDTH + x];
  const say = (input) => live.apply(picture.apply(input));
  say({ op: 'start', c: 3, w: 1, p: [20, 20] });
  say({ op: 'more', p: [60, 20, 60, 60, 20, 60] });
  say({ op: 'more', p: [20, 20] });
  say({ op: 'fill', c: 5, fill: [40, 40] });
  assert.equal(at(20, 40), 3);
  assert.equal(at(40, 40), 5);
  assert.equal(at(100, 100), 2); // the outline is closed: nothing leaks
  say({ op: 'start', c: 9, w: 3, p: [0, 0] });
  assert.equal(at(0, 0), 9);
  const before = [...live.pixels];
  say({ op: 'wipe' });
  assert.ok(live.pixels.every((c) => c === 2));
  say({ op: 'undo' });
  assert.deepEqual([...live.pixels], before);
  const late = new Raster();
  late.replace(structuredClone(picture.strokes));
  assert.deepEqual([...late.pixels], before);
});

test('bots draw words from the list, finished in good time and as designed', () => {
  for (const [word, strokes] of Object.entries(drawings)) {
    assert.ok(words.includes(word), word);
    const plan = planDrawing(word, 270);
    assert.ok(plan.length <= 300, `${word} takes ${plan.length} steps`);
    const drawn = new Picture();
    for (const move of plan.flat()) assert.ok(drawn.apply(move)?.op, word);
    const [live, wanted] = [new Raster(), new Raster()];
    live.replace(drawn.strokes);
    wanted.replace(strokes);
    assert.ok(live.pixels.filter((c, i) => c !== wanted.pixels[i]).length < 600, word);
  }
});

test('one person can play against bots', () => {
  const m = match(8, {}, [2, 3, 4, 5, 6, 7, 8]);
  assert.equal(m.game.drawer, 1);
  m.choose('camel');
  m.steps(200);
  assert.ok(!m.inbox.get(1).some((x) => x.k === 'say')); // the sheet is still empty
  m.game.onInput(1, { op: 'start', c: 0, w: 1, p: [5, 5] });
  m.until('reveal');
  assert.ok(m.inbox.get(1).some((x) => x.k === 'say'));
  const seen = new Set();
  while (!m.standings) {
    const received = [1, 'screen-1'].map((id) => [id, m.inbox.get(id).length]);
    m.steps(1);
    if (m.game.phase === 'draw' && m.game.drawer !== 1) {
      seen.add(m.game.word);
      if (m.game.ticksLeft === 100) assert.ok(m.game.picture.strokes.length > 1);
      // Neither the person nor a big screen is told what the bot draws. Only new
      // messages count: in an earlier turn, a bot may have guessed the same word.
      for (const [id, before] of received) {
        assert.ok(!told(m.inbox.get(id).slice(before)).includes(m.game.word), m.game.word);
      }
    }
  }
  assert.equal(seen.size, 7);
  assert.equal(m.standings.length, 8);
});
