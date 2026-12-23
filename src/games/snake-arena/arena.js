// Snake arena rules. The server runs this; it knows nothing about sockets.
//
// Everybody plays the whole round: a crashed snake turns into food and comes
// back a few seconds later. The best score when the clock runs out wins.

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
};

// How food travels over the wire; 0 means the cell is empty again.
export const FOOD_CODES = { food: 1, golden: 2 };

export const POINTS = { food: 1, golden: 5, knockout: 5 };

// The arena has to feel lively with 2 players and still leave room for 20.
export function arenaSize(playerCount) {
  if (playerCount <= 4) return { width: 48, height: 27 };
  if (playerCount <= 10) return { width: 64, height: 36 };
  return { width: 80, height: 45 };
}

export class SnakeArena {
  constructor({ players = [], random = Math.random, width, height, ...options } = {}) {
    this.options = { ...DEFAULTS, ...options };
    const size = arenaSize(players.length);
    this.width = width ?? size.width;
    this.height = height ?? size.height;
    this.random = random;
    this.phase = 'countdown';
    this.phaseTicks = this.options.countdownSeconds * TICKS_PER_SECOND;
    this.snakes = new Map();
    this.absent = new Set(); // ids of players without a connection: no comeback for now
    this.food = new Map(); // cell -> 'food' | 'golden'
    this.goldenTicks = this.options.goldenEverySeconds * TICKS_PER_SECOND;
    this.resetDelta();
    for (const player of players) this.addPlayer(player.id);
    this.spawnWaiting();
    this.refillFood();
    this.resetDelta();
  }

  // ---- players ----

  // Someone who joins mid-round enters the arena with the next tick.
  addPlayer(id) {
    if (this.snakes.has(id)) return;
    const snake = {
      id, score: 0, best: 0, knockouts: 0, deaths: 0,
      alive: false, body: [], dir: 'right', turns: [], grow: 0, respawnTicks: 1,
    };
    this.snakes.set(id, snake);
  }

  removePlayer(id) {
    const snake = this.snakes.get(id);
    if (!snake) return;
    if (snake.alive) this.dropFood(snake.body);
    this.snakes.delete(id);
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
      if (this.phaseTicks <= 0) {
        this.phase = 'playing';
        this.phaseTicks = this.options.roundSeconds * TICKS_PER_SECOND;
      }
      this.spawnWaiting();
      return this.takeDelta();
    }

    this.moveSnakes();
    this.spawnWaiting();
    if (--this.goldenTicks <= 0) {
      this.goldenTicks = this.options.goldenEverySeconds * TICKS_PER_SECOND;
      this.placeFood('golden');
    }
    this.refillFood();
    if (this.phaseTicks <= 0) this.phase = 'over';
    return this.takeDelta();
  }

  moveSnakes() {
    const movers = [...this.snakes.values()].filter((snake) => snake.alive);
    const nextHeads = new Map();
    for (const snake of movers) {
      if (snake.turns.length) snake.dir = snake.turns.shift();
      const [x, y] = this.xy(snake.body[0]);
      const [dx, dy] = DIRS[snake.dir];
      const nx = x + dx;
      const ny = y + dy;
      const inside = nx >= 0 && ny >= 0 && nx < this.width && ny < this.height;
      nextHeads.set(snake, inside ? this.cell(nx, ny) : null);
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
        snake.score += POINTS[kind];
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
        by.score += POINTS.knockout;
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
    const heads = [...this.snakes.values()].filter((s) => s.alive).map((s) => this.xy(s.body[0]));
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
      if (taken.has(cell) || this.food.has(cell)) continue;
      this.setFood(cell, kind);
      return;
    }
  }

  // Every other body cell becomes food.
  dropFood(body) {
    const taken = this.occupied(body);
    body.forEach((cell, i) => {
      if (i % 2 === 0 && !taken.has(cell) && !this.food.has(cell)) this.setFood(cell, 'food');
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
    this.delta = { moved: [], spawned: [], crashed: [], left: [] };
    this.changedFood = new Set();
    this.sentScores = new Map([...this.snakes.values()].map((s) => [s.id, s.score]));
  }

  takeDelta() {
    const delta = { phase: this.phase, secondsLeft: this.secondsLeft() };
    for (const [key, list] of Object.entries(this.delta)) if (list.length) delta[key] = list;
    if (this.changedFood.size) {
      delta.food = [...this.changedFood].map((cell) => [cell, FOOD_CODES[this.food.get(cell)] ?? 0]);
    }
    const scores = [...this.snakes.values()]
      .filter((s) => this.sentScores.get(s.id) !== s.score)
      .map((s) => [s.id, s.score]);
    if (scores.length) delta.scores = scores;
    if (this.phase === 'over') delta.standings = this.standings();
    this.resetDelta();
    return delta;
  }

  cell(x, y) { return y * this.width + x; }
  xy(cell) { return [cell % this.width, Math.floor(cell / this.width)]; }
}
