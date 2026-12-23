import { Dish, radiusOf } from './dish.js';
import { steerBot } from './bots.js';

const STEP_MS = 50;
const COUNTDOWN_TICKS = 3000 / STEP_MS;
const OVER_TICKS = 5000 / STEP_MS;
const BOARD_EVERY = 10; // ticks
const BOT_EVERY = 4;
const MINUTES = [2, 4, 6];
const VIEW_MARGIN = 1.65; // screens up to about 2.7:1 see everything they show

/**
 * One match of Petri Party: a single timed round. Whoever is eaten comes back
 * small, and the score is the biggest size a player reached.
 * See src/games/index.js for the interface that the room expects.
 */
export class PetriParty {
  static id = 'petri-party';
  static title = 'Petri Party';
  static minPlayers = 2;
  static bots = true;
  static defaults = { minutes: 4 };

  static cleanOptions(options) {
    return { minutes: MINUTES.includes(options?.minutes) ? options.minutes : PetriParty.defaults.minutes };
  }

  stepMs = STEP_MS;

  constructor({ players, options, broadcast, sendTo, finish, random = Math.random }) {
    this.players = players; // () => current players of the room
    this.broadcast = broadcast;
    this.sendTo = sendTo;
    this.finish = finish;
    this.random = random;
    this.tick = 0;
    this.phase = 'countdown';
    this.ticksLeft = COUNTDOWN_TICKS;
    this.playTicks = (options.minutes * 60_000) / STEP_MS;
    this.bots = new Set();
    this.people = new Set();
    this.screens = new Set(); // big screens, which watch the whole dish
    this.lastSpot = new Map(); // where to look while a player is out
    const starters = players();
    this.dish = new Dish(starters.length, { random });
    for (const p of starters) this.#seat(p);
    this.broadcast(this.#sync());
    this.#sendCells();
  }

  #seat({ id, bot }) {
    this.dish.addPlayer(id);
    (bot ? this.bots : this.people).add(id);
  }

