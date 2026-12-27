import {
  CATCH_PAY, ERRAND_MS, MISS_COST, OUT_MS, REACH, REST_MS, STAND, STEP_MS, LOOKS, figuresFor, payFor, placeAt,
} from '../../../public/games/crowd-cover/rules.js';
import { BotPlayer } from './bots.js';
import { Crowd } from './crowd.js';
import { Watcher } from './watcher.js';

const ticks = (ms) => Math.round(ms / STEP_MS);
const SECOND = ticks(1000);
const COUNTDOWN = ticks(12_000);
const OVER = ticks(9000);
const MINUTES = [3, 4, 6];
const IDLE = ticks(20_000); // then the figure wanders on by itself
const LEAVES_AFTER = ticks(2600); // an unmasked figure stays visible this long
const CALL_WARNING = ticks(3000);
const FREEZE = ticks(4500);
const GATHER = ticks(14_000);
const LENIENCY = 30; // the picture in the browser runs a little behind

/**
 * One match of Crowd Cover. Every player steers one figure in a crowd that the
 * computer steers. Who steers which figure is told to that player alone: all
 * that is broadcast is what the whole crowd does, in the same form for everybody.
 * See docs/adding-a-game.md for the interface that the room expects.
 */
export class CrowdCover {
  static id = 'crowd-cover';
  static title = 'Crowd Cover';
  static minPlayers = 2;
  static bots = true;
  static defaults = { minutes: 4 };

  static cleanOptions(options) {
    return { minutes: MINUTES.includes(options?.minutes) ? options.minutes : CrowdCover.defaults.minutes };
  }

  stepMs = STEP_MS;

  constructor({ players, options, broadcast, sendTo, finish, random = Math.random }) {
    this.players = players;
    this.broadcast = broadcast;
    this.sendTo = sendTo;
    this.finish = finish;
    this.random = random;
    this.tick = 0;
    this.phase = 'countdown';
    this.left = COUNTDOWN;
    this.playTicks = ticks(options.minutes * 60_000);
    this.call = null; // { kind, place, from, until }
    this.nextCall = ticks(20_000);
    this.seats = new Map();
    const starters = players();
    this.crowd = new Crowd(figuresFor(starters.length), random);
    this.watcher = new Watcher(this.crowd.square, this.crowd.figures);
    this.looks = this.#shuffled(LOOKS);
    this.nextLook = 0;
    this.lookOf = this.crowd.figures.map(() => this.#newLook());
    for (const p of starters) this.#seat(p);
    this.broadcast(this.#sync());
    for (const seat of this.seats.values()) this.#tell(seat);
  }

  #shuffled(n) {
    const list = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  #newLook() { return this.looks[this.nextLook++ % this.looks.length]; }

  #seat({ id, bot }) {
    const seat = {
      id, bot: bot ? new BotPlayer(this.random) : null, figure: null, outUntil: 0, by: null, touched: 0,
      errand: null, stood: 0, streak: 0, points: 0, errands: 0, caught: 0, catches: 0, misses: 0, restUntil: 0, away: false,
    };
    this.seats.set(id, seat);
    this.#disguise(seat);
    return seat;
  }

  // ---- disguises

  /** Any computer figure on the square will do. Nothing about it changes. */
  #disguise(seat) {
    const taken = new Set([...this.seats.values()].map((s) => s.figure));
    const free = this.crowd.figures.map((_, i) => i).filter((i) => !taken.has(i) && !this.crowd.figures[i].gone);
    seat.figure = free[Math.floor(this.random() * free.length)] ?? null;
    if (seat.figure === null) { seat.outUntil = this.tick + SECOND; return; } // everybody is taken: try again soon
    seat.outUntil = 0;
    seat.by = null;
    seat.stood = 0;
    this.#newErrand(seat);
  }

