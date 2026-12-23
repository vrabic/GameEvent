// The rules of one match. Knows nothing about rooms or messages.
import {
  BRICK, BRICK_HP, FLOOR, MAX_HP, PICKUPS, SHELL_SPEED, STEEL, TANK_RADIUS,
  arenaSizeFor, createArena, driveTank, pushOutOfWalls, seconds,
} from '../../../public/games/tank-yard/shared.js';

const SHELL_RADIUS = 0.12;
const SHELL_STEPS = 3;
const SHELL_LIFE = seconds(2.2);
const RELOAD = seconds(0.6);
const RAPID_RELOAD = seconds(0.25);
const RESPAWN = seconds(2.5);
const SPAWN_SHIELD = seconds(2);
const POWER_TIME = seconds(9);
const ARMOR_HITS = 2;
const PICKUP_EVERY = seconds(5);
const PICKUP_RADIUS = 0.75;
const COUNTDOWN = seconds(3);
const INPUT_TIMEOUT = seconds(1.5);

const onField = (player) => !player.away && player.respawnIn === 0;
const clamp = (value) => (Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0);

// What happened since the events were last collected, for the browser to show.
const noEvents = () => ({ shells: new Set(), gone: [], bricks: new Set(), pickups: false, kills: [] });

export class TankMatch {
  /**
   * @param {object} [options]
   * @param {'Solo'|'Teams'} [options.mode] everyone for themselves, or two teams
   * @param {number} [options.duration] length of a match in seconds
   * @param {number} [options.players] expected number of players, sets the arena size
   * @param {number} [options.seed] picks the arena
   * @param {() => number} [options.random] replaces Math.random, for tests
   */
  constructor({ mode = 'Solo', duration = 180, players = 20, seed, random = Math.random } = {}) {
    this.mode = mode === 'Teams' ? 'Teams' : 'Solo';
    this.random = random;
    this.arena = createArena({
      ...arenaSizeFor(players),
      seed: seed ?? Math.floor(random() * 2 ** 31),
    });
    this.brickHp = new Map(this.arena.brickTiles.map((index) => [index, BRICK_HP]));
    this.players = new Map();
    this.shells = [];
    this.pickups = [];
    this.events = noEvents();
    this.teamScore = [0, 0];
    this.winners = [];
    this.tickCount = 0;
    this.nextId = 1;
    this.phase = 'countdown';
    this.phaseLeft = COUNTDOWN;
    this.matchTicks = seconds(duration);
  }

  get over() {
    return this.phase === 'over';
  }

  addPlayer(id) {
    const known = this.players.get(id);
    if (known) {
      if (known.away) this.spawn(known);
      return known;
    }
    const inTeam = (team) => [...this.players.values()].filter((p) => p.team === team).length;
    const player = {
      id,
      team: this.mode === 'Teams' ? Number(inTeam(1) < inTeam(0)) : -1,
      kills: 0,
      deaths: 0,
      move: { x: 0, y: 0 },
      firing: false,
      fireTapped: false,
      ack: 0,
      heardAt: this.tickCount,
    };
    this.spawn(player);
    this.players.set(id, player);
    return player;
  }

  /** Takes the tank off the field but keeps the score. addPlayer() brings it back. */
  parkPlayer(id) {
    const player = this.players.get(id);
    if (player) player.away = true;
  }

  removePlayer(id) {
    this.players.delete(id);
  }

  /** message: { x, y, aim, fire, seq }. Untrusted, so every field is checked. */
  input(id, message) {
    const player = this.players.get(id);
    if (!player || message === null || typeof message !== 'object') return;
    player.move = { x: clamp(message.x), y: clamp(message.y) };
    if (Number.isFinite(message.aim)) {
      player.turret = Math.atan2(Math.sin(message.aim), Math.cos(message.aim));
    }
    player.firing = message.fire === true;
    // A quick tap can be pressed and released between two ticks and must still count.
    player.fireTapped ||= player.firing;
    if (Number.isSafeInteger(message.seq)) player.ack = message.seq - 1;
    player.heardAt = this.tickCount;
  }

  tick() {
    this.tickCount++;
    if (this.phase === 'over') return;
    this.phaseLeft--;
    if (this.phase === 'countdown') {
      for (const player of this.players.values()) {
        player.ack++;
        player.fireTapped = false;
      }
      if (this.phaseLeft <= 0) {
        this.phase = 'playing';
        this.phaseLeft = this.matchTicks;
      }
      return;
    }
    for (const player of this.players.values()) this.updateTank(player);
    this.separateTanks();
    this.updateShells();
    this.updatePickups();
    if (this.phaseLeft <= 0) this.finish();
  }

