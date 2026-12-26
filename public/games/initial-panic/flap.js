// One character of a split-flap board, as in old railway stations: the upper
// half of the old character falls and uncovers the new one.

function half(className) {
  const node = document.createElement('i');
  const text = document.createElement('b');
  node.className = className;
  node.append(text);
  return { node, set(value) { text.textContent = value; } };
}

export function createFlap(className) {
  const node = document.createElement('div');
  node.className = `ip-flap ${className}`;
  node.setAttribute('aria-hidden', 'true');
  const [top, bottom, falling, landing] = ['top', 'bottom', 'top fall', 'bottom land'].map(half);
  node.append(top.node, bottom.node, falling.node, landing.node);
  let text = '';
  let moves = [];
  return {
    node,
    get text() { return text; },
    set(next, ms) {
      if (next === text) return;
      for (const move of moves) move.cancel();
      top.set(next);
      bottom.set(text);
      falling.set(text);
      landing.set(next);
      text = next;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return bottom.set(next);
      const half = { duration: ms / 2, fill: 'both' };
      moves = [
        falling.node.animate([{ transform: 'rotateX(0)', opacity: 1 }, { transform: 'rotateX(-90deg)', opacity: 1 }], { ...half, easing: 'ease-in' }),
        landing.node.animate([{ transform: 'rotateX(90deg)', opacity: 1 }, { transform: 'rotateX(0)', opacity: 1 }], { ...half, delay: ms / 2, easing: 'ease-out' }),
      ];
    },
  };
}