  #release(seat) {
    const figure = this.crowd.figures[seat.figure];
    if (figure) figure.steered = false;
    seat.figure = null;
  }

  #newErrand(seat) {
    const f = this.crowd.figures[seat.figure];
    const options = this.crowd.square.places.map((_, i) => i)
      .filter((i) => i !== seat.errand && i !== placeAt(this.crowd.square, f.x, f.y));
    seat.errand = options[Math.floor(this.random() * options.length)];
    seat.stood = 0;
  }

  // From the first input on, a figure does what its player wants. Until then it
  // goes on as it did, so nobody can see when somebody slips into it.
  #take(seat) {
    seat.touched = this.tick;
    const figure = this.crowd.figures[seat.figure];
    if (figure.steered) return figure;
    figure.steered = true;
    if (figure.d === STAND) figure.plan = [];
    else figure.plan = figure.plan.slice(0, 1);
    return figure;
  }

  // ---- messages

  // What everybody may know. Never add anything here that depends on `seats`,
  // apart from names and how often somebody unmasked a player.
  #sync() {
    return {
      k: 'sync',
      n: this.tick + 1,
      phase: this.phase,
      ms: this.left * STEP_MS,
      square: this.crowd.square,
      figures: this.crowd.figures.map((f, i) => [Math.round(f.x), Math.round(f.y), f.d, this.lookOf[i], f.gone ? 1 : 0]),
      board: this.#board(),
      call: this.call && this.#callMessage(),
      ...(this.phase === 'over' && { end: this.#end() }),
    };
  }

  #board() {
    return [...this.seats.values()].map((s) => [s.id, s.catches]).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  }

  // For this player's eyes only.
  #tell(seat, extra) {
    if (seat.bot) return;
    this.sendTo(seat.id, {
      k: 'you',
      figure: seat.figure,
      errand: seat.figure === null ? null : seat.errand,
      pay: payFor(seat.streak),
      points: seat.points,
      rest: Math.max(0, seat.restUntil - this.tick) * STEP_MS,
      out: Math.max(0, seat.outUntil - this.tick) * STEP_MS,
      by: seat.by,
      ...extra,
    });
  }

  #callMessage() {
    const { kind, place, from, until } = this.call;
    return { k: 'call', kind, place, in: (from - this.tick) * STEP_MS, ms: (until - this.tick) * STEP_MS };
  }

  // ---- the clock

  step() {
    this.tick++;
    this.left--;
    if (this.phase === 'over') {
      if (this.left <= 0) this.finish(this.#standings());
      return;
    }
    if (this.phase === 'countdown' && this.left <= 0) {
      this.phase = 'playing';
      this.left = this.playTicks;
      this.nextCall = this.tick + ticks(18_000);
      this.broadcast({ k: 'go', ms: this.left * STEP_MS });
    }
    const playing = this.phase === 'playing';
    if (playing) {
      this.#calls();
      if (this.tick % 3 === 0) this.#playBots();
    }

    const turned = this.crowd.step(this.tick);
    if (turned.length) this.broadcast({ k: 'm', n: this.tick, f: turned.flat() });
    this.watcher.notice(turned, this.tick);
    if (!playing) return;

    const frozen = this.#frozen(1500);
    if (frozen && this.tick % 10 === 0) this.watcher.catchWalkers(0.35);
    if (this.tick % SECOND === 0) { this.watcher.fade(); this.#checkPresence(); }
    for (const seat of this.seats.values()) this.#runSeat(seat);
    this.crowd.figures.forEach((f, i) => { if (f.gone && this.tick >= f.back && !this.#frozen()) this.#replace(i); });
    if (this.left <= 0) this.#over();
  }

  #frozen(sinceMs = 0) {
    return this.call?.kind === 'freeze' && this.tick >= this.call.from + ticks(sinceMs) && this.tick < this.call.until;
  }

  #calls() {
    if (this.call && this.tick >= this.call.until) this.call = null;
    if (this.tick < this.nextCall || this.left < ticks(12_000)) return;
    const freeze = this.lastCall !== 'freeze' || this.random() < 0.35;
    if (freeze) {
      this.call = { kind: 'freeze', from: this.tick + CALL_WARNING, until: this.tick + CALL_WARNING + FREEZE };
      this.crowd.freeze(this.call.from, this.call.until);
    } else {
      const place = Math.floor(this.random() * this.crowd.square.places.length);
      this.call = { kind: 'gather', place, from: this.tick, until: this.tick + GATHER };
      this.crowd.gather(place, this.tick, this.call.until);
    }
    this.lastCall = this.call.kind;
    this.nextCall = this.call.until + ticks(12_000 + this.random() * 10_000);
    this.broadcast(this.#callMessage());
  }

  #playBots() {
    for (const seat of this.seats.values()) {
      if (!seat.bot || seat.figure === null) continue;
      this.#take(seat);
      const target = seat.bot.play({
        seat, crowd: this.crowd, watcher: this.watcher, tick: this.tick, ready: this.tick >= seat.restUntil, frozen: this.#frozen(),
      });
      if (target !== null) this.#unmask(seat, target);
    }
  }

  // Figures of people who are gone or do nothing go on as computer figures.
  #checkPresence() {
    const present = new Set(this.players().map((p) => p.id));
    for (const seat of this.seats.values()) {
      if (!present.has(seat.id)) {
        if (!seat.away) { seat.away = true; this.#release(seat); }
      } else if (seat.figure !== null && !seat.bot && this.tick - seat.touched > IDLE) {
        this.crowd.figures[seat.figure].steered = false;
      }
    }
  }

  #runSeat(seat) {
    if (seat.away) return;
    if (seat.figure === null) {
      if (this.tick < seat.outUntil) return;
      this.#disguise(seat);
      this.#tell(seat);
      return;
    }
    const f = this.crowd.figures[seat.figure];
    const there = f.steered && f.d === STAND && placeAt(this.crowd.square, f.x, f.y) === seat.errand;
    seat.stood = there ? seat.stood + 1 : 0;
    if (seat.stood < ticks(ERRAND_MS)) return;
    const pay = payFor(seat.streak++);
    seat.points += pay;
    seat.errands++;
    this.#newErrand(seat);
    this.#tell(seat, { earned: pay });
  }

  // ---- unmasking

  #unmask(seat, index) {
    const figure = this.crowd.figures[index];
    const own = this.crowd.figures[seat.figure];
    if (!figure || figure.gone || index === seat.figure || this.tick < seat.restUntil) return;
    if (Math.hypot(figure.x - own.x, figure.y - own.y) > REACH + LENIENCY) return;
    seat.restUntil = this.tick + ticks(REST_MS);
    this.watcher.attempt(this.crowd.figures, index);
    const victim = [...this.seats.values()].find((s) => s.figure === index);
    if (!victim) {
      seat.points -= MISS_COST;
      seat.misses++;
      this.watcher.seen[index].suspicion = -2;
      this.broadcast({ k: 'miss', i: index, by: seat.id });
      this.#tell(seat, { earned: -MISS_COST });
      return;
    }
    seat.points += CATCH_PAY;
    seat.catches++;
    victim.caught++;
    victim.streak = 0;
    victim.figure = null;
    victim.by = seat.id;
    victim.outUntil = this.tick + ticks(OUT_MS);
    const [x, y] = [Math.round(figure.x), Math.round(figure.y)];
    this.crowd.remove(index);
    figure.back = this.tick + LEAVES_AFTER;
    this.broadcast({ k: 'hit', i: index, x, y, who: victim.id, by: seat.id, board: this.#board() });
    this.#tell(seat, { earned: CATCH_PAY });
    this.#tell(victim);
  }

  #replace(i) {
    this.crowd.enter(i);
    this.lookOf[i] = this.#newLook();
    this.watcher.forget(i, this.tick);
    const f = this.crowd.figures[i];
    this.broadcast({ k: 'new', n: this.tick + 1, i, x: Math.round(f.x), y: Math.round(f.y), look: this.lookOf[i] });
  }

  // ---- the end

  // The masks come off: now everybody may see who was who.
  #end() {
    return [...this.seats.values()].sort((a, b) => b.points - a.points)
      .map((s) => ({ id: s.id, figure: s.figure, points: s.points, errands: s.errands, catches: s.catches, misses: s.misses, caught: s.caught }));
  }

  #over() {
    this.phase = 'over';
    this.left = OVER;
    this.call = null;
    this.broadcast({
      k: 'over',
      n: this.tick + 1,
      figures: this.crowd.figures.flatMap((f) => [Math.round(f.x), Math.round(f.y)]),
      end: this.#end(),
    });
  }

  #standings() { return this.#end().map(({ id, points }) => ({ id, score: points })); }

  // ---- people

  onInput(playerId, input) {
    const seat = this.seats.get(playerId);
    if (!seat || seat.figure === null || this.phase !== 'playing') return;
    if (Number.isInteger(input.unmask)) {
      this.#take(seat);
      this.#unmask(seat, input.unmask);
    } else if (Number.isInteger(input.d) && input.d >= 0 && input.d <= STAND) {
      this.crowd.head(this.#take(seat), input.d);
    } else if (Number.isFinite(input.x) && Number.isFinite(input.y)) {
      this.crowd.walkTo(this.#take(seat), input.x, input.y);
    }
  }

  /** Somebody joined, or came back after losing the connection. */
  onPlayerConnected(playerId) {
    let seat = this.seats.get(playerId);
    this.sendTo(playerId, this.#sync());
    if (this.phase === 'over') return;
    if (!seat) {
      seat = this.#seat({ id: playerId, bot: false });
      this.broadcast({ k: 'board', board: this.#board() });
    } else if (seat.away) {
      seat.away = false;
      if (this.tick >= seat.outUntil) this.#disguise(seat);
    }
    this.#tell(seat);
  }

  /** A big screen sees the crowd and nothing else. */
  onScreenConnected(screenId) { this.sendTo(screenId, this.#sync()); }

  /** Somebody left for good. Their figure stays in the crowd. */
  onPlayerRemoved(playerId) {
    const seat = this.seats.get(playerId);
    if (!seat) return;
    this.#release(seat);
    this.seats.delete(playerId);
    if (this.phase !== 'over') this.broadcast({ k: 'board', board: this.#board() });
  }
}
