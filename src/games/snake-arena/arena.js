// Snake arena rules. The server runs this; it knows nothing about sockets.
//
// A crashed snake turns into food. What happens next is the host's choice:
// - comeback: it returns a few seconds later, until the clock runs out.
// - knockout: it is out, and the round ends with the last snake. After a while
//   the walls close in, so that every round comes to an end.

export const DIRS = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};
const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };

export const TICKS_PER_SECOND = 9;

export const DEFAULTS = {
  roundSeconds: 180,
  countdownSeconds: 3,
  respawnSeconds: 3,
  startLength: 4,
  goldenEverySeconds: 12,
  knockout: false,
  closeAfterSeconds: 45, // knockout only: when the walls start to move
  closeEverySeconds: 2,
};

// How food travels over the wire; 0 means the cell is empty again.
export const FOOD_CODES = { food: 1, golden: 2 };

export const POINTS = { food: 1, golden: 5, knockout: 5 };
// In a knockout, orbs only make you longer. What counts is who you outlast.
export const KNOCKOUT_POINTS = { food: 0, golden: 0, knockout: 1, outlast: 1, last: 3 };

// The arena has to feel lively with 2 players and still leave room for 20.
export function arenaSize(playerCount) {
  if (playerCount <= 4) return { width: 48, height: 27 };
  if (playerCount <= 10) return { width: 64, height: 36 };
  return { width: 80, height: 45 };
}

export class SnakeArena {
  // players: [{ id }], and from an earlier round also score, best, knockouts
  // and deaths. absent: ids of those who have no connection right now.
  constructor({ players = [], absent = [], random = Math.random, width, height, ...options } = {}) {
    this.options = { ...DEFAULTS, ...options };
    this.points = this.options.knockout ? KNOCKOUT_POINTS : POINTS;
    this.absent = new Set(absent); // no snake for them for now
    const size = arenaSize(players.length - this.absent.size);
    this.width = width ?? size.width;
    this.height = height ?? size.height;
    this.random = random;
    this.phase = 'countdown';
    this.phaseTicks = this.options.countdownSeconds * TICKS_PER_SECOND;
    this.snakes = new Map();
    this.food = new Map(); // cell -> 'food' | 'golden'
    this.inset = 0; // how many rows and columns the walls have moved in
    this.closeTicks = this.options.closeAfterSeconds * TICKS_PER_SECOND;
    this.starters = 0; // knockout: how many snakes started the round
    this.winner = null; // knockout: the last snake, if there is one
    this.goldenTicks = this.options.goldenEverySeconds * TICKS_PER_SECOND;
    this.resetDelta();
    for (const { id, ...earlier } of players) this.addPlayer(id, earlier);
    this.spawnWaiting();
    this.refillFood();
    this.resetDelta();
  }

  // ---- players ----

  // Someone who joins mid-round enters the arena with the next tick, or in a
  // knockout watches until the next round.
  addPlayer(id, { score = 0, best = 0, knockouts = 0, deaths = 0 } = {}) {
    if (this.snakes.has(id)) return;
    const snake = {
      id, score, best, knockouts, deaths,
      alive: false, body: [], dir: 'right', turns: [], grow: 0, respawnTicks: 1,
    };
    this.snakes.set(id, snake);
    this.delta.joined.push(id);
  }

  removePlayer(id) {
    const snake = this.snakes.get(id);
    if (!snake) return;
    if (snake.alive) this.dropFood(snake.body);
    this.snakes.delete(id);
    this.delta.joined = this.delta.joined.filter((other) => other !== id);
    this.delta.left.push(id);
  }

  // Up to two turns are buffered so a quick U-turn works between two ticks.
  turn(id, dir) {
    const snake = this.snakes.get(id);
    if (!snake?.alive || !Object.hasOwn(DIRS, dir) || this.phase === 'over') return false;
    const last = snake.turns.at(-1) ?? snake.dir;
    if (dir === last || dir === OPPOSITE[last] || snake.turns.length >= 2) return false;
    snake.turns.push(dir);
    return true;
  }

  // ---- one step ----

  // Advances the game and returns only what changed. Clients apply this with
  // applyDelta() from public/games/snake-arena/model.js, which keeps traffic small on a home uplink.
  tick() {
    if (this.phase === 'over') return this.takeDelta();
    this.phaseTicks -= 1;
    if (this.phase === 'countdown') {
      this.spawnWaiting();
      if (this.phaseTicks <= 0) {
        this.phase = 'playing';
        this.phaseTicks = Math.round(this.options.roundSeconds * TICKS_PER_SECOND);
        this.starters = this.living().length;
      }
      return this.takeDelta();
    }

    if (this.options.knockout && --this.closeTicks <= 0) this.closeIn();
    this.moveSnakes();
    if (!this.options.knockout) this.spawnWaiting();
    if (--this.goldenTicks <= 0) {
      this.goldenTicks = this.options.goldenEverySeconds * TICKS_PER_SECOND;
      this.placeFood('golden');
    }
    this.refillFood();
    if (this.options.knockout) this.endKnockout();
    else if (this.phaseTicks <= 0) this.phase = 'over';
    return this.takeDelta();
  }

