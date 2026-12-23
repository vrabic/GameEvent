import { AVATARS } from '../../party/avatars.js';
import { CREW_COLORS } from './rules.js';

// The ground in its own units: the knot starts in the middle, one lane per crew.
const PIT = 0.17;
const TIP = 0.43; // where a crew's end of the knot is at a draw
const REACH = 0.25; // how far it can go from there, to the line or to the pit
const LINE = TIP + REACH;
const FIRST = 0.1; // from the end of the knot to the first person
const GAP = 0.1; // between two rows of people
const LONGEST = 0.42; // the longest crew

/** Draws the ground, the knot and everybody who pulls. */
export function createField(canvas) {
  const g = canvas.getContext('2d');
  const faces = new Map(); // avatar and colour => picture
  let width = 1;
  let height = 1;
  let dpr = 1;
  let ground = null; // what does not move, drawn once
  let groundKey = '';

  // Towards the viewer people stand next to each other, sideways behind each other.
  function rowsOf(people, angle) {
    const sideways = Math.abs(Math.cos(angle));
    const columns = sideways < 0.5 ? Math.min(3, Math.ceil(people / 3) + (people === 2 ? 1 : 0)) : sideways < 0.95 && people > 6 ? 2 : 1;
    const rows = Math.ceil(people / Math.max(1, columns));
    return { columns, rows, gap: Math.min(GAP, LONGEST / Math.max(1, rows)) };
  }

  function layout(crews, first) {
    // My own crew is in front, to the left if the number is even, so that few people hide each other.
    const count = crews.length;
    const base = Math.PI / 2 + (count % 2 ? 0 : Math.PI / count);
    const angles = crews.map((_, i) => base + ((i - first) * 2 * Math.PI) / count);
    const rows = crews.map((c, i) => rowsOf(c.people.length, angles[i]));
    const edge = LINE + FIRST + Math.max(...rows.map((r) => r.rows * r.gap));
    const tilt = count === 2 ? 0.42 : Math.max(0.32, Math.min(0.92, (height / width) * 0.95));
    const disc = LINE + 0.1;
    const reach = (f) => Math.max(disc, ...angles.map((a) => f(a) * edge));
    const left = reach((a) => -Math.cos(a));
    const right = reach(Math.cos);
    const back = reach((a) => -Math.sin(a)) * tilt + 0.17; // heads
    const front = reach(Math.sin) * tilt + 0.09;
    const scale = Math.min(width / (left + right + 0.08), height / (back + front));
    const cx = width / 2 + ((left - right) / 2) * scale;
    const cy = height / 2 + ((back - front) / 2) * scale;
    const at = (x, y) => [cx + x * scale, cy + y * scale * tilt];
    return { angles, rows, edge, disc, tilt, scale, at, on: (a, r, side = 0) => at(Math.cos(a) * r - Math.sin(a) * side, Math.sin(a) * r + Math.cos(a) * side) };
  }

  function drawGround(crews, view) {
    ground = document.createElement('canvas');
    ground.width = canvas.width;
    ground.height = canvas.height;
    const c = ground.getContext('2d');
    c.scale(dpr, dpr);
    const { at, on, angles, scale, tilt, edge, disc } = view;
    const ring = (r) => { const [x, y] = at(0, 0); c.beginPath(); c.ellipse(x, y, r * scale, r * scale * tilt, 0, 0, 7); };
    const [mx, my] = at(0, 0);

    // a floating disc with a thick edge
    for (let i = 8; i > 0; i--) { c.save(); c.translate(0, i * scale * 0.008); ring(disc); c.fillStyle = '#0b3a4b'; c.fill(); c.restore(); }
    ring(disc);
    const floor = c.createRadialGradient(mx, my, 0, mx, my, disc * scale);
    floor.addColorStop(0, '#0d4a60');
    floor.addColorStop(1, '#12242e');
    c.fillStyle = floor;
    c.fill();
    c.strokeStyle = '#5abee1';
    c.lineWidth = 2;
    c.stroke();
    c.lineWidth = 1;
    c.strokeStyle = 'rgba(90, 190, 225, .26)';
    for (let r = PIT + 0.1; r < disc; r += 0.1) { ring(r); c.stroke(); }

    crews.forEach((crew, i) => {
      const a = angles[i];
      // the lane, running out over the edge of the disc
      const lane = c.createLinearGradient(...on(a, PIT), ...on(a, edge));
      lane.addColorStop(0, crew.color + '00');
      lane.addColorStop(0.5, crew.color + '3a');
      lane.addColorStop(1, crew.color + '12');
      c.fillStyle = lane;
      c.beginPath();
      for (const [r, s] of [[PIT, -0.07], [edge, -0.1], [edge, 0.1], [PIT, 0.07]]) c.lineTo(...on(a, r, s));
      c.fill();
      // the line to pull the knot over
      c.save();
      c.shadowColor = crew.color;
      c.shadowBlur = 14;
      c.strokeStyle = crew.color;
      c.lineWidth = Math.max(3, scale * 0.013);
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(...on(a, LINE, -0.15));
      c.lineTo(...on(a, LINE, 0.15));
      c.stroke();
      c.restore();
    });

    ring(PIT);
    const pit = c.createRadialGradient(mx, my, 0, mx, my, PIT * scale);
    pit.addColorStop(0, '#05080b');
    pit.addColorStop(0.7, '#0a141b');
    pit.addColorStop(1, '#0f5a78');
    c.fillStyle = pit;
    c.fill();
    c.save();
    c.shadowColor = '#5abee1';
    c.shadowBlur = 20;
    c.strokeStyle = '#8fdcf5';
    c.lineWidth = 2.5;
    c.stroke();
    c.restore();
  }

  function face(avatar, color) {
    const key = `${avatar}${color}`;
    if (!faces.has(key)) {
      const style = `.a{fill:${color}}.d{fill:${darker(color)}}.k{fill:#151a1e}.w{fill:#fff}.l{fill:none;stroke:#151a1e;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}.s{fill:none;stroke:${color};stroke-width:4;stroke-linecap:round}`;
      const art = (AVATARS[avatar] ?? AVATARS[0]).art.replaceAll('var(--a)', color);
      const image = new Image();
      image.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="-3 -3 70 70"><style>${style}</style>${art}</svg>`)}`;
      faces.set(key, image);
    }
    return faces.get(key);
  }

  // Leaning back from the knot, more so while pulling.
  function drawPerson(p, view) {
    const { scale } = view;
    const [x, y] = p.foot;
    const size = scale * p.size;
    const out = Math.abs(p.dir) < 0.2 ? 0 : p.dir;
    const lean = out * (0.3 + p.pull * 0.45);
    const crouch = 1 - p.pull * 0.16;
    g.globalAlpha = p.away ? 0.4 : 1;
    g.fillStyle = 'rgba(0, 0, 0, .35)';
    g.beginPath();
    g.ellipse(x, y, size * 0.42, size * 0.16, 0, 0, 7);
    g.fill();
    const hip = [x + lean * size * 0.35, y - size * 0.42 * crouch];
    const neck = [hip[0] + lean * size * 0.55, hip[1] - size * 0.42 * crouch];
    g.lineCap = 'round';
    g.strokeStyle = darker(p.color);
    g.lineWidth = size * 0.17;
    g.beginPath();
    g.moveTo(x - size * 0.2, y); g.lineTo(...hip); g.lineTo(x + size * 0.2, y);
    g.stroke();
    g.strokeStyle = p.color;
    g.lineWidth = size * 0.36;
    g.beginPath();
    g.moveTo(...hip); g.lineTo(...neck);
    g.stroke();
    g.lineWidth = size * 0.13;
    g.beginPath();
    g.moveTo(...neck); g.lineTo(...p.hand);
    g.stroke();
    const image = face(p.avatar, p.color);
    const head = size * 0.98;
    if (image.complete && image.naturalWidth) g.drawImage(image, neck[0] - head / 2 + lean * size * 0.1, neck[1] - head * 0.88, head, head);
    if (p.me) {
      const top = neck[1] - head * 0.98;
      g.fillStyle = '#fff';
      g.beginPath();
      g.moveTo(neck[0], top); g.lineTo(neck[0] - size * 0.2, top - size * 0.28); g.lineTo(neck[0] + size * 0.2, top - size * 0.28);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  return {
    resize(w, h) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      groundKey = '';
    },
    /**
     * crews: [{ name, at: -1..1, force: 0..1, people: [{ id, avatar, color, pull, away, me }] }]
     * first: the crew shown in front; beat: 1 on the beat, falling to 0
     */
    draw({ crews, first, beat }) {
      const colored = crews.map((c, i) => ({ ...c, color: CREW_COLORS[i] }));
      const view = layout(crews, first);
      const { angles, rows: rowsPer, edge, scale, on, at } = view;
      const key = `${width} ${height} ${dpr} ${crews.length} ${first} ${edge}`;
      if (key !== groundKey) { drawGround(colored, view); groundKey = key; }
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(ground, 0, 0);
      g.scale(dpr, dpr);

      const lift = scale * 0.075; // the rope is held above the ground
      const up = ([x, y]) => [x, y - lift];
      const tips = colored.map((c, i) => on(angles[i], TIP + REACH * c.at));
      const knot = up(at(...[Math.cos, Math.sin].map((f) => colored.reduce((sum, c, i) => sum + f(angles[i]) * (TIP + REACH * c.at), 0) / crews.length * 1.3)));

      // the net between the ropes
      if (crews.length > 2) {
        g.beginPath();
        tips.forEach((tip, i) => {
          const next = tips[(i + 1) % tips.length];
          if (!i) g.moveTo(...up(tip));
          g.quadraticCurveTo(...knot, ...up(next));
        });
        g.fillStyle = `rgba(143, 220, 245, ${0.12 + beat * 0.12})`;
        g.fill();
      }

      const standing = [];
      const labels = [];
      colored.forEach((crew, i) => {
        const a = angles[i];
        const { columns, rows, gap } = rowsPer[i];
        const start = TIP + REACH * crew.at + FIRST;
        const end = start + gap * Math.max(0.6, rows - 0.4);
        const tip = up(tips[i]);

        g.save();
        g.shadowColor = crew.color;
        g.shadowBlur = 8 + crew.force * 16;
        g.lineCap = 'round';
        for (const [color, thick] of [[crew.color, 0.02], ['#fff', 0.006]]) {
          g.strokeStyle = color;
          g.lineWidth = Math.max(1.5, scale * thick);
          g.beginPath();
          g.moveTo(...knot); g.lineTo(...tip); g.lineTo(...up(on(a, end)));
          g.stroke();
        }
        g.restore();
        // the flag that has to cross the line
        g.fillStyle = crew.color;
        g.beginPath();
        g.moveTo(tip[0], tip[1]); g.lineTo(tip[0] - scale * 0.028, tip[1] + scale * 0.07); g.lineTo(tip[0] + scale * 0.028, tip[1] + scale * 0.07);
        g.fill();

        crew.people.forEach((p, k) => {
          const r = start + gap * Math.floor(k / columns);
          const side = ((k % columns) - (columns - 1) / 2) * 0.1;
          standing.push({ ...p, foot: on(a, r + p.pull * 0.012, side), hand: up(on(a, r - 0.03)), dir: Math.cos(a), size: Math.max(0.115, gap * 1.5) });
        });
        labels.push({ text: crew.name, color: crew.color });
      });

      // the knot
      g.save();
      g.shadowColor = '#f18243';
      g.shadowBlur = 24;
      g.fillStyle = '#f8d2b0';
      g.beginPath();
      g.arc(...knot, scale * (0.03 + beat * 0.012), 0, 7);
      g.fill();
      g.restore();

      standing.sort((a, b) => a.foot[1] - b.foot[1]);
      for (const p of standing) drawPerson(p, view);

      const font = Math.max(14, Math.min(26, scale * 0.06));
      g.font = `600 ${font}px 'Albert Sans', Arial, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      // With more crews than that there is no room; the list above has the colours.
      if (crews.length <= 4) labels.forEach(({ text, color }, i) => {
        const w = g.measureText(text).width / 2 + 8;
        const front = Math.sin(angles[i]) > 0.5;
        // Next to the crew's line, where nobody stands.
        const beside = Math.abs(Math.cos(angles[i])) <= 0.5;
        const [x, y] = on(angles[i], LINE, beside ? 0.2 : front ? 0 : 0.15 * Math.sign(-Math.cos(angles[i])));
        const lx = beside ? x + (x > width / 2 ? w : -w) : x;
        const ly = beside ? y : y + scale * (crews.length === 2 ? 0.2 : 0.13) * view.tilt + font * 0.8;
        g.lineWidth = 5;
        g.strokeStyle = 'rgba(15, 19, 23, .85)';
        g.fillStyle = color;
        const px = Math.max(w, Math.min(width - w, lx));
        g.strokeText(text, px, ly);
        g.fillText(text, px, ly);
      });
    },
  };
}

function darker(hex) {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((v, i) => Math.round(v * 0.62 + [16, 22, 27][i] * 0.38)).join(',')})`;
}
