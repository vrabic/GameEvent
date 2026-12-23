// The avatars people can pick. Drawn in the player's colour (--a), so colour
// and character together tell 24 people apart. Also imported by the server,
// which only needs to know how many there are.

const eyes = (x1, x2, y, r = 4) =>
  `<circle cx="${x1}" cy="${y}" r="${r}" class="k"/><circle cx="${x2}" cy="${y}" r="${r}" class="k"/>`
  + `<circle cx="${x1 + 1.3}" cy="${y - 1.3}" r="${r * 0.36}" class="w"/><circle cx="${x2 + 1.3}" cy="${y - 1.3}" r="${r * 0.36}" class="w"/>`;
const wideEyes = (x1, x2, y, r = 7) =>
  `<circle cx="${x1}" cy="${y}" r="${r}" class="w"/><circle cx="${x2}" cy="${y}" r="${r}" class="w"/>${eyes(x1, x2, y, r * 0.55)}`;
const smile = (x, y, w = 5) => `<path d="M${x - w} ${y}q${w} ${w} ${w * 2} 0" class="l"/>`;
const nose = (x, y) => `<path d="M${x - 3.5} ${y}h7l-3.5 4z" class="k"/>`;

export const AVATARS = [
  { name: 'Robot', art: `<path d="M32 6v10" class="s"/><circle cx="32" cy="6" r="4" class="a"/><path d="M6 30h6v14H6zM52 30h6v14h-6z" class="d"/><rect x="11" y="15" width="42" height="40" rx="10" class="a"/><rect x="17" y="24" width="30" height="14" rx="7" class="k"/><circle cx="25" cy="31" r="3.5" class="w"/><circle cx="39" cy="31" r="3.5" class="w"/><path d="M23 46h18" class="l"/>` },
  { name: 'Fox', art: `<path d="M8 8l18 12H10zM56 8L38 20h16z" class="d"/><path d="M8 8q2 34 24 50Q54 42 56 8L40 20H24z" class="a"/><path d="M11 32q12 2 21 26Q41 34 53 32 48 48 32 58 16 48 11 32z" class="w"/>${eyes(22, 42, 31)}<circle cx="32" cy="54" r="4" class="k"/>` },
  { name: 'Cat', art: `<path d="M11 8l15 12-14 12zM53 8L38 20l14 12z" class="d"/><ellipse cx="32" cy="36" rx="23" ry="21" class="a"/>${eyes(23, 41, 33, 4.5)}${nose(32, 40)}${smile(28, 46, 4)}${smile(36, 46, 4)}<path d="M4 38l10 2M4 46l10-1M60 38l-10 2M60 46l-10-1" class="l"/>` },
  { name: 'Frog', art: `<circle cx="18" cy="19" r="11" class="a"/><circle cx="46" cy="19" r="11" class="a"/><ellipse cx="32" cy="38" rx="26" ry="19" class="a"/>${wideEyes(18, 46, 19)}<path d="M15 40q17 14 34 0" class="l"/><circle cx="14" cy="36" r="3" class="d"/><circle cx="50" cy="36" r="3" class="d"/>` },
  { name: 'Owl', art: `<path d="M10 8q10 8 22 8t22-8q4 10 2 26-2 22-24 22T8 34Q6 18 10 8z" class="a"/><circle cx="22" cy="29" r="12" class="d"/><circle cx="42" cy="29" r="12" class="d"/>${wideEyes(22, 42, 29, 8.5)}<path d="M28 37h8l-4 8z" class="k"/><path d="M24 50q8 5 16 0" class="l"/>` },
  { name: 'Octopus', art: `<path d="M8 28a24 22 0 0148 0v22q-4 8-8 0-4 8-8 0-4 8-8 0-4 8-8 0-4 8-8 0-4 8-8 0z" class="a"/>${wideEyes(23, 41, 28)}${smile(32, 40)}<circle cx="42" cy="13" r="3" class="d"/><circle cx="34" cy="10" r="2" class="d"/>` },
  { name: 'Mushroom', art: `<path d="M18 34h28l3 18q-4 6-17 6t-17-6z" class="w"/><path d="M4 34Q6 6 32 6t28 28q-28 6-56 0z" class="a"/><circle cx="19" cy="21" r="5" class="w"/><circle cx="37" cy="15" r="6" class="w"/><circle cx="50" cy="27" r="4" class="w"/>${eyes(25, 39, 44)}${smile(32, 50, 3.5)}` },
  { name: 'Alien', art: `<path d="M20 12L14 4M44 12l6-8" class="s"/><circle cx="13" cy="5" r="4" class="a"/><circle cx="51" cy="5" r="4" class="a"/><path d="M32 9q24 0 24 21 0 14-24 28Q8 44 8 30 8 9 32 9z" class="a"/><ellipse cx="22" cy="32" rx="6" ry="9" transform="rotate(-24 22 32)" class="k"/><ellipse cx="42" cy="32" rx="6" ry="9" transform="rotate(24 42 32)" class="k"/><circle cx="23" cy="28" r="2" class="w"/><circle cx="43" cy="28" r="2" class="w"/>${smile(32, 47, 4)}` },
  { name: 'Bear', art: `<circle cx="14" cy="16" r="9" class="d"/><circle cx="50" cy="16" r="9" class="d"/><circle cx="32" cy="35" r="24" class="a"/><ellipse cx="32" cy="44" rx="11" ry="9" class="w"/>${eyes(22, 42, 31)}<ellipse cx="32" cy="41" rx="4" ry="3" class="k"/>${smile(32, 47, 3.5)}` },
  { name: 'Bunny', art: `<rect x="15" y="2" width="12" height="32" rx="6" class="a"/><rect x="37" y="2" width="12" height="32" rx="6" class="a"/><rect x="19" y="8" width="4" height="20" rx="2" class="d"/><rect x="41" y="8" width="4" height="20" rx="2" class="d"/><ellipse cx="32" cy="42" rx="21" ry="18" class="a"/>${eyes(24, 40, 39)}${nose(32, 44)}<path d="M28 50h8v6h-8z" class="w"/><path d="M32 50v6" class="l"/>` },
  { name: 'Dino', art: `<path d="M12 20l6-14 7 9 7-11 7 11 7-9 6 14z" class="d"/><rect x="8" y="16" width="48" height="40" rx="17" class="a"/>${eyes(21, 43, 31, 4.5)}<path d="M16 42h32q-3 10-16 10t-16-10z" class="k"/><path d="M20 42l3 4 3-4zM30 42l2.5 4 2.5-4zM39 42l3 4 3-4z" class="w"/>` },
  { name: 'Penguin', art: `<path d="M32 5q24 0 24 30T32 59 8 35 32 5z" class="a"/><path d="M32 22q-6-8-12-4-8 5-6 18 2 19 18 19t18-19q2-13-6-18-6-4-12 4z" class="w"/>${eyes(24, 40, 32)}<path d="M26 39h12l-6 7z" class="k"/>` },
  { name: 'Bee', art: `<path d="M24 14L18 5M40 14l6-9" class="s"/><ellipse cx="9" cy="28" rx="9" ry="12" class="w" opacity=".6"/><ellipse cx="55" cy="28" rx="9" ry="12" class="w" opacity=".6"/><ellipse cx="32" cy="36" rx="21" ry="22" class="a"/><path d="M12.5 42h39q-1 5-4 9h-31q-3-4-4-9z" class="k"/>${eyes(24, 40, 28, 4.5)}${smile(32, 35, 4)}` },
  { name: 'Crab', art: `<path d="M12 26Q0 20 6 8q3 6 6 6 3-1 5-6 6 12-5 18zM52 26q12-6 6-18-3 6-6 6-3-1-5-6-6 12 5 18z" class="d"/><path d="M8 48l-4 7M16 53l-3 6M56 48l4 7M48 53l3 6M25 26V16M39 26V16" class="s"/><ellipse cx="32" cy="40" rx="25" ry="16" class="a"/>${wideEyes(25, 39, 16, 6)}${smile(32, 42, 7)}` },
  { name: 'Cactus', art: `<path d="M12 22v10q0 8 8 8M52 16v12q0 8-8 8" fill="none" stroke="var(--a)" stroke-width="9" stroke-linecap="round"/><rect x="18" y="5" width="28" height="45" rx="14" class="a"/><path d="M14 48h36l-4 11H18z" class="d"/>${eyes(26, 38, 24)}${smile(32, 31, 4)}<path d="M25 11v4M32 9v4M39 11v4M25 40v4M39 40v4" class="l"/>` },
  { name: 'Ghosty', art: `<path d="M10 58V30Q10 6 32 6t22 24v28l-7-6-7 6-8-6-8 6-7-6z" class="a"/>${eyes(24, 40, 28, 5)}<ellipse cx="32" cy="40" rx="4" ry="5" class="k"/><circle cx="17" cy="36" r="3" class="d"/><circle cx="47" cy="36" r="3" class="d"/>` },
  { name: 'Shark', art: `<path d="M32 2q8 6 9 18H23Q24 8 32 2z" class="d"/><path d="M32 14q26 4 26 26-6 18-26 18T6 40q0-22 26-26z" class="a"/><path d="M12 42q20-8 40 0-4 12-20 12T12 42z" class="w"/><path d="M17 43l4 6 4-7 4 7 3-7 3 7 4-7 4 7 4-6" class="l"/>${eyes(20, 44, 30)}` },
  { name: 'Panda', art: `<circle cx="13" cy="15" r="9" class="k"/><circle cx="51" cy="15" r="9" class="k"/><circle cx="32" cy="35" r="24" class="a"/><ellipse cx="21" cy="33" rx="7.5" ry="9" transform="rotate(25 21 33)" class="k"/><ellipse cx="43" cy="33" rx="7.5" ry="9" transform="rotate(-25 43 33)" class="k"/><circle cx="22" cy="32" r="3" class="w"/><circle cx="42" cy="32" r="3" class="w"/><ellipse cx="32" cy="43" rx="4" ry="3" class="k"/>${smile(32, 48, 4)}` },
  { name: 'Chick', art: `<path d="M32 12q-8-10 0-10 1 3 0 5 5-5 8-2-1 5-8 7z" class="d"/><circle cx="32" cy="36" r="24" class="a"/>${eyes(22, 42, 32, 4.5)}<path d="M24 40l8-4 8 4-8 7z" class="k"/><circle cx="15" cy="41" r="4" class="d"/><circle cx="49" cy="41" r="4" class="d"/>` },
  { name: 'Astronaut', art: `<rect x="3" y="26" width="58" height="16" rx="6" class="d"/><circle cx="32" cy="33" r="27" class="w"/><rect x="12" y="17" width="40" height="32" rx="16" class="k"/><path d="M19 48q-3-22 13-22t13 22q-13 3-26 0z" class="a"/>${eyes(27, 37, 36, 3)}${smile(32, 41, 3)}` },
];

