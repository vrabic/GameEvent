// Everything on the square is drawn here, in units of the square, and then
// kept as pictures. Heights go up the screen, the ground is seen at a slant.
import { DIRECTIONS, HATS, PLACE_RADIUS } from './rules.js';

export const TILT = 0.66;
export const TALL = 78; // height of a figure
const TAU = Math.PI * 2;
const COAT = ['#d4674a', '#4a8fb8', '#6fa06a', '#9a6cb0', '#d6a644', '#e0dbcd', '#56687a', '#cf7d95'];
const HAT = ['#2b333b', '#efe3cc', '#b5442f', '#2f6d86', '#e0a03c', '#5b3f6b'];
export const PLACE_COLOR = ['#5abee1', '#f49b67', '#f8d2b0', '#ff8ad1', '#7cf0c4', '#b79aff'];

/** Pictures by name, painted when first needed, for one size at a time. */
export function createAlbum() {
  let ratio = 1;
  const pictures = new Map();
  return {
    resize(next) { if (next !== ratio) { ratio = next; pictures.clear(); } },
    // box: left, top, width, height around the point (0, 0)
    draw(g, key, x, y, [left, top, width, height], paint) {
      let picture = pictures.get(key);
      if (!picture) {
        picture = document.createElement('canvas');
        picture.width = Math.ceil(width * ratio);
        picture.height = Math.ceil(height * ratio);
        const p = picture.getContext('2d');
        p.scale(ratio, ratio);
        p.translate(-left, -top);
        paint(p);
        pictures.set(key, picture);
      }
      g.drawImage(picture, x + left, y + top, picture.width / ratio, picture.height / ratio);
    },
  };
}

function shape(g, fill, trace) {
  g.beginPath();
  trace(g);
  g.fillStyle = fill;
  g.fill();
}
const oval = (g, fill, x, y, rx, ry, turn = 0) => shape(g, fill, () => g.ellipse(x, y, rx, ry, turn, 0, TAU));
const box = (g, fill, x, y, w, h, r = 0) => shape(g, fill, () => g.roundRect(x, y, w, h, r));
function across(g, from, to, stops) {
  const gradient = g.createLinearGradient(from, 0, to, 0);
  stops.forEach(([at, color]) => gradient.addColorStop(at, color));
  return gradient;
}
function sheen(g, from, to) { // light from the left, shade on the right
  return across(g, from, to, [[0, 'rgba(255,255,255,.34)'], [0.35, 'rgba(255,255,255,.04)'], [0.6, 'rgba(0,0,0,.06)'], [1, 'rgba(0,0,0,.5)']]);
}

// ---- figures

const FIGURE_BOX = [-30, -92, 60, 104];

/** frame: 0 stands, 1 and 2 are the two halves of a stride. */
export function drawFigure(g, album, look, facing, frame, x, y) {
  album.draw(g, `f${look}/${facing}/${frame}`, x, y, FIGURE_BOX, (p) => paintFigure(p, look, facing, frame));
}