  updateTank(player) {
    player.ack++;
    if (player.away) return;
    const wantsFire = player.firing || player.fireTapped;
    player.fireTapped = false;
    if (player.respawnIn > 0) {
      if (--player.respawnIn === 0) this.spawn(player);
      return;
    }
    for (const timer of ['reload', 'shield', 'rapid', 'triple']) {
      if (player[timer] > 0) player[timer]--;
    }
    if (this.tickCount - player.heardAt > INPUT_TIMEOUT) {
      player.move = { x: 0, y: 0 };
      player.firing = false;
      return;
    }
    driveTank(this.arena, player, player.move);
    if (wantsFire && player.reload === 0) this.fire(player);
  }

  fire(player) {
    player.shield = 0;
    player.reload = player.rapid > 0 ? RAPID_RELOAD : RELOAD;
    const spread = player.triple > 0 ? [-0.2, 0, 0.2] : [0];
    for (const offset of spread) {
      const angle = player.turret + offset;
      const shell = {
        id: this.nextId++,
        owner: player,
        x: player.x,
        y: player.y,
        dx: Math.cos(angle),
        dy: Math.sin(angle),
        bounced: false,
        life: SHELL_LIFE,
      };
      this.shells.push(shell);
      this.events.shells.add(shell);
      // Bring the shell to the muzzle, so that it cannot appear behind a wall.
      this.moveShell(shell, TANK_RADIUS + 0.2);
    }
  }

