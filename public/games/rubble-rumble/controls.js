import { delta } from './physics.js';

const KEYS = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'thrust', KeyW: 'thrust', Space: 'fire',
};
const REACH = 46; // px from the middle of the stick to full deflection

/**
 * Keyboard, and on touch screens a stick for the left thumb plus a fire button
 * for the right one. The ship turns to where the stick points and flies there
 * when it is pushed further out.
 */
export class Controls {
  constructor({ area, stick, knob, fire, onFirst }) {
    this.held = new Set();
    this.stop = new AbortController();
    const on = (target, type, handler) => target.addEventListener(type, handler, { signal: this.stop.signal, passive: false });

    on(window, 'keydown', (e) => {
      const key = KEYS[e.code];
      if (!key || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea, select')) return;
      e.preventDefault();
      this.held.add(key);
      onFirst();
    });
    on(window, 'keyup', (e) => this.held.delete(KEYS[e.code]));
    on(window, 'blur', () => { this.held.clear(); this.#release(knob); this.firing = null; });

    on(area, 'pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      e.preventDefault();
      onFirst();
      if (e.clientX > innerWidth / 2) {
        this.firing = e.pointerId;
        fire.classList.add('on');
      } else if (this.steering == null) {
        this.steering = e.pointerId;
        const box = stick.getBoundingClientRect();
        this.middle = [box.x + box.width / 2, box.y + box.height / 2];
        this.#steer(e, knob);
      }
    });
    on(window, 'pointermove', (e) => { if (e.pointerId === this.steering) this.#steer(e, knob); });
    for (const type of ['pointerup', 'pointercancel']) {
      on(window, type, (e) => {
        if (e.pointerId === this.steering) this.#release(knob);
        if (e.pointerId === this.firing) { this.firing = null; fire.classList.remove('on'); }
      });
    }
    on(area, 'contextmenu', (e) => e.preventDefault());
  }

  #steer(e, knob) {
    const [x, y] = [e.clientX - this.middle[0], e.clientY - this.middle[1]];
    const far = Math.hypot(x, y);
    this.push = { angle: Math.atan2(y, x), far: far / REACH };
    const k = Math.min(1, REACH / (far || 1));
    knob.style.transform = `translate(${x * k}px, ${y * k}px)`;
  }

  #release(knob) {
    this.steering = this.push = null;
    knob.style.transform = '';
  }

  /** heading: where the ship points right now. */
  read(heading) {
    const { held, push } = this;
    let turn = held.has('right') - held.has('left');
    let thrust = held.has('thrust');
    if (push && push.far > 0.25) {
      const off = delta(push.angle, heading, Math.PI * 2);
      turn = Math.abs(off) < 0.09 ? 0 : Math.sign(off);
      thrust = push.far > 0.7 && Math.abs(off) < 1.2;
    }
    return { turn, thrust, fire: held.has('fire') || this.firing != null };
  }

  destroy() { this.stop.abort(); }
}
