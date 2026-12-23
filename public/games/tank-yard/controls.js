// Keyboard, mouse and touch, turned into { x, y, aim, fire }.
const MOVE_KEYS = {
  KeyW: [0, -1], KeyA: [-1, 0], KeyS: [0, 1], KeyD: [1, 0],
  ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowRight: [1, 0],
};
const STICK_RANGE = 45;
const STICK_DEAD = 0.25;

export class Controls {
  /** `aimAt(clientX, clientY)` returns the angle from your tank to that point, or null. */
  constructor(surface, { aimAt, onFirstUse }) {
    this.aimAt = aimAt;
    this.keys = new Set();
    this.mouse = null;
    this.mouseDown = false;
    this.useMouse = false; // arrow keys aim ahead until the mouse moves
    this.tapped = false;
    this.aim = null;
    this.sticks = { move: null, aim: null };
    this.abort = new AbortController();
    const { signal } = this.abort;
    const listen = (target, type, handler) => target.addEventListener(type, handler, { signal, passive: false });

    listen(window, 'keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea, select')) return;
      if (!MOVE_KEYS[e.code] && e.code !== 'Space') return;
      e.preventDefault();
      onFirstUse();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'Space') this.tapped = true;
      if (e.code.startsWith('Arrow')) this.useMouse = false;
    });
    listen(window, 'keyup', (e) => this.keys.delete(e.code));
    listen(window, 'blur', () => this.release());
    listen(surface, 'contextmenu', (e) => e.preventDefault());
    listen(surface, 'pointerdown', (e) => {
      e.preventDefault();
      onFirstUse();
      if (e.pointerType === 'touch') {
        const side = e.clientX < window.innerWidth / 2 ? 'move' : 'aim';
        this.sticks[side] ??= { pointer: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 };
        return;
      }
      this.mouse = [e.clientX, e.clientY];
      this.useMouse = true;
      this.mouseDown = true;
      this.tapped = true;
    });
    listen(window, 'pointermove', (e) => {
      if (e.pointerType !== 'touch') {
        this.mouse = [e.clientX, e.clientY];
        this.useMouse = true;
        return;
      }
      for (const stick of Object.values(this.sticks)) {
        if (stick?.pointer !== e.pointerId) continue;
        const [dx, dy] = [e.clientX - stick.x0, e.clientY - stick.y0];
        const length = Math.max(STICK_RANGE, Math.hypot(dx, dy));
        stick.x = dx / length;
        stick.y = dy / length;
      }
    });
    const lift = (e) => {
      if (e.pointerType !== 'touch') this.mouseDown = false;
      for (const side of ['move', 'aim']) {
        if (this.sticks[side]?.pointer !== e.pointerId) continue;
        if (side === 'aim') this.tapped = true; // a short tap on the right still fires
        this.sticks[side] = null;
      }
    };
    listen(window, 'pointerup', lift);
    listen(window, 'pointercancel', lift);
  }

  release() {
    this.keys.clear();
    this.mouseDown = false;
    this.tapped = false;
    this.sticks = { move: null, aim: null };
  }

  /** Reads the current state. Call once per tick. */
  read() {
    let [x, y] = [0, 0];
    for (const code of this.keys) {
      x += MOVE_KEYS[code]?.[0] ?? 0;
      y += MOVE_KEYS[code]?.[1] ?? 0;
    }
    x = Math.sign(x);
    y = Math.sign(y);
    const pushed = (stick) => stick && Math.hypot(stick.x, stick.y) > STICK_DEAD;
    const { move, aim } = this.sticks;
    if (pushed(move)) ({ x, y } = move);
    const length = Math.max(1, Math.hypot(x, y));
    x = Math.round((x / length) * 100) / 100;
    y = Math.round((y / length) * 100) / 100;

    let fire = this.keys.has('Space') || this.mouseDown || this.tapped;
    this.tapped = false;
    if (pushed(aim)) {
      this.aim = Math.atan2(aim.y, aim.x);
      fire = true;
    } else if (this.useMouse && this.mouse) {
      this.aim = this.aimAt(...this.mouse) ?? this.aim;
    } else if (x || y) {
      this.aim = Math.atan2(y, x);
    }
    return { x, y, aim: this.aim === null ? null : Math.round(this.aim * 100) / 100, fire };
  }

  destroy() {
    this.abort.abort();
  }
}
