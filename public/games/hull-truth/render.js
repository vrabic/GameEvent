import { avatarNode } from '../../party/avatars.js';
import { colorOf } from '../../palette.js';
import { HEIGHT, ROOMS, WIDTH, sees, zoneAt } from './deck.js';

const FACE = { a: null, d: null, k: '#151a1e', w: '#ffffff' };

/** An avatar as a picture for the canvas. Its CSS classes do not reach there. */
function sprite(avatar, color) {
  const svg = avatarNode(avatar, color).firstElementChild;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const darker = `rgb(${[r * 0.62 + 6, g * 0.62 + 8, b * 0.62 + 10].map(Math.round).join(',')})`;
  for (const node of svg.querySelectorAll('[class]')) {
    const kind = node.getAttribute('class');
    if (kind in FACE) node.setAttribute('fill', { ...FACE, a: color, d: darker }[kind]);
    else {
      node.setAttribute('fill', 'none');
      node.setAttribute('stroke', kind === 's' ? color : '#151a1e');
      node.setAttribute('stroke-width', kind === 's' ? 4 : 2.4);
      node.setAttribute('stroke-linecap', 'round');
      node.setAttribute('stroke-linejoin', 'round');
    }
  }
  for (const node of svg.querySelectorAll('[stroke="var(--a)"]')) node.setAttribute('stroke', color);
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  svg.setAttribute('width', 128);
  svg.setAttribute('height', 128);
  const image = new Image();
  image.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
  return image;
}

