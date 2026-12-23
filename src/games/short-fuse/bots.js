import { CRATE, DIR_NAMES, DIRS, FUSE, POWERUPS, blastTiles, isSolid, ringOf, tileOf } from '../../../public/games/short-fuse/rules.js';

/** Computer player. It uses the same input() messages as a person. */
export class Bot {
  constructor(id, random = Math.random) {
    this.id = id;
    this.random = random;
    this.last = null; // the tile of the last decision
  }

  think(game) {
    const me = game.players.get(this.id);
    if (!me?.alive || game.phase !== 'playing') return;
    const here = game.index(tileOf(me.x), tileOf(me.y));
    const danger = dangerMap(game);
    const arrived = here !== this.last || !me.moving;
    if (!arrived && !danger.has(here)) return;
    this.last = here;
    const reach = explore(game, here);

    if (danger.has(here)) return this.go(game, me, this.escape(reach, danger));

    if (this.worthBombing(game, me, here) && this.random() < 0.5) {
      const after = dangerMap(game, { x: tileOf(me.x), y: tileOf(me.y), range: me.range, fuse: FUSE });
      const way = this.escape(reach, after);
      if (way?.length) {
        game.input(this.id, { bomb: [] });
        return this.go(game, me, way);
      }
    }
    this.go(game, me, this.errand(game, me, reach, danger));
  }

  go(game, me, way) {
    const next = way?.[0];
    if (next === undefined) return game.input(this.id, { move: [] });
    const dx = (next % game.w) - tileOf(me.x);
    const dy = Math.floor(next / game.w) - tileOf(me.y);
    const dir = DIR_NAMES.find((d) => DIRS[d][0] === dx && DIRS[d][1] === dy);
    game.input(this.id, { move: dir ? [dir] : [] });
  }

  /** Nearest safe tile whose way there is not on fire when we pass. */
  escape(reach, danger) {
    const ticksPerTile = 5;
    for (const [i, node] of reach) {
      if (danger.has(i)) continue;
      const way = wayTo(reach, i);
      const passable = way.every((tile, n) => {
        const at = danger.get(tile);
        return at === undefined || (at > 0 && (n + 1.5) * ticksPerTile < at);
      });
      if (passable && node.steps) return way;
    }
    return null;
  }

  worthBombing(game, me, here) {
    const [x, y] = [here % game.w, Math.floor(here / game.w)];
    return blastTiles(x, y, me.range, (a, b) => game.tileAt(a, b)).some(([a, b]) => game.tileAt(a, b) === CRATE
      || [...game.players.values()].some((p) => p !== me && p.alive && tileOf(p.x) === a && tileOf(p.y) === b));
  }

  errand(game, me, reach, danger) {
    let best = null;
    let bestScore = 0;
    for (const [i, { steps }] of reach) {
      if (!steps || steps > 14 || danger.has(i)) continue;
      const [x, y] = [i % game.w, Math.floor(i / game.w)];
      let value = game.grid[i] in POWERUPS ? 12 : 0;
      if (this.worthBombing(game, me, i)) value += 4;
      value += ringOf(x, y, game.w, game.h) * 0.05;
      const score = (value * (0.8 + this.random() * 0.4)) / (steps + 2);
      if (score > bestScore) [best, bestScore] = [i, score];
    }
    if (best === null) return null;
    const way = wayTo(reach, best);
    return danger.has(way[0]) ? null : way;
  }
}

/** Tile index → ticks until it burns (0: burning now). */
function dangerMap(game, extra) {
  const danger = new Map();
  const bombs = [...game.bombs.values()].map((b) => ({ ...b }));
  if (extra) bombs.push(extra);
  const zones = bombs.map((b) => blastTiles(b.x, b.y, b.range, (x, y) => game.tileAt(x, y)).map(([x, y]) => game.index(x, y)));
  // A bomb inside another blast goes off with it.
  for (let changed = true; changed;) {
    changed = false;
    bombs.forEach((b, i) => bombs.forEach((c, j) => {
      if (c.fuse > b.fuse && zones[i].includes(game.index(c.x, c.y))) {
        bombs[j].fuse = b.fuse;
        changed = true;
      }
    }));
  }
  bombs.forEach((b, i) => zones[i].forEach((t) => danger.set(t, Math.min(danger.get(t) ?? Infinity, b.fuse))));
  for (const i of game.flames.keys()) danger.set(i, 0);
  const ring = game.warningRing;
  if (ring) {
    game.grid.forEach((_, i) => {
      if (ringOf(i % game.w, Math.floor(i / game.w), game.w, game.h) === ring) danger.set(i, Math.min(danger.get(i) ?? 30, 30));
    });
  }
  return danger;
}

/** Breadth-first search over the tiles the player can walk to, nearest first. */
function explore(game, start) {
  const seen = new Map([[start, { steps: 0, from: null }]]);
  for (const [i, { steps }] of seen) {
    if (steps >= 18) break;
    for (const [dx, dy] of Object.values(DIRS)) {
      const [x, y] = [(i % game.w) + dx, Math.floor(i / game.w) + dy];
      const j = game.index(x, y);
      if (!seen.has(j) && !isSolid(game.tileAt(x, y)) && !game.bombAt(x, y)) seen.set(j, { steps: steps + 1, from: i });
    }
  }
  return seen;
}

function wayTo(reach, target) {
  const way = [];
  for (let i = target; reach.get(i).from !== null; i = reach.get(i).from) way.unshift(i);
  return way;
}
