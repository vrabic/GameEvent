// The building site: short sections that fit behind each other in any order.
// x grows to the right, y grows downwards, the roofs at the seams lie at y 0.
// A full jump is about 135 high and 225 wide.
//
// Every section starts with a roof, where its checkpoint flag stands. `w` is
// where the next section begins. Level 1 is for warming up, 3 is mean.

const roof = (x, w, y = 0) => ({ k: 'block', x, w, y, h: 1400 });
const girder = (x, w, y = 0) => ({ k: 'girder', x, w, y });
const plank = (x, w, y = 0) => ({ k: 'plank', x, w, y });
const belt = (x, w, v, y = 0) => ({ k: 'belt', x, w, y, v });
const light = (x, w, y, phase, period = 200, on = 120) => ({ k: 'light', x, w, y, phase, period, on });
const slide = (x, w, y, dx, phase = 0, period = 260) => ({ k: 'mover', x, w, y, dx, dy: 0, phase, period });
const lift = (x, w, y, dy, phase = 0, period = 260) => ({ k: 'mover', x, w, y, dx: 0, dy, phase, period });
const ball = (x, phase = 0, y = -350, len = 300, swing = 1, period = 170) => ({ k: 'ball', x, y, len, r: 34, swing, phase, period });
const barrels = (x, w, y = 0, v = 190, period = 125) => ({ k: 'barrels', x, w, y, v, period, r: 19 });
const spring = (x, y = 0, power = 1130) => ({ k: 'spring', x, y, power });
const wire = (x, phase = 0, y = 0, period = 140, on = 70) => ({ k: 'wire', x, w: 46, y, h: 210, phase, period, on });
const press = (x, phase = 0, y = 0, period = 170) => ({ k: 'press', x, w: 110, y: y - 210, drop: 204, phase, period });
const vent = (x, w, y = -330, period = 0, on = 0, phase = 0) => ({ k: 'vent', x, w, y, period, on, phase });

export const sections = [
  { name: 'Rooftops', level: 1, w: 1310, parts: [roof(0, 240), roof(370, 170, -50), roof(680, 150, -120), roof(970, 200, -20)] },
  { name: 'Loose planks', level: 1, w: 1270, parts: [roof(0, 220), plank(340, 120, -20), plank(570, 120, -60), plank(800, 120, -20), plank(1020, 120, -50)] },
  { name: 'Conveyors', level: 1, w: 1360, parts: [roof(0, 200), belt(320, 400, -140), belt(850, 360, 170, -40)] },
  { name: 'Springboard', level: 1, w: 1290, parts: [roof(0, 220), roof(340, 150), spring(440), roof(560, 250, -260), roof(950, 190, -90)] },
  { name: 'Barrel alley', level: 1, w: 1250, parts: [roof(0, 1250), barrels(230, 990)] },
  { name: 'Stairs', level: 1, w: 1220, parts: [roof(0, 200), girder(300, 130, -90), girder(490, 130, -180), girder(680, 130, -90), roof(910, 180, -30)] },

  { name: 'Cranes', level: 2, w: 1150, parts: [roof(0, 200), slide(400, 130, -20, 100), slide(790, 130, -60, 110, 0.5)] },
  { name: 'Light bridge', level: 2, w: 1330, parts: [roof(0, 210), ...[0, 1, 2, 3, 4, 5].map((i) => light(300 + i * 165, 125, i % 2 ? -30 : 0, -i * 0.13))] },
  { name: 'Wrecking balls', level: 2, w: 1190, parts: [roof(0, 230), girder(330, 250), ball(455), girder(700, 360), ball(880, 0.35)] },
  { name: 'Lifts', level: 2, w: 1240, parts: [roof(0, 200), lift(290, 130, -90, 110), roof(510, 160, -210), lift(770, 130, -110, 120, 0.4), roof(990, 120, -60)] },
  { name: 'Steam vents', level: 2, w: 1290, parts: [roof(0, 200), vent(270, 180), roof(540, 170, -190), vent(800, 200), roof(1080, 100, -120)] },
  { name: 'Rolling uphill', level: 2, w: 1260, parts: [roof(0, 220), roof(340, 200, -40), roof(660, 480, -40), barrels(680, 440, -40, 230, 100)] },

  { name: 'Live wires', level: 3, w: 1230, parts: [roof(0, 1230), wire(320), wire(560, 0.4), wire(800, 0.7), wire(1010, 0.1)] },
  { name: 'Presses', level: 3, w: 1230, parts: [roof(0, 1230), press(290), press(520, 0.7), press(750, 0.35), press(980, 0)] },
  { name: 'Demolition day', level: 3, w: 1200, parts: [roof(0, 200), slide(400, 150, -20, 90), ball(640, 0.1, -390, 300, 1, 190), slide(740, 150, -30, 90, 0.5), roof(1010, 90, -30)] },
  { name: 'Hot belt', level: 3, w: 1290, parts: [roof(0, 210), belt(320, 460, -110), wire(480), wire(680, 0.5), belt(900, 260, 140, -30)] },
  { name: 'Flicker tower', level: 3, w: 1270, parts: [roof(0, 200), light(290, 130, -70, 0, 220, 130), light(470, 130, -160, 0.85, 220, 130), roof(690, 130, -230), light(910, 120, -120, 0, 200, 120), light(1090, 110, -40, 0.85, 200, 120)] },
  { name: 'Geyser gap', level: 3, w: 1200, parts: [roof(0, 200), vent(280, 170, -300, 200, 120), plank(520, 130, -150), vent(720, 170, -330, 200, 120, 0.5), roof(970, 110, -170)] },
];

