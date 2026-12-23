import test from 'node:test';
import assert from 'node:assert/strict';
import { Arena, BOOST_CHARGES, BOOST_TICKS } from '../src/games/comet-run/arena.js';
import { corners } from '../src/games/comet-run/game.js';

// Riders at chosen places in an otherwise empty arena.
function place(...spots) {
  const arena = new Arena(spots.length, { w: 40, h: 40 });
  arena.cells.fill(0);
  spots.forEach(([x, y, dir], i) => {
    Object.assign(arena.riders[i], { x, y, dir, trail: [x, y] });
    arena.cells[y * 40 + x] = i + 1;
  });
  return arena;
}

test('riders start apart, inside the arena, for every group size', () => {
  for (let n = 2; n <= 24; n++) {
    const arena = new Arena(n);
    assert.equal(new Set(arena.riders.map((r) => `${r.x},${r.y}`)).size, n);
    for (let i = 0; i < 5; i++) assert.deepEqual(arena.step().dead, [], `${n} riders, tick ${i}`);
  }
});

test('hitting the wall is fatal', () => {
  const arena = place([38, 5, 1], [5, 30, 1]);
  assert.deepEqual(arena.step().dead, []);
  assert.deepEqual(arena.step().dead, [0]);
});

test('hitting a trail is fatal, and the crashed trail disappears', () => {
  const arena = place([10, 10, 1], [13, 11, 0]);
  arena.step(); // 1 moves to 13,10
  arena.step(); // 0 to 12,10
  assert.deepEqual(arena.step().dead, [0]);
  assert.ok(arena.isFree(11, 10));
  assert.ok(!arena.isFree(13, 10));
});

test('two riders entering the same cell both crash', () => {
  const arena = place([10, 10, 1], [12, 10, 3]);
  assert.deepEqual(arena.step().dead, [0, 1]);
});

test('neighbours driving at each other both crash', () => {
  const arena = place([10, 10, 1], [11, 10, 3]);
  assert.deepEqual(arena.step().dead, [0, 1]);
});

test('reversing is ignored and quick turns are queued one per cell', () => {
  const arena = place([10, 10, 1], [30, 30, 1]);
  arena.turn(0, 3);
  arena.step();
  assert.equal(arena.riders[0].x, 11);
  arena.turn(0, 0);
  arena.turn(0, 3);
  arena.step();
  arena.step();
  assert.deepEqual([arena.riders[0].x, arena.riders[0].y], [10, 9]);
});

test('invalid turns are ignored', () => {
  const arena = place([10, 10, 1], [30, 30, 1]);
  for (const dir of [undefined, null, 'up', 7, -1, 0.5, {}]) arena.turn(0, dir);
  assert.equal(arena.riders[0].turns.length, 0);
});

test('a boost doubles the speed for a while and charges run out', () => {
  const arena = place([1, 10, 1], [1, 30, 1]);
  assert.ok(arena.boost(0));
  assert.ok(!arena.boost(0), 'cannot stack');
  for (let i = 0; i < BOOST_TICKS; i++) arena.step();
  assert.equal(arena.riders[0].x, 1 + BOOST_TICKS * 2);
  assert.equal(arena.riders[1].x, 1 + BOOST_TICKS);
  arena.step();
  assert.equal(arena.riders[0].x, 2 + BOOST_TICKS * 2);
  arena.riders[0].charges = 0;
  assert.ok(!arena.boost(0));
  assert.equal(arena.riders[1].charges, BOOST_CHARGES);
});

test('the closing wall ends every round', () => {
  const arena = new Arena(2, { shrinkAfter: 1, shrinkEvery: 1 });
  let ticks = 0;
  while (arena.alive.length && ticks < 200) { arena.step(); ticks++; }
  assert.equal(arena.alive.length, 0);
});

test('corners keeps only the ends and the bends of a trail', () => {
  assert.deepEqual(corners([1, 1]), [1, 1]);
  assert.deepEqual(corners([1, 1, 2, 1]), [1, 1, 2, 1]);
  assert.deepEqual(corners([1, 1, 2, 1, 3, 1, 3, 2, 3, 3]), [1, 1, 3, 1, 3, 3]);
});
