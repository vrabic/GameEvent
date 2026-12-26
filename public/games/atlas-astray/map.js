// The map: Natural Earth data in the Mercator projection on a canvas, with a
// camera that can be dragged and zoomed and that knows no left or right edge.
// World units: x runs from 0 to 1 around the globe, y grows to the south.
import data from './map-data.js';
import { MAPS, shortestWay, wrapLon } from './geo.js';

const MAX_SCALE = 60_000; // pixels around the globe
const TAP_SLOP = 8;
const FLY_MS = 950;
const REST_MS = 120; // after which a map that stands still gets its glow back
// Room for the pins themselves when the camera shows a group of them.
const [SIDE, ABOVE, BELOW] = [56, 104, 24];
const DETAILS = [450, 900, 1800, 3600, 7200, 14_400, Infinity]; // up to which scale each level of detail is used

const xOf = (lon) => (lon + 180) / 360;
const yOf = (lat) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
const latOf = (y) => (Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) * 360) / Math.PI - 90;
const clamp = (value, low, high) => (low > high ? (low + high) / 2 : Math.max(low, Math.min(high, value)));

// ---- the outlines, once per level of detail

const { scale: [kx, ky], translate: [tx, ty] } = data.transform;
const arcs = data.arcs.map((steps) => {
  const points = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < steps.length; i += 2) {
    x += steps[i];
    y += steps[i + 1];
    points.push(xOf(x * kx + tx), yOf(y * ky + ty));
  }
  return points;
});

function thin(points, gap) {
  if (!gap) return points;
  const out = [points[0], points[1]];
  const end = points.length - 2;
  for (let i = 2; i < end; i += 2) {
    if (Math.hypot(points[i] - out.at(-2), points[i + 1] - out.at(-1)) >= gap) out.push(points[i], points[i + 1]);
  }
  out.push(points[end], points[end + 1]);
  return out;
}

const levels = new Map();
function outlines(scale) {
  const level = DETAILS.findIndex((limit) => scale <= limit);
  if (!levels.has(level)) {
    const gap = Number.isFinite(DETAILS[level]) ? 1.2 / DETAILS[level] : 0;
    const lines = arcs.map((points) => thin(points, gap));
    // Islands and lakes that would be mere dots are left out.
    const visible = (ring) => {
      if (!gap || ring.length > 1) return true;
      const points = lines[ring[0] < 0 ? ~ring[0] : ring[0]];
      return points.some((v, i) => Math.abs(v - points[i % 2]) > 1.5 * gap);
    };
    const line = (path, index, start) => {
      const points = lines[index < 0 ? ~index : index];
      const n = points.length / 2;
      for (let i = 0; i < n; i++) {
        const j = 2 * (index < 0 ? n - 1 - i : i);
        if (i === 0 && start) path.moveTo(points[j], points[j + 1]);
        else path.lineTo(points[j], points[j + 1]);
      }
    };
    const area = (rings) => {
      const path = new Path2D();
      for (const ring of rings.filter(visible)) {
        ring.forEach((index, i) => line(path, index, i === 0));
        path.closePath();
      }
      return path;
    };
    // The data is cut at the date line; that cut is no coast.
    const coast = new Path2D();
    const cut = (x) => x < 1e-4 || x > 1 - 1e-4;
    for (const index of new Set(data.land.filter(visible).flat().map((i) => (i < 0 ? ~i : i)))) {
      const points = lines[index];
      for (let i = 0; i < points.length; i += 2) {
        if (i === 0 || (cut(points[i]) && cut(points[i - 2]))) coast.moveTo(points[i], points[i + 1]);
        else coast.lineTo(points[i], points[i + 1]);
      }
    }
    const borders = new Path2D();
    for (const run of data.borders) run.forEach((index, i) => line(borders, index, i === 0));
    levels.set(level, { land: area(data.land), lakes: area(data.lakes), coast, borders });
  }
  return levels.get(level);
}

const grid = new Path2D();
for (let lon = -180; lon < 180; lon += 15) {
  grid.moveTo(xOf(lon), yOf(-84));
  grid.lineTo(xOf(lon), yOf(84));
}
for (let lat = -75; lat <= 75; lat += 15) {
  grid.moveTo(0, yOf(lat));
  grid.lineTo(1, yOf(lat));
}

/**
 * onTap(lat, lon) when somebody taps the map. grab(x, y) says whether a finger
 * there takes hold of the pin; then onDrag(lat, lon, done) follows it.
 * onMove() after every frame in which the camera has moved.
 */