  living() {
    return [...this.snakes.values()].filter((snake) => snake.alive);
  }

  // Someone who is alone in the arena may play on until they crash.
  endKnockout() {
    const living = this.living();
    if (living.length > (this.starters > 1 ? 1 : 0)) return;
    this.phase = 'over';
    const [last] = living;
    if (!last) return;
    last.score += this.points.last;
    this.winner = last.id;
  }

  // The walls move in by one cell. A snake that turns away in time is safe.
  closeIn() {
    this.closeTicks = this.options.closeEverySeconds * TICKS_PER_SECOND;
    this.inset += 1;
    for (const cell of this.food.keys()) if (!this.inside(...this.xy(cell))) this.setFood(cell, null);
  }

  inside(x, y) {
    const { inset } = this;
    return x >= inset && y >= inset && x < this.width - inset && y < this.height - inset;
  }

  moveSnakes() {
    const movers = this.living();
    const nextHeads = new Map();
    for (const snake of movers) {
      if (snake.turns.length) snake.dir = snake.turns.shift();
      const [x, y] = this.xy(snake.body[0]);
      const [dx, dy] = DIRS[snake.dir];
      const nx = x + dx;
      const ny = y + dy;
      nextHeads.set(snake, this.inside(nx, ny) ? this.cell(nx, ny) : null);
    }

    // Bodies as they will be after the step: a tail that moves away is free.
    const owner = new Map();
    for (const snake of movers) {
      const target = nextHeads.get(snake);
      if (this.food.has(target)) snake.grow += this.food.get(target) === 'golden' ? 3 : 1;
      const kept = snake.grow > 0 ? snake.body.length : snake.body.length - 1;
      for (let i = 0; i < kept; i++) owner.set(snake.body[i], snake);
    }
    const headCount = new Map();
    for (const cell of nextHeads.values()) headCount.set(cell, (headCount.get(cell) ?? 0) + 1);

    const crashed = [];
    for (const snake of movers) {
      const cell = nextHeads.get(snake);
      if (cell === null) crashed.push({ snake, how: 'wall', by: null });
      else if (headCount.get(cell) > 1) crashed.push({ snake, how: 'head-on', by: null });
      else if (owner.get(cell) === snake) crashed.push({ snake, how: 'self', by: null });
      else if (owner.has(cell)) crashed.push({ snake, how: 'snake', by: owner.get(cell) });
    }
    const out = new Set(crashed.map((crash) => crash.snake));

    for (const snake of movers) {
      if (out.has(snake)) continue;
      const cell = nextHeads.get(snake);
      const kind = this.food.get(cell);
      if (kind) {
        snake.score += this.points[kind];
        this.setFood(cell, null);
      }
      snake.body.unshift(cell);
      const grew = snake.grow > 0;
      if (grew) snake.grow -= 1;
      else snake.body.pop();
      snake.best = Math.max(snake.best, snake.body.length);
      this.delta.moved.push(grew ? [snake.id, cell, 1] : [snake.id, cell]);
    }

    for (const { snake, how, by } of crashed) {
      if (by) {
        by.score += this.points.knockout;
        by.knockouts += 1;
      }
      snake.deaths += 1;
      this.delta.crashed.push({ id: snake.id, how, by: by?.id ?? null });
    }
    // Drop food only once every survivor has moved, so none lands on a snake.
    for (const { snake } of crashed) {
      const body = snake.body;
      snake.alive = false;
      snake.body = [];
      snake.turns = [];
      snake.grow = 0;
      snake.respawnTicks = this.options.respawnSeconds * TICKS_PER_SECOND;
      this.dropFood(body);
    }
    if (this.options.knockout && crashed.length) {
      for (const snake of this.living()) snake.score += this.points.outlast * crashed.length;
    }
  }

  // ---- spawning and food ----

  spawnWaiting() {
    for (const snake of this.snakes.values()) {
      if (!snake.alive && --snake.respawnTicks <= 0 && !this.absent.has(snake.id)) this.spawn(snake);
    }
  }