function paintFigure(g, look, facing, frame) {
  const coat = COAT[Math.floor(look / HATS)];
  const hat = look % HATS;
  const hatColor = HAT[(hat + Math.floor(look / HATS) * 2) % HAT.length];
  const [dx, dy] = DIRECTIONS[facing];
  const stride = frame === 0 ? 0 : frame === 1 ? 1 : -1;

  oval(g, 'rgba(0,0,0,.36)', 3, 1, 21, 9);
  for (const side of [-1, 1]) {
    const swing = side * stride * 5;
    oval(g, '#12171c', side * 7 * (1 - Math.abs(dx) * 0.35) + dx * swing, -1 + dy * swing * TILT - (stride === side ? 2 : 0), 6.5, 4.5);
  }

  const body = () => {
    g.moveTo(-9, -46);
    g.bezierCurveTo(-13, -34, -17, -18, -18, -8);
    g.quadraticCurveTo(0, 2, 18, -8);
    g.bezierCurveTo(17, -18, 13, -34, 9, -46);
    g.quadraticCurveTo(0, -52, -9, -46);
  };
  shape(g, coat, body);
  shape(g, sheen(g, -18, 18), body);
  if (dy > -0.5) { // buttons show from the front
    for (const h of [-36, -27, -18]) oval(g, 'rgba(15,19,23,.55)', dx * 11, h + Math.abs(dx) * -0.5, 1.6, 1.6);
  }
  for (const side of [-1, 1]) {
    const swing = -side * stride * 5;
    g.beginPath();
    g.moveTo(side * 9, -42);
    g.quadraticCurveTo(side * 17, -34, side * 15 + dx * swing, -21 + dy * swing * 0.5);
    g.lineCap = 'round';
    g.lineWidth = 7.5; g.strokeStyle = 'rgba(10,14,18,.5)'; g.stroke();
    g.lineWidth = 6; g.strokeStyle = coat; g.stroke();
    oval(g, '#ead9c4', side * 15 + dx * swing, -20 + dy * swing * 0.5, 3, 3);
  }
  box(g, 'rgba(15,19,23,.35)', -8, -49, 16, 4, 2);

  // the head, and the mask that everybody wears
  const head = g.createRadialGradient(-5, -64, 2, 0, -59, 15);
  head.addColorStop(0, '#8d7866');
  head.addColorStop(1, '#3f342d');
  oval(g, head, 0, -59, 13.5, 14);
  if (dy > -0.5) {
    g.save();
    g.beginPath(); g.ellipse(0, -59, 13.5, 14, 0, 0, TAU); g.clip();
    const cx = dx * 6.5;
    const wide = 11.5 * (1 - Math.abs(dx) * 0.22);
    const mask = g.createLinearGradient(cx - wide, -70, cx + wide, -46);
    mask.addColorStop(0, '#ffffff');
    mask.addColorStop(1, '#b9c4cb');
    oval(g, mask, cx, -57.5, wide, 12.5);
    for (const side of [-1, 1]) oval(g, '#1a2a35', cx + dx * 2 + side * 4.4 * (1 - Math.abs(dx) * 0.3), -59, 1.9, 2.7);
    g.beginPath();
    g.arc(cx + dx * 2, -54.5, 3.2, 0.35, Math.PI - 0.35);
    g.lineWidth = 1.3; g.strokeStyle = '#1a2a35'; g.stroke();
    g.restore();
  }
  HATTERS[hat](g, hatColor, dx);
}

const HATTERS = [
  (g, c) => { // hair with a bun
    shape(g, c, () => { g.arc(0, -61, 14, Math.PI * 1.02, -Math.PI * 0.02); g.quadraticCurveTo(0, -70, -14, -61); });
    oval(g, c, 0, -78, 6.5, 6);
    oval(g, 'rgba(255,255,255,.22)', -2, -80, 2.5, 2);
  },
  (g, c) => { // bowler
    const dome = () => { g.moveTo(-11, -68); g.bezierCurveTo(-11, -86, 11, -86, 11, -68); };
    oval(g, c, 0, -68, 18, 4.5);
    shape(g, c, dome); shape(g, sheen(g, -11, 11), dome);
    box(g, 'rgba(255,255,255,.3)', -11, -71.5, 22, 2.5);
  },
  (g, c) => { // woolly hat
    const dome = () => { g.moveTo(-14, -63); g.bezierCurveTo(-14, -84, 14, -84, 14, -63); g.quadraticCurveTo(0, -69, -14, -63); };
    shape(g, c, dome); shape(g, sheen(g, -14, 14), dome);
    oval(g, '#f4efe6', 0, -81, 5, 5);
  },
  (g, c) => { // top hat
    oval(g, c, 0, -69, 17, 4.5);
    box(g, c, -10, -88, 20, 20, 2); box(g, sheen(g, -10, 10), -10, -88, 20, 20, 2);
    box(g, '#f18243', -10, -74, 20, 3.5);
  },
  (g, c) => { // sun hat
    oval(g, c, 0, -67, 24, 7); oval(g, sheen(g, -24, 24), 0, -67, 24, 7);
    const dome = () => { g.moveTo(-11, -68); g.bezierCurveTo(-10, -81, 10, -81, 11, -68); };
    shape(g, c, dome); shape(g, 'rgba(255,255,255,.14)', dome);
  },
  (g, c, dx) => { // headphones
    g.beginPath(); g.arc(0, -60, 15, Math.PI * 1.05, -Math.PI * 0.05);
    g.lineWidth = 4; g.strokeStyle = c; g.stroke();
    for (const side of [-1, 1]) if (dx * side < 0.9) box(g, c, side * 14.5 - 3.5, -64, 7, 12, 3);
  },
];

