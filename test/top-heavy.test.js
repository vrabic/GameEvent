import test from 'node:test';
import assert from 'node:assert/strict';
import { Bot } from '../src/games/top-heavy/bots.js';
import { Duel } from '../src/games/top-heavy/duel.js';
import { TopHeavy } from '../src/games/top-heavy/game.js';
import {
  BALLAST, BLOCKS, COUNTDOWN, CRACKED, H, HAUNT_EVERY, MOST_AT_ONCE, RAIN_START, W, WARNING,
  createBoard, createSequence, dropBallast, fits, kindOf, place, randomFrom, restRow, secs, spawnOf,
} from '../public/games/top-heavy/rules.js';

const SINGLE = 1;
const PAIR = 2;

/** A board from its lowest rows. Letters are pieces, X is ballast, x is cracked. */
function board(...rows) {
  const b = createBoard();
  const marks = {};
  rows.forEach((row, r) => [...row].forEach((c, x) => {
    if (c === '.') return;
    const mark = 'Xx'.includes(c) ? b.next++ * 16 + (c === 'X' ? BALLAST : CRACKED) : (marks[c] ??= b.next++ * 16 + 4);
    b.cells[(H - rows.length + r) * W + x] = mark;
  }));
  return b;
}
/** The lowest rows: # for a block, X and x for ballast. */
const show = (b, rows) => Array.from({ length: rows }, (_, r) => b.cells.slice((H - rows + r) * W, (H - rows + r + 1) * W)
  .map((c) => (!c ? '.' : kindOf(c) === BALLAST ? 'X' : kindOf(c) === CRACKED ? 'x' : '#')).join(''));
const put = (b, kind, turn, x) => place(b, kind, turn, x, restRow(b, kind, turn, x, 0));

function duel(count = 3, options = {}) {
  const game = new Duel(Array.from({ length: count }, (_, i) => `p${i}`), { seed: 4, ...options });
  run(game, COUNTDOWN);
  return game;
}
const run = (game, ticks) => { for (let i = 0; i < ticks; i++) game.tick(); };
/** Lets the next block of a player fall in this column. */
const drop = (game, id, x = 0, turn = 0) => {
  const p = game.find(id);
  game.input(id, { place: [p.n, turn, x, 0] });
};
/** Makes the player's next block complete a row. */
function oneRow(game, id) {
  const p = game.find(id);
  while (game.sequence(p.n) !== PAIR) p.n++;
  p.board = board('aaaabbb..');
  drop(game, id, 7);
}

test('every block can turn all the way round and comes in through the top', () => {
  BLOCKS.forEach((block, kind) => {
    if (!block) return;
    for (const cells of block.turns) assert.equal(cells.length, block.turns[0].length);
    const { turn, x, y } = spawnOf(kind);
    assert.ok(fits(createBoard(), kind, turn, x, y));
  });
});

test('everybody gets the same blocks', () => {
  const [a, b] = [createSequence(7), createSequence(7)];
  assert.equal(b(40), a(40)); // asked in a different order
  assert.deepEqual(Array.from({ length: 40 }, (_, n) => a(n)), Array.from({ length: 40 }, (_, n) => b(n)));
});

test('a full row goes away and is worth ballast', () => {
  const b = board('aaaabbb..');
  const { rows, power, chain } = put(b, PAIR, 0, 7);
  assert.deepEqual([rows, power, chain], [1, 3, 1]);
  assert.ok(b.cells.every((c) => !c));
});

test('what hangs loose falls as one piece and can start a chain', () => {
  const b = board(
    'c........',
    'c........',
    'aaaabbbb.',
    '.ddddeeee',
  );
  const { rows, chain, power } = put(b, SINGLE, 0, 8);
  // The upper row goes, the piece above falls through the gap and fills the lower one.
  assert.deepEqual([rows, chain], [2, 2]);
  assert.equal(power, 3 + 3 * 2);
  assert.deepEqual(show(b, 2), ['.........', '#........']);
});