  // Tries random spots and keeps the one farthest from every living snake.
  spawn(snake) {
    const length = this.options.startLength;
    const taken = this.occupied();
    const heads = this.living().map((s) => this.xy(s.body[0]));
    let best = null;
    for (let attempt = 0; attempt < 60; attempt++) {
      const dir = this.random() < 0.5 ? 'right' : 'left';
      const step = DIRS[dir][0];
      const y = 2 + Math.floor(this.random() * (this.height - 4));
      const reach = length + 8; // body behind the head plus a clear run ahead
      const start = 1 + Math.floor(this.random() * (this.width - reach - 2));
      const headX = dir === 'right' ? start + length - 1 : start + reach - length;
      let clear = true;
      for (let x = start; x < start + reach && clear; x++) clear = !taken.has(this.cell(x, y));
      if (!clear) continue;
      const room = Math.min(Infinity, ...heads.map(([hx, hy]) => Math.abs(hx - headX) + Math.abs(hy - y)));
      if (!best || room > best.room) {
        const body = Array.from({ length }, (_, i) => this.cell(headX - step * i, y));
        best = { room, dir, body };
      }
    }
    if (!best) {
      snake.respawnTicks = TICKS_PER_SECOND; // arena is packed, try again shortly
      return;
    }
    for (const cell of best.body) {
      if (this.food.has(cell)) this.setFood(cell, null);
    }
    Object.assign(snake, { alive: true, body: best.body, dir: best.dir, turns: [], grow: 0, respawnTicks: 0 });
    snake.best = Math.max(snake.best, best.body.length);
    this.delta.spawned.push([snake.id, [...best.body]]);
  }

  refillFood() {
    const wanted = 6 + 2 * this.snakes.size;
    for (let missing = wanted - this.food.size; missing > 0; missing--) this.placeFood('food');
  }

  placeFood(kind) {
    const taken = this.occupied();
    for (let attempt = 0; attempt < 40; attempt++) {
      const cell = Math.floor(this.random() * this.width * this.height);
      if (taken.has(cell) || this.food.has(cell) || !this.inside(...this.xy(cell))) continue;
      this.setFood(cell, kind);
      return;
    }
  }

  // Every other body cell becomes food.
  dropFood(body) {
    const taken = this.occupied(body);
    body.forEach((cell, i) => {
      if (i % 2 || taken.has(cell) || this.food.has(cell) || !this.inside(...this.xy(cell))) return;
      this.setFood(cell, 'food');
    });
  }

  // kind null clears the cell. The delta keeps one final value per cell.
  setFood(cell, kind) {
    if (kind) this.food.set(cell, kind);
    else this.food.delete(cell);
    this.changedFood.add(cell);
  }

  // ---- state for clients ----

  occupied(except) {
    const cells = new Set();
    for (const snake of this.snakes.values()) {
      if (snake.body !== except) for (const cell of snake.body) cells.add(cell);
    }
    return cells;
  }

  secondsLeft() {
    return Math.max(0, Math.ceil(this.phaseTicks / TICKS_PER_SECOND));
  }

  // Everything a client needs when it joins or reconnects.
  state() {
    return {
      width: this.width,
      height: this.height,
      phase: this.phase,
      secondsLeft: this.secondsLeft(),
      tickMs: 1000 / TICKS_PER_SECOND,
      respawnSeconds: this.options.respawnSeconds,
      knockout: this.options.knockout,
      inset: this.inset,
      winner: this.winner,
      food: [...this.food].map(([cell, kind]) => [cell, FOOD_CODES[kind]]),
      snakes: [...this.snakes.values()].map((s) => ({ id: s.id, score: s.score, body: [...s.body] })),
      standings: this.phase === 'over' ? this.standings() : null,
    };
  }

  standings() {
    return [...this.snakes.values()]
      .map(({ id, score, best, knockouts, deaths }) => ({ id, score, best, knockouts, deaths }))
      .sort((a, b) => b.score - a.score || b.knockouts - a.knockouts || a.deaths - b.deaths);
  }

  resetDelta() {
    this.delta = { moved: [], spawned: [], crashed: [], left: [], joined: [] };
    this.changedFood = new Set();
    this.sentScores = new Map([...this.snakes.values()].map((s) => [s.id, s.score]));
  }

  takeDelta() {
    const delta = { phase: this.phase, secondsLeft: this.secondsLeft() };
    if (this.inset) delta.inset = this.inset;
    for (const [key, list] of Object.entries(this.delta)) if (list.length) delta[key] = list;
    if (this.changedFood.size) {
      delta.food = [...this.changedFood].map((cell) => [cell, FOOD_CODES[this.food.get(cell)] ?? 0]);
    }
    const scores = [...this.snakes.values()]
      .filter((s) => this.sentScores.get(s.id) !== s.score)
      .map((s) => [s.id, s.score]);
    if (scores.length) delta.scores = scores;
    if (this.phase === 'over') {
      delta.standings = this.standings();
      delta.winner = this.winner;
    }
    this.resetDelta();
    return delta;
  }

  cell(x, y) { return y * this.width + x; }
  xy(cell) { return [cell % this.width, Math.floor(cell / this.width)]; }
}
