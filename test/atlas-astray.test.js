import test from 'node:test';
import assert from 'node:assert/strict';
import { distance, MAPS, shortestWay, travel, wrapLon } from '../public/games/atlas-astray/geo.js';
import map from '../public/games/atlas-astray/map-data.js';
import { AtlasAstray } from '../src/games/atlas-astray/game.js';
import { places } from '../src/games/atlas-astray/places.js';

// A match with a record of every message each player and one screen received.
function match(count, { bots = [], ...options } = {}) {
  const m = { here: Array.from({ length: count }, (_, i) => i + 1), inbox: new Map(), standings: null };
  const deliver = (id, message) => {
    if (!m.inbox.has(id)) m.inbox.set(id, []);
    m.inbox.get(id).push(structuredClone(message));
  };
  m.game = new AtlasAstray({
    players: () => m.here.map((id) => ({ id, name: `P${id}`, color: id, bot: bots.includes(id) })),
    isHost: (id) => id === 1,
    options: { ...AtlasAstray.defaults, ...options },
    broadcast: (message) => [...m.here, 'screen'].forEach((id) => deliver(id, message)),
    sendTo: deliver,
    finish: (standings) => { m.standings = standings; },
  });
  m.until = (phase) => { for (let i = 0; i < 5000 && m.game.phase !== phase && !m.standings; i++) m.game.step(); };
  m.last = (id, k) => m.inbox.get(id).findLast((x) => x.k === k);
  m.send = (id, input) => m.game.onInput(id, input);
  // A pin so many km away from the edge of the place.
  m.pin = (id, km) => m.send(id, { pin: travel(m.game.place.lat, m.game.place.lon, km && km + m.game.place.radius, 1) });
  return m;
}

test('every place is complete, on its map and named once', () => {
  const all = Object.values(places).flat();
  assert.equal(new Set(all.map((p) => p.name)).size, all.length);
  for (const [id, list] of Object.entries(places)) {
    assert.ok(list.length >= 60);
    const { west, east, south, north } = MAPS[id];
    for (const p of list) {
      assert.ok(p.lon > west && p.lon < east && p.lat > south && p.lat < north, p.name);
      assert.ok([1, 2, 3].includes(p.level) && p.radius > 0 && p.fact.endsWith('.'), p.name);
      assert.ok(!p.kind.includes(p.country), p.name);
    }
  }
});

test('the map data is whole', () => {
  const used = [...map.land.flat(), ...map.lakes.flat(), ...map.borders.flat()];
  for (const index of used) assert.ok(map.arcs[index < 0 ? ~index : index], String(index));
  assert.ok(map.land.length > 200 && map.borders.length > 200);
});

test('distances follow the globe, also across the date line', () => {
  assert.ok(Math.abs(distance(48.208, 16.373, 52.516, 13.378) - 523) < 5); // Vienna to Berlin
  assert.ok(Math.abs(distance(0, 179, 0, -179) - 222) < 2);
  assert.equal(wrapLon(190), -170);
  assert.equal(wrapLon(-180), -180);
  const [lat, lon] = travel(-17.8, 178, 500, 1);
  assert.ok(Math.abs(distance(-17.8, 178, lat, lon) - 500) < 0.1);
  const way = shortestWay(35, 140, 37, -122);
  assert.ok(Math.max(...way.map(([y]) => y)) > 45, 'it bends to the north');
  assert.equal(shortestWay(1, 2, 1, 2).length, 2);
});

test('neither the place nor the pins of others leave the server before the reveal', () => {
  const m = match(3);
  m.game.onScreenConnected('screen');
  m.pin(2, 120);
  m.send(2, { lock: true });
  m.game.step();
  assert.deepEqual(m.last(1, 'done').ids, [2]);
  const { country, fact, lat } = m.game.place;
  const pin = m.game.pins.get(2);
  for (const id of [1, 3, 'screen']) {
    const seen = JSON.stringify(m.inbox.get(id));
    for (const secret of [fact, country, String(lat), String(pin[0]), String(pin[1])]) assert.ok(!seen.includes(secret), secret);
  }
  assert.deepEqual(m.last(2, 'own'), { k: 'own', pin, locked: true });
  m.until('reveal');
  assert.equal(m.last('screen', 'state').answer.fact, fact);
});

