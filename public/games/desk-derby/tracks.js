// The three tables of Desk Derby. Used by the server and by the browser, so
// this file must stay free of anything that only exists in one of them.

export const SPACING = 20; // distance between two samples of the centre line

/**
 * line     control points of the closed centre line; the race starts at the first
 * solids   things to crash into: a rounded box, centre x/y, rotation, half
 *          length hx, half width hy, corner radius r (hx = hy = 0 is a disc)
 * spills   puddles on the road: slick (no grip) or sticky (slow)
 * pads     boost arrows on the road
 * Spills and pads sit at a fraction of the lap, `side` px right of the middle.
 */
const DESIGNS = [
  {
    id: 'desk',
    name: 'Monday Desk',
    w: 3400, h: 2100, half: 110,
    line: [
      [1500, 1890], [2200, 1890], [2880, 1880], [3200, 1620], [3020, 1290], [2420, 1290], [2060, 1040], [2260, 740],
      [2850, 700], [3190, 460], [2900, 180], [1900, 180], [1440, 420], [1400, 900], [1080, 1290], [740, 1080],
      [800, 600], [600, 200], [260, 260], [180, 800], [190, 1500], [480, 1870], [900, 1890],
    ],
    solids: [
      { kind: 'keyboard', x: 2010, y: 1590, rot: 0.03, hx: 400, hy: 115, r: 14 },
      { kind: 'mouse', x: 2640, y: 1590, rot: 1.35, hx: 34, hy: 0, r: 46 },
      { kind: 'mug', x: 2620, y: 995, r: 92 },
      { kind: 'notebook', x: 2320, y: 460, rot: -0.06, hx: 270, hy: 120, r: 8 },
      { kind: 'plant', x: 1090, y: 420, r: 120 },
      { kind: 'sticky', x: 480, y: 780, rot: 0.2, hx: 72, hy: 72, r: 4 },
      { kind: 'stapler', x: 510, y: 1230, rot: 1.2, hx: 125, hy: 22, r: 14 },
      { kind: 'pencil', x: 860, y: 1610, rot: -0.12, hx: 230, hy: 4, r: 8 },
      { kind: 'eraser', x: 1330, y: 1490, rot: 0.5, hx: 40, hy: 18, r: 8 },
      { kind: 'eraser', x: 1725, y: 760, rot: -0.7, hx: 40, hy: 18, r: 8 },
      { kind: 'pencil', x: 1745, y: 1190, rot: 1.1, hx: 200, hy: 4, r: 8 },
    ],
    cones: [[0.215, 78], [0.435, -80], [0.665, 82], [0.86, -78]],
    spills: [{ kind: 'slick', at: 0.3, side: 30, r: 82 }, { kind: 'slick', at: 0.79, side: -35, r: 74 }],
    pads: [[0.055, 0], [0.475, 45], [0.905, 0]],
  },
  {
    id: 'lunch',
    name: 'Lunch Break',
    w: 3400, h: 2100, half: 115,
    line: [
      [1750, 200], [1000, 200], [460, 210], [190, 520], [420, 860], [980, 830], [1330, 1080], [1100, 1400],
      [520, 1370], [190, 1620], [470, 1900], [1300, 1890], [1760, 1660], [1830, 1120], [2150, 860], [2520, 1080],
      [2480, 1560], [2740, 1890], [3110, 1790], [3220, 1300], [3210, 600], [2960, 230], [2500, 200],
    ],
    solids: [
      { kind: 'plate', x: 1720, y: 640, r: 215 },
      { kind: 'fork', x: 1330, y: 640, rot: 1.5, hx: 190, hy: 3, r: 11 },
      { kind: 'glass', x: 2560, y: 610, r: 88 },
      { kind: 'apple', x: 2870, y: 870, r: 84 },
      { kind: 'carton', x: 2860, y: 1330, rot: 0.25, hx: 100, hy: 100, r: 8 },
      { kind: 'plate', x: 760, y: 1640, r: 125 },
      { kind: 'cube', x: 1420, y: 1500, rot: 0.4, hx: 28, hy: 28, r: 5 },
      { kind: 'cube', x: 1490, y: 1420, rot: 1.0, hx: 28, hy: 28, r: 5 },
      { kind: 'apple', x: 640, y: 540, r: 78 },
      { kind: 'mug', x: 2140, y: 1290, r: 88 },
      { kind: 'fork', x: 2110, y: 1770, rot: 0.15, hx: 190, hy: 3, r: 11 },
      { kind: 'cube', x: 700, y: 1115, rot: 0.2, hx: 28, hy: 28, r: 5 },
    ],
    cones: [[0.2, 84], [0.41, -86], [0.6, 84], [0.76, -84]],
    spills: [
      { kind: 'sticky', at: 0.155, side: -30, r: 74 }, { kind: 'slick', at: 0.345, side: 35, r: 80 },
      { kind: 'sticky', at: 0.68, side: 40, r: 72 },
    ],
    pads: [[0.045, 0], [0.445, 0], [0.865, -45], [0.875, 45]],
  },
  {
    id: 'bench',
    name: 'Workbench',
    w: 3400, h: 2100, half: 105,
    line: [
      [1700, 1080], [2300, 1080], [2700, 880], [2660, 560], [2240, 480], [1980, 230], [2400, 170], [3000, 190],
      [3220, 560], [3230, 1250], [3060, 1790], [2680, 1870], [2500, 1580], [2210, 1430], [2020, 1740], [1740, 1910],
      [1490, 1660], [1220, 1430], [900, 1640], [600, 1900], [230, 1760], [200, 1240], [520, 980], [560, 640],
      [220, 440], [420, 180], [1000, 190], [1480, 260], [1400, 560], [980, 660], [980, 1000], [1250, 1080],
    ],
    solids: [
      { kind: 'tapemeasure', x: 1860, y: 770, rot: 0.1, hx: 110, hy: 100, r: 26 },
      { kind: 'nut', x: 2430, y: 780, r: 52 },
      { kind: 'battery', x: 2960, y: 700, rot: 1.5, hx: 110, hy: 24, r: 10 },
      { kind: 'screw', x: 2600, y: 1240, rot: 0.1, hx: 110, hy: 2, r: 14 },
      { kind: 'taperoll', x: 1790, y: 1430, r: 118 },
      { kind: 'nut', x: 780, y: 1330, r: 52 },
      { kind: 'hammer', x: 1150, y: 1760, rot: 0.04, hx: 230, hy: 12, r: 12 },
      { kind: 'screw', x: 760, y: 440, rot: 0.2, hx: 110, hy: 2, r: 14 },
      { kind: 'nut', x: 480, y: 1480, r: 52 },
      { kind: 'nut', x: 1200, y: 410, r: 46 },
    ],
    cones: [[0.24, 76], [0.52, 78], [0.71, -76]],
    spills: [{ kind: 'slick', at: 0.29, side: 25, r: 78 }, { kind: 'slick', at: 0.6, side: -30, r: 74 }],
    pads: [[0.03, 0], [0.255, 0], [0.88, -40]],
  },
];

