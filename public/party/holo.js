const TICKS = 30;

/** A little projector whose light carries whatever node is put into it. */
export function createHolo(content, label) {
  const root = document.createElement('div');
  root.className = 'pt-holo';
  if (label) { root.setAttribute('role', 'img'); root.setAttribute('aria-label', label); }
  const part = (className) => {
    const node = document.createElement('div');
    node.className = className;
    root.append(node);
    return node;
  };
  part('pt-holo-floor');
  part('pt-holo-base');
  part('pt-holo-beam');
  const ring = part('pt-holo-ring');
  for (let n = 0; n < TICKS; n++) {
    const tick = document.createElement('i');
    tick.style.transform = `rotateY(${n * (360 / TICKS)}deg) translateZ(var(--r))`;
    ring.append(tick);
  }
  part('pt-holo-content').append(content);
  return root;
}