test('the closest pin gets most, and nobody without a pin gets anything', () => {
  const m = match(4, { map: 'World', rounds: 5 });
  m.pin(1, 0);
  m.pin(2, 1500);
  m.pin(3, 9000);
  m.until('reveal');
  const { guesses, scores } = m.last(4, 'state');
  assert.deepEqual(guesses.map((g) => g.id), [1, 2, 3]);
  assert.equal(guesses[0].km, 0);
  assert.equal(guesses[0].points, 150);
  assert.equal(guesses[1].points, 37); // 100 / e
  assert.equal(guesses[2].points, 0);
  assert.deepEqual(scores, { 1: 150, 2: 37, 3: 0, 4: 0 });
});

test('equally close pins share the bonus, and the last place counts double', () => {
  const m = match(2, { map: 'Europe', rounds: 5 });
  for (let i = 0; i < 4; i++) {
    m.until('reveal');
    m.until('guess');
  }
  m.pin(1, 0);
  m.pin(2, 0);
  m.until('reveal');
  assert.deepEqual(m.last(1, 'state').guesses.map((g) => g.points), [300, 300]);
  m.until('never');
  assert.deepEqual(m.standings, [{ id: 1, score: 300 }, { id: 2, score: 300 }]);
});

test('a round ends early only when everybody is locked in, and moving a pin unlocks it', () => {
  const m = match(2);
  m.pin(1, 10);
  m.pin(2, 20);
  m.send(1, { lock: true });
  for (let i = 0; i < 20; i++) m.game.step();
  assert.equal(m.game.phase, 'guess');
  m.pin(1, 30);
  assert.equal(m.last(1, 'own').locked, false);
  m.send(1, { lock: true });
  m.send(2, { lock: true });
  for (let i = 0; i < 9; i++) m.game.step();
  assert.equal(m.game.phase, 'reveal');
});

test('nonsense is ignored', () => {
  const m = match(2);
  for (const pin of [[NaN, 1], ['1', 2], [], [1], [null, null], 'x', { 0: 1, 1: 2 }]) m.send(1, { pin });
  m.send(1, { lock: true });
  assert.equal(m.game.pins.size, 0);
  assert.equal(m.game.locked.size, 0);
  m.send(1, { pin: [500, 541] });
  assert.deepEqual(m.game.pins.get(1), [84, -179]);
  m.send(2, { pause: true });
  m.send(2, { next: true });
  assert.equal(m.game.paused, false);
  assert.equal(m.game.phase, 'guess');
  assert.deepEqual(AtlasAstray.cleanOptions({ map: 'Moon', rounds: 99, seconds: 20 }), { map: 'Both', rounds: 8, seconds: 20 });
  assert.deepEqual(AtlasAstray.cleanOptions(), AtlasAstray.defaults);
});

test('a pause stops the clock and the pins', () => {
  const m = match(2);
  m.send(1, { pause: true });
  const { msLeft } = m.game;
  for (let i = 0; i < 50; i++) m.game.step();
  m.pin(2, 5);
  assert.equal(m.game.msLeft, msLeft);
  assert.equal(m.game.pins.size, 0);
});

test('places get harder, change between the maps and do not come back soon', () => {
  const seen = new Set();
  for (let i = 0; i < 5; i++) {
    const { route } = match(1, { rounds: 12 }).game;
    assert.deepEqual(route.map((r) => r.map), Array.from({ length: 12 }, (_, j) => (j % 2 ? 'world' : 'europe')));
    for (const id of ['europe', 'world']) {
      const levels = route.filter((r) => r.map === id).map((r) => r.place.level);
      assert.deepEqual(levels, [...levels].sort());
    }
    for (const { place } of route) seen.add(place);
  }
  assert.equal(seen.size, 60);
});

test('late joiners get the state, leavers disappear from the ranking', () => {
  const m = match(2, { rounds: 5 });
  m.here.push(3);
  m.game.onPlayerConnected(3);
  assert.equal(m.last(3, 'state').phase, 'guess');
  m.pin(2, 0);
  m.here.splice(1, 1);
  m.game.onPlayerRemoved(2);
  m.until('never');
  assert.deepEqual(m.standings.map((s) => s.id).sort(), [1, 3]);
});

test('twenty bots play a match to the end, and good guesses are rare enough', () => {
  const ids = Array.from({ length: 20 }, (_, i) => i + 1);
  const m = match(20, { bots: ids });
  m.until('never');
  assert.equal(m.standings.length, 20);
  assert.ok(m.standings[0].score > m.standings[19].score);
  const states = m.inbox.get(1).filter((x) => x.phase === 'reveal');
  assert.equal(states.length, 8);
  assert.ok(states.every((s) => s.guesses.length === 20));
  assert.ok(JSON.stringify(states[0]).length < 3000);
});
