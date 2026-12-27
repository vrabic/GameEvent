import { distance, MAPS, travel, wrapLon } from '../../../public/games/atlas-astray/geo.js';
import { places } from './places.js';

const STEP_MS = 200;
const GRACE_MS = 400; // what was sent in the last moment still arrives
const HURRY_MS = 1000; // once everybody is locked in
const REVEAL_MS = 13_000;
const BOARD_MS = 6000;
const MAX_LAT = 84;

export const DISTANCE_POINTS = 100;
export const CLOSEST_POINTS = 50;

// Kept across matches, so an evening sees every place once before any returns.
const lastAsked = new Map();
let asked = 0;

/**
 * Everybody drops a pin where they think a place is, and the closest wins.
 * See docs/adding-a-game.md for the interface.
 *
 * Until the reveal, nobody may learn where the place is or where others put
 * their pins. Messages:
 *   state  everything public
 *   done   who has locked their pin in
 *   own    for one player: the own pin, and whether it is locked in
 */
export class AtlasAstray {
  static id = 'atlas-astray';
  static title = 'Atlas Astray';
  static minPlayers = 2;
  static bots = true;
  static defaults = { map: 'Both', rounds: 8, seconds: 30 };

  static cleanOptions(options) {
    const pick = (key, allowed) => (allowed.includes(options?.[key]) ? options[key] : AtlasAstray.defaults[key]);
    return { map: pick('map', ['Europe', 'World', 'Both']), rounds: pick('rounds', [5, 8, 12]), seconds: pick('seconds', [20, 30, 45]) };
  }

  stepMs = STEP_MS;

  constructor({ players, isHost = () => false, options, broadcast, sendTo, finish, random = Math.random }) {
    Object.assign(this, { players, isHost, options, broadcast, sendTo, finish, random });
    this.scores = new Map();
    this.skills = new Map(); // bot id => how far it is usually off, 1 is average
    this.round = -1;
    this.paused = false;
    this.route = this.#planRoute();
    this.#ask();
  }

  // ---- the course of a round: guess, reveal, board

  // The places of this match, Europe and the world in turn, getting harder.
  #planRoute() {
    const maps = { Europe: ['europe'], World: ['world'], Both: ['europe', 'world'] }[this.options.map];
    const turns = Array.from({ length: this.options.rounds }, (_, i) => maps[i % maps.length]);
    const drawn = Object.fromEntries(maps.map((map) => [map, this.#draw(map, turns.filter((m) => m === map).length)]));
    return turns.map((map) => ({ map, place: drawn[map].shift() }));
  }

  #draw(map, count) {
    const age = (place) => lastAsked.get(place) ?? 0;
    const chosen = places[map].map((place) => ({ place, luck: this.random() }))
      .sort((a, b) => age(a.place) - age(b.place) || a.luck - b.luck)
      .slice(0, count).map(({ place }) => place);
    for (const place of chosen) lastAsked.set(place, ++asked);
    return chosen.sort((a, b) => a.level - b.level);
  }

  #ask() {
    this.round++;
    Object.assign(this, this.route[this.round]); // map, place
    this.pins = new Map(); // player id => [lat, lon]
    this.locked = new Set();
    this.outcome = null;
    for (const { id } of this.players()) this.#admit(id);
    this.#planBots();
    this.#enter('guess', this.options.seconds * 1000);
  }

