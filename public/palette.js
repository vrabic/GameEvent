// One colour per seat in a room (24 seats). All are light enough to carry dark
// text and to stand out on the dark playing fields.
const COLORS = [
  '#ffd23f', '#ff6a5c', '#4dd6ff', '#7dff6b', '#ff8ad1', '#b79aff', '#ff9a3c', '#ffffff',
  '#2ee6b0', '#d6ff3d', '#ff5fae', '#7ea6ff', '#ffc2a1', '#1fc8cd', '#d4ab2a', '#e3bdff',
  '#a3ffd9', '#ff8f8f', '#a9d0ff', '#b0d957', '#dd94ff', '#c4c9d6', '#fff0a3', '#66d966',
];

export const colorOf = (index) => COLORS[index % COLORS.length];