/** The mask alone, for the moment it comes off. */
export function drawMask(g, x, y, turn, size = 1) {
  g.save();
  g.translate(x, y); g.rotate(turn); g.scale(size, size);
  oval(g, '#ffffff', 0, 0, 11, 12.5);
  oval(g, '#1a2a35', -4.4, -1.5, 1.9, 2.7); oval(g, '#1a2a35', 4.4, -1.5, 1.9, 2.7);
  g.beginPath(); g.arc(0, 3, 3.2, 0.35, Math.PI - 0.35); g.lineWidth = 1.3; g.strokeStyle = '#1a2a35'; g.stroke();
  g.restore();
}

// ---- the square

export function paintGround(square, ratio, font) {
  const { width, height, places } = square;
  const deep = height * TILT;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((width + 40) * ratio);
  canvas.height = Math.ceil((deep + 60) * ratio);
  const g = canvas.getContext('2d');
  g.scale(ratio, ratio);
  g.translate(20, 20);
  box(g, '#0b3a4b', 0, 14, width, deep, 34);
  box(g, '#0f5168', 0, 8, width, deep, 34);
  const floor = g.createLinearGradient(0, 0, width * 0.7, deep);
  floor.addColorStop(0, '#2a5163'); floor.addColorStop(0.5, '#1d3947'); floor.addColorStop(1, '#263742');
  box(g, floor, 0, 0, width, deep, 34);
  g.save();
  g.beginPath(); g.roundRect(0, 0, width, deep, 34); g.clip();
  const tile = width / 20;
  for (let i = 0; i < 20; i++) {
    for (let j = 0; j * tile < height; j++) {
      if ((i + j) % 2) { g.fillStyle = 'rgba(143,220,245,.045)'; g.fillRect(i * tile, j * tile * TILT, tile, tile * TILT); }
    }
  }
  g.strokeStyle = 'rgba(143,220,245,.13)'; g.lineWidth = 1;
  g.beginPath();
  for (let i = 1; i < 20; i++) { g.moveTo(i * tile, 0); g.lineTo(i * tile, deep); }
  for (let j = 1; j * tile < height; j++) { g.moveTo(0, j * tile * TILT); g.lineTo(width, j * tile * TILT); }
  g.stroke();
  const warm = g.createRadialGradient(width * 0.8, 0, 0, width * 0.8, 0, width * 0.55);
  warm.addColorStop(0, 'rgba(241,130,67,.3)'); warm.addColorStop(1, 'rgba(241,130,67,0)');
  g.fillStyle = warm; g.fillRect(0, 0, width, deep);
  g.restore();
  g.lineWidth = 2; g.strokeStyle = 'rgba(143,220,245,.55)';
  g.beginPath(); g.roundRect(1, 1, width - 2, deep - 2, 33); g.stroke();

  places.forEach((place, i) => {
    const y = place.y * TILT;
    const r = PLACE_RADIUS;
    const color = PLACE_COLOR[i];
    g.globalAlpha = 0.5; oval(g, color, place.x, y + 5, r, r * TILT); g.globalAlpha = 1;
    oval(g, '#1a2f3a', place.x, y, r, r * TILT);
    const glow = g.createRadialGradient(place.x, y, 10, place.x, y, r);
    glow.addColorStop(0, `${color}22`); glow.addColorStop(1, `${color}77`);
    oval(g, glow, place.x, y, r, r * TILT);
    g.lineWidth = 3; g.strokeStyle = color; g.beginPath(); g.ellipse(place.x, y, r, r * TILT, 0, 0, TAU); g.stroke();
    g.font = `600 19px ${font}`; g.textAlign = 'center'; g.fillStyle = '#fff';
    const label = place.name.replace('the ', '');
    g.fillText(label[0].toUpperCase() + label.slice(1), place.x, y + r * TILT + 26);
  });
  return canvas;
}

