import { fontFaces } from './font.js';

export const styles = `
${fontFaces}
.snake {
  --night: #0b0d12;
  --ink: #f8f8f0;
  --soft: #9aa3b5;
  --red: #ff4d4d;
  --gold: #ffd23e;
  position: absolute;
  inset: 0;
  display: grid;
  grid-template: auto minmax(0, 1fr) / minmax(0, 1fr) 264px;
  gap: 12px 16px;
  padding: 14px 16px 16px;
  background: var(--night);
  color: var(--ink);
  font: 400 12px/1.5 'Snake Pixel', ui-monospace, monospace;
  user-select: none;
  -webkit-user-select: none;
}
.snake * { box-sizing: border-box; min-width: 0; }
.snake p, .snake ol { margin: 0; padding: 0; }

.snake-hud { grid-column: 1 / -1; display: flex; align-items: baseline; gap: 32px; }
.snake-clock { font-size: 24px; line-height: 1; }
.snake-clock[data-hurry] { color: var(--red); }
.snake-mine { font-size: 16px; color: var(--gold); }
.snake-place { color: var(--soft); }

.snake-stage { position: relative; touch-action: none; }
.snake-stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.snake-message {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 14px;
  padding: 16px;
  text-align: center;
  pointer-events: none;
  text-shadow: 2px 0 var(--night), -2px 0 var(--night), 0 2px var(--night), 0 -2px var(--night), 4px 4px var(--night);
}
.snake-message[hidden] { display: none; }
.snake-message strong { font-size: clamp(18px, 2.6vw, 32px); font-weight: 400; line-height: 1.3; color: var(--gold); }
.snake-message span { font-size: 14px; }
.snake-message[data-over] { background: #0b0d12e0; }
.snake-message ol { list-style: none; margin-top: 10px; display: grid; gap: 8px; width: min(380px, 84vw); text-shadow: none; }

.snake-board { list-style: none; overflow: hidden; display: flex; flex-direction: column; gap: 2px; }
.snake-row {
  display: grid;
  grid-template-columns: 24px 12px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 5px 8px;
  font-size: 11px;
}
.snake-row > :first-child { color: var(--soft); text-align: right; }
.snake-row .snake-name { overflow: hidden; white-space: nowrap; text-align: left; }
.snake-row[data-me] { background: var(--ink); color: var(--night); }
.snake-row[data-me] > :first-child { color: inherit; }
.snake-row[data-away] { opacity: .5; }
.snake-skin { width: 12px; height: 12px; outline: 2px solid var(--night); }

@media (max-width: 760px) {
  .snake { grid-template: auto auto minmax(0, 1fr) / minmax(0, 1fr); gap: 10px; padding: 10px; }
  .snake-hud { gap: 16px; }
  .snake-clock { font-size: 18px; }
  .snake-mine { font-size: 12px; }
  .snake-place { font-size: 10px; }
  .snake-board { grid-row: 2; flex-direction: row; gap: 6px; }
  .snake-row { flex: 1 1 0; grid-template-columns: 10px minmax(0, 1fr) auto; gap: 6px; padding: 5px 6px; font-size: 10px; background: #1b2030; }
  .snake-row > :first-child { display: none; }
  .snake-row:nth-child(n + 4) { display: none; }
  .snake-message ol .snake-row { font-size: 11px; }
}
`;