/** A picture of an avatar in the given CSS colour. */
export function avatarNode(index, color) {
  const node = document.createElement('span');
  node.className = 'pt-avatar';
  node.style.setProperty('--a', color);
  // The drawings above are constants, nothing here comes from other people.
  node.innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true">${(AVATARS[index] ?? AVATARS[0]).art}</svg>`;
  return node;
}

/** A row of all avatars as radio buttons. onPick(index) is called on a change. */
export function createAvatarPicker({ value, color, onPick }) {
  const root = document.createElement('fieldset');
  root.className = 'pt-picker';
  const legend = document.createElement('legend');
  legend.textContent = 'Pick your avatar';
  root.append(legend);
  const group = `pt-avatar-${Math.random().toString(36).slice(2)}`;
  const inputs = AVATARS.map(({ name }, i) => {
    const label = document.createElement('label');
    label.title = name;
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = group;
    input.checked = i === value;
    input.setAttribute('aria-label', name);
    input.addEventListener('change', () => onPick(i));
    label.append(input, avatarNode(i, color));
    root.append(label);
    return input;
  });
  return {
    root,
    set(index, newColor) {
      inputs.forEach((input, i) => {
        input.checked = i === index;
        if (newColor) input.nextSibling.style.setProperty('--a', newColor);
      });
    },
  };
}
