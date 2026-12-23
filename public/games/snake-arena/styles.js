export const styles = `
.snake {
  --frame: #0e2b24;
  --panel: #143a30;
  --line: #24564a;
  --ink: #f6f3df;
  --soft: #b4cfc0;
  --apple: #ff5a4a;
  --gold: #ffd24a;
  position: absolute;
  inset: 0;
  display: grid;
  grid-template: auto minmax(0, 1fr) / minmax(0, 1fr) 232px;
  gap: 12px 16px;
  padding: 12px 16px 16px;
  background: var(--frame);
  color: var(--ink);
  font: 500 16px/1.3 ui-rounded, "SF Pro Rounded", "Hiragino Maru Gothic ProN", Quicksand, Nunito, "Segoe UI", system-ui, sans-serif;
  user-select: none;
  -webkit-user-select: none;
}
.snake * { box-sizing: border-box; min-width: 0; }
.snake p, .snake ol { margin: 0; padding: 0; }

.snake-hud { grid-column: 1 / -1; display: flex; align-items: baseline; gap: 24px; font-variant-numeric: tabular-nums; }
.snake-clock { font-size: 30px; font-weight: 800; line-height: 1; }
.snake-clock[data-hurry] { color: var(--gold); }
.snake-mine { font-size: 18px; font-weight: 700; }
.snake-place { color: var(--soft); }

.snake-stage { position: relative; touch-action: none; }
.snake-stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.snake-message {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 4px;
  padding: 16px;
  text-align: center;
  pointer-events: none;
  text-shadow: 0 2px 0 #0e2b24, 0 0 14px #0e2b24;
}
.snake-message[hidden] { display: none; }
.snake-message strong { font-size: clamp(30px, 6vw, 60px); font-weight: 800; line-height: 1.05; }
.snake-message span { font-size: 19px; font-weight: 700; }
.snake-message[data-over] { background: #0e2b24d9; }
.snake-message ol { list-style: none; margin-top: 14px; display: grid; gap: 6px; width: min(340px, 80vw); text-shadow: none; }

.snake-board { list-style: none; overflow: hidden; display: flex; flex-direction: column; gap: 2px; }
.snake-row {
  display: grid;
  grid-template-columns: 24px 14px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 3px 10px;
  border-radius: 8px;
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}
.snake-row > :first-child { color: var(--soft); text-align: right; }
.snake-row > :last-child { font-weight: 800; }
.snake-row .snake-name { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: left; }
.snake-row[data-me] { background: var(--ink); color: #0e2b24; font-weight: 800; }
.snake-row[data-me] > :first-child { color: inherit; }
.snake-row[data-away] { opacity: .5; }
.snake-skin { width: 14px; height: 14px; border-radius: 50%; border: 1.5px solid #0e2b24; }

@media (max-width: 760px) {
  .snake { grid-template: auto auto minmax(0, 1fr) / minmax(0, 1fr); gap: 8px; padding: 8px 10px 10px; }
  .snake-hud { gap: 16px; }
  .snake-clock { font-size: 24px; }
  .snake-board { grid-row: 2; flex-direction: row; }
  .snake-row { flex: 1 1 0; grid-template-columns: 14px minmax(0, 1fr) auto; padding: 3px 8px; font-size: 14px; background: var(--panel); }
  .snake-row > :first-child { display: none; }
  .snake-row:nth-child(n + 4) { display: none; }
}
`;
