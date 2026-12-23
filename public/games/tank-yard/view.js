import { colorOf } from '../../palette.js';
import {
  PICKUP_COLOR, TILE, drawArena, drawGlow, drawOwnRing, drawPickup, drawShell, drawShield, drawTank,
  makeCanvas,
} from './art.js';
import { Controls } from './controls.js';
import { FLAG, MAX_HP, PICKUPS, TICK_RATE, seconds } from './shared.js';
import { Sound } from './sound.js';
import { World } from './world.js';

const MIN_TILE = 25; // CSS pixels; on smaller screens the picture follows your tank instead
const TEAMS = [{ name: 'Orange', color: '#f18243' }, { name: 'Blue', color: '#5abee1' }];
const KEEP_ALIVE_TICKS = 12;
const FEED_LINES = 5;
const RESPAWN_SECONDS = 2.5;
const POWERS = [
  [FLAG.SPAWN_SHIELD, 'Shielded', '#ffffff'], [FLAG.ARMOR, 'Armor', PICKUP_COLOR.armor],
  [FLAG.RAPID, 'Rapid fire', PICKUP_COLOR.rapid], [FLAG.TRIPLE, 'Triple shot', PICKUP_COLOR.triple],
];
const FIRE_COLORS = ['#ffffff', '#f8d2b0', '#f18243', '#ff6a4d'];

const STYLE = `
.tank-yard { position: absolute; inset: 0; display: flex; gap: 14px; padding: 12px; color: #fff; font-size: 15px; line-height: 1.3;
  background: radial-gradient(60% 80% at 100% 0, rgba(241,130,67,.24), transparent), radial-gradient(70% 90% at 0 100%, rgba(0,122,165,.42), transparent), #0f1317; }
.tank-yard .field { flex: 1; display: flex; flex-direction: column; gap: 10px; }
.tank-yard .panel { border: 1px solid rgba(255,255,255,.24); border-radius: 18px;
  background: linear-gradient(135deg, rgba(255,255,255,.15), rgba(255,255,255,.04)); box-shadow: inset 0 1px rgba(255,255,255,.35), 0 6px #0b3a4b, 0 14px 26px rgba(0,0,0,.4); }
.tank-yard .bar { flex: none; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px; padding: 6px 16px; margin-bottom: 6px; }
.tank-yard .status { display: flex; align-items: center; gap: 5px; white-space: nowrap; overflow: hidden; }
.tank-yard .status i { flex: none; width: 24px; height: 12px; border-radius: 4px; background: rgba(255,255,255,.14); }
.tank-yard .status i.full { background: #6fe39a; box-shadow: 0 0 10px #6fe39a88; }
.tank-yard .status span { margin-left: 8px; font-weight: 600; }
.tank-yard .clock { font-size: 26px; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1.1; }
.tank-yard .clock.late { color: #ff6a4d; }
.tank-yard .score { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
.tank-yard .stage { flex: 1; min-height: 0; position: relative; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; cursor: crosshair; }
.tank-yard canvas.yard { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.tank-yard canvas.map { position: absolute; top: 8px; right: 8px; border-radius: 8px; opacity: .85; pointer-events: none; }
.tank-yard .message { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; padding: 12px; text-align: center; pointer-events: none; }
.tank-yard .message b { font-size: clamp(40px, 9vmin, 92px); font-weight: 600; line-height: 1; color: #fff;
  text-shadow: 0 1px #c5cacb, 0 2px #5abee1, 0 3px #5abee1, 0 4px #007aa5, 0 5px #007aa5, 0 6px #0b3a4b, -3px 3px 0 rgba(241,130,67,.55), 0 0 34px rgba(90,190,225,.8); }
.tank-yard .message.count b { font-size: clamp(110px, 30vmin, 240px); }
.tank-yard .message span { padding: 6px 16px; border-radius: 10px; background: rgba(15,19,23,.8); font-size: 19px; font-weight: 600; }
.tank-yard .stick { position: absolute; width: 96px; height: 96px; margin: -48px; border: 2px solid #8fdcf5aa; border-radius: 50%; background: rgba(15,19,23,.35); pointer-events: none; }
.tank-yard .stick i { position: absolute; left: 50%; top: 50%; width: 42px; height: 42px; margin: -21px; border-radius: 50%; background: linear-gradient(135deg, #f8d2b0, #f18243); }
.tank-yard aside { width: 216px; flex: none; display: flex; flex-direction: column; padding: 12px; margin-bottom: 6px; }
.tank-yard ol { list-style: none; margin: 0; padding: 0; flex: 1; min-height: 0; overflow: auto; }
.tank-yard li { display: flex; gap: 8px; align-items: center; padding: 2px 8px; border-radius: 8px; }
.tank-yard li.me { background: linear-gradient(135deg, #f49b67, #f18243); color: #151a1e; font-weight: 600; }
.tank-yard li.away { opacity: .45; }
.tank-yard li i { width: 11px; height: 11px; flex: none; border-radius: 3px; }
.tank-yard li.me i { outline: 2px solid #151a1e; }
.tank-yard li span, .tank-yard .feed div { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tank-yard li span { flex: 1; }
.tank-yard li b { font-weight: 600; font-variant-numeric: tabular-nums; }
.tank-yard .feed { flex: none; height: 104px; margin: 10px 8px; font-size: 14px; color: #c5cacb; }
.tank-yard .sound { margin-right: 44px; /* the reaction button sits in the corner */ min-height: 36px; border: 1px solid rgba(255,255,255,.24); border-radius: 10px; font-weight: 600; font-size: 15px; }
.tank-yard.watching { font-size: 20px; }
.tank-yard.watching .stage { cursor: default; }
.tank-yard.watching aside { width: 290px; }
.tank-yard.watching .feed { height: 140px; font-size: 18px; }
@media (max-width: 820px), (max-height: 520px) {
  .tank-yard { padding: 6px; }
  .tank-yard aside { display: none; }
  .tank-yard .field { gap: 6px; }
  .tank-yard .panel { border-radius: 12px; }
  .tank-yard .bar { padding: 3px 12px; margin-bottom: 4px; }
  .tank-yard .clock { font-size: 20px; }
}
`;