// ---- what stands at the six places, 0 is the ground

export const PROP_BOX = [-80, -140, 160, 165];
export const propLine = (place) => place.y - PLACE_RADIUS * 0.62; // figures with a smaller y walk behind it
export function drawProp(g, album, index, x, y) {
  album.draw(g, `p${index}`, x, y, PROP_BOX, (p) => {
    oval(p, 'rgba(0,0,0,.35)', 4, 4, 60, 18);
    PROPS[index](p);
  });
}

const PROPS = [
  (g) => { // fountain
    const bowl = (y, r, h) => {
      const side = () => { g.moveTo(-r, y); g.quadraticCurveTo(-r * 0.8, y + h, 0, y + h + r * 0.14); g.quadraticCurveTo(r * 0.8, y + h, r, y); };
      shape(g, '#b9c7cf', side); shape(g, sheen(g, -r, r), side);
      oval(g, '#dfe8ec', 0, y, r, r * 0.3); oval(g, '#2ba3d0', 0, y, r * 0.88, r * 0.24); oval(g, 'rgba(255,255,255,.4)', -r * 0.25, y - 1, r * 0.35, r * 0.07);
    };
    bowl(-16, 60, 14);
    box(g, '#b9c7cf', -9, -62, 18, 48, 4); box(g, sheen(g, -9, 9), -9, -62, 18, 48, 4);
    bowl(-62, 32, 9);
    box(g, '#b9c7cf', -5, -88, 10, 26, 3);
    g.lineCap = 'round';
    for (const [w, c] of [[5, 'rgba(90,190,225,.55)'], [2, 'rgba(255,255,255,.85)']]) {
      g.lineWidth = w; g.strokeStyle = c; g.beginPath();
      for (const s of [-1, 1]) {
        g.moveTo(0, -90); g.quadraticCurveTo(s * 16, -122, s * 24, -66);
        g.moveTo(s * 29, -60); g.quadraticCurveTo(s * 44, -62, s * 46, -18);
        g.moveTo(s * 14, -56); g.quadraticCurveTo(s * 24, -52, s * 24, -10);
      }
      g.stroke();
    }
  },
  (g) => { // tea stand
    for (const x of [-56, 50]) box(g, '#7c4a2e', x, -96, 6, 96);
    box(g, '#a8623a', -60, -44, 120, 46, 5); box(g, sheen(g, -60, 60), -60, -44, 120, 46, 5);
    for (let i = 1; i < 6; i++) box(g, 'rgba(0,0,0,.22)', -60 + i * 20, -42, 1.5, 42);
    box(g, '#e2b587', -65, -51, 130, 9, 4);
    oval(g, '#8fdcf5', 2, -64, 16, 13); oval(g, 'rgba(255,255,255,.55)', -4, -69, 5, 4); oval(g, '#5abee1', 2, -77, 7, 3); oval(g, '#fff', 2, -80, 2.5, 2.5);
    g.lineWidth = 5; g.strokeStyle = '#8fdcf5'; g.lineCap = 'round';
    g.beginPath(); g.moveTo(16, -61); g.quadraticCurveTo(26, -64, 29, -74); g.stroke();
    g.beginPath(); g.arc(-15, -64, 8, 1.6, 4.7); g.stroke();
    for (const x of [-42, 46]) { box(g, '#fff', x - 6, -61, 12, 10, 3); }
    for (let i = 0; i < 7; i++) {
      const x = -70 + i * 20;
      const strip = () => { g.moveTo(x + 6, -122); g.lineTo(x + 20 - (i > 3 ? 6 : 0) + (i < 3 ? 6 : 0), -122); g.lineTo(x + 20, -94); g.arc(x + 10, -94, 10, 0, Math.PI); };
      shape(g, i % 2 ? '#fff4e6' : '#f18243', strip);
    }
    shape(g, 'rgba(0,0,0,.16)', () => g.rect(-70, -99, 140, 6));
  },
  (g) => { // bookstall
    box(g, '#5a3c28', -62, -112, 124, 114, 6); box(g, sheen(g, -62, 62), -62, -112, 124, 114, 6);
    const colors = ['#f18243', '#5abee1', '#f8d2b0', '#7cf0c4', '#ff6a5c', '#b79aff', '#ffd23f', '#e8eef1'];
    [-104, -68, -32].forEach((top, row) => {
      box(g, '#2c1c12', -55, top, 110, 30, 2);
      let x = -53;
      for (let n = row * 5; x < 44; n++) {
        const w = 6 + ((n * 7) % 5);
        const h = 19 + ((n * 11) % 9);
        box(g, colors[(n * 3 + row) % colors.length], x, top + 30 - h, w, h, 1.5);
        box(g, 'rgba(0,0,0,.3)', x + w - 2, top + 30 - h, 2, h);
        x += w + 1.5;
      }
      box(g, '#8a5f41', -58, top + 30, 116, 4);
    });
  },
  (g) => { // jukebox
    const arch = (r, top, bottom) => { g.moveTo(-r, bottom); g.lineTo(-r, top + r); g.arc(0, top + r, r, Math.PI, 0); g.lineTo(r, bottom); };
    shape(g, '#6b2d4d', () => arch(44, -126, 2)); shape(g, sheen(g, -44, 44), () => arch(44, -126, 2));
    ['#ffd23f', '#ff8ad1', '#5abee1'].forEach((c, i) => { g.lineWidth = 4.5; g.strokeStyle = c; g.beginPath(); arch(38 - i * 7, -119 + i * 7, -6); g.stroke(); });
    shape(g, '#1a1420', () => arch(20, -99, -48));
    oval(g, '#0d0d12', 0, -72, 15, 15); oval(g, '#f18243', 0, -72, 5, 5); g.lineWidth = 0.8; g.strokeStyle = 'rgba(255,255,255,.4)';
    for (const r of [8, 11]) { g.beginPath(); g.arc(0, -72, r, 0, TAU); g.stroke(); }
    box(g, '#f8d2b0', -19, -42, 38, 32, 4); for (let i = 0; i < 4; i++) box(g, '#6b2d4d', -15, -37 + i * 7, 30, 2.5);
  },
  (g) => { // tree
    box(g, '#6d4a33', -8, -56, 16, 58, 5); box(g, sheen(g, -8, 8), -8, -56, 16, 58, 5);
    for (const [x, y, r] of [[-28, -66, 30], [28, -68, 30], [0, -58, 28], [-14, -98, 30], [16, -100, 28]]) {
      const leaf = g.createRadialGradient(x - r * 0.4, y - r * 0.4, 2, x, y, r);
      leaf.addColorStop(0, '#9ff5cf'); leaf.addColorStop(0.5, '#3aa680'); leaf.addColorStop(1, '#1a604c');
      oval(g, leaf, x, y, r, r);
    }
    for (const [x, y] of [[-34, -60], [-8, -72], [18, -58], [34, -80], [-20, -104], [10, -112], [2, -90]]) { oval(g, 'rgba(255,210,63,.35)', x, y, 6, 6); oval(g, '#fff0a3', x, y, 2.6, 2.6); }
  },
  (g) => { // telescope
    g.lineCap = 'round';
    for (const [w, c] of [[8, '#3a3050'], [3, '#8472ad']]) {
      g.lineWidth = w; g.strokeStyle = c; g.beginPath();
      for (const x of [-34, 0, 34]) { g.moveTo(0, -62); g.lineTo(x, x ? 0 : 8); }
      g.stroke();
    }
    g.save(); g.translate(0, -70); g.rotate(-0.55);
    const tube = g.createLinearGradient(0, -14, 0, 14);
    tube.addColorStop(0, '#e3d6ff'); tube.addColorStop(0.45, '#9478d6'); tube.addColorStop(1, '#41306e');
    box(g, tube, -46, -9, 50, 18, 4); box(g, tube, 0, -13, 58, 26, 4); box(g, '#f8d2b0', 50, -15, 9, 30, 3); box(g, '#f8d2b0', -3, -14, 6, 28, 2); box(g, '#2a2140', -56, -6, 12, 12, 3);
    g.restore();
    oval(g, '#f8d2b0', 0, -64, 7, 7);
  },
];