function catmullRom(a, b, c, d, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
}

function build(design) {
  const { line } = design;
  const fine = [];
  line.forEach((p, i) => {
    const [a, b, c, d] = [-1, 0, 1, 2].map((o) => line[(i + o + line.length) % line.length]);
    for (let s = 0; s < 100; s++) fine.push([catmullRom(a[0], b[0], c[0], d[0], s / 100), catmullRom(a[1], b[1], c[1], d[1], s / 100)]);
  });
  let length = 0;
  const upTo = fine.map((p, i) => {
    const q = fine[(i + 1) % fine.length];
    const before = length;
    length += Math.hypot(q[0] - p[0], q[1] - p[1]);
    return before;
  });

  const n = Math.round(length / SPACING);
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0, f = 0; i < n; i++) {
    const want = (i / n) * length;
    while (f + 1 < fine.length && upTo[f + 1] <= want) f++;
    const next = fine[(f + 1) % fine.length];
    const span = (f + 1 < fine.length ? upTo[f + 1] : length) - upTo[f];
    const part = (want - upTo[f]) / span;
    x[i] = fine[f][0] + (next[0] - fine[f][0]) * part;
    y[i] = fine[f][1] + (next[1] - fine[f][1]) * part;
  }
  const angle = Float64Array.from(x, (_, i) => Math.atan2(y[(i + 1) % n] - y[(i + n - 1) % n], x[(i + 1) % n] - x[(i + n - 1) % n]));

  const track = { ...design, n, x, y, angle };
  const place = (at, side) => pointAt(track, Math.round(at * n), side);
  track.solids = [
    ...design.solids.map((s) => ({ rot: 0, hx: 0, hy: 0, ...s })),
    ...design.cones.map(([at, side]) => ({ kind: 'cone', ...place(at, side), hx: 0, hy: 0, r: 17 })),
  ].map((s) => ({ ...s, cos: Math.cos(s.rot), sin: Math.sin(s.rot), reach: Math.hypot(s.hx, s.hy) + s.r }));
  track.spills = design.spills.map((s) => ({ ...s, ...place(s.at, s.side) }));
  track.pads = design.pads.map(([at, side]) => place(at, side));
  return track;
}

/** A point on the track: sample index, and px to the right of the middle. */
export function pointAt(track, index, side = 0) {
  const i = ((index % track.n) + track.n) % track.n;
  const rot = track.angle[i];
  return { x: track.x[i] - Math.sin(rot) * side, y: track.y[i] + Math.cos(rot) * side, rot };
}

export const tracks = DESIGNS.map(build);