  #reveal() {
    const { lat, lon, radius, country, fact } = this.place;
    const times = this.#isLast() ? 2 : 1;
    const guesses = [...this.pins].map(([id, pin]) => ({ id, pin, km: Math.round(Math.max(0, distance(...pin, lat, lon) - radius)) }))
      .sort((a, b) => a.km - b.km);
    for (const guess of guesses) {
      guess.closest = guess.km === guesses[0].km;
      guess.points = times * (Math.round(DISTANCE_POINTS * Math.exp(-guess.km / MAPS[this.map].falloff)) + (guess.closest ? CLOSEST_POINTS : 0));
      this.scores.set(guess.id, this.scores.get(guess.id) + guess.points);
    }
    this.outcome = { answer: { lat, lon, country, fact }, guesses };
    this.#enter('reveal', REVEAL_MS);
  }

  #isLast() {
    return this.round === this.options.rounds - 1;
  }

  #enter(phase, ms) {
    this.phase = phase;
    this.msLeft = this.total = ms;
    this.changed = false;
    this.broadcast(this.#state());
  }

  step() {
    if (this.paused) return;
    this.msLeft -= STEP_MS;
    if (this.phase !== 'guess') {
      if (this.msLeft <= 0) this.#goOn();
      return;
    }
    this.#moveBots();
    if (this.changed) {
      this.changed = false;
      this.broadcast({ k: 'done', ids: [...this.locked] });
    }
    if (this.msLeft > HURRY_MS && this.locked.size && this.players().every((p) => this.locked.has(p.id))) {
      this.msLeft = HURRY_MS;
      this.broadcast(this.#state());
    }
    if (this.msLeft <= -GRACE_MS) this.#reveal();
  }

  #goOn() {
    if (this.phase === 'board') this.#ask();
    else if (this.#isLast()) this.finish(this.#standings());
    else this.#enter('board', BOARD_MS);
  }

  #admit(id) {
    if (!this.scores.has(id)) this.scores.set(id, 0);
  }

  // Everyone who played, also those whose connection is down right now.
  #standings() {
    return [...this.scores].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score);
  }

  // ---- messages

  #state() {
    return {
      k: 'state',
      phase: this.phase,
      ms: Math.max(0, this.msLeft),
      total: this.total,
      paused: this.paused,
      round: this.round,
      rounds: this.options.rounds,
      map: this.map,
      name: this.place.name,
      kind: this.place.kind,
      scores: Object.fromEntries(this.scores),
      done: [...this.locked],
      ...this.outcome,
    };
  }

  #sendOwn(id) {
    this.sendTo(id, { k: 'own', pin: this.pins.get(id) ?? null, locked: this.locked.has(id) });
  }

  // ---- what players do

  onInput(id, input) {
    if (typeof input.pause === 'boolean') return this.#pause(id, input.pause);
    if (this.paused) return;
    if (input.next === true && this.isHost(id) && this.phase !== 'guess') return this.#goOn();
    if (this.phase !== 'guess') return;
    this.#admit(id);
    if (Array.isArray(input.pin)) this.#pin(id, input.pin);
    if (input.lock === true) this.#lock(id);
    this.#sendOwn(id);
  }

  #pause(id, paused) {
    if (!this.isHost(id) || paused === this.paused) return;
    this.paused = paused;
    this.broadcast(this.#state());
  }

  // A pin can be moved until the clock stops, which also unlocks it.
  #pin(id, [lat, lon]) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    this.pins.set(id, [Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)), wrapLon(lon)]);
    if (this.locked.delete(id)) this.changed = true;
  }

  #lock(id) {
    if (!this.pins.has(id) || this.locked.has(id)) return;
    this.locked.add(id);
    this.changed = true;
  }

  onPlayerConnected(id) {
    this.#admit(id);
    this.sendTo(id, this.#state());
    this.#sendOwn(id);
  }

  /** A big screen: anyone may look at it, so it gets the public state only. */
  onScreenConnected(id) {
    this.sendTo(id, this.#state());
  }

  onPlayerRemoved(id) {
    this.scores.delete(id);
    if (this.phase === 'guess') this.pins.delete(id);
    this.locked.delete(id);
    this.changed = true;
  }

  // ---- bots: they know the answer and miss it on purpose

  #planBots() {
    const { falloff, south, north } = MAPS[this.map];
    this.botPlans = this.players().filter((p) => p.bot).map(({ id }) => {
      if (!this.skills.has(id)) this.skills.set(id, 0.4 + 1.3 * this.random());
      const km = -Math.log(1 - 0.98 * this.random()) * falloff * 0.4 * this.place.level * this.skills.get(id);
      const [lat, lon] = travel(this.place.lat, this.place.lon, km, this.random() * 2 * Math.PI);
      return { id, pin: [Math.max(south, Math.min(north, lat)), lon], at: this.options.seconds * 1000 * (0.85 - 0.55 * this.random()) };
    });
  }

  #moveBots() {
    this.botPlans = this.botPlans.filter(({ id, pin, at }) => {
      if (this.msLeft > at) return true;
      if (this.scores.has(id)) {
        this.#pin(id, pin);
        this.#lock(id);
      }
      return false;
    });
  }
}