test('a loose piece keeps its shape while it falls', () => {
  const b = board(
    'ccc......',
    'aaaabbbb.',
    '..d.....e',
  );
  put(b, SINGLE, 0, 8);
  // One end lands on d, so the other end stays in the air.
  assert.deepEqual(show(b, 2), ['###......', '..#.....#']);
});

test('ballast cracks in the first full row and goes in the second', () => {
  const b = board('XXaabbb..');
  const first = put(b, PAIR, 0, 7);
  assert.equal(first.power, 2); // only own cells count
  assert.deepEqual(show(b, 1), ['xx.......']);
  const c = board('xxaabbb..');
  put(c, PAIR, 0, 7);
  assert.deepEqual(show(c, 1), ['.........']);
});

test('a row of nothing but ballast stays', () => {
  const b = board('XXXXXXXX.');
  const { steps } = dropBallast(b, [8]);
  assert.equal(steps.length, 1);
  assert.deepEqual(show(b, 1), ['XXXXXXXXX']);
});

test('nothing falls during the countdown', () => {
  const game = new Duel(['a', 'b'], { seed: 1 });
  game.input('a', { place: [0, 0, 0, 0] });
  assert.equal(game.find('a').n, 0);
});

test('a cleared row sends ballast to the chosen target, which falls after a warning', () => {
  const game = duel();
  game.input('p0', { aim: 2 });
  oneRow(game, 'p0');
  const target = game.find('p2');
  assert.deepEqual(target.queue.map((q) => q.cells), [3]);
  drop(game, 'p2');
  assert.equal(target.queue.length, 1);
  run(game, WARNING);
  drop(game, 'p2', 4);
  assert.equal(target.queue.length, 0);
  assert.equal(target.board.cells.filter((c) => kindOf(c) === BALLAST).length, 3);
});

test('clearing rows takes away incoming ballast before anything is sent', () => {
  const game = duel();
  const p = game.find('p0');
  p.queue.push({ cells: 2, at: 0, from: 1 });
  game.input('p0', { aim: 1 });
  oneRow(game, 'p0');
  assert.deepEqual(p.queue, []);
  assert.equal(game.find('p1').queue[0].cells, 1);
});

test('only so much ballast lands at once', () => {
  const game = duel();
  const p = game.find('p0');
  p.queue.push({ cells: 40, at: 0, from: 1 });
  drop(game, 'p0');
  assert.equal(p.board.cells.filter((c) => kindOf(c) === BALLAST).length, MOST_AT_ONCE);
  assert.equal(p.queue[0].cells, 40 - MOST_AT_ONCE);
});

test('who has no room left is out, and the sender of the ballast gets the knockout', () => {
  const game = duel();
  game.find('p0').hitBy = 1;
  while (game.find('p0').alive) drop(game, 'p0', 3);
  assert.equal(game.find('p0').place, 3);
  assert.equal(game.find('p1').kos, 1);
  assert.equal(game.finished, false);
  while (game.find('p1').alive) drop(game, 'p1', 3);
  assert.equal(game.finished, true);
  assert.deepEqual(game.standings().map((s) => [s.id, s.place]), [['p2', 1], ['p1', 2], ['p0', 3]]);
});

test('who is out can drop single blocks, but not all the time', () => {
  const game = duel();
  game.input('p0', { haunt: 1 }); // still playing
  assert.equal(game.find('p1').queue.length, 0);
  while (game.find('p0').alive) drop(game, 'p0', 3);
  run(game, secs(3));
  game.input('p0', { haunt: 1 });
  game.input('p0', { haunt: 1 });
  game.input('p0', { haunt: 0 });
  assert.equal(game.find('p1').queue.length, 1);
  run(game, HAUNT_EVERY);
  game.input('p0', { haunt: 1 });
  assert.equal(game.find('p1').queue.length, 2);
});