/** Draws the ship. One unit is one tile; `scale` turns it into pixels. */
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.sprites = new Map();
    this.stars = Array.from({ length: 140 }, () => [Math.random(), Math.random(), 0.3 + Math.random() * 0.7]);
    this.shade = document.createElement('canvas'); // one pixel per tile, drawn large and soft
    this.shade.width = WIDTH;
    this.shade.height = HEIGHT;
    this.shadeAt = '';
  }

  setDeck(deck) {
    this.deck = deck;
    this.floor = null;
  }

  spriteOf({ avatar, color }) {
    const key = `${avatar} ${color}`;
    if (!this.sprites.has(key)) this.sprites.set(key, sprite(avatar, colorOf(color)));
    return this.sprites.get(key);
  }

  resize(whole) {
    const { canvas } = this;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (!w || !h) return;
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    // A big screen shows the whole ship, everybody else about 14 x 24 tiles of it.
    const scale = whole ? Math.min(w / (WIDTH + 5), h / (HEIGHT + 2)) : Math.max(24, Math.min(64, Math.sqrt((w * h) / 330)));
    this.scale = Math.round(scale * ratio * 2) / 2;
    this.whole = whole;
    this.floor = null;
  }

  // Everything that never changes, drawn once.
  #paintFloor() {
    const { deck, scale: s } = this;
    const layer = document.createElement('canvas');
    layer.width = Math.ceil((WIDTH + 6) * s);
    layer.height = Math.ceil((HEIGHT + 2) * s);
    const c = layer.getContext('2d');
    c.scale(s, s);
    c.translate(2, 1);

    // hull, with the nose on the right
    const hull = new Path2D('M5 -.6H38C46 -.6 51.4 8 51.4 16S46 32.4 38 32.4H5L-1.4 25V7Z');
    c.fillStyle = '#0a1c24';
    c.save(); c.translate(0, 0.5); c.fill(hull); c.restore();
    const metal = c.createLinearGradient(0, 0, WIDTH, HEIGHT);
    metal.addColorStop(0, '#1b2f3a');
    metal.addColorStop(0.6, '#15242d');
    metal.addColorStop(1, '#2b2723');
    c.fillStyle = metal;
    c.fill(hull);
    c.lineWidth = 0.14;
    c.strokeStyle = '#5abee1';
    c.shadowColor = '#5abee1';
    c.shadowBlur = s * 0.6;
    c.stroke(hull);
    c.shadowBlur = 0;

    const isFloor = (x, y) => x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT && zoneAt(deck, x, y) !== -2;
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        if (!isFloor(x, y)) continue;
        const zone = zoneAt(deck, x, y);
        c.fillStyle = zone < 0 ? '#1d3643' : zone === 0 ? '#5b432f' : '#1f4a5d';
        c.fillRect(x, y, 1.02, 1.02);
        c.fillStyle = (x + y) % 2 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.08)';
        c.fillRect(x + 0.04, y + 0.04, 0.92, 0.92);
        if (!isFloor(x, y - 1)) { // the wall behind, seen from the front
          const face = c.createLinearGradient(0, y - 0.75, 0, y + 0.1);
          face.addColorStop(0, '#6fa8bf');
          face.addColorStop(0.12, '#2f6075');
          face.addColorStop(1, '#123240');
          c.fillStyle = face;
          c.fillRect(x, y - 0.75, 1.02, 0.85);
          c.fillStyle = 'rgba(0,0,0,.22)';
          c.fillRect(x, y + 0.1, 1.02, 0.25);
        }
      }
    }
    c.strokeStyle = 'rgba(143,220,245,.85)';
    c.lineWidth = 0.08;
    c.beginPath();
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        if (!isFloor(x, y)) continue;
        if (!isFloor(x - 1, y)) { c.moveTo(x, y); c.lineTo(x, y + 1); }
        if (!isFloor(x + 1, y)) { c.moveTo(x + 1, y); c.lineTo(x + 1, y + 1); }
        if (!isFloor(x, y + 1)) { c.moveTo(x, y + 1); c.lineTo(x + 1, y + 1); }
        if (!isFloor(x, y - 1)) { c.moveTo(x, y - 0.75); c.lineTo(x + 1, y - 0.75); }
      }
    }
    c.stroke();

    c.textAlign = 'center';
    c.textBaseline = 'middle';
    ROOMS.forEach(({ name, x, y, w, h }, room) => {
      const sealed = room >= deck.open;
      c.font = `600 ${this.whole ? 1.5 : 1.05}px 'Albert Sans', Arial, sans-serif`;
      c.fillStyle = sealed ? 'rgba(197,202,203,.4)' : 'rgba(255,255,255,.62)';
      c.fillText(name, x + w / 2, y + h / 2);
      if (!sealed) return;
      c.setLineDash([0.5, 0.4]);
      c.strokeStyle = 'rgba(197,202,203,.3)';
      c.strokeRect(x, y, w, h);
      c.setLineDash([]);
      c.font = "400 .8px 'Albert Sans', Arial, sans-serif";
      c.fillText('sealed', x + w / 2, y + h / 2 + 1.2);
    });
    // the table in the middle of the galley
    const table = ROOMS[0];
    c.beginPath();
    c.ellipse(table.x + table.w / 2, table.y + table.h / 2, 2.4, 1.2, 0, 0, 7);
    c.strokeStyle = '#f18243';
    c.lineWidth = 0.08;
    c.stroke();
    this.floor = layer;
  }

  #paintShade(me, dark) {
    const key = me ? `${Math.floor(me.x * 2)} ${Math.floor(me.y * 2)} ${dark}` : '';
    if (key === this.shadeAt) return;
    this.shadeAt = key;
    const c = this.shade.getContext('2d');
    const image = c.createImageData(WIDTH, HEIGHT);
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        // A wall is lit like the floor below it.
        const row = zoneAt(this.deck, x, y) === -2 && y + 1 < HEIGHT ? y + 1 : y;
        const lit = zoneAt(this.deck, x, row) !== -2 && sees(this.deck, me, { x: x + 0.5, y: row + 0.5 }, dark);
        const i = (y * WIDTH + x) * 4;
        image.data[i] = 6; image.data[i + 1] = 12; image.data[i + 2] = 17;
        image.data[i + 3] = lit ? 0 : dark ? 232 : 165;
      }
    }
    c.putImageData(image, 0, 0);
  }

  /**
   * me: the own body or null on a big screen; goal: the angle to the next repair, or null; bodies: { x, y, player, label, work, drone, fade };
   * consoles: { broken, rigged, near } in the order of the deck.
   */
  draw({ me, goal, bodies, consoles, dark, blasts, shake, now }) {
    const { canvas, context: c, deck } = this;
    if (!deck || !this.scale) return;
    if (!this.floor) this.#paintFloor();
    const s = this.scale;
    const [w, h] = [canvas.width / s, canvas.height / s];
    const clamp = (at, view, size) => (view >= size + 3 ? (size - view) / 2 : Math.max(-1.5, Math.min(size + 1.5 - view, at - view / 2)));
    const camera = me && !this.whole
      ? { x: clamp(me.x, w, WIDTH + 2), y: clamp(me.y, h, HEIGHT) }
      : { x: (WIDTH + 1 - w) / 2, y: (HEIGHT - h) / 2 };
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = '#c5e9f5';
    for (const [x, y, z] of this.stars) {
      const across = (((x - (now / 60000) * z) % 1) + 1) % 1;
      c.globalAlpha = z * 0.7;
      c.fillRect(across * canvas.width, y * canvas.height, z * s * 0.09, z * s * 0.09);
    }
    c.globalAlpha = 1;
    const wobble = () => (Math.random() - 0.5) * shake * 0.5;
    c.setTransform(s, 0, 0, s, (-camera.x + wobble()) * s, (-camera.y + wobble()) * s);
    c.drawImage(this.floor, -2, -1, this.floor.width / s, this.floor.height / s);

    this.#engine(now);
    deck.consoles.forEach((spot, i) => this.#console(spot, consoles[i], now));
    if (me) {
      this.#paintShade(me, dark);
      c.imageSmoothingEnabled = true;
      c.drawImage(this.shade, 0, 0, WIDTH, HEIGHT);
      // An open fault shows through the dark: its alarm is on every plan.
      deck.consoles.forEach((spot, i) => { if (consoles[i].broken || consoles[i].rigged) this.#signal(spot, consoles[i], now); });
    } else deck.consoles.forEach((spot, i) => { if (consoles[i].broken) this.#signal(spot, consoles[i], now); });
    for (const body of [...bodies].sort((a, b) => a.y - b.y)) this.#body(body, now);
    if (me && goal !== null) this.#arrow(me, goal, now);
    for (const blast of blasts) this.#blast(blast, now);
  }

  #engine(now) {
    const { context: c } = this;
    for (const y of [10.5, 16, 21.5]) {
      const length = 2.6 + Math.sin(now / 70 + y) * 0.4;
      const flame = c.createLinearGradient(-1.4, 0, -1.4 - length, 0);
      flame.addColorStop(0, 'rgba(248,210,176,.95)');
      flame.addColorStop(0.3, 'rgba(241,130,67,.7)');
      flame.addColorStop(1, 'rgba(241,130,67,0)');
      c.fillStyle = flame;
      c.beginPath();
      c.moveTo(-1.4, y - 1); c.lineTo(-1.4 - length, y); c.lineTo(-1.4, y + 1);
      c.fill();
    }
  }

  #console({ x, y }, { broken, near }, now) {
    const { context: c } = this;
    c.fillStyle = 'rgba(0,0,0,.35)';
    c.fillRect(x - 0.05, y + 0.75, 1.15, 0.4);
    c.fillStyle = '#0b3a4b';
    c.fillRect(x + 0.02, y + 0.1, 0.96, 0.9);
    c.fillStyle = '#3b7086';
    c.fillRect(x + 0.02, y - 0.3, 0.96, 0.95);
    const on = !broken || Math.sin(now / 130) > -0.2;
    c.fillStyle = broken ? (on ? '#f18243' : '#5a3322') : '#8fdcf5';
    c.fillRect(x + 0.14, y - 0.18, 0.72, 0.6);
    c.fillStyle = broken ? '#151a1e' : '#0b5d7c';
    if (broken) { c.fillRect(x + 0.45, y - 0.1, 0.1, 0.27); c.fillRect(x + 0.45, y + 0.23, 0.1, 0.1); } else {
      for (let i = 0; i < 3; i++) c.fillRect(x + 0.22, y - 0.1 + i * 0.16, 0.2 + (Math.floor(now / 400 + i * 1.7 + x) % 4) * 0.1, 0.07);
    }
    if (!near) return;
    c.strokeStyle = '#fff';
    c.lineWidth = 0.09;
    c.strokeRect(x - 0.12, y - 0.44, 1.24, 1.56);
  }

  #signal({ x, y }, { broken, rigged }, now) {
    const { context: c } = this;
    if (broken) {
      const pulse = (now / 900) % 1;
      c.strokeStyle = `rgba(241,130,67,${1 - pulse})`;
      c.lineWidth = 0.12;
      c.beginPath();
      c.arc(x + 0.5, y + 0.2, 0.5 + pulse * 1.1, 0, 7);
      c.stroke();
    }
    if (!rigged) return;
    c.fillStyle = '#ff6a4d';
    c.beginPath();
    c.moveTo(x + 0.5, y - 1.25); c.lineTo(x + 0.85, y - 0.9); c.lineTo(x + 0.5, y - 0.55); c.lineTo(x + 0.15, y - 0.9);
    c.fill();
  }

  #body({ x, y, player, label, work, drone, fade, mate }, now) {
    const { context: c } = this;
    c.globalAlpha = fade * (drone ? 0.75 : 1);
    const lift = drone ? 0.35 + Math.sin(now / 300 + x) * 0.08 : 0;
    c.fillStyle = 'rgba(0,0,0,.4)';
    c.beginPath(); c.ellipse(x, y + 0.42, 0.55, 0.2, 0, 0, 7); c.fill();
    c.strokeStyle = colorOf(player.color);
    c.lineWidth = 0.07;
    c.beginPath(); c.ellipse(x, y + 0.42, 0.62, 0.25, 0, 0, 7); c.stroke();
    const image = this.spriteOf(player);
    if (image.complete && image.naturalWidth) c.drawImage(image, x - 0.65, y - 0.85 - lift, 1.3, 1.3);
    if (drone) {
      c.strokeStyle = '#f8d2b0';
      c.lineWidth = 0.08;
      for (const dx of [-0.45, -0.15, 0.15, 0.45]) { c.beginPath(); c.moveTo(x + dx, y - 0.9 - lift); c.lineTo(x + dx, y + 0.4 - lift); c.stroke(); }
    }
    if (work) {
      c.fillStyle = '#f8d2b0';
      for (let i = 0; i < 4; i++) {
        const t = (now / 350 + i / 4) % 1;
        const angle = i * 1.9 + Math.floor(now / 350 + i / 4) * 2.3;
        c.fillRect(work.x + 0.5 + Math.cos(angle) * t * 0.8, work.y + 0.2 + Math.sin(angle) * t * 0.6, 0.12, 0.12);
      }
    }
    const size = 0.52;
    c.font = `600 ${size}px 'Albert Sans', Arial, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const width = c.measureText(label).width + 0.36;
    c.fillStyle = 'rgba(15,19,23,.82)';
    c.beginPath(); c.roundRect(x - width / 2, y + 0.72, width, 0.7, 0.2); c.fill();
    c.fillStyle = mate ? '#ff9a85' : '#fff';
    c.fillText(label, x, y + 1.09);
    c.globalAlpha = 1;
  }

  #arrow({ x, y }, angle, now) {
    const { context: c } = this;
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.translate(1.55 + (Math.sin(now / 180) + 1) * 0.12, 0);
    c.beginPath();
    c.moveTo(0.75, 0); c.lineTo(-0.1, -0.6); c.lineTo(0.12, 0); c.lineTo(-0.1, 0.6); c.closePath();
    c.lineWidth = 0.16;
    c.strokeStyle = '#151a1e';
    c.stroke();
    c.fillStyle = '#f18243';
    c.fill();
    c.restore();
  }

  #blast({ x, y, at }, now) {
    const { context: c } = this;
    const t = Math.max(0, now - at) / 900;
    if (t >= 1) return;
    c.fillStyle = `rgba(248,210,176,${(1 - t) * 0.8})`;
    c.beginPath(); c.arc(x, y, t * 3.2, 0, 7); c.fill();
    c.fillStyle = '#f18243';
    for (let i = 0; i < 16; i++) {
      const angle = i * 2.4;
      const far = t * (2 + (i % 4));
      const size = 0.35 * (1 - t);
      c.fillRect(x + Math.cos(angle) * far, y + Math.sin(angle) * far, size, size);
    }
  }

  /** The plan of the ship in the corner. */
  drawPlan(canvas, me, consoles, now) {
    if (!this.deck) return;
    const c = canvas.getContext('2d');
    const s = canvas.width / WIDTH;
    c.setTransform(s, 0, 0, s, 0, 0);
    c.clearRect(0, 0, WIDTH, HEIGHT);
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const zone = zoneAt(this.deck, x, y);
        if (zone === -2) continue;
        c.fillStyle = zone < 0 ? '#28505f' : zone === 0 ? '#8a6040' : '#3a88a6';
        c.fillRect(x, y, 1.05, 1.05);
      }
    }
    this.deck.consoles.forEach(({ x, y }, i) => {
      if (!consoles[i].broken && !consoles[i].rigged) return;
      c.fillStyle = consoles[i].rigged ? '#ff6a4d' : '#f8d2b0';
      const size = Math.sin(now / 160) > 0 ? 2.6 : 2;
      c.fillRect(x + 0.5 - size / 2, y + 0.5 - size / 2, size, size);
    });
    c.fillStyle = '#fff';
    c.beginPath(); c.arc(me.x, me.y, 1.7, 0, 7); c.fill();
    c.strokeStyle = '#151a1e';
    c.lineWidth = 0.6;
    c.stroke();
  }
}
