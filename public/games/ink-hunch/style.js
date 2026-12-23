// The portal's look, glass and light on dark, around a sheet of large pixels.
export const style = `
.ink-hunch {
  --ground: #0f1317; --dark: #151a1e; --orange: #f18243; --pale: #f8d2b0; --deep: #a9552a; --blue: #5abee1; --hot: #ff6a4d;
  --glass: linear-gradient(135deg, #ffffff26, #ffffff0a);
  --edge: linear-gradient(115deg, #ffffff8c, #5abee173 50%, #f1824380) border-box;
  --solid: linear-gradient(135deg, #38414a, #1d252c) padding-box, var(--edge);
  --lit: linear-gradient(135deg, var(--pale), var(--orange));
  position: absolute; inset: 0; overflow: auto; color: #fff; color-scheme: dark;
  font-size: 16px; line-height: 1.4;
  background: radial-gradient(60% 70% at 84% 34%, #f182433d, #f1824300), radial-gradient(70% 80% at 8% 96%, #007aa56b, #007aa500), var(--ground);
  display: grid; gap: 16px 20px; padding: 16px 20px 24px;
  grid-template: 'top top top' auto 'crew stage talk' minmax(0, 1fr) / 220px minmax(0, 1fr) 280px;
}
.ink-hunch * { box-sizing: border-box; min-width: 0; }
.ink-hunch button { min-height: 0; }
.ink-hunch [hidden] { display: none !important; }
.ink-hunch button, .ink-hunch input { font: inherit; color: inherit; }
.ink-hunch :focus-visible { outline: 3px solid var(--pale); outline-offset: 2px; }

.ink-hunch .window { display: flex; flex-direction: column; border-radius: 20px; background: var(--glass); border: 1px solid #ffffff3d;
  box-shadow: inset 0 1px 0 #ffffff66, 0 6px 0 -1px #0a3c50e6, 0 20px 34px #00000073; }
.ink-hunch h2 { margin: 0; flex: none; padding: 10px 16px 6px; font-size: 16px; font-weight: 600; }

.ink-hunch .top { grid-area: top; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 6px 20px; min-height: 52px; }
.ink-hunch .status { font-size: 22px; line-height: 1.2; font-weight: 600; margin: 0; overflow-wrap: anywhere; }
.ink-hunch .round { margin: 0; text-align: right; }
.ink-hunch .word { display: flex; flex-wrap: wrap; gap: 8px 22px; justify-content: center; }
.ink-hunch .word span { display: flex; gap: 4px; }
.ink-hunch .word i { font-style: normal; font-weight: 600; font-size: 25px; line-height: 40px; width: 32px; height: 44px; text-align: center;
  border: 2px solid transparent; border-radius: 10px; background: var(--solid); box-shadow: inset 0 1px 0 #ffffff59, 0 4px 0 -1px #0b3a4b; }
.ink-hunch .word i.shown { background: var(--lit) padding-box, var(--edge); color: var(--dark); box-shadow: inset 0 1px 0 #fff, 0 4px 0 -1px var(--deep), 0 0 20px #f1824380; }

.ink-hunch .crew { grid-area: crew; align-self: start; max-height: 100%; }
.ink-hunch .roster { list-style: none; margin: 0; padding: 0 8px 10px; overflow: auto; }
.ink-hunch .roster li { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto auto; gap: 8px; align-items: center; padding: 1px 8px; margin-bottom: 2px; border-radius: 8px; font-size: 15px; }
.ink-hunch .roster .dot { width: 10px; height: 10px; border-radius: 3px; }
.ink-hunch .roster .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ink-hunch .roster .tag { font-size: 13px; grid-row: 1; grid-column: 3; }
.ink-hunch .roster b { grid-column: 4; min-width: 28px; text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
.ink-hunch .roster .solved { background: #007aa5b0; box-shadow: inset 0 1px 0 #ffffff4d; }
.ink-hunch .roster .drawing { background: var(--lit); color: var(--dark); }
.ink-hunch .roster .dot { box-shadow: 0 0 0 1px #00000080; }
.ink-hunch .roster .away { opacity: .6; }

.ink-hunch .stage { grid-area: stage; display: flex; flex-direction: column; gap: 18px; align-items: center; container-type: size; }
.ink-hunch .board { width: min(100cqw, calc((100cqh - var(--below, 8px) - 66px) * 1.5)); flex: none; padding: 0 8px 8px; border: 2px solid transparent;
  background: var(--solid); box-shadow: inset 0 1px 0 #ffffff59, 0 8px 0 -1px #0b3a4b, 0 0 60px #5abee140, 0 0 90px #f182434d; }
.ink-hunch .drawer .board { --below: 130px; }
.ink-hunch .clock { display: flex; align-items: center; gap: 12px; height: 50px; padding: 0 6px; }
.ink-hunch .clock b { width: 48px; text-align: right; font-size: 34px; line-height: 1; font-weight: 600; font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 0 var(--pale), 0 2px 0 var(--orange), 0 3px 0 var(--deep), -4px 0 14px #00a0d7bf, 4px 0 22px #f18243cc; }
.ink-hunch .blocks { flex: 1; display: flex; gap: 4px; }
.ink-hunch .blocks i { flex: 1; height: 16px; border-radius: 3px; background: #ffffff1f; }
.ink-hunch .blocks i.on { background: var(--orange); box-shadow: 0 0 12px #f18243b3; }
.ink-hunch .blocks i.on:nth-child(5n + 1) { background: #8fdcf5; box-shadow: 0 0 12px #5abee1e6; }
.ink-hunch .late .blocks i.on { background: var(--hot); box-shadow: 0 0 14px #ff6a4de6; }
.ink-hunch .sheet { position: relative; aspect-ratio: 3 / 2; background: #fff; border-radius: 12px; overflow: hidden; }
.ink-hunch canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; image-rendering: pixelated; }
.ink-hunch .drawer canvas { cursor: crosshair; }
.ink-hunch .card { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 18px; padding: 16px; text-align: center;
  background: radial-gradient(70% 80% at 50% 110%, #f1824380, #f1824300), radial-gradient(90% 90% at 50% 120%, #007aa599, #007aa500), var(--dark); }
.ink-hunch .card p { margin: 0; font-size: 22px; font-weight: 600; text-wrap: balance; }
.ink-hunch .card .picks { display: flex; flex-wrap: wrap; gap: 14px; justify-content: center; }
.ink-hunch .card button { min-height: 58px; padding: 8px 24px; font-size: 22px; font-weight: 600; border-radius: 16px; }
.ink-hunch .answer { position: absolute; left: 10px; right: 10px; bottom: 10px; padding: 10px 14px; border-radius: 12px; background: var(--dark); text-align: center; font-size: 18px; font-weight: 600; }

.ink-hunch button { cursor: pointer; border: 2px solid transparent; border-radius: 12px; background: var(--solid); box-shadow: inset 0 1px 0 #ffffff59, 0 4px 0 -1px #0b3a4b; transition: transform 120ms; }
.ink-hunch button:hover { transform: translateY(-2px); }
.ink-hunch button:active { transform: translateY(2px); }
.ink-hunch button[aria-pressed=true], .ink-hunch form button, .ink-hunch .card button:hover { background: var(--lit) padding-box, var(--edge); color: var(--dark);
  box-shadow: inset 0 1px 0 #fff, 0 4px 0 -1px var(--deep), 0 0 24px #f1824380; }
.ink-hunch .tools, .ink-hunch .colors, .ink-hunch .pens { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 6px; }
.ink-hunch .tools button { height: 44px; min-width: 44px; padding: 0; display: grid; place-items: center; font-weight: 600; }
.ink-hunch .tools button.text { padding: 0 14px; }
.ink-hunch .pen .blob { background: currentColor; border-radius: 1px; }
.ink-hunch .color .blob { width: 26px; height: 26px; border-radius: 6px; border: 1px solid #ffffff80; }

.ink-hunch .talk { grid-area: talk; min-height: 0; overflow: hidden; margin-bottom: 6px; }
.ink-hunch .lines { flex: 1; min-height: 0; overflow: auto; margin: 0; padding: 4px 8px; list-style: none; overflow-wrap: anywhere; }
.ink-hunch .lines li { padding: 1px 8px; }
.ink-hunch .lines b { font-weight: 600; }
.ink-hunch .lines .solved { background: #007aa5b0; font-weight: 600; margin: 3px 0; border-radius: 8px; }
.ink-hunch .lines .note { background: var(--pale); color: var(--dark); font-weight: 600; margin: 3px 0; border-radius: 8px; }
.ink-hunch .lines .inside { color: #9fdcf2; }
.ink-hunch .lines .turn { margin-top: 8px; padding-top: 8px; border-top: 1px solid #ffffff40; color: #c5cacb; }
.ink-hunch .lines .turn:first-child { margin-top: 0; padding-top: 0; border-top: 0; }
.ink-hunch form { flex: none; display: flex; gap: 8px; padding: 10px 10px 14px; }
.ink-hunch form input { flex: 1; height: 46px; padding: 0 12px; font-size: 17px; border: 1px solid #ffffff99; border-radius: 12px; background: var(--dark); }
.ink-hunch form input::placeholder { color: #c5cacb; }
.ink-hunch form button { height: 46px; padding: 0 16px; font-weight: 600; }
.ink-hunch form:has(:disabled) { opacity: .6; }

@media (max-width: 900px) {
  .ink-hunch { display: flex; flex-direction: column; gap: 14px; padding: 10px 12px 18px; }
  .ink-hunch > * { flex: none; }
  .ink-hunch .top { grid-template-columns: minmax(0, 1fr) auto; min-height: 0; }
  .ink-hunch .status { font-size: 18px; }
  .ink-hunch .word { grid-column: 1 / -1; grid-row: 2; gap: 6px 12px; }
  .ink-hunch .word span { gap: 2px; }
  .ink-hunch .word i { width: 22px; font-size: 18px; height: 30px; line-height: 26px; border-radius: 7px; }
  .ink-hunch .stage { container-type: inline-size; gap: 14px; }
  .ink-hunch .board { width: min(100%, 78vh); padding: 0 5px 5px; border-radius: 16px; }
  .ink-hunch .clock { height: 40px; }
  .ink-hunch .clock b { font-size: 26px; width: 38px; }
  .ink-hunch .blocks { gap: 2px; }
  .ink-hunch .colors { display: grid; grid-template-columns: repeat(6, 44px); }
  .ink-hunch .talk { flex: 1 0 210px; margin: 0; }
  /* The guess field sits right below the drawing, above the phone's keyboard. */
  .ink-hunch .talk h2 { display: none; }
  .ink-hunch form { order: -1; padding: 8px 8px 10px; }
  .ink-hunch .crew { order: 3; align-self: stretch; }
  .ink-hunch .roster { columns: 160px; column-gap: 8px; }
  .ink-hunch .roster li { break-inside: avoid; }
}
@media (max-width: 420px) {
  .ink-hunch .pens { gap: 4px; }
  .ink-hunch .tools .pens button { min-width: 38px; }
  .ink-hunch .tools button.text { padding: 0 8px; }
}
@media (min-width: 1500px) { .ink-hunch.big { zoom: 1.4; } }
@media (prefers-reduced-motion: reduce) { .ink-hunch button { transition: none; } }
`;
