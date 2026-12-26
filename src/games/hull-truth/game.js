import {
  ROOMS, consoleNear, createDeck, roomsFor, sees, walk,
} from '../../../public/games/hull-truth/deck.js';
import { Bot } from './bots.js';

const STEP_MS = 50;
const ticks = (seconds) => Math.round((seconds * 1000) / STEP_MS);
const BRIEF_TICKS = ticks(15);
const SHIFT_TICKS = ticks(70);
const VERDICT_TICKS = ticks(9);
const OVER_TICKS = ticks(14);
const ALL_VOTED_TICKS = ticks(4); // time to change one's mind
const FUSE_TICKS = ticks(20);
const RIG_PAUSE_TICKS = ticks(16);
const DARK_TICKS = ticks(12);
const WISH_TICKS = ticks(0.4);
const MIN_WORK_TICKS = ticks(2); // nobody is faster than this by hand

const BLAST = 72; // hull lost if every traitor lands one blast per shift, over the whole match
const FAULTS = 0.075; // new faults per person and second
const DRAIN = 0.6; // hull lost per second and open fault per person, spread over the shifts

/**
 * The crew repairs the ship until it is home, a few of them secretly rig the
 * consoles. After each shift all talk and may lock somebody up.
 * See docs/adding-a-game.md for the interface.
 *
 * Who is a traitor, what is rigged and who is where must reach only those who
 * may know. Whatever is broadcast, or sent to a big screen, is public. Messages:
 *   state   everything public
 *   ship    hull and consoles, during a shift: '0' works, '1' is broken
 *   event   for the ticker: a blast, a rig found, or the lights
 *   say     a line from a bot in a meeting
 *   secret  for one player: the role, and what traitors need to know
 *   job     for one player: the console being worked on, or null
 *   f       for one player: whom this player sees, [seat, x * 20, y * 20, console or -1]
 */
export class HullTruth {
  static id = 'hull-truth';
  static title = 'Hull Truth';
  static minPlayers = 4;
  static bots = true;
  static defaults = { traitors: 2, shifts: 4, talk: 90 };

  static cleanOptions(options) {
    const pick = (key, allowed) => (allowed.includes(options?.[key]) ? options[key] : HullTruth.defaults[key]);
    return { traitors: pick('traitors', [1, 2, 3]), shifts: pick('shifts', [3, 4, 5]), talk: pick('talk', [60, 90, 120, 180]) };
  }

  stepMs = STEP_MS;

  constructor({ players, options, broadcast, sendTo, finish, random = Math.random }) {
    Object.assign(this, { players, options, broadcast, sendTo, finish, random });
    const crew = players();
    this.names = new Map();
    this.deck = createDeck(roomsFor(crew.length));
    this.ways = new Map();
    this.consoles = this.deck.consoles.map(() => ({ broken: false, rig: null }));
    // A longer list for a larger crew: one report alone must not convict anybody.
    this.listSize = Math.max(3, Math.min(5, Math.round(crew.length / 4) + 1));
    this.seats = [];
    for (const player of crew) this.#seat(player);
    this.traitorCount = Math.min(options.traitors, Math.max(1, Math.floor((crew.length - 1) / 3)));
    const pool = [...this.seats];
    for (let i = 0; i < this.traitorCount; i++) {
      pool.splice(Math.floor(random() * pool.length), 1)[0].role = 'traitor';
    }
    this.blast = BLAST / options.shifts / this.traitorCount;
    this.hull = 100;
    this.shift = 1;
    this.reports = []; // { shift, room, kind: 'blast' or 'found', who: ids, by }
    this.votes = new Map();
    this.dark = 0;
    this.tick = 0;
    this.#gather();
    this.#enter('brief', BRIEF_TICKS);
    for (const seat of this.seats) this.#tell(seat);
  }