  // Everything that later messages only change. Cells come with every tick.
  #sync() {
    return {
      k: 'sync',
      step: STEP_MS,
      radius: this.dish.radius,
      phase: this.phase,
      ms: this.ticksLeft * STEP_MS,
      food: this.dish.food.flatMap((f) => (f ? [f.x, f.y] : [null, null])),
      spores: this.dish.spores.flatMap((s) => [s.x, s.y]),
      board: this.#board(),
    };
  }

  // [id, best size, current size] for every player, best first.
  #board() {
    return [...this.dish.players.values()]
      .sort((a, b) => b.best - a.best)
      .map((p) => [p.id, Math.floor(p.best), Math.floor(this.dish.massOf(p.id))]);
  }

  // Each player only gets the cells around them. That saves bandwidth and
  // keeps a modified browser from seeing the whole dish.
  #sendCells() {
    const shapes = this.dish.cells.map((c) => ({
      x: c.x, y: c.y, r: radiusOf(c.mass),
      data: [c.id, c.owner, Math.round(c.x), Math.round(c.y), Math.round(radiusOf(c.mass)), this.dish.isShielded(c) ? 1 : 0],
    }));
    for (const id of this.people) {
      const { x, y, view } = this.#eyeOf(id);
      const reach = view * VIEW_MARGIN;
      const cells = [];
      for (const s of shapes) {
        if (Math.abs(s.x - x) < reach + s.r && Math.abs(s.y - y) < reach + s.r) cells.push(...s.data);
      }
      this.sendTo(id, { k: 'cells', n: this.tick, x: Math.round(x), y: Math.round(y), v: Math.round(view), c: cells });
    }
    if (!this.screens.size) return;
    const everything = { k: 'cells', n: this.tick, x: 0, y: 0, v: this.dish.radius, c: shapes.flatMap((s) => s.data) };
    for (const id of this.screens) this.sendTo(id, everything);
  }

  // Middle of the screen and half the side of the square it covers. Bigger
  // players see further; someone who is out watches whoever ate them.
  #eyeOf(id) {
    const last = this.lastSpot.get(id) ?? { x: 0, y: 0, view: 480 };
    const own = this.dish.centreOf(id);
    if (own) {
      let spread = 0;
      for (const c of this.dish.cells) {
        if (c.owner === id) spread = Math.max(spread, Math.hypot(c.x - own.x, c.y - own.y) + radiusOf(c.mass));
      }
      const wanted = 400 + 1.6 * radiusOf(own.mass) + 0.4 * spread;
      const eye = { x: own.x, y: own.y, view: last.view + (wanted - last.view) * 0.08 };
      this.lastSpot.set(id, eye);
      return eye;
    }
    const eater = this.dish.centreOf(this.dish.players.get(id)?.eatenBy);
    if (eater) { last.x += (eater.x - last.x) * 0.2; last.y += (eater.y - last.y) * 0.2; }
    return last;
  }

  step() {
    this.tick++;
    if (this.phase === 'over') {
      if (--this.ticksLeft <= 0) this.finish(this.#standings());
      return;
    }
    if (this.phase === 'countdown') {
      if (--this.ticksLeft > 0) return;
      this.phase = 'playing';
      this.ticksLeft = this.playTicks;
      this.broadcast({ k: 'go', ms: this.ticksLeft * STEP_MS });
      return;
    }

    if (this.tick % BOARD_EVERY === 0) this.#stopAbsent();
    let n = 0;
    for (const id of this.bots) if ((this.tick + n++) % BOT_EVERY === 0) steerBot(this.dish, id, this.random);

    const { foodAdded, foodGone, spores, eaten } = this.dish.step(STEP_MS / 1000);
    if (foodAdded.length || foodGone.length || spores.length) this.#sendFood(foodAdded, foodGone, spores);
    this.#sendCells();
    for (const { id, by } of eaten) this.broadcast({ k: 'eaten', id, by });
    this.ticksLeft--;
    if (this.ticksLeft <= 0) return this.#end();
    if (this.tick % BOARD_EVERY === 0) this.broadcast({ k: 'board', ms: this.ticksLeft * STEP_MS, board: this.#board() });
  }

  // Added crumbs come first: one may be eaten in the tick it appeared.
  #sendFood(added, gone, spores) {
    const message = { k: 'food' };
    if (added.length) {
      message.add = added.flatMap((slot) => {
        const f = this.dish.food[slot];
        return f ? [slot, f.x, f.y] : [];
      });
    }
    if (gone.length) message.del = gone;
    if (spores.length) message.sp = spores.flatMap((i) => [i, this.dish.spores[i].x, this.dish.spores[i].y]);
    this.broadcast(message);
  }

  // Cells of people who lost their connection stay put instead of racing on.
  #stopAbsent() {
    const present = new Set(this.players().map((p) => p.id));
    for (const id of this.people) if (!present.has(id)) this.dish.aim(id, 0, 0);
  }

  #end() {
    this.phase = 'over';
    this.ticksLeft = OVER_TICKS;
    this.broadcast({ k: 'over', board: this.#board() });
  }

  #standings() {
    return this.#board().map(([id, score]) => ({ id, score }));
  }

  onInput(playerId, input) {
    if (this.phase === 'over') return;
    if (input.split === true) {
      if (this.phase === 'playing') this.dish.split(playerId);
    } else {
      this.dish.aim(playerId, input.x, input.y);
    }
  }

  /** A player joined or came back while the match is running. */
  onPlayerConnected(playerId) {
    if (this.phase !== 'over') this.#seat({ id: playerId, bot: false });
    this.sendTo(playerId, this.#sync());
    this.#sendCells();
  }

  /** A big screen started watching. It is no player and sees everything. */
  onScreenConnected(screenId) {
    this.screens.add(screenId);
    this.sendTo(screenId, this.#sync());
    this.#sendCells();
  }

  /** A player left for good, and their cells with them. */
  onPlayerRemoved(playerId) {
    this.dish.removePlayer(playerId);
    this.bots.delete(playerId);
    this.people.delete(playerId);
    this.lastSpot.delete(playerId);
  }
}
