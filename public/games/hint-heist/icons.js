// Small drawings, one per thing that has to be told apart without its colour.
const svg = (name, body) => `<svg class="hi-icon ${name}" viewBox="0 0 32 32" aria-hidden="true">${body}</svg>`;

const DRAWINGS = {
  coin: svg('coin', '<circle cx="16" cy="17.5" r="12" fill="#a9552a"/><circle cx="16" cy="15" r="12" fill="#f18243"/><circle cx="16" cy="15" r="8.6" fill="none" stroke="#f8d2b0" stroke-width="2"/><path d="M16 9.5v11M12.5 12.5 16 9.5l3.5 3" fill="none" stroke="#f8d2b0" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'),
  gem: svg('gem', '<path d="M8 6h16l6 8-14 14L2 14z" fill="#1c8fbb"/><path d="M8 6h16l-3 8H11z" fill="#c9f0ff"/><path d="M11 14h10l-5 14z" fill="#5abee1"/><path d="M8 6l3 8H2zM24 6l-3 8h9z" fill="#8fdcf5"/>'),
  empty: svg('empty', '<path d="M7 11 16 7l9 4v11l-9 4-9-4z" fill="none" stroke="#c5cacb" stroke-width="2" stroke-linejoin="round" stroke-dasharray="4 3"/>'),
  alarm: svg('alarm', '<path d="M7 24V16a9 9 0 0 1 18 0v8z" fill="#ff6a4d"/><path d="M4 24h24v4H4z" fill="#ffd9d1"/><path d="M16 1v3M4 5l2.4 2.4M28 5l-2.4 2.4" stroke="#ff6a4d" stroke-width="2.6" stroke-linecap="round"/><path d="M16 13v5M16 21v.1" stroke="#151a1e" stroke-width="3" stroke-linecap="round"/>'),
  fox: svg('fox', '<path d="M3 3l9 6h8l9-6-1 14-12 12L4 17z" fill="#f18243"/><path d="M4 17l8 1 4 11zM28 17l-8 1-4 11z" fill="#fbe6d5"/><path d="M10 14.5l3 1.6M22 14.5l-3 1.6" stroke="#151a1e" stroke-width="2.4" stroke-linecap="round"/><circle cx="16" cy="27" r="2.2" fill="#151a1e"/>'),
  owl: svg('owl', '<path d="M4 3l8 4h8l8-4v15a12 12 0 0 1-24 0z" fill="#5abee1"/><circle cx="10.5" cy="14" r="5.4" fill="#eefaff"/><circle cx="21.5" cy="14" r="5.4" fill="#eefaff"/><circle cx="11.5" cy="14" r="2.5" fill="#151a1e"/><circle cx="20.5" cy="14" r="2.5" fill="#151a1e"/><path d="M16 16l2.6 4L16 23.5l-2.6-3.5z" fill="#f8d2b0"/>'),
};
for (const [name, waves] of [['sound', '<path d="M20 11a7 7 0 0 1 0 10M23.5 7a12.5 12.5 0 0 1 0 18"/>'], ['muted', '<path d="M21 12l8 8M29 12l-8 8"/>']]) {
  DRAWINGS[name] = svg(name, `<path d="M4 12h5l7-6v20l-7-6H4z" fill="currentColor"/><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">${waves}</g>`);
}
export const CREW_ICONS = ['fox', 'owl'];
export const KIND_ICONS = ['coin', 'gem', 'empty', 'alarm'];

export function icon(name) {
  const holder = document.createElement('template');
  holder.innerHTML = DRAWINGS[name];
  return holder.content.firstChild;
}