function element(parent, tag, className, text) {
  const node = parent.appendChild(document.createElement(tag));
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** me is null on a big screen, which shows everything and controls nothing. */
class TankYardView {
  constructor({ root, me, room, send }) {
    this.me = me;
    this.send = send;
    this.root = root;
    this.watching = me === null;
    this.particles = [];
    this.rings = [];
    this.labels = new Map();
    this.firedAt = new Map();
    this.shake = 0;
    this.calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.fontFamily = getComputedStyle(root).fontFamily;
    this.sound = new Sound();

    element(root, 'style', '', STYLE);
    const page = element(root, 'div', this.watching ? 'tank-yard watching' : 'tank-yard');
    const field = element(page, 'div', 'field');
    const bar = element(field, 'div', 'bar panel');
    this.status = element(bar, 'div', 'status');
    this.clockText = element(bar, 'div', 'clock');
    this.scoreText = element(bar, 'div', 'score');
    this.stage = element(field, 'div', 'stage');
    this.canvas = element(this.stage, 'canvas', 'yard');
    this.map = element(this.stage, 'canvas', 'map');
    this.message = element(this.stage, 'div', 'message');
    this.message.setAttribute('role', 'status');
    this.sticks = {};
    const aside = element(page, 'aside', 'panel');
    this.board = element(aside, 'ol');
    this.feed = element(aside, 'div', 'feed');
    const mute = element(aside, 'button', 'sound', 'Sound on');
    mute.type = 'button';
    mute.hidden = this.watching; // without a click the browser keeps a big screen silent anyway
    mute.onclick = () => {
      this.sound.on = !this.sound.on;
      this.sound.unlock();
      mute.textContent = this.sound.on ? 'Sound on' : 'Sound off';
      mute.blur(); // otherwise the space bar would press it again
    };

    this.world = new World(me, {
      shot: (shell) => {
        this.sound.shot(shell.owner === me);
        this.firedAt.set(shell.owner, this.world.clock);
        this.#burst(shell.x, shell.y, 4, FIRE_COLORS, 3, 0.12);
      },
      bounce: (shell) => {
        this.sound.bounce();
        this.#burst(shell.x, shell.y, 5, ['#ffffff', '#8fdcf5'], 4, 0.18);
      },
      shellGone: (x, y) => this.#burst(x, y, 6, ['#ffffff', '#f8d2b0', '#f18243'], 4, 0.22),
      brick: (index, hp) => {
        const { w } = this.world.arena;
        const count = hp === 0 ? 14 : 6;
        this.#burst((index % w) + 0.5, Math.floor(index / w) + 0.5, count, ['#f18243', '#d9753c', '#a9552a'], 4, 0.45);
      },
      kill: (killer, victim, tank) => this.#onKill(killer, victim, tank),
    });
    this.controls = this.watching ? null : new Controls(this.stage, {
      aimAt: (x, y) => this.#aimAt(x, y),
      onFirstUse: () => this.sound.unlock(),
    });
    this.onRoom(room);
    this.pending = 0;
    this.last = performance.now();
    this.loop = (now) => {
      this.request = requestAnimationFrame(this.loop);
      this.#update(Math.min(0.25, (now - this.last) / 1000));
      this.last = now;
    };
    this.request = requestAnimationFrame(this.loop);
  }

  onRoom(room) {
    this.people = new Map(room.players.map((p) => [p.id, p]));
    this.boardDirty = true;
  }

  onMessage(message) {
    this.world.onMessage(message);
    if (message.k === 'sync') {
      this.particles = [];
      this.rings = [];
      this.firedAt.clear();
      this.hp = undefined;
      this.playTicks = 0;
      this.ground = null;
      this.feed.replaceChildren();
    }
    if (message.k === 'phase' && message.phase === 'playing') this.playTicks = message.ends - this.world.latestTick;
    if (message.k !== 'frame') this.boardDirty = true;
  }

  destroy() {
    cancelAnimationFrame(this.request);
    this.controls?.destroy();
    this.sound.close();
    this.root.replaceChildren();
  }

  // ---- game state to picture

  #color(id) {
    const team = this.world.scores.get(id)?.team ?? -1;
    return team >= 0 ? TEAMS[team].color : colorOf(this.people.get(id)?.color ?? 0);
  }

  #name(id) {
    return this.people.get(id)?.name ?? 'Someone';
  }

  #onKill(killer, victim, tank) {
    this.boardDirty = true;
    this.sound.explosion(killer === this.me || victim === this.me);
    if (tank) {
      this.#burst(tank.x, tank.y, 30, [...FIRE_COLORS, this.#color(victim)], 7, 0.65);
      this.rings.push({ x: tank.x, y: tank.y, age: 0, color: this.#color(victim) });
    }
    if (victim === this.me) this.shake = 0.35;
    const text = killer === victim
      ? `${this.#name(victim)} hit their own tank`
      : `${this.#name(killer)} ▸ ${this.#name(victim)}`;
    element(this.feed, 'div', '', text);
    while (this.feed.children.length > FEED_LINES) this.feed.firstChild.remove();
  }

  #burst(x, y, count, colors, speed, life) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      this.particles.push({
        x, y, dx: Math.cos(angle) * v, dy: Math.sin(angle) * v,
        life: life * (0.5 + Math.random() * 0.5), size: 2.5 + Math.random() * 3,
        color: colors[i % colors.length],
      });
    }
  }

  #aimAt(clientX, clientY) {
    const tank = this.world.ready && this.world.ownTank();
    if (!tank || !this.camera) return null;
    const box = this.canvas.getBoundingClientRect();
    const x = (clientX - box.left - this.camera.left) / this.camera.tile;
    const y = (clientY - box.top - this.camera.top) / this.camera.tile;
    return Math.atan2(y - tank.y, x - tank.x);
  }

  #update(dt) {
    const { world } = this;
    if (!world.ready) return;
    const count = Math.ceil(world.secondsLeft);
    if (world.phase === 'countdown' && count !== this.count) this.sound.count(false);
    if (world.phase === 'playing' && this.phase === 'countdown') this.sound.count(true);
    this.count = count;
    this.phase = world.phase;

    this.pending += dt * TICK_RATE;
    if (this.pending > 8) this.pending = 1;
    while (this.pending >= 1) {
      this.pending--;
      if (this.controls) this.#tick();
    }
    world.advance(dt);
    for (const p of this.particles) {
      p.x += p.dx * dt;
      p.y += p.dy * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const ring of this.rings) ring.age += dt * 2;
    this.rings = this.rings.filter((ring) => ring.age < 1);
    this.shake = Math.max(0, this.shake - dt);
    if (this.boardDirty) this.#drawBoard();
    if (this.controls) this.#drawSticks();
    this.#drawHud();
    this.#draw();
  }

  /** Runs 30 times a second: reads the controls, moves your tank, tells the server. */
  #tick() {
    const { world } = this;
    const input = this.controls.read();
    this.aim = input.aim ?? this.aim;
    world.stepLocal(input);
    const key = `${input.x} ${input.y} ${input.aim} ${input.fire}`;
    this.silent = (this.silent ?? 0) + 1;
    if (world.phase !== 'over' && (key !== this.sentKey || this.silent >= KEEP_ALIVE_TICKS)) {
      this.send({ ...input, seq: world.seq });
      this.sentKey = key;
      this.silent = 0;
    }
    const own = world.latest.get(this.me);
    if (own && this.hp !== undefined && !(own.flags & FLAG.GONE)) {
      const gained = own.flags & ~this.flags & (FLAG.ARMOR | FLAG.RAPID | FLAG.TRIPLE);
      if (own.hp < this.hp) {
        this.sound.hit();
        this.shake = Math.max(this.shake, 0.15);
      } else if (gained || (own.hp > this.hp && !(this.flags & FLAG.GONE))) this.sound.pickup();
    }
    if (own?.flags & FLAG.GONE && !(this.flags & FLAG.GONE)) this.goneAt = world.clock;
    this.hp = own?.hp;
    this.flags = own?.flags ?? 0;
  }

  /** Fits the whole yard on the screen, or follows your tank if that would be too small. */
  #aimCamera() {
    const { arena } = this.world;
    const { clientWidth: width, clientHeight: height } = this.stage;
    const fit = Math.min(width / arena.w, height / arena.h);
    const tile = this.watching ? fit : Math.max(MIN_TILE, fit);
    const own = this.world.ownTank(this.pending);
    if (own) this.focus = own;
    // The picture may run past the wall, so that near it your tank is not under a thumb.
    const place = (size, tiles, at) => (tiles * tile <= size + 1
      ? (size - tiles * tile) / 2
      : Math.min(size * 0.25, Math.max(size * 0.75 - tiles * tile, size / 2 - at * tile)));
    this.camera = {
      tile,
      left: place(width, arena.w, this.focus?.x ?? arena.w / 2),
      top: place(height, arena.h, this.focus?.y ?? arena.h / 2),
      cropped: arena.w * tile > width + 1 || arena.h * tile > height + 1,
    };
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    return ratio;
  }

  #draw() {
    const { world } = this;
    const { arena } = world;
    const ratio = this.#aimCamera();
    const scale = (this.camera.tile * ratio) / TILE;
    const time = this.calm ? 0 : world.clock / TICK_RATE;
    if (!this.ground || this.groundScale !== scale || world.bricksChanged) {
      const [width, height] = [arena.w * TILE * scale, arena.h * TILE * scale];
      if (!this.ground || this.groundScale !== scale) this.ground = makeCanvas(width, height);
      const c = this.ground.getContext('2d');
      c.setTransform(scale, 0, 0, scale, 0, 0);
      drawArena(c, arena, world.brickHp);
      this.groundScale = scale;
      world.bricksChanged = false;
    }

    const g = this.canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const shake = this.calm ? 0 : this.shake * 14;
    const jolt = () => (Math.random() - 0.5) * shake * ratio;
    g.translate(
      Math.round(this.camera.left * ratio + jolt()),
      Math.round(this.camera.top * ratio + jolt()),
    );
    g.drawImage(this.ground, 0, 0);
    g.scale(scale, scale);

    const tanks = [...world.latest.keys()]
      .map((id) => (id === this.me ? world.ownTank(this.pending) : world.tankAt(id)))
      .filter(Boolean)
      .sort((a, b) => a.y - b.y);
    for (const [, kind, x, y] of world.pickups) {
      drawPickup(g, PICKUPS[kind], (x / 100) * TILE, (y / 100) * TILE, time);
    }
    for (const tank of tanks) this.#drawTank(g, tank, time);
    for (const shell of world.shellPositions()) {
      drawShell(g, shell.x * TILE, shell.y * TILE, shell.angle, this.#color(shell.owner));
    }
    for (const p of this.particles) {
      g.fillStyle = p.color;
      g.fillRect(p.x * TILE - p.size / 2, p.y * TILE - p.size / 2, p.size, p.size);
    }
    for (const { x, y, age, color } of this.rings) {
      drawGlow(g, '#f18243', x * TILE, y * TILE, 60, (1 - age) * 0.9);
      g.globalAlpha = 1 - age;
      g.strokeStyle = color;
      g.lineWidth = 5 * (1 - age) + 1;
      g.beginPath();
      g.arc(x * TILE, y * TILE, 12 + 44 * Math.sqrt(age), 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1;
    }
    for (const tank of tanks) this.#drawLabel(g, tank, scale);
    this.#drawMap(tanks);
  }

  #drawTank(g, tank, time) {
    const isMe = tank.id === this.me;
    const color = this.#color(tank.id);
    const [x, y] = [tank.x * TILE, tank.y * TILE];
    drawGlow(g, color, x, y, 34, isMe ? 0.55 : 0.3);
    if (isMe) drawOwnRing(g, x, y, time);
    const sinceShot = this.world.clock - (this.firedAt.get(tank.id) ?? -99);
    drawTank(g, {
      x, y, hull: tank.hull, turret: isMe ? this.aim ?? tank.turret : tank.turret, color, isMe,
      recoil: Math.max(0, 5 - Math.max(0, sinceShot)),
    });
    if (tank.flags & FLAG.ARMOR) drawShield(g, x, y, PICKUP_COLOR.armor, 0.95);
    else if (tank.flags & FLAG.SPAWN_SHIELD) drawShield(g, x, y, '#ffffff', 0.55 + Math.sin(time * 9) * 0.25);
  }

  #drawLabel(g, tank, scale) {
    const isMe = tank.id === this.me;
    const [x, y] = [tank.x * TILE, tank.y * TILE];
    const text = isMe ? 'You' : this.#name(tank.id);
    const art = this.#label(text, isMe ? '#ffffff' : this.#color(tank.id), scale);
    g.drawImage(art, x - art.width / scale / 2, y - 33 - art.height / scale / 2, art.width / scale, art.height / scale);
    if (tank.hp >= MAX_HP) return;
    for (let i = 0; i < MAX_HP; i++) {
      g.fillStyle = '#0f1317';
      g.fillRect(x - 15 + i * 10, y + 19, 10, 6);
      g.fillStyle = i < tank.hp ? '#6fe39a' : '#6b2a22';
      g.fillRect(x - 14 + i * 10, y + 20, 8, 4);
    }
  }

  /** Name tags are painted once and reused: writing 24 outlined names per picture is slow. */
  #label(text, color, scale) {
    const key = `${text}|${color}|${scale}`;
    if (this.labels.has(key)) return this.labels.get(key);
    if (this.labels.size > 100) this.labels.clear();
    const size = Math.max(13 * scale, 11 * Math.min(2, window.devicePixelRatio || 1));
    const font = `600 ${size}px ${this.fontFamily}`;
    const canvas = makeCanvas(1, 1);
    const g = canvas.getContext('2d');
    g.font = font;
    canvas.width = Math.ceil(g.measureText(text).width + size * 0.6);
    canvas.height = Math.ceil(size * 1.5);
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = size * 0.3;
    g.strokeStyle = 'rgba(15,19,23,.9)';
    g.strokeText(text, canvas.width / 2, canvas.height / 2);
    g.fillStyle = color;
    g.fillText(text, canvas.width / 2, canvas.height / 2);
    this.labels.set(key, canvas);
    return canvas;
  }

  /** Overview in the corner, only when the screen cannot show the whole yard. */
  #drawMap(tanks) {
    this.map.hidden = !this.camera.cropped;
    if (this.map.hidden) return;
    const { w, h, tiles } = this.world.arena;
    const dot = 3;
    if (this.map.width !== w * dot || this.map.height !== h * dot) {
      this.map.width = w * dot;
      this.map.height = h * dot;
    }
    const g = this.map.getContext('2d');
    g.fillStyle = '#0f1317';
    g.fillRect(0, 0, w * dot, h * dot);
    g.fillStyle = '#35505e';
    tiles.forEach((tile, i) => tile && g.fillRect((i % w) * dot, Math.floor(i / w) * dot, dot, dot));
    for (const tank of tanks) {
      const isMe = tank.id === this.me;
      const size = isMe ? 7 : 5;
      g.fillStyle = isMe ? '#ffffff' : this.#color(tank.id);
      g.fillRect(tank.x * dot - size / 2, tank.y * dot - size / 2, size, size);
    }
  }

  /** The bar and the big messages. Only touches the page when something changed. */
  #drawHud() {
    const { world } = this;
    const own = world.latest.get(this.me);
    const hp = own && !(own.flags & FLAG.GONE) ? own.hp : 0;
    const powers = hp ? own.flags & ~FLAG.GONE : 0;
    const left = Math.ceil(world.secondsLeft);
    const kills = world.scores.get(this.me)?.kills ?? 0;
    const score = world.mode === 'Teams' ? world.teams.join('|') : kills;
    const [className, title, text] = this.#messageNow();
    const key = [hp, powers, left, world.phase, score, className, title, text].join();
    if (key === this.hudKey) return;
    this.hudKey = key;

    this.status.replaceChildren();
    for (let i = 0; i < MAX_HP && !this.watching; i++) element(this.status, 'i', i < hp ? 'full' : '');
    for (const [flag, label, color] of POWERS) {
      if (powers & flag) element(this.status, 'span', '', label).style.color = color;
    }
    const shown = world.phase === 'playing' ? left : 0;
    this.clockText.textContent = world.phase === 'countdown' ? 'Get ready' : `${Math.floor(shown / 60)}:${String(shown % 60).padStart(2, '0')}`;
    this.clockText.classList.toggle('late', world.phase === 'playing' && left <= 10);
    if (world.mode === 'Teams') {
      this.scoreText.replaceChildren();
      world.teams.forEach((points, i) => {
        if (i) this.scoreText.append(' : ');
        element(this.scoreText, 'span', '', `${TEAMS[i].name} ${points}`).style.color = TEAMS[i].color;
      });
    } else if (!this.watching) {
      this.scoreText.textContent = `${kills} ${kills === 1 ? 'knockout' : 'knockouts'}`;
    }
    this.message.className = `message ${className}`;
    this.message.replaceChildren();
    if (title) element(this.message, 'b', '', title);
    if (text) element(this.message, 'span', '', text);
  }

  /** Returns [class name, headline, line below]. */
  #messageNow() {
    const { world } = this;
    if (world.phase === 'countdown') {
      const team = world.scores.get(this.me)?.team ?? -1;
      const goal = team >= 0 ? `You are on team ${TEAMS[team].name}` : 'Most knockouts wins';
      return ['count', String(Math.max(1, Math.ceil(world.secondsLeft))), goal];
    }
    if (world.phase === 'over') {
      const { winners } = world;
      if (world.mode === 'Teams') {
        return ['', winners.length === 1 ? `Team ${TEAMS[winners[0]].name} wins` : 'It is a draw', ''];
      }
      const shared = winners.length > 1 ? `${winners.length} players share the win` : '';
      if (winners.includes(this.me)) return ['', 'You win', shared];
      return ['', 'Time is up', shared || (winners.length ? `${this.#name(winners[0])} wins` : '')];
    }
    if (this.flags & FLAG.GONE) {
      const left = RESPAWN_SECONDS - (world.clock - this.goneAt) / TICK_RATE;
      return ['', '', `Back in ${Math.max(1, Math.ceil(left))}`];
    }
    if (world.ends - world.clock > this.playTicks - seconds(1)) return ['', 'Go', ''];
    return ['', '', ''];
  }

  #drawBoard() {
    const { world } = this;
    if (!world.ready) return;
    this.boardDirty = false;
    const rows = [...world.scores.values()].filter((s) => this.people.has(s.id));
    rows.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    this.board.replaceChildren(...rows.map(({ id, kills }) => {
      const row = document.createElement('li');
      if (id === this.me) row.className = 'me';
      if (!this.people.get(id).online) row.classList.add('away');
      element(row, 'i').style.background = this.#color(id);
      element(row, 'span', '', this.#name(id));
      element(row, 'b', '', String(kills));
      return row;
    }));
  }

  #drawSticks() {
    const box = this.stage.getBoundingClientRect();
    for (const side of ['move', 'aim']) {
      const stick = this.controls.sticks[side];
      if (!stick) {
        this.sticks[side]?.remove();
        this.sticks[side] = null;
        continue;
      }
      if (!this.sticks[side]) {
        this.sticks[side] = element(this.stage, 'div', 'stick');
        element(this.sticks[side], 'i');
      }
      this.sticks[side].style.left = `${stick.x0 - box.left}px`;
      this.sticks[side].style.top = `${stick.y0 - box.top}px`;
      this.sticks[side].firstChild.style.transform = `translate(${stick.x * 34}px, ${stick.y * 34}px)`;
    }
  }
}

export const view = {
  about: 'Tank battle in a walled yard. Drive with WASD and aim with the mouse, or use the arrow keys and space. '
    + 'Shells bounce off steel once and can hit you too. On a phone, the left thumb drives and the right thumb aims and fires.',
  scoring: 'One point per knockout, minus one for knocking yourself out. In teams, everyone gets the team score.',
  options: [
    { key: 'mode', label: 'Mode', values: ['Solo', 'Teams'] },
    { key: 'minutes', label: 'Minutes', values: [2, 3, 5] },
  ],
  createView: (context) => new TankYardView(context),
};