export function createMap(canvas, { onTap, grab, onDrag, onMove }) {
  const ctx = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let width = 0;
  let height = 0;
  let insets = { top: 0, right: 0, bottom: 0, left: 0 }; // covered by panels
  let area = MAPS.world;
  let camera = { x: 0.5, y: 0.5, scale: 1000 };
  let flight = null;
  let lines = []; // { from, to, color, wide } with from, to as [lat, lon]
  let drawn = 0; // how much of the lines is visible, 0 to 1
  let dirty = true;
  let movedAt = -Infinity;
  let moving = false;
  let frame = 0;

  const free = () => ({ w: Math.max(80, width - insets.left - insets.right), h: Math.max(80, height - insets.top - insets.bottom) });
  // The camera looks at the middle of what the panels leave free.
  const middle = () => ({ x: insets.left + free().w / 2, y: insets.top + free().h / 2 });
  const whole = () => area === MAPS.world;

  function minScale() {
    const { w, h } = free();
    if (whole()) return Math.max(w, 300);
    return Math.min(w / (xOf(area.east) - xOf(area.west)), h / (yOf(area.south) - yOf(area.north)));
  }

  function legal({ x, y, scale }) {
    const { w, h } = free();
    scale = clamp(scale, minScale(), MAX_SCALE);
    const sideX = w / 2 / scale;
    const sideY = h / 2 / scale;
    return {
      scale,
      x: whole() ? x : clamp(x, xOf(area.west) + sideX, xOf(area.east) - sideX),
      y: clamp(y, yOf(area.north) + sideY, yOf(area.south) - sideY),
    };
  }

  function look(next) {
    camera = legal(next);
    movedAt = performance.now();
    dirty = true;
  }

  function flyTo(target) {
    target = legal(target);
    if (whole()) target.x += Math.round(camera.x - target.x); // the short way round
    if (still) { flight = null; look(target); } else flight = { from: camera, to: target, start: performance.now() };
  }

  // The copy of a place that is nearest to where the camera looks.
  function toScreen(lat, lon) {
    const m = middle();
    let x = xOf(lon);
    x += Math.round(camera.x - x);
    return [m.x + (x - camera.x) * camera.scale, m.y + (yOf(lat) - camera.y) * camera.scale];
  }

  function toPlace(sx, sy) {
    const m = middle();
    return [latOf(camera.y + (sy - m.y) / camera.scale), wrapLon((camera.x + (sx - m.x) / camera.scale) * 360 - 180)];
  }

  function zoomAt(sx, sy, factor) {
    const m = middle();
    const { scale } = legal({ ...camera, scale: camera.scale * factor });
    const shift = (at, mid) => (at - mid) * (1 / camera.scale - 1 / scale);
    flight = null;
    look({ x: camera.x + shift(sx, m.x), y: camera.y + shift(sy, m.y), scale });
  }

  function draw() {
    const ratio = Math.min(2, devicePixelRatio || 1);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const { scale } = camera;
    const m = middle();
    const shape = outlines(scale);
    const left = m.x - camera.x * scale;
    const top = m.y - camera.y * scale;
    ctx.lineJoin = 'round';

    const copies = [];
    for (let i = Math.floor(-left / scale); left + i * scale < width; i++) copies.push(left + i * scale);
    const each = (dy, paint) => {
      for (const x of copies) {
        ctx.save();
        ctx.translate(x, top + dy);
        ctx.scale(scale, scale);
        paint();
        ctx.restore();
      }
    };
    const stroke = (path, color, px) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = px / scale;
      ctx.stroke(path);
    };
    each(0, () => stroke(grid, 'rgba(90, 190, 225, .13)', 1));
    // A slab of glass: its edge, the light around it, then the top.
    each(5, () => { ctx.fillStyle = '#0b3a4b'; ctx.fill(shape.land); });
    if (!moving) each(0, () => stroke(shape.coast, 'rgba(90, 190, 225, .2)', 6)); // slow on phones
    each(0, () => {
      ctx.fillStyle = '#2a4553';
      ctx.fill(shape.land);
      ctx.fillStyle = '#10222b';
      ctx.fill(shape.lakes);
      stroke(shape.lakes, 'rgba(90, 190, 225, .5)', 0.8);
      stroke(shape.borders, 'rgba(197, 226, 236, .42)', 1);
      stroke(shape.coast, '#8fdcf5', 1.1);
    });

    if (drawn > 0) for (const line of lines) drawLine(line);
  }

  function drawLine({ way, color, wide }) {
    const count = Math.max(2, Math.ceil(way.length * drawn));
    ctx.strokeStyle = color;
    ctx.globalAlpha = wide ? 1 : 0.55;
    ctx.lineWidth = wide ? 3 : 1.5;
    ctx.setLineDash(wide ? [] : [5, 5]);
    ctx.beginPath();
    // Starts at the answer and goes on from there, so it never jumps to another copy.
    let [x, y] = toScreen(...way[0]);
    let lon = way[0][1];
    ctx.moveTo(x, y);
    for (const [lat, nextLon] of way.slice(1, count)) {
      x += (wrapLon(nextLon - lon) / 360) * camera.scale;
      lon = nextLon;
      ctx.lineTo(x, toScreen(lat, lon)[1]);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  function loop(now) {
    frame = requestAnimationFrame(loop);
    if (flight) {
      const t = Math.max(0, Math.min(1, (now - flight.start) / FLY_MS));
      const s = t * t * (3 - 2 * t);
      const { from, to } = flight;
      look({ x: from.x + (to.x - from.x) * s, y: from.y + (to.y - from.y) * s, scale: from.scale * (to.scale / from.scale) ** s });
      if (t === 1) flight = null;
    }
    const wasMoving = moving;
    moving = now - movedAt < REST_MS;
    if (!width || !(dirty || (wasMoving && !moving))) return;
    dirty = false;
    draw();
    onMove();
  }

  const observer = new ResizeObserver(() => {
    const before = minScale();
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    look({ ...camera, scale: (camera.scale * minScale()) / before });
  });
  observer.observe(canvas);

  // ---- fingers and mouse

  const fingers = new Map();
  let gesture = null; // 'tap', 'pan', 'pin' or 'zoom'
  let hold = null; // from the finger to the tip of the pin it drags

  const position = (event) => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const pinch = () => {
    const [a, b] = [...fingers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, gap: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) };
  };
  const dragTo = (at, done) => onDrag(...toPlace(at.x + hold.x, at.y + hold.y), done);

  function down(event) {
    if (event.button > 0 || fingers.size === 2) return;
    flight = null;
    const at = position(event);
    canvas.setPointerCapture(event.pointerId);
    if (gesture === 'pin') dragTo([...fingers.values()][0], true);
    fingers.set(event.pointerId, { ...at, startX: at.x, startY: at.y });
    hold = fingers.size === 1 ? grab(at.x, at.y) : null;
    gesture = fingers.size === 2 ? 'zoom' : hold ? 'pin' : 'tap';
  }
  function move(event) {
    const finger = fingers.get(event.pointerId);
    if (!finger) return;
    const at = position(event);
    const before = gesture === 'zoom' && fingers.size === 2 ? pinch() : { x: finger.x, y: finger.y };
    if (gesture === 'tap' && Math.hypot(at.x - finger.startX, at.y - finger.startY) > TAP_SLOP) gesture = 'pan';
    Object.assign(finger, at);
    if (gesture === 'pin') return dragTo(at, false);
    if (gesture !== 'pan' && gesture !== 'zoom') return;
    const after = fingers.size === 2 ? pinch() : at;
    look({ ...camera, x: camera.x - (after.x - before.x) / camera.scale, y: camera.y - (after.y - before.y) / camera.scale });
    if (after.gap) zoomAt(after.x, after.y, after.gap / before.gap);
  }
  function up(event) {
    const finger = fingers.get(event.pointerId);
    if (!finger) return;
    fingers.delete(event.pointerId);
    if (gesture === 'pin') dragTo(finger, true);
    else if (gesture === 'tap' && event.type === 'pointerup') onTap(...toPlace(finger.x, finger.y));
    gesture = fingers.size ? 'pan' : null;
  }
  function wheel(event) {
    event.preventDefault();
    const at = position(event);
    const pixels = event.deltaY * (event.deltaMode === 1 ? 30 : 1);
    zoomAt(at.x, at.y, Math.exp(-clamp(pixels, -240, 240) * (event.ctrlKey ? 0.01 : 0.0022)));
  }
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', wheel, { passive: false });
  frame = requestAnimationFrame(loop);

  return {
    toScreen,
    toPlace,
    middle,
    setInsets(next) {
      insets = next;
      look(camera);
    },
    /** Shows a whole map from MAPS, or as much of it as makes sense on a phone. */
    open(id, fly) {
      area = MAPS[id];
      const { w, h } = free();
      const across = xOf(area.east) - xOf(area.west);
      const down = yOf(area.south) - yOf(area.north);
      const scale = Math.max(minScale(), Math.min(h / down, (2.2 * w) / across));
      const target = { x: whole() ? 0.53 : (xOf(area.west) + xOf(area.east)) / 2, y: (yOf(area.south) + yOf(area.north)) / 2, scale };
      if (fly) flyTo(target);
      else { flight = null; look(target); }
    },
    /** Flies to where all these places are in view, around the first one. */
    fit(places, max = 9000) {
      const x0 = xOf(places[0][1]);
      const xs = places.map(([, lon]) => x0 + wrapLon(lon - places[0][1]) / 360);
      const ys = places.map(([lat]) => yOf(lat));
      const [west, east, north, south] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const { w, h } = free();
      const scale = Math.min(max, Math.max(60, w - 2 * SIDE) / Math.max(1e-6, east - west), Math.max(60, h - ABOVE - BELOW) / Math.max(1e-6, south - north));
      flyTo({ x: (west + east) / 2, y: (north + south) / 2 - (ABOVE - BELOW) / 2 / scale, scale });
    },
    zoom(factor) {
      const m = middle();
      zoomAt(m.x, m.y, factor);
    },
    setLines(next) {
      lines = next.map((line) => ({ ...line, way: shortestWay(...line.from, ...line.to) }));
      dirty = true;
    },
    drawLines(share) {
      if (share === drawn) return;
      drawn = share;
      dirty = true;
    },
    destroy() {
      cancelAnimationFrame(frame);
      observer.disconnect();
    },
  };
}
