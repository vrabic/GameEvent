// The courses, all inside a field of 1600 x 900. Everything bounces: outlines
// and walls, bumpers (which kick), rotors and gates (which move).
//   floors    outlines of the ground, each one closed by a wall
//   walls     [x1, y1, x2, y2] lines across the ground
//   bumpers   [x, y, radius]
//   rotors    { x, y, reach, arms, spin }          spin in radians a second
//   gates     { line, by: [x, y], every, late }    slides back and forth
//   sand, ice, water     [x, y, w, h] or [x, y, radius]
//   belts     { area: [x, y, w, h], push: [x, y] } pushes balls along
//   pulls     { x, y, r, flat, force }             towards the middle, or away
//   portals   [[x1, y1, x2, y2], ...]              in one end, out of the other
export const FIELD = { w: 1600, h: 900 };

const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

const drawn = [
  {
    name: 'Off the cushion', hint: 'Straight into the slanted wall, and it sends you up to the hole.', par: 2,
    floors: [[[80, 520], [1080, 520], [1080, 80], [1520, 80], [1520, 480], [1180, 820], [80, 820]]],
    bumpers: [[690, 670, 44]],
    sand: [[1110, 110, 110, 150]],
    tee: [220, 670], hole: [1300, 210],
  },
  {
    name: 'Two mills', hint: 'Wait for the gap between the arms.', par: 3,
    floors: [[[80, 200], [1520, 200], [1520, 700], [80, 700]]],
    walls: [[560, 200, 560, 330], [560, 570, 560, 700], [1040, 200, 1040, 330], [1040, 570, 1040, 700]],
    rotors: [{ x: 560, y: 450, reach: 80, arms: 2, spin: 1.3 }, { x: 1040, y: 450, reach: 80, arms: 2, spin: -1.6 }],
    sand: [[1250, 230, 110, 110], [1250, 560, 110, 110]],
    bumpers: [[800, 300, 34], [800, 600, 34]],
    tee: [220, 450], hole: [1390, 450],
  },
  {
    name: 'Pinball', hint: 'The orange bumpers kick harder than you do.', par: 3,
    floors: [[[80, 300], [300, 80], [1300, 80], [1520, 300], [1520, 600], [1300, 820], [300, 820], [80, 600]]],
    bumpers: [[520, 280, 52], [520, 620, 52], [760, 450, 60], [980, 230, 46], [980, 670, 46], [1180, 370, 34], [1180, 530, 34]],
    walls: [[690, 170, 810, 170], [690, 730, 810, 730]],
    tee: [230, 450], hole: [1370, 450],
  },
  {
    name: 'Thin ice', hint: 'On ice the ball hardly slows down. Water costs a stroke.', par: 3,
    floors: [[[80, 80], [1520, 80], [1520, 820], [80, 820]]],
    walls: [[560, 80, 560, 520], [1040, 380, 1040, 820]],
    ice: [[330, 540, 720, 270], [570, 90, 460, 450]],
    water: [[800, 400, 60], [1150, 660, 150, 90]],
    tee: [320, 210], hole: [1330, 230],
  },
  {
    name: 'Wormholes', hint: 'Two portals to choose from. One of them is kinder.', par: 3,
    floors: [box(80, 180, 520, 540), box(740, 80, 780, 330), box(740, 490, 780, 330)],
    walls: [[380, 180, 380, 360], [380, 540, 380, 720]],
    portals: [[500, 280, 840, 245], [500, 620, 840, 655], [1430, 655, 1430, 150]],
    bumpers: [[1080, 170, 34], [1080, 320, 34]],
    water: [[1060, 590, 150, 130]],
    tee: [200, 450], hole: [1300, 300],
  },
  {
    name: 'Little planets', hint: 'The planets bend your line. Aim past them, not at them.', par: 3,
    floors: [[[80, 250], [250, 80], [1350, 80], [1520, 250], [1520, 650], [1350, 820], [250, 820], [80, 650]]],
    planets: [[560, 390, 60], [900, 580, 66], [1190, 320, 50]],
    pulls: [{ x: 560, y: 390, r: 230, force: 420 }, { x: 900, y: 580, r: 240, force: 460 }, { x: 1190, y: 320, r: 200, force: 400 }],
    tee: [210, 450], hole: [1390, 240],
  },
  {
    name: 'The volcano', hint: 'Too soft and you roll back down. Too hard and you fly over.', par: 3,
    floors: [[[80, 330], [520, 330], [760, 80], [1300, 80], [1520, 300], [1520, 600], [1300, 820], [760, 820], [520, 570], [80, 570]]],
    pulls: [{ x: 1040, y: 450, r: 300, flat: 70, force: -560 }],
    bumpers: [[420, 450, 34], [1420, 450, 38]],
    tee: [200, 450], hole: [1040, 450],
  },
  {
    name: 'Conveyor hall', hint: 'The belts carry you along, or straight back.', par: 4,
    floors: [[[80, 80], [1520, 80], [1520, 820], [80, 820]]],
    walls: [[440, 80, 440, 600], [800, 300, 800, 820], [1160, 80, 1160, 600]],
    belts: [
      { area: [90, 300, 340, 260], push: [0, 420] },
      { area: [450, 300, 340, 300], push: [0, -420] },
      { area: [810, 300, 340, 300], push: [0, -400] },
      { area: [1170, 420, 340, 190], push: [0, -420] },
    ],
    bumpers: [[1340, 340, 30]],
    tee: [260, 190], hole: [1340, 190],
  },
  {
    name: 'The works', hint: 'A bit of everything. The portal is the short cut.', par: 4,
    floors: [[[80, 80], [1520, 80], [1520, 820], [80, 820]]],
    walls: [[80, 450, 900, 450], [1200, 250, 1200, 610], [500, 80, 500, 170], [500, 360, 500, 450]],
    rotors: [{ x: 1040, y: 450, reach: 85, arms: 3, spin: 1.2 }],
    gates: [{ line: [500, 190, 500, 260], by: [0, 80], every: 3.2 }],
    portals: [[820, 370, 160, 740]],
    water: [[600, 720, 80]],
    sand: [[760, 660, 120, 150]],
    ice: [[1210, 90, 300, 330]],
    bumpers: [[720, 220, 40], [330, 560, 34], [1360, 480, 36]],
    tee: [220, 265], hole: [1360, 690],
  },
];

