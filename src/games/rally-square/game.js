import {
  CORNER, MAX_SPEED, PADDLE_SPEED, ROWS, SIZE, START_SPEED,
  clampPaddle, moveBall, paddleLength, rotate, rowDepth, toLocal,
} from '../../../public/games/rally-square/rules.js';

const STEP_MS = 33;
const DT = STEP_MS / 1000;
const COUNTDOWN = 4;
const SHOW_WINNER = 5;
const SERVE_DELAY = 1.1;
const BOT_SPEED = 420;
const BOT_ERROR = 1.6; // in paddle lengths, at full ball speed

/**
 * Rally Square: team Pong on a square court, one match on the clock.
 * See docs/adding-a-game.md for the interface that the room expects.
 */
export class RallySquare {
  static id = 'rally-square';
  static title = 'Rally Square';
  static minPlayers = 1; // a stand-in bot defends every empty side
  static bots = true;
  static defaults = { minutes: 3, teams: 'auto' };

  static cleanOptions(options) {
    const { defaults } = RallySquare;
    return {
      minutes: [2, 3, 5].includes(options?.minutes) ? options.minutes : defaults.minutes,
      teams: ['auto', 2, 4].includes(options?.teams) ? options.teams : defaults.teams,
    };
  }

  stepMs = STEP_MS;

  constructor({ players, options, broadcast, sendTo, finish, random = Math.random }) {
    this.present = players; // () => who is in the room right now
    this.options = options;
    this.broadcast = broadcast;
    this.sendTo = sendTo;
    this.finish = finish;
    this.random = random;

    const starters = shuffle(players(), random).sort((a, b) => a.bot - b.bot); // people first, so they spread evenly
    const four = options.teams === 'auto' ? starters.length > 2 : options.teams === 4;
    this.court = four ? { sides: [0, 1, 2, 3], corner: CORNER } : { sides: [0, 2], corner: 0 };
    this.phase = 'countdown'; // countdown | play | over
    this.clock = COUNTDOWN;
    this.golden = false; // time is up and the lead is tied: the next lead wins
    this.scores = [0, 0, 0, 0];
    this.winner = null;
    this.paddles = [];
    this.balls = [];
    this.nextBall = 1;
    this.serves = 0;
    for (const player of starters) this.#seat(player);
    this.#arrange();
    this.broadcast(this.#sync());
  }

  // ---- people and paddles

  #seat({ id, bot }) {
    const people = (side) => this.paddles.filter((p) => p.side === side && !p.standIn).length;
    // The smallest team gets the newcomer; on a tie, the one that is behind.
    const [side] = [...this.court.sides].sort((a, b) => people(a) - people(b) || this.scores[a] - this.scores[b]);
    this.paddles.push(newPaddle(id, side, { steered: bot }));
  }

