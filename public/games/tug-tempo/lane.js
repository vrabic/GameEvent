const AHEAD_MS = 1700; // how early a note appears

/** The notes, coming from both sides to the ring in the middle. */
export function createLane(canvas) {
  const g = canvas.getContext('2d');
  let width = 1;
  let height = 1;
  let dpr = 1;
  const bursts = []; // { grade, kind, at }

  return {
    resize(w, h) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    },
    burst(grade, kind) { bursts.push({ grade, kind, at: performance.now() }); },
    /** next: the first note without a verdict; time: ms on the clock of the round */
    draw({ notes, next, time, beat, pressed }) {
      const now = performance.now();
      const mid = width / 2;
      const y = height / 2;
      const ring = Math.min(height * 0.34, 46);
      const speed = Math.min(mid, 620) / AHEAD_MS;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, width, height);

      const track = g.createLinearGradient(0, 0, width, 0);
      for (const [stop, alpha] of [[0, 0], [0.25, 0.14], [0.5, 0.34], [0.75, 0.14], [1, 0]]) track.addColorStop(stop, `rgba(90, 190, 225, ${alpha})`);
      g.fillStyle = track;
      g.fillRect(0, y - ring * 0.72, width, ring * 1.44);
      g.fillRect(0, y - 1, width, 2);

      for (let n = next; n < notes.length; n++) {
        const left = notes[n].t - time;
        if (left > AHEAD_MS) break;
        const { kind } = notes[n];
        const x = Math.max(0, left) * speed;
        const tall = ring * (kind === 2 ? 1 : 0.68);
        const thick = kind === 2 ? 14 : 8;
        g.globalAlpha = Math.min(1, (AHEAD_MS - left) / 300);
        g.fillStyle = kind === 2 ? '#f18243' : kind ? '#8fdcf5' : '#c5cacb';
        g.shadowColor = g.fillStyle;
        g.shadowBlur = 12;
        for (const side of [-1, 1]) {
          g.beginPath();
          g.roundRect(mid + side * x - thick / 2, y - tall, thick, tall * 2, thick / 2);
          g.fill();
        }
      }
      g.globalAlpha = 1;

      for (let i = bursts.length - 1; i >= 0; i--) {
        const age = (now - bursts[i].at) / 380;
        if (age >= 1) { bursts.splice(i, 1); continue; }
        const { grade, kind } = bursts[i];
        g.globalAlpha = 1 - age;
        g.strokeStyle = grade === 0 ? '#ff6a4d' : grade === 3 ? '#f8d2b0' : '#8fdcf5';
        g.lineWidth = 2 + grade * 2;
        g.beginPath();
        g.arc(mid, y, Math.min(y - 5, ring * (0.8 + age * (0.3 + grade * 0.25) * (kind === 2 ? 1.6 : 1))), 0, 7);
        g.stroke();
      }
      g.globalAlpha = 1;

      g.shadowColor = '#f18243';
      g.shadowBlur = 10 + beat * 20;
      g.strokeStyle = '#f18243';
      g.lineWidth = pressed ? 9 : 5;
      g.beginPath();
      g.arc(mid, y, ring * (pressed ? 0.74 : 0.8 + beat * 0.05), 0, 7);
      g.stroke();
      g.shadowBlur = 0;
      g.strokeStyle = 'rgba(255, 255, 255, .8)';
      g.lineWidth = 1.5;
      g.stroke();
    },
  };
}
