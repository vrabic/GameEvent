export const styles = `
.snake {
  --night: #0f1317;
  --orange: #f18243;
  --glass: linear-gradient(135deg, #ffffff26, #ffffff0a);
  --edge: 1px solid #ffffff3d;
  --lift: inset 0 1px 0 #ffffff66, 0 5px 0 -1px #0a3c50e6, 0 16px 28px #00000073;
  position: absolute;
  inset: 0;
  display: grid;
  grid-template: auto minmax(0, 1fr) / minmax(0, 1fr) 248px;
  gap: 14px 20px;
  padding: 16px 20px 20px;
  background: radial-gradient(60% 70% at 90% 10%, #f1824338, #f1824300), radial-gradient(70% 80% at 6% 96%, #007aa56b, #007aa500), var(--night);
  color: #fff;
  font: 500 16px/1.3 'Albert Sans', system-ui, sans-serif;
  user-select: none;
  -webkit-user-select: none;
}
.snake * { box-sizing: border-box; min-width: 0; }
.snake p, .snake ol { margin: 0; padding: 0; }

.snake-hud { grid-column: 1 / -1; display: flex; align-items: baseline; gap: 26px; font-variant-numeric: tabular-nums; }
.snake-clock {
  font-size: 40px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -.02em;
  text-shadow: 0 1px 0 #f8d2b0, 0 2px 0 #f49b67, 0 3px 0 #d9753c, -4px 0 14px #00a0d7bf, 4px 0 22px #f18243b3;
}
.snake-clock[data-hurry] { color: #ffd9c2; }
.snake-mine { font-size: 22px; font-weight: 700; }
.snake-place { color: #c5cacb; font-size: 18px; }
.snake-status { margin-left: auto !important; color: #c5cacb; font-size: 18px; text-align: right; }
.snake-status[data-alert] { color: #ffb487; font-weight: 700; }

.snake-stage { position: relative; touch-action: none; }
.snake-stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.snake-message {
  position: absolute;
  left: 50%;
  top: 50%;
  translate: -50% -50%;
  display: grid;
  justify-items: center;
  gap: 6px;
  width: max-content;
  max-width: 94%;
  padding: 22px 34px 24px;
  border: var(--edge);
  border-radius: 24px;
  background: linear-gradient(135deg, #2b3a44d9, #141b20d9);
  box-shadow: var(--lift);
  text-align: center;
  pointer-events: none;
}
.snake-message[hidden] { display: none; }
.snake-message strong { font-size: clamp(24px, 3.2vw, 42px); font-weight: 700; line-height: 1.05; letter-spacing: -.015em; }
.snake-message span { font-size: 18px; }
.snake-message ol { list-style: none; margin-top: 14px; display: grid; gap: 10px; width: min(340px, 78vw); }

.snake-board { list-style: none; overflow: hidden; display: flex; flex-direction: column; gap: 2px; align-self: start; max-height: 100%; padding: 8px !important; border: var(--edge); border-radius: 20px; background: var(--glass); box-shadow: var(--lift); }
.snake-row {
  display: grid;
  grid-template-columns: 22px 14px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 4px 10px;
  border-radius: 10px;
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}
.snake-row > :first-child { color: #c5cacb; text-align: right; }
.snake-row > :last-child { font-weight: 700; }
.snake-row .snake-name { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: left; }
.snake-row[data-me] { background: var(--orange); color: #151a1e; font-weight: 700; box-shadow: 0 0 20px #f1824380; }
.snake-row[data-me] > :first-child { color: inherit; }
.snake-row[data-away], .snake-row[data-out] { opacity: .5; }
.snake-skin { width: 14px; height: 14px; border-radius: 50%; box-shadow: inset -2px -3px 3px #00000059, inset 2px 2px 2px #ffffff8c; }

@media (max-width: 760px) {
  .snake { grid-template: auto auto minmax(0, 1fr) / minmax(0, 1fr); gap: 10px; padding: 10px 12px 14px; }
  .snake-hud { gap: 4px 16px; flex-wrap: wrap; }
  .snake-clock { font-size: 30px; }
  .snake-mine { font-size: 18px; }
  .snake-place, .snake-status { font-size: 16px; }
  .snake-status:not(:empty) { flex-basis: 100%; text-align: left; }
  .snake-board { grid-row: 2; align-self: auto; flex-direction: row; padding: 4px !important; border-radius: 14px; }
  .snake-row { flex: 1 1 0; }
  .snake-board .snake-row { grid-template-columns: 14px minmax(0, 1fr) auto; padding: 4px 8px; font-size: 14px; }
  .snake-board .snake-row > :first-child { display: none; }
  .snake-board .snake-row:nth-child(n + 4) { display: none; }
}
`;