const WALL = 9;
const circle = ([x, y, r]) => ({ x, y, r });
const zone = (kind) => (a) => (a.length === 3 ? { kind, x: a[0], y: a[1], r: a[2] } : { kind, x: a[0], y: a[1], w: a[2], h: a[3] });
const line = ([x1, y1, x2, y2]) => ({ x1, y1, x2, y2, r: WALL });

/** Turns a drawn course into the lists that the simulation walks through. */
export function build(d) {
  const outline = d.floors.flatMap((points) => points.map(([x, y], i) => {
    const [x2, y2] = points[(i + 1) % points.length];
    return line([x, y, x2, y2]);
  }));
  return {
    ...d,
    walls: [...outline, ...(d.walls ?? []).map(line)],
    bumpers: (d.bumpers ?? []).map(circle),
    planets: (d.planets ?? []).map(circle),
    rotors: d.rotors ?? [],
    gates: (d.gates ?? []).map((g) => ({ ...line(g.line), dx: g.by[0], dy: g.by[1], every: g.every, late: g.late ?? 0 })),
    zones: [...(d.sand ?? []).map(zone('sand')), ...(d.ice ?? []).map(zone('ice')), ...(d.water ?? []).map(zone('water'))],
    belts: (d.belts ?? []).map(({ area: [x, y, w, h], push: [px, py] }) => ({ x, y, w, h, px, py })),
    pulls: (d.pulls ?? []).map((p) => ({ flat: 0, ...p })),
    portals: (d.portals ?? []).flatMap(([x1, y1, x2, y2]) => [{ x: x1, y: y1 }, { x: x2, y: y2 }]),
    tee: { x: d.tee[0], y: d.tee[1] },
    hole: { x: d.hole[0], y: d.hole[1] },
  };
}

export const courses = drawn.map(build);