  separateTanks() {
    const alive = [...this.players.values()].filter(onField);
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const [a, b] = [alive[i], alive[j]];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.hypot(dx, dy);
        const overlap = TANK_RADIUS * 2 - distance;
        if (overlap <= 0) continue;
        const nx = distance > 0 ? dx / distance : 1;
        const ny = distance > 0 ? dy / distance : 0;
        a.x -= (nx * overlap) / 2;
        a.y -= (ny * overlap) / 2;
        b.x += (nx * overlap) / 2;
        b.y += (ny * overlap) / 2;
        pushOutOfWalls(this.arena, a);
        pushOutOfWalls(this.arena, b);
      }
    }
  }

  updateShells() {
    for (let step = 0; step < SHELL_STEPS; step++) {
      for (const shell of this.shells) {
        if (shell.life > 0) this.moveShell(shell, SHELL_SPEED / SHELL_STEPS);
      }
      this.collideShells();
    }
    for (const shell of this.shells) shell.life--;
    this.shells = this.shells.filter((shell) => {
      if (shell.life <= 0) this.events.gone.push(shell);
      return shell.life > 0;
    });
  }

  moveShell(shell, distance) {
    const steps = Math.ceil(distance / 0.15);
    for (let i = 0; i < steps && shell.life > 0; i++) {
      this.moveShellAxis(shell, 'x', 'dx', distance / steps);
      if (shell.life > 0) this.moveShellAxis(shell, 'y', 'dy', distance / steps);
      if (shell.life > 0) this.hitTanks(shell);
    }
  }

  moveShellAxis(shell, axis, direction, distance) {
    const before = shell[axis];
    shell[axis] += shell[direction] * distance;
    const index = Math.floor(shell.y) * this.arena.w + Math.floor(shell.x);
    const tile = this.arena.tiles[index];
    if (tile === BRICK) {
      shell.life = 0;
      const hp = this.brickHp.get(index) - 1;
      this.brickHp.set(index, hp);
      this.events.bricks.add(index);
      if (hp === 0) this.arena.tiles[index] = FLOOR;
    } else if (tile === STEEL) {
      shell[axis] = before;
      shell[direction] *= -1;
      if (shell.bounced) shell.life = 0;
      shell.bounced = true;
      this.events.shells.add(shell);
    }
  }

  hitTanks(shell) {
    const { owner } = shell;
    for (const player of this.players.values()) {
      if (!onField(player)) continue;
      if (player === owner && !shell.bounced) continue;
      if (player !== owner && owner.team >= 0 && player.team === owner.team) continue;
      if (Math.hypot(player.x - shell.x, player.y - shell.y) > TANK_RADIUS + SHELL_RADIUS) continue;
      shell.life = 0;
      this.damage(player, owner);
      return;
    }
  }

  collideShells() {
    for (let i = 0; i < this.shells.length; i++) {
      const a = this.shells[i];
      for (let j = i + 1; j < this.shells.length && a.life > 0; j++) {
        const b = this.shells[j];
        if (b.life <= 0 || a.owner === b.owner) continue;
        if (a.owner.team >= 0 && a.owner.team === b.owner.team) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y) > SHELL_RADIUS * 2.5) continue;
        a.life = 0;
        b.life = 0;
      }
    }
  }

  damage(victim, attacker) {
    if (victim.shield > 0) return;
    if (victim.armor > 0) {
      victim.armor--;
      return;
    }
    victim.hp--;
    if (victim.hp > 0) return;
    victim.deaths++;
    victim.respawnIn = RESPAWN;
    // Shooting yourself with a ricochet costs a point.
    const points = attacker === victim ? -1 : 1;
    attacker.kills += points;
    if (attacker.team >= 0) this.teamScore[attacker.team] += points;
    this.events.kills.push({ killer: attacker, victim });
  }

  updatePickups() {
    const limit = Math.max(2, Math.ceil(this.players.size / 3));
    if (this.tickCount % PICKUP_EVERY === 0 && this.pickups.length < limit) {
      const spot = this.randomLaneSpot();
      const free = this.pickups.every((p) => Math.hypot(p.x - spot.x, p.y - spot.y) > 3);
      if (free) {
        const kind = Math.floor(this.random() * PICKUPS.length);
        this.pickups.push({ id: this.nextId++, kind, ...spot });
        this.events.pickups = true;
      }
    }
    this.pickups = this.pickups.filter((pickup) => {
      for (const player of this.players.values()) {
        if (!onField(player)) continue;
        if (Math.hypot(player.x - pickup.x, player.y - pickup.y) > PICKUP_RADIUS) continue;
        this.collect(player, PICKUPS[pickup.kind]);
        this.events.pickups = true;
        return false;
      }
      return true;
    });
  }

  collect(player, kind) {
    if (kind === 'repair') player.hp = MAX_HP;
    else if (kind === 'armor') player.armor = ARMOR_HITS;
    else player[kind] = POWER_TIME;
  }

  /** A tile centre in the lanes between the obstacles, which are never blocked. */
  randomLaneSpot() {
    const { w, h } = this.arena;
    const alongRow = this.random() < 0.5;
    const pick = (size) => 1 + Math.floor(this.random() * (size - 2));
    const lane = (size) => 1 + 6 * Math.floor(this.random() * ((size - 4) / 6 + 1));
    const x = alongRow ? pick(w) : lane(w) + Math.floor(this.random() * 2);
    const y = alongRow ? lane(h) + Math.floor(this.random() * 2) : pick(h);
    return { x: x + 0.5, y: y + 0.5 };
  }

  /** Puts a tank on the spot, out of a few random ones, that is farthest from any enemy. */
  spawn(player) {
    const others = [...this.players.values()].filter((p) => p !== player && onField(p));
    let best = null;
    for (let i = 0; i < 24; i++) {
      const spot = this.randomLaneSpot();
      let room = Infinity;
      for (const other of others) {
        const distance = Math.hypot(other.x - spot.x, other.y - spot.y);
        const isMate = player.team >= 0 && other.team === player.team;
        if (!isMate || distance < 1) room = Math.min(room, distance);
      }
      if (!best || room > best.room) best = { ...spot, room };
    }
    const facing = Math.atan2(this.arena.h / 2 - best.y, this.arena.w / 2 - best.x);
    Object.assign(player, {
      x: best.x,
      y: best.y,
      hull: facing,
      turret: facing,
      hp: MAX_HP,
      respawnIn: 0,
      away: false,
      reload: 0,
      shield: SPAWN_SHIELD,
      armor: 0,
      rapid: 0,
      triple: 0,
    });
  }

  finish() {
    this.phase = 'over';
    this.phaseLeft = 0;
    this.shells = [];
    if (this.mode === 'Teams') {
      const top = Math.max(...this.teamScore);
      this.winners = [0, 1].filter((team) => this.teamScore[team] === top);
    } else {
      const all = [...this.players.values()];
      const top = Math.max(...all.map((p) => p.kills));
      this.winners = all.filter((p) => p.kills === top).map((p) => p.id);
    }
  }

  /** Returns what happened since the last call. */
  takeEvents() {
    const events = this.events;
    this.events = noEvents();
    return events;
  }
}