test('the block of somebody who says nothing is put down for them', () => {
  const game = duel();
  run(game, secs(30));
  assert.ok(game.find('p0').n >= 1);
});

test('blocks from the wrong place or with nonsense do no harm', () => {
  const game = duel();
  const p = game.find('p0');
  for (const spot of [null, 'x', [0], [0, 9, 0, 0], [0, 0, 0.5, 0], [0, 0, NaN, 0], [5, 0, 0, 0], [0, 0, 0, 1e9]]) game.input('p0', { place: spot, at: spot });
  assert.equal(p.n, 0);
  for (const value of [-1, 99, 'p1', null, 0, {}]) game.input('p0', { aim: value, haunt: value });
  assert.equal(p.aim, null);
  game.input('p0', { place: [0, 0, 9, 5] }); // outside: comes down in the middle
  assert.equal(p.n, 1);
  assert.equal(p.board.cells.filter(Boolean).length, BLOCKS[game.sequence(0)].turns[0].length);
  game.input('nobody', { place: [0, 0, 0, 0] });
});

test('in the end ballast rains on everybody, at once if only bots are left', () => {
  const game = duel(2);
  run(game, RAIN_START - COUNTDOWN - 1);
  assert.equal(game.raindrops, 0);
  run(game, 2);
  assert.equal(game.raindrops, 1);
  const bots = duel(2, { isBot: () => true });
  run(bots, 3);
  assert.equal(bots.raindrops, 1);
});

test('a whole match of 20 bots ends, and what is sent is enough to follow every field', () => {
  const random = randomFrom(3);
  const members = Array.from({ length: 20 }, (_, i) => ({ id: `b${i}`, name: `B${i}`, color: i, bot: true }));
  let fields = [];
  let sequence;
  let standings = null;
  let largest = 0;
  const game = new TopHeavy({
    players: () => members, options: { rounds: 1 }, random, sendTo() {}, finish: (s) => { standings = s; },
    broadcast(message) {
      if (message.k === 'sync') {
        fields = message.players.map(createBoard);
        sequence = createSequence(message.seed);
      }
      if (message.k !== 'tick') return;
      largest = Math.max(largest, JSON.stringify(message).length);
      for (const { s, n, p, b } of message.lands ?? []) {
        place(fields[s], sequence(n), ...p);
        if (b) dropBallast(fields[s], b);
      }
    },
  });
  for (let i = 0; i < secs(600) && !standings; i++) game.step();
  assert.equal(standings.length, 20);
  assert.deepEqual(fields.map((f) => f.cells), game.duel.players.map((p) => p.board.cells));
  assert.ok(standings[0].score > standings.at(-1).score);
  assert.ok(largest < 1500, `largest message ${largest}`);
});

test('late joiners get the whole round, the next round has them in', () => {
  const members = [{ id: 'a' }, { id: 'b' }];
  const sent = [];
  const game = new TopHeavy({
    players: () => members, options: { rounds: 3 }, broadcast() {}, finish() {}, sendTo: (id, m) => sent.push([id, m]),
  });
  members.push({ id: 'c' });
  game.onPlayerConnected('c');
  assert.equal(sent[0][0], 'c');
  assert.deepEqual(sent[0][1].ids, ['a', 'b']);
  game.onInput('c', { place: [0, 0, 0, 0] });
  game.onPlayerRemoved('b');
  for (let i = 0; i < secs(8); i++) game.step();
  assert.equal(game.round, 2);
  assert.equal(game.duel.ids.length, 3);
});

test('bots choose spots that keep the field low', () => {
  const game = duel(2);
  const bot = new Bot('p0', randomFrom(1));
  for (let i = 0; i < secs(40); i++) { bot.think(game); game.tick(); }
  assert.ok(game.find('p0').alive);
  assert.ok(game.find('p0').n > 12);
});
