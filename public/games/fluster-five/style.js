export const css = `
.ff { position: absolute; inset: 0; display: grid; grid-template: auto minmax(0, 1fr) auto / minmax(0, 1fr); gap: 10px; padding: 4px 12px 12px; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: none; }
.ff-top { display: flex; align-items: center; gap: 14px; min-height: 44px; }
.ff-top b { font-size: 18px; }
.ff-top .ff-note { flex: 1; font-size: 16px; line-height: 1.2; }
.ff-top button { min-height: 44px; padding: 0 14px; font-size: 16px; }
.ff-cells { display: inline-flex; gap: 3px; }
.ff-cells i { width: 7px; height: 7px; border-radius: 2px; background: rgba(255,255,255,.2); }
.ff-cells i.on { background: linear-gradient(#f8d2b0, #f18243); box-shadow: 0 0 6px rgba(241,130,67,.7); }
.ff-top .ff-cells { gap: 5px; }
.ff-top .ff-cells i { width: 15px; height: 26px; border-radius: 5px; }
.ff-top .ff-cells.blue i { width: 13px; height: 13px; border-radius: 50%; }
.ff-top .ff-cells.blue i.on { background: #8fdcf5; box-shadow: 0 0 10px #5abee1; }

.ff-stage {
  position: relative; display: flex; flex-direction: column; overflow: hidden; container-type: size;
  border: var(--glass-line); border-radius: 24px; background: linear-gradient(150deg, rgba(90,190,225,.2), rgba(255,255,255,.04) 45%, rgba(241,130,67,.1)), rgba(15,19,23,.55); box-shadow: var(--glass-depth);
}
.ff-stage.won { border-color: var(--holo); box-shadow: var(--glass-depth), 0 0 40px rgba(90,190,225,.5); }
.ff-stage.lost { border-color: var(--alarm); animation: ff-shake .35s; }
@keyframes ff-shake { 20% { transform: translateX(-9px); } 45% { transform: translateX(8px); } 70% { transform: translateX(-5px); } }
.ff-time { flex: none; display: flex; gap: 3px; padding: 14px 16px 0; }
.ff-time i { flex: 1; height: 9px; border-radius: 3px; background: rgba(255,255,255,.12); }
.ff-time i.on { background: linear-gradient(#c9f0fd, #5abee1); box-shadow: 0 0 8px rgba(90,190,225,.8); }
.ff-time.short i.on { background: linear-gradient(#f8d2b0, #f18243); box-shadow: 0 0 8px rgba(241,130,67,.9); }
.ff-say { flex: none; padding: 8px 16px 0; text-align: center; font-size: clamp(24px, 7.6cqmin, 40px); line-height: 1.1; font-weight: 600; }
.ff-box { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 10px 16px 16px; }

.ff-card { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 20px; text-align: center; }
.ff-card > * { max-width: 100%; }
.ff-card h2 {
  font-size: clamp(38px, 13cqw, 92px); line-height: 1.02; letter-spacing: -.02em; overflow-wrap: normal;
  text-shadow: 0 1px 0 #f8d2b0, 0 2px 0 #f49b67, 0 3px 0 #f18243, 0 4px 0 #d9753c, 0 5px 0 #a9552a, -5px 0 14px rgba(0,160,215,.75), 5px 0 26px rgba(241,130,67,.7);
  animation: ff-pop .35s cubic-bezier(.2,1.6,.4,1) both;
}
.ff-card p { font-size: clamp(18px, 4.6cqw, 26px); line-height: 1.25; }
.ff-card .ff-faster { padding: 6px 18px; border-radius: 10px; background: var(--lit); color: var(--dark); font-weight: 600; }
.ff-card .ff-keys { margin-top: 6px; padding: 8px 18px; border: 1px solid var(--holo); border-radius: 12px; background: rgba(0,122,165,.35); font-size: clamp(16px, 4cqw, 20px); }
@keyframes ff-pop { from { transform: scale(.3) rotate(-6deg); opacity: 0; } }
.ff-verdict {
  position: absolute; left: 50%; top: 12px; transform: translateX(-50%); width: max-content; max-width: calc(100% - 32px); padding: 10px 22px; border-radius: 14px; text-align: center;
  background: linear-gradient(135deg, #c9f0fd, #5abee1); color: var(--dark); font-size: clamp(20px, 5cqw, 28px); line-height: 1.2; font-weight: 600; box-shadow: 0 6px 0 -1px var(--edge), 0 14px 34px rgba(0,0,0,.6);
  animation: ff-rise .25s cubic-bezier(.2,1.4,.4,1);
}
.ff-verdict.lost { background: var(--alarm); box-shadow: 0 6px 0 -1px #7a2a1c, 0 14px 34px rgba(0,0,0,.6); }
.ff-verdict small { display: block; font-size: 17px; font-weight: 400; }
@keyframes ff-rise { from { margin-top: -60px; opacity: 0; } }

.ff-picture { position: relative; flex: 0 1 auto; min-height: 0; aspect-ratio: 400 / 280; width: min(100%, calc((100cqh - 104px) * 1.42)); }
.ff-picture:not(:only-child) { width: min(100%, calc((100cqh - 210px) * 1.42)); }
.ff-picture svg { display: block; overflow: hidden; }
.ff-picture > svg { width: 100%; height: 100%; border-radius: 14px; }
.ff-picture .a { fill: var(--a); } .ff-picture .d { fill: color-mix(in srgb, var(--a) 62%, #10161b); } .ff-picture .k { fill: #151a1e; } .ff-picture .w { fill: #fff; }
.ff-picture .l { fill: none; stroke: #151a1e; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; } .ff-picture .s { fill: none; stroke: var(--a); stroke-width: 4; stroke-linecap: round; }
.ff-picture text { font-weight: 600; text-anchor: middle; dominant-baseline: central; fill: #fff; }
.ff-picture .ff-big { font-size: 72px; } .ff-picture .ff-word { font-size: 40px; } .ff-picture .ff-label { font-size: 30px; fill: #151a1e; }
.ff-glow { filter: drop-shadow(0 0 14px #5abee1); }

.ff-tiles { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: 14px 12px; width: min(100%, 560px); flex: 0 1 420px; min-height: 0; }
.ff-tiles.ff-low { flex: 0 0 auto; grid-auto-rows: clamp(64px, 15cqh, 96px); }
.ff-tile {
  position: relative; display: grid; place-items: center; min-height: 0; padding: 8px; border-radius: 16px; touch-action: none;
  background: linear-gradient(135deg, rgba(143,220,245,.34), rgba(255,255,255,.07)); border: 1px solid rgba(201,240,253,.5); box-shadow: inset 0 1px 0 rgba(255,255,255,.45), 0 5px 0 -1px var(--edge);
}
.ff-tile:active { transform: translateY(3px); }
.ff-tile kbd { position: absolute; top: 6px; left: 9px; font: 600 14px/1 'Albert Sans', Arial, sans-serif; color: var(--holo-light); }
@media (hover: none) { .ff-tile kbd { display: none; } }
.ff-tile .ff-shape { width: min(76px, 100%); height: 100%; max-height: 76px; }
.ff-shape { fill: #fff; }
.ff-text .ff-tile { font-size: clamp(30px, 10cqw, 58px); line-height: 1; }
.ff-text.ff-low .ff-tile { font-size: clamp(26px, 8cqw, 40px); }
.ff-tile.on { background: var(--lit); color: var(--dark); border-color: var(--orange-light); box-shadow: inset 0 1px 0 #fff, 0 5px 0 -1px var(--orange-edge), 0 0 22px rgba(241,130,67,.5); }
.ff-tile.on .ff-shape { fill: var(--dark); }
.ff-tile.on kbd { color: var(--dark); }
.ff-tile.picked { outline: 4px solid var(--alarm); outline-offset: 2px; }
.ff-tile.right { outline: 4px solid var(--holo-light); outline-offset: 2px; }
.ff-tile.covered .ff-shape { visibility: hidden; }
.ff-tile.covered::after { content: '?'; position: absolute; font-size: 44px; line-height: 1; }
.ff-lamps .ff-tile:not(.on) .ff-shape { fill: rgba(255,255,255,.45); }

.ff-over, .ff-plugs { position: absolute; inset: 0; width: auto; gap: 0; }
.ff-over .ff-tile { border-color: transparent; background: none; box-shadow: none; }
.ff-over .ff-tile:not(.waiting) { border-color: rgba(201,240,253,.4); }
.ff-over .ff-tile kbd { top: auto; bottom: 10px; left: 0; right: 0; text-align: center; font-size: 20px; }
.ff-plugs { right: auto; width: 21%; gap: 8px; }
.ff-plugs .ff-tile { padding: 0; }
.ff-plug { width: 24px; height: 24px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #fff, #5abee1 60%, #007aa5); }

.ff-arrows { display: flex; gap: 8px; max-width: 100%; }
.ff-arrows span { display: grid; place-items: center; width: min(84px, 14cqw, 26cqh); aspect-ratio: 1; border: 1px solid rgba(255,255,255,.3); border-radius: 14px; background: var(--glass); }
.ff-arrows .ff-shape, .ff-pad .ff-shape { transform: rotate(var(--turn)); }
.ff-arrows .ff-shape { width: 68%; }
.ff-arrows .next { border: 2px solid var(--holo-light); box-shadow: 0 0 18px rgba(90,190,225,.7); }
.ff-arrows .done { background: var(--lit); } .ff-arrows .done .ff-shape { fill: var(--dark); }
.ff-arrows .missed { background: var(--alarm); }
.ff-pad { display: grid; grid-template: 'left up right' 1fr 'left down right' 1fr / 1fr 1fr 1fr; gap: 12px 10px; width: min(100%, 420px); flex: 0 1 260px; min-height: 0; }
.ff-pad .ff-shape { max-height: 60px; }

.ff-sides { flex: none; display: flex; gap: 12px; width: min(100%, 560px); }
.ff-sides .ff-tile { flex: 1; height: clamp(56px, 14cqh, 84px); }
.ff-sides .ff-shape { max-height: 48px; transform: rotate(var(--turn)); }
.ff-sum { font-size: clamp(52px, 17cqw, 104px); line-height: 1; font-weight: 600; white-space: nowrap; }
.ff-ask { font-size: clamp(20px, 5cqw, 28px); line-height: 1.2; font-weight: 600; text-align: center; }
.ff-sign { position: relative; flex: 0 1 260px; min-height: 0; aspect-ratio: 1; display: grid; place-items: center; }
.ff-sign .ff-shape { position: absolute; inset: 0; width: 100%; height: 100%; fill: #007aa5; stroke: #8fdcf5; stroke-width: 2; }
.ff-sign b { position: relative; font-size: clamp(26px, 9cqw, 40px); line-height: 1; text-shadow: 0 2px 6px #0f1317; white-space: nowrap; }

.ff-crowd { display: grid; grid-template-columns: repeat(var(--cols, 8), minmax(0, 1fr)); gap: 6px 4px; }
.ff-side { display: contents; }
.ff-chip { position: relative; display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 3px 0; border-radius: 10px; border: 1px solid transparent; }
.ff-chip .pt-avatar { width: 30px; height: 30px; }
.ff-chip .ff-cells { min-height: 7px; }
.ff-chip b { display: none; }
.ff-chip.me { border-color: var(--orange); background: rgba(241,130,67,.18); }
.ff-chip.out .pt-avatar { opacity: .35; filter: grayscale(1); }
.ff-chip.away { opacity: .4; }
.ff-chip em { position: absolute; top: -2px; left: calc(50% + 5px); display: none; width: 19px; height: 19px; border-radius: 50%; font: 600 13px/19px 'Albert Sans', Arial, sans-serif; text-align: center; color: var(--dark); }
.ff-chip.won em { display: block; background: #8fdcf5; } .ff-chip.won em::before { content: '\\2713'; }
.ff-chip.lost em { display: block; background: var(--alarm); } .ff-chip.lost em::before { content: '\\2715'; }

@media (min-width: 900px) {
  .ff { grid-template: auto minmax(0, 1fr) / minmax(150px, 230px) minmax(0, 820px) minmax(150px, 230px); justify-content: center; gap: 10px 22px; padding: 4px 22px 24px; }
  .ff-top { grid-column: 2; }
  .ff-stage { grid-area: 2 / 2; }
  .ff-crowd { display: contents; }
  .ff-side { grid-row: 1 / 3; grid-column: 1; display: flex; flex-direction: column; justify-content: center; gap: clamp(3px, .8vh, 8px); min-height: 0; }
  .ff-side + .ff-side { grid-column: 3; }
  .ff-chip { flex: 0 1 50px; min-height: 0; flex-direction: row; gap: 10px; padding: 0 12px; border-radius: 12px; border: 1px solid rgba(255,255,255,.18); background: var(--glass); }
  .ff-chip .pt-avatar { width: auto; height: min(34px, 90%); aspect-ratio: 1; }
  .ff-chip b { display: block; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 16px; }
  .ff-chip em { position: static; order: 3; flex: none; }
  .ff-chip .ff-cells i { height: 16px; }
  .ff-chip.won { border-color: var(--holo); } .ff-chip.lost { border-color: var(--alarm); }
}
/* A phone on its side: people go, and the playing area is laid out from left to right. */
@media (max-height: 480px) and (max-width: 899px) {
  .ff { grid-template: minmax(0, 1fr) / 116px minmax(0, 1fr); }
  .ff-crowd { display: none; }
  .ff-top { flex-direction: column; align-items: flex-start; }
  .ff-top button { padding: 0 10px; }
}
@container (max-height: 330px) and (min-width: 480px) {
  .ff-time { padding-top: 8px; }
  .ff-say { padding-top: 2px; font-size: 22px; }
  .ff-box { flex-direction: row; gap: 18px; padding: 6px 14px 12px; }
  .ff-picture, .ff-picture:not(:only-child) { flex: 0 0 auto; width: min(56%, calc((100cqh - 70px) * 1.42)); }
  .ff-picture:only-child { width: min(100%, calc((100cqh - 70px) * 1.42)); }
  .ff-tiles, .ff-pad { height: 100%; flex: 0 1 560px; }
  .ff-tiles.ff-over { flex: none; }
  .ff-tiles.ff-low, .ff-sides { flex: 1 1 0; height: auto; }
  .ff-sign { flex: 0 0 auto; height: 88%; }
  .ff-sum { font-size: 60px; flex: 1 1 0; text-align: center; }
  .ff-ask { flex: 0 0 24%; }
  .ff-text .ff-tile { font-size: 34px; }
  .ff-tile { padding: 4px; }
  .ff-arrows { flex-wrap: wrap; flex: 0 0 216px; justify-content: center; }
  .ff-arrows span { width: 62px; }
  .ff-card { gap: 6px; padding: 10px; }
  .ff-card h2 { font-size: 46px; }
  .ff-verdict { padding: 6px 18px; }
}
/* A small phone held upright. */
@container (max-height: 400px) and (max-width: 479px) {
  .ff-time { padding-top: 10px; }
  .ff-say { padding-top: 4px; font-size: 22px; }
  .ff-box { gap: 9px; padding: 6px 12px 12px; }
  .ff-picture:not(:only-child) { width: min(100%, calc((100cqh - 134px) * 1.42)); }
  .ff-tiles.ff-low { grid-auto-rows: 52px; gap: 10px; }
  .ff-sides .ff-tile { height: 56px; }
  .ff-tile { padding: 5px; }
  .ff-sum { font-size: 48px; }
  .ff-card { gap: 8px; padding: 14px; }
}
@media (max-height: 480px) { .ff { gap: 6px 14px; padding-bottom: 10px; } }
@media (prefers-reduced-motion: reduce) { .ff *, .ff-stage { animation: none !important; } }
`;
