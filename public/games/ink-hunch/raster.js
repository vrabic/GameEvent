// WIDTH, HEIGHT and the number of colors and pens must match
// src/games/ink-hunch/picture.js.
export const WIDTH = 300;
export const HEIGHT = 200;
export const COLORS = [
  ['Black', '#000000'], ['Grey', '#8c8c9c'], ['White (eraser)', '#ffffff'], ['Red', '#e0202c'],
  ['Orange', '#ff8a00'], ['Yellow', '#ffe030'], ['Light green', '#58d838'], ['Dark green', '#00783c'],
  ['Light blue', '#40c8ff'], ['Blue', '#2038d0'], ['Pink', '#ff78c0'], ['Brown', '#8c4c20'],
];
export const PENS = [['Fine', 1], ['Medium', 3], ['Broad', 7], ['Huge', 19]];
const PAPER = 2;

/**
 * The drawing as pixels, one color index each. Whole numbers only, so every
 * browser gets exactly the same picture and filling an area never leaks on
 * one screen but not on another.
 */
export class Raster {
  pixels = new Uint8Array(WIDTH * HEIGHT).fill(PAPER);
  strokes = [];

  replace(strokes) {
    this.strokes = strokes;
    this.#redraw();
  }

  apply(message) {
    switch (message.op) {
      case 'start': {
        const stroke = { c: message.c, w: message.w, p: [...message.p] };
        this.strokes.push(stroke);
        this.#paint(stroke);
        break;
      }
      case 'more': {
        const stroke = this.strokes.at(-1);
        if (!stroke?.p) return;
        const from = stroke.p.length - 2;
        stroke.p.push(...message.p);
        this.#paint(stroke, from);
        break;
      }
      case 'fill': {
        const stroke = { c: message.c, fill: message.fill };
        this.strokes.push(stroke);
        this.#paint(stroke);
        break;
      }
      case 'undo':
        this.strokes.pop();
        this.#redraw();
        break;
      case 'wipe':
        this.strokes.push({ wipe: true });
        this.#redraw();
    }
  }

  #redraw() {
    this.pixels.fill(PAPER);
    const start = this.strokes.findLastIndex((s) => s.wipe) + 1;
    for (const stroke of this.strokes.slice(start)) this.#paint(stroke);
  }

  #paint(stroke, from = 0) {
    if (stroke.fill) return this.#flood(...stroke.fill, stroke.c);
    const { c, p } = stroke;
    const size = PENS[stroke.w][1];
    if (p.length === 2) return this.#dot(p[0], p[1], size, c);
    for (let i = from; i + 3 < p.length; i += 2) this.#line(p[i], p[i + 1], p[i + 2], p[i + 3], size, c);
  }

  // Bresenham's line, stamping the pen at every pixel.
  #line(x, y, toX, toY, size, c) {
    const dx = Math.abs(toX - x);
    const dy = -Math.abs(toY - y);
    const stepX = x < toX ? 1 : -1;
    const stepY = y < toY ? 1 : -1;
    let error = dx + dy;
    for (;;) {
      this.#dot(x, y, size, c);
      if (x === toX && y === toY) return;
      const twice = 2 * error;
      if (twice >= dy) { error += dy; x += stepX; }
      if (twice <= dx) { error += dx; y += stepY; }
    }
  }

  #dot(x, y, size, c) {
    const r = (size - 1) / 2;
    const limit = r * r + r; // rounds the corners off, a little generously
    for (let dy = -r; dy <= r; dy++) {
      if (y + dy < 0 || y + dy >= HEIGHT) continue;
      for (let dx = -r; dx <= r; dx++) {
        if (x + dx < 0 || x + dx >= WIDTH || dx * dx + dy * dy > limit) continue;
        this.pixels[(y + dy) * WIDTH + x + dx] = c;
      }
    }
  }

  #flood(x, y, c) {
    const { pixels } = this;
    const start = y * WIDTH + x;
    const old = pixels[start];
    if (old === c) return;
    pixels[start] = c;
    const open = [start];
    const visit = (at) => { if (pixels[at] === old) { pixels[at] = c; open.push(at); } };
    while (open.length) {
      const at = open.pop();
      const column = at % WIDTH;
      if (column > 0) visit(at - 1);
      if (column < WIDTH - 1) visit(at + 1);
      if (at >= WIDTH) visit(at - WIDTH);
      if (at < pixels.length - WIDTH) visit(at + WIDTH);
    }
  }
}