  #seat({ id, name, bot }) {
    const seat = {
      id, role: 'crew', jailed: false, gone: false, x: 0, y: 0, hx: 0, hy: 0,
      work: null, wish: null, rigPause: 0, repairs: 0, blasts: 0, goodVotes: 0, lastFrame: '',
    };
    seat.bot = bot ? new Bot(this, seat) : null;
    this.names.set(id, name);
    this.seats.push(seat);
    return seat;
  }

  // ---- small questions, also asked by the bots

  bots() { return this.seats.filter((s) => s.bot && !s.gone).map((s) => s.bot); }
  isFree(seat) { return !seat.gone && !seat.jailed; }
  nameOf(id) { return this.names.get(id); }
  roomName(room) { return ROOMS[room].name; }
  workerAt(index) { return this.seats.find((s) => !s.gone && s.work?.console === index); }
  #find(id) { return this.seats.find((s) => s.id === id && !s.gone); }

  canRig(seat) { return seat.role === 'traitor' && this.isFree(seat) && seat.rigPause === 0; }

  /** Who worked in a room last, in this shift, at most as many as fit on a report. */
  lastWorkers(room, except) {
    return this.logs[room].filter((id) => id !== except).slice(-this.listSize);
  }

  // ---- the course of a match

  #enter(phase, duration) {
    this.phase = phase;
    this.ticksLeft = this.duration = duration;
    this.broadcast(this.#state());
  }

  // Everybody starts a shift in the galley, in a circle.
  #gather() {
    this.logs = ROOMS.map(() => []);
    const { x, y, w, h } = ROOMS[0];
    this.seats.forEach((seat, i) => {
      const angle = (i / this.seats.length) * 2 * Math.PI;
      Object.assign(seat, { x: x + w / 2 + Math.cos(angle) * 3, y: y + h / 2 + Math.sin(angle) * 2.6, hx: 0, hy: 0, work: null, wish: null, lastFrame: '' });
      seat.bot?.rest();
    });
  }

  #startShift() {
    this.#gather();
    this.lightsUsed = false;
    this.dark = 0;
    this.#enter('shift', SHIFT_TICKS);
    this.#tellTraitors();
    this.#sendFrames();
  }

  #startTalk() {
    for (const seat of this.seats) this.#stopWork(seat);
    this.dark = 0;
    this.votes = new Map();
    this.verdict = null;
    for (const bot of this.bots()) bot.planTalk();
    this.#enter('talk', ticks(this.options.talk));
  }

  #startVerdict() {
    const counts = new Map();
    for (const target of this.votes.values()) counts.set(target, (counts.get(target) ?? 0) + 1);
    const most = Math.max(0, ...counts.values());
    const leaders = [...counts].filter(([, n]) => n === most).map(([target]) => target);
    // A tie, or most votes for nobody, and everybody stays free.
    const out = leaders.length === 1 && leaders[0] !== null ? this.#find(leaders[0]) : undefined;
    for (const [from, target] of this.votes) {
      const voter = this.#find(from);
      if (voter?.role === 'crew' && this.#find(target)?.role === 'traitor') voter.goodVotes++;
    }
    if (out) out.jailed = true;
    this.verdict = { votes: [...this.votes], out: out?.id ?? null, role: out?.role ?? null };
    this.#enter('verdict', VERDICT_TICKS);
  }

  #winner() {
    const free = (role) => this.seats.filter((s) => s.role === role && this.isFree(s)).length;
    if (free('traitor') === 0) return 'crew';
    if (this.hull <= 0 || free('crew') <= free('traitor')) return 'traitors';
    return null;
  }

  #end(winner) {
    this.winner = winner;
    this.#enter('over', OVER_TICKS);
  }

  step() {
    this.tick++;
    this.ticksLeft--;
    const over = this.ticksLeft <= 0;
    switch (this.phase) {
      case 'brief':
        if (over) this.#startShift();
        return;
      case 'shift': {
        this.#stepShift();
        const winner = this.#winner();
        if (winner) this.#end(winner);
        else if (over) this.#startTalk();
        return;
      }
      case 'talk':
        for (const { bot } of this.#voters()) bot?.talk();
        if (over) this.#startVerdict();
        return;
      case 'verdict': {
        if (!over) return;
        const winner = this.#winner() ?? (this.shift === this.options.shifts ? 'crew' : null);
        if (winner) return this.#end(winner);
        this.shift++;
        return this.#startShift();
      }
      case 'over':
        if (over) this.finish(this.#standings());
    }
  }

  #stepShift() {
    const here = new Set(this.players().map((p) => p.id));
    for (const seat of this.seats) {
      if (seat.gone) continue;
      if (seat.rigPause > 0) seat.rigPause--;
      if (!here.has(seat.id)) { this.#stopWork(seat); seat.hx = seat.hy = 0; continue; }
      seat.bot?.step();
      if (seat.work) {
        if (seat.work.doneAt !== null && this.tick >= seat.work.doneAt) this.complete(seat);
      } else if (seat.hx || seat.hy) walk(this.deck, seat, seat.hx, seat.hy, STEP_MS / 1000);
      // On the player's own screen this body is a little ahead: wait for it to arrive.
      const { wish } = seat;
      if (wish && (this.begin(seat, wish.console, wish.rig) || this.tick >= wish.until)) seat.wish = null;
    }
    this.#stepConsoles();
    if (this.dark > 0) this.dark--;
    if (this.tick % 2 === 0) this.#sendFrames();
  }

  #stepConsoles() {
    const crew = Math.max(4, this.seats.filter((s) => !s.gone).length);
    const pace = 0.85 + 0.15 * this.shift; // it gets harder
    if (this.random() < (FAULTS * crew * pace * STEP_MS) / 1000) {
      const healthy = this.consoles.filter((c, i) => !c.broken && !c.rig && !this.workerAt(i));
      if (healthy.length > this.consoles.length * 0.35) {
        healthy[Math.floor(this.random() * healthy.length)].broken = true;
      }
    }
    this.consoles.forEach((c, i) => {
      if (!c.rig || --c.rig.fuse > 0) return;
      const { who, by } = c.rig;
      const { room } = this.deck.consoles[i];
      c.rig = null;
      c.broken = true;
      this.hull -= this.blast;
      const culprit = this.#find(by);
      if (culprit) culprit.blasts++;
      this.reports.push({ shift: this.shift, room, kind: 'blast', who });
      this.broadcast({ k: 'event', event: 'blast', console: i });
      this.#tellTraitors();
    });
    const open = this.consoles.filter((c) => c.broken).length;
    this.hull = Math.max(0, this.hull - ((open / crew) * DRAIN * STEP_MS) / 1000 / this.options.shifts);
    this.#sendShip();
  }

  // ---- working at a console

  begin(seat, index, rig) {
    if (this.phase !== 'shift' || seat.work || consoleNear(this.deck, seat) !== index || this.workerAt(index)) return false;
    if (seat.jailed && seat.role === 'traitor') return false;
    if (rig && !this.canRig(seat)) return false;
    seat.work = { console: index, rig: Boolean(rig), since: this.tick, doneAt: null };
    seat.hx = seat.hy = 0;
    this.sendTo(seat.id, { k: 'job', console: index });
    return true;
  }

  /** The work is done. From the outside, a repair and a sabotage look the same. */
  complete(seat) {
    const { console: index, rig } = seat.work;
    const c = this.consoles[index];
    const { room } = this.deck.consoles[index];
    this.#stopWork(seat, true);
    if (!seat.jailed) this.logs[room] = [...this.logs[room].filter((id) => id !== seat.id), seat.id];
    c.broken = false;
    if (rig) {
      // In the order of the seats: the last one in the log is the culprit.
      const who = this.seats.map((s) => s.id).filter((id) => this.lastWorkers(room).includes(id));
      c.rig ??= { fuse: FUSE_TICKS, who, by: seat.id };
      seat.rigPause = RIG_PAUSE_TICKS;
    } else {
      seat.repairs++;
      if (c.rig) {
        this.reports.push({ shift: this.shift, room, kind: 'found', who: c.rig.who, by: seat.id });
        this.broadcast({ k: 'event', event: 'found', console: index, by: seat.id });
        c.rig = null;
      }
    }
    this.#sendShip();
    this.#tellTraitors();
  }

  #stopWork(seat, done = false) {
    if (!seat.work) return;
    seat.work = null;
    this.sendTo(seat.id, { k: 'job', console: null, done });
  }

  // ---- talking and voting

  #voters() {
    const here = new Set(this.players().map((p) => p.id));
    return this.seats.filter((s) => this.isFree(s) && here.has(s.id));
  }

  /** target: an id, or null for nobody. */
  castVote(seat, target) {
    if (this.phase !== 'talk' || !this.isFree(seat)) return;
    if (target !== null && (target === seat.id || !this.seats.some((s) => s.id === target && this.isFree(s)))) return;
    this.votes.set(seat.id, target);
    if (this.#voters().every((s) => this.votes.has(s.id))) this.ticksLeft = Math.min(this.ticksLeft, ALL_VOTED_TICKS);
    this.broadcast(this.#state());
  }

  say(seat, text) {
    this.broadcast({ k: 'say', by: seat.id, text });
  }

  #standings() {
    const score = (s) => {
      const won = (s.role === 'traitor') === (this.winner === 'traitors');
      return (won ? 100 : 0) + (s.role === 'traitor'
        ? Math.min(50, s.blasts * 10)
        : Math.min(30, s.repairs) + Math.min(20, s.goodVotes * 10));
    };
    return this.seats.filter((s) => !s.gone).map((s) => ({ id: s.id, score: score(s) })).sort((a, b) => b.score - a.score);
  }

  // ---- who may see what

  #ship() {
    return { hull: Math.ceil(this.hull), consoles: this.consoles.map((c) => (c.broken ? 1 : 0)).join('') };
  }

  #state() {
    const state = {
      k: 'state',
      phase: this.phase,
      ms: Math.max(0, this.ticksLeft) * STEP_MS,
      total: this.duration * STEP_MS,
      shift: this.shift,
      shifts: this.options.shifts,
      open: this.deck.open,
      seats: this.seats.map((s) => s.id),
      gone: this.seats.filter((s) => s.gone).map((s) => s.id),
      jailed: this.seats.filter((s) => s.jailed).map((s) => [s.id, s.role]),
      traitors: this.traitorCount,
      listSize: this.listSize,
      dark: this.dark * STEP_MS,
      ...this.#ship(),
    };
    if (this.phase !== 'brief' && this.phase !== 'shift') state.reports = this.reports;
    if (this.phase === 'talk') state.voted = [...this.votes.keys()]; // whom, is only shown at the end
    if (this.phase === 'verdict') state.verdict = this.verdict;
    if (this.phase === 'over') {
      state.winner = this.winner;
      state.culprits = this.seats.filter((s) => s.role === 'traitor').map((s) => s.id);
    }
    return state;
  }

  #sendShip() {
    const ship = this.#ship();
    const text = `${ship.hull} ${ship.consoles}`;
    if (text === this.lastShip) return;
    this.lastShip = text;
    this.broadcast({ k: 'ship', ...ship });
  }

  #tell(seat) {
    const secret = { k: 'secret', role: seat.role };
    if (seat.role === 'traitor') {
      secret.mates = this.seats.filter((s) => s.role === 'traitor' && s !== seat).map((s) => s.id);
      secret.rigged = this.consoles.flatMap((c, i) => (c.rig ? [i] : []));
      secret.cover = this.logs.map((_, room) => this.lastWorkers(room, seat.id));
      secret.pause = seat.rigPause * STEP_MS;
      secret.lights = !this.lightsUsed;
    }
    this.sendTo(seat.id, secret);
  }

  #tellTraitors() {
    for (const seat of this.seats) if (seat.role === 'traitor' && !seat.gone) this.#tell(seat);
  }

  #sendFrames() {
    for (const seat of this.seats) {
      if (seat.gone || seat.bot) continue;
      const dark = this.dark > 0 && seat.role === 'crew';
      const p = this.seats.flatMap((s, i) => (!s.gone && (s === seat || sees(this.deck, seat, s, dark))
        ? [[i, Math.round(s.x * 20), Math.round(s.y * 20), s.work?.console ?? -1]] : []));
      const frame = JSON.stringify(p);
      if (frame === seat.lastFrame) continue;
      seat.lastFrame = frame;
      this.sendTo(seat.id, { k: 'f', p });
    }
  }

  // ---- what players do

  onInput(playerId, input) {
    const seat = this.#find(playerId);
    if (!seat) return;
    if ('vote' in input) return this.castVote(seat, input.vote);
    if (this.phase !== 'shift') return;
    if (Number.isFinite(input.x) && Number.isFinite(input.y)) {
      if (seat.work) return;
      const length = Math.max(1, Math.hypot(input.x, input.y));
      seat.hx = input.x / length;
      seat.hy = input.y / length;
    } else if (Number.isInteger(input.work)) {
      seat.wish = { console: input.work, rig: input.rig === true, until: this.tick + WISH_TICKS };
    } else if (input.done === true && seat.work) {
      seat.work.doneAt ??= Math.max(this.tick, seat.work.since + MIN_WORK_TICKS);
    } else if (input.leave === true) {
      this.#stopWork(seat);
    } else if (input.lights === true && seat.role === 'traitor' && !this.lightsUsed) {
      // Also from the brig, so that a caught traitor still has something to do.
      this.lightsUsed = true;
      this.dark = DARK_TICKS;
      this.broadcast({ k: 'event', event: 'dark', ms: DARK_TICKS * STEP_MS });
      this.#tellTraitors();
    }
  }

  /** A player joined or came back while the match is running. */
  onPlayerConnected(playerId) {
    let seat = this.#find(playerId);
    if (!seat) {
      // The roles are dealt: whoever joins late is one of the crew.
      seat = this.#seat(this.players().find((p) => p.id === playerId));
      const { x, y, w, h } = ROOMS[0];
      Object.assign(seat, { x: x + w / 2, y: y + h / 2 });
      this.broadcast(this.#state());
    } else this.sendTo(playerId, this.#state());
    this.#stopWork(seat);
    Object.assign(seat, { hx: 0, hy: 0, lastFrame: '' });
    this.#tell(seat);
  }

  /** A big screen: anyone may look at it, so it gets the public state only. */
  onScreenConnected(screenId) {
    this.sendTo(screenId, this.#state());
  }

  onPlayerRemoved(playerId) {
    const seat = this.#find(playerId);
    if (!seat) return;
    seat.work = null;
    seat.gone = true;
    this.votes.delete(playerId);
    for (const [from, target] of this.votes) if (target === playerId) this.votes.delete(from);
    this.broadcast(this.#state());
  }
}