  // Rows, lengths and stand-in bots, after anybody came or went.
  #arrange() {
    const { sides, corner } = this.court;
    this.paddles = this.paddles.filter((p) => !p.standIn);
    for (const side of sides) {
      if (!this.paddles.some((p) => p.side === side)) {
        this.paddles.push(newPaddle(`bot-${side}`, side, { steered: true, standIn: true }));
      }
      const team = this.paddles.filter((p) => p.side === side);
      const length = paddleLength(team.length, corner);
      team.forEach((p, i) => {
        p.row = i % ROWS;
        p.length = length;
        p.home = corner + ((SIZE - 2 * corner) * (i + 0.5)) / team.length;
        if (this.phase === 'countdown') p.u = p.to = p.home;
        p.u = clampPaddle(p.u, length, corner);
        p.to = clampPaddle(p.to, length, corner);
      });
    }
  }

  /** input: { to: wanted position along the own wall, n: 0..99, echoed to measure the delay } */
  onInput(playerId, input) {
    const paddle = this.paddles.find((p) => p.id === playerId);
    if (!paddle || !Number.isFinite(input.to)) return;
    paddle.to = clampPaddle(input.to, paddle.length, this.court.corner);
    if (Number.isInteger(input.n) && input.n >= 0 && input.n < 100) paddle.n = input.n;
  }

  onPlayerConnected(playerId) {
    if (this.paddles.some((p) => p.id === playerId)) {
      this.sendTo(playerId, this.#sync());
      return;
    }
    this.#seat({ id: playerId, bot: false });
    this.#arrange();
    this.broadcast(this.#sync());
  }

  /** A screen that only watches, such as a projector. */
  onScreenConnected(screenId) {
    this.sendTo(screenId, this.#sync());
  }

  onPlayerRemoved(playerId) {
    this.paddles = this.paddles.filter((p) => p.id !== playerId);
    this.#arrange();
    this.broadcast(this.#sync());
  }

  // ---- the match

  step() {
    this.clock = Math.max(0, this.clock - DT);
    if (this.phase === 'over') {
      if (this.clock === 0) this.finish(this.#standings());
      return;
    }
    this.#movePaddles();
    if (this.phase === 'countdown') {
      if (this.clock === 0) {
        this.phase = 'play';
        this.clock = this.options.minutes * 60;
        this.broadcast(this.#sync());
      }
    } else {
      this.#moveBalls();
      if (this.phase === 'play' && this.clock === 0 && !this.golden) {
        this.golden = true;
        if (!this.#endIfDecided()) this.broadcast(this.#sync());
      }
    }
    if (this.phase !== 'over') this.broadcast(this.#update());
  }

  #movePaddles() {
    // A bot also holds the paddle of somebody who lost the connection.
    const online = new Set(this.present().filter((p) => !p.bot).map((p) => p.id));
    const isBot = (p) => p.steered || !online.has(p.id);
    for (const side of this.court.sides) this.#steer(side, this.paddles.filter((p) => p.side === side && isBot(p)));
    for (const p of this.paddles) {
      const reach = (isBot(p) ? BOT_SPEED : PADDLE_SPEED) * DT;
      p.u += Math.max(-reach, Math.min(reach, p.to - p.u));
    }
  }

  #moveBalls() {
    // One ball for a few players, up to four when everybody is in.
    const wanted = Math.min(4, 1 + Math.floor(this.paddles.filter((p) => !p.standIn).length / 5));
    while (this.balls.length < wanted) this.#serve(this.balls.length);

    for (const ball of [...this.balls]) {
      if (ball.wait > 0) { ball.wait = Math.max(0, ball.wait - DT); continue; }
      const { hits, out } = moveBall(ball, DT, this.paddles, this.court);
      for (const id of hits) this.paddles.find((p) => p.id === id).saves++;
      if (out !== null) this.#goal(ball, out);
      if (this.phase === 'over') return;
    }
  }

  // Balls start in the middle, towards each team in turn.
  #serve(delay) {
    const side = this.court.sides[this.serves++ % this.court.sides.length];
    const angle = (this.random() - 0.5) * 0.9;
    const [vx, vy] = rotate(Math.sin(angle) * START_SPEED, Math.cos(angle) * START_SPEED, side);
    this.balls.push({ id: this.nextBall++, x: SIZE / 2, y: SIZE / 2, vx, vy, last: null, wait: SERVE_DELAY + delay });
  }

  // The team that played the ball last scores. If that was the defending team
  // itself, or nobody, every other team scores.
  #goal(ball, side) {
    const scorers = ball.last !== null && ball.last !== side
      ? [ball.last]
      : this.court.sides.filter((s) => s !== side);
    for (const s of scorers) this.scores[s]++;
    this.balls.splice(this.balls.indexOf(ball), 1);
    const goal = { side, scorers };
    if (!this.golden || !this.#endIfDecided(goal)) this.broadcast({ ...this.#sync(), goal });
  }

  #endIfDecided(goal) {
    const best = Math.max(...this.scores);
    const leaders = this.court.sides.filter((s) => this.scores[s] === best);
    if (leaders.length > 1) return false;
    this.phase = 'over';
    this.clock = SHOW_WINNER;
    [this.winner] = leaders;
    this.balls = [];
    this.broadcast({ ...this.#sync(), goal });
    return true;
  }

  // Everybody gets the points of their team, so teammates share a place.
  #standings() {
    return this.paddles
      .filter((p) => !p.standIn)
      .sort((a, b) => this.scores[b.side] - this.scores[a.side])
      .map((p) => ({ id: p.id, score: this.scores[p.side] }));
  }

  // The bots of a team share the work: the nearest free one goes for each ball
  // on its way, soonest first, and the others return to their own spot.
  #steer(side, bots) {
    const { corner } = this.court;
    const incoming = [];
    for (const ball of this.balls) {
      if (ball.wait > 0) continue;
      const [u, d] = toLocal(side, ball.x, ball.y);
      const [vu, towards] = rotate(ball.vx, ball.vy, -side);
      const time = (d - rowDepth(0)) / towards;
      if (towards > 0 && time > 0) incoming.push({ ball, time, u: u + vu * Math.min(time, 0.6) });
    }
    incoming.sort((x, y) => x.time - y.time);
    const free = new Set(bots);
    for (const { ball, u } of incoming) {
      const [bot] = [...free].sort((x, y) => Math.abs(x.u - u) - Math.abs(y.u - u));
      if (!bot) break;
      free.delete(bot);
      // A steady error per approach keeps bots beatable, more so with fast balls.
      const speed = Math.hypot(ball.vx, ball.vy) / MAX_SPEED;
      const error = Math.sin(ball.id * 7 + (ball.last ?? 5) * 3 + side + bot.row * 2) * BOT_ERROR * speed;
      bot.to = clampPaddle(u + error * bot.length, bot.length, corner);
    }
    for (const bot of free) bot.to = bot.home;
  }

  // ---- messages

  // Everything except what moves. Sent when something in it changes.
  #sync() {
    return {
      k: 'sync',
      phase: this.phase,
      clock: round(this.clock),
      golden: this.golden,
      court: this.court,
      scores: this.scores,
      winner: this.winner,
      paddles: this.paddles.map(({ id, side, row, length, saves, u, standIn }) => ({ id, side, row, length, saves, u: Math.round(u), standIn })),
    };
  }

  // What moves, 30 times a second. Paddles are in the order of the last sync.
  #update() {
    return {
      k: 'u',
      c: round(this.clock),
      b: this.balls.map((b) => [b.id, round(b.x), round(b.y), Math.round(b.vx), Math.round(b.vy), b.last, round(b.wait)]),
      p: this.paddles.map((p) => Math.round(p.u)),
      n: this.paddles.map((p) => p.n),
    };
  }
}

const round = (value) => Math.round(value * 10) / 10;

const newPaddle = (id, side, { steered = false, standIn = false } = {}) =>
  ({ id, side, steered, standIn, row: 0, length: 0, home: SIZE / 2, u: SIZE / 2, to: SIZE / 2, saves: 0, n: 0 });

function shuffle(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