const FINISH_W = 620;
const BUCKET = 160;
/** Pick the sections of a race: later races are harder and avoid the last ones. */
export function drawSections(race, races, length, random, avoid = []) {
  const hard = races > 1 ? (race - 1) / (races - 1) : 0.5; // 0 for the first race, 1 for the last
  const pattern = Array.from({ length }, (_, i) => Math.max(1, Math.min(3, Math.round(0.8 + hard * 0.9 + (i / (length - 1)) * 1.3))));
  const picked = [];
  for (const level of pattern) {
    const all = sections.map((_, i) => i).filter((i) => sections[i].level === level && !picked.includes(i));
    const fresh = all.filter((i) => !avoid.includes(i));
    const from = fresh.length ? fresh : all.length ? all : sections.map((_, i) => i).filter((i) => !picked.includes(i));
    picked.push(from[Math.floor(random() * from.length)]);
  }
  return picked;
}

// How far to the left and right a part can reach.
function reach(p) {
  if (p.k === 'mover') return [p.x - Math.abs(p.dx), p.x + p.w + Math.abs(p.dx)];
  if (p.k === 'ball') return [p.x - p.len - p.r, p.x + p.len + p.r];
  if (p.k === 'spring') return [p.x - 40, p.x + 40];
  if (p.k === 'barrels') return [p.x - p.r, p.x + p.w + p.r];
  return [p.x, p.x + p.w];
}

/** Put sections (numbers into the list above) behind each other. */
export function buildCourse(list, fromStart = false) {
  const parts = [];
  const flags = [];
  const names = [];
  let x = 0;
  for (const i of list) {
    flags.push(x + 70);
    names.push(sections[i].name);
    for (const p of sections[i].parts) parts.push({ ...p, x: p.x + x });
    x += sections[i].w;
  }
  const finish = x + 130;
  parts.push(roof(x, FINISH_W), { ...roof(x + FINISH_W - 30, 200, -200) });
  parts.unshift(roof(-260, 260), roof(-460, 220, -260));
  const buckets = new Map();
  parts.forEach((p, i) => {
    const [from, to] = reach(p);
    for (let b = Math.floor((from - 60) / BUCKET); b <= Math.floor((to + 60) / BUCKET); b++) {
      if (!buckets.has(b)) buckets.set(b, []);
      buckets.get(b).push(i);
    }
  });
  const none = [];
  return {
    parts, flags, names, finish, fromStart,
    left: -300,
    right: x + FINISH_W + 100,
    near: (at) => buckets.get(Math.floor(at / BUCKET)) ?? none,
    reach,
  };
}
