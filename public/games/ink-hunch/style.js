// The look: a paint program on a home computer of around 1990.
export const style = `
.ink-hunch {
  --desk: #1a50b8; --desk-dot: #1746a4; --light: #fff; --face: #d0d4e4; --shade: #7c82a0; --line: #000;
  --accent: #ff8a00; --good: #7cf06c; --alarm: #ff5048;
  position: absolute; inset: 0; overflow: auto; color: #000; color-scheme: light;
  font: 17px/1.3 'Ink Digits', 'Pixelify Sans', ui-monospace, monospace;
  background: repeating-conic-gradient(var(--desk) 0 25%, var(--desk-dot) 0 50%) 0 0 / 6px 6px;
  display: grid; gap: 14px; padding: 14px 18px 18px 14px;
  grid-template: 'top top top' auto 'crew stage talk' minmax(0, 1fr) / 220px minmax(0, 1fr) 280px;
}
.ink-hunch * { box-sizing: border-box; min-width: 0; border-radius: 0; }
.ink-hunch [hidden] { display: none !important; }
.ink-hunch button, .ink-hunch input { font: inherit; color: inherit; }
.ink-hunch :focus-visible { outline: 3px solid var(--accent); outline-offset: 1px; }

.ink-hunch .window { background: var(--face); border: 2px solid var(--line); box-shadow: 4px 4px 0 #00000080, inset 2px 2px 0 var(--light); display: flex; flex-direction: column; }
.ink-hunch h2 { margin: 0; flex: none; font-size: 17px; line-height: 26px; font-weight: 700; text-align: center; border-bottom: 2px solid var(--line);
  overflow: hidden; white-space: nowrap; text-overflow: ellipsis; background: var(--accent); }

.ink-hunch .top { grid-area: top; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 4px 20px; color: var(--light); min-height: 48px; }
.ink-hunch .status { font-size: 21px; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
.ink-hunch .round { margin: 0; text-align: right; }
.ink-hunch .word { display: flex; flex-wrap: wrap; gap: 6px 20px; justify-content: center; }
.ink-hunch .word span { display: flex; gap: 3px; }
.ink-hunch .word i { font-style: normal; font-weight: 700; font-size: 25px; line-height: 36px; width: 30px; height: 40px; color: #000;
  text-align: center; background: var(--light); border: 2px solid var(--line); box-shadow: inset -2px -2px 0 var(--shade); }

.ink-hunch .crew { grid-area: crew; align-self: start; max-height: 100%; }
.ink-hunch .people { list-style: none; margin: 0; padding: 4px; overflow: auto; }
.ink-hunch .people li { display: grid; grid-template-columns: 12px minmax(0, 1fr) auto auto; gap: 8px; align-items: center; padding: 1px 6px; }
.ink-hunch .people .dot { width: 12px; height: 12px; border: 2px solid var(--line); }
.ink-hunch .people .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ink-hunch .people .tag { font-size: 14px; grid-row: 1; grid-column: 3; }
.ink-hunch .people b { grid-column: 4; min-width: 26px; text-align: right; }
.ink-hunch .people .solved { background: var(--good); }
.ink-hunch .people .drawing { background: #000; color: var(--light); }
.ink-hunch .people .away { color: #4c5270; }

.ink-hunch .stage { grid-area: stage; display: flex; flex-direction: column; gap: 12px; align-items: center; container-type: size; }
.ink-hunch .board { width: min(100cqw, calc((100cqh - var(--below, 4px) - 62px) * 1.5)); flex: none; }
.ink-hunch .drawer .board { --below: 126px; }
.ink-hunch .clock { display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 8px; border-bottom: 2px solid var(--line); }
.ink-hunch .clock b { width: 28px; text-align: right; font-size: 20px; }
.ink-hunch .blocks { flex: 1; height: 16px; border: 2px solid var(--line); background: var(--light); }
.ink-hunch .filled { height: 100%; background: var(--desk); }
.ink-hunch .late .filled { background: var(--alarm); }
.ink-hunch .sheet { position: relative; aspect-ratio: 3 / 2; background: #fff; }
.ink-hunch canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; image-rendering: pixelated; }
.ink-hunch .drawer canvas { cursor: crosshair; }
.ink-hunch .card { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 16px; padding: 16px; text-align: center; }
.ink-hunch .card p { margin: 0; font-size: 22px; }
.ink-hunch .card .choices { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; }
.ink-hunch .card button { min-height: 52px; padding: 6px 20px; font-size: 22px; font-weight: 700; }
.ink-hunch .answer { position: absolute; left: 0; right: 0; bottom: 0; padding: 8px 12px; background: #000; color: var(--light); text-align: center; font-size: 19px; }

.ink-hunch button { cursor: pointer; background: var(--face); border: 2px solid var(--line); box-shadow: inset 2px 2px 0 var(--light), inset -2px -2px 0 var(--shade); }
.ink-hunch button:active, .ink-hunch button[aria-pressed=true] { box-shadow: inset 2px 2px 0 var(--shade), inset -2px -2px 0 var(--light); background: var(--accent); }
.ink-hunch .tools, .ink-hunch .colors, .ink-hunch .pens { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
.ink-hunch .tools button { height: 44px; min-width: 44px; padding: 0; display: grid; place-items: center; }
.ink-hunch .tools button.text { padding: 0 14px; }
.ink-hunch .pen .blob { background: #000; }
.ink-hunch .color .blob { width: 26px; height: 26px; border: 2px solid var(--line); }

.ink-hunch .talk { grid-area: talk; min-height: 0; }
.ink-hunch .lines { flex: 1; min-height: 0; overflow: auto; margin: 0; padding: 6px 10px; list-style: none; background: #fff; overflow-wrap: anywhere; }
.ink-hunch .lines .solved { background: var(--good); font-weight: 700; margin: 2px -10px; padding: 1px 10px; }
.ink-hunch .lines .note { background: #ffe030; margin: 2px -10px; padding: 1px 10px; }
.ink-hunch .lines .inside { color: #00682c; }
.ink-hunch .lines .turn { margin-top: 6px; padding-top: 6px; border-top: 2px dashed var(--shade); color: #4c5270; }
.ink-hunch form { flex: none; display: flex; gap: 6px; padding: 8px; border-top: 2px solid var(--line); }
.ink-hunch form input { flex: 1; height: 44px; padding: 0 10px; font-size: 18px; border: 2px solid var(--line); background: #fff; box-shadow: inset 2px 2px 0 var(--shade); }
.ink-hunch form button { height: 44px; padding: 0 14px; font-weight: 700; }

@media (max-width: 900px) {
  .ink-hunch { display: flex; flex-direction: column; gap: 10px; padding: 8px 12px 12px 8px; }
  .ink-hunch > * { flex: none; }
  .ink-hunch .top { grid-template-columns: minmax(0, 1fr) auto; min-height: 0; }
  .ink-hunch .status { font-size: 18px; }
  .ink-hunch .word { grid-column: 1 / -1; grid-row: 2; gap: 4px 12px; }
  .ink-hunch .word i { width: 22px; font-size: 20px; height: 30px; line-height: 26px; }
  .ink-hunch .stage { container-type: inline-size; }
  .ink-hunch .board { width: min(100%, 78vh); }
  .ink-hunch .colors { display: grid; grid-template-columns: repeat(6, 44px); }
  /* The guess field sits right below the drawing, above the phone's keyboard. */
  .ink-hunch .talk { flex: 1 0 210px; }
  .ink-hunch .talk h2 { display: none; }
  .ink-hunch form { order: -1; border-top: 0; border-bottom: 2px solid var(--line); }
  .ink-hunch .crew { order: 3; align-self: stretch; }
  .ink-hunch .people { columns: 160px; }
  .ink-hunch .people li { break-inside: avoid; }
}
@media (max-width: 420px) {
  .ink-hunch .pens { gap: 4px; }
  .ink-hunch .tools .pens button { min-width: 38px; }
  .ink-hunch .tools button.text { padding: 0 8px; }
}
`;
