export const styles = `
.golf {
  --panel: linear-gradient(135deg, rgb(255 255 255 / .16), rgb(255 255 255 / .05)), rgb(15 19 23 / .82);
  position: absolute; inset: 0; overflow: hidden; color: #fff; font-size: 16px; line-height: 1.3;
  font-variant-numeric: tabular-nums; user-select: none; -webkit-user-select: none; touch-action: none;
}
.golf canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.golf[data-play] canvas { cursor: crosshair; }
.golf-panel {
  position: absolute; background: var(--panel); border: 1px solid rgb(255 255 255 / .24); border-bottom: 6px solid var(--edge);
  border-radius: 18px; box-shadow: inset 0 1px 0 rgb(255 255 255 / .25), 0 14px 30px rgb(0 0 0 / .4);
}
.golf-hole, .golf-clock, .golf-board, .golf-tip { pointer-events: none; }
.golf-hole { top: 10px; left: 14px; display: flex; align-items: center; gap: 20px; padding: 8px 18px 7px; }
.golf-hole small { display: block; font-size: 14px; color: var(--grey, #c5cacb); }
.golf-hole b { display: block; font-size: 21px; line-height: 1.15; }
.golf-strokes { text-align: center; }
.golf-strokes b { color: var(--orange); font-size: 30px; line-height: 1; }
.golf-clock { top: 10px; left: 50%; min-width: 96px; padding: 6px 18px; transform: translateX(-50%); text-align: center; font-size: 34px; font-weight: 600; line-height: 1.1; }
.golf-clock[data-late] { background: var(--alarm); border-bottom-color: #a13622; color: var(--dark); }
.golf-board { top: 10px; right: 14px; width: 216px; margin: 0; padding: 10px 14px; list-style: none; }
.golf-board li { display: grid; grid-template-columns: 12px minmax(0, 1fr) auto 30px; align-items: center; gap: 8px; padding: 2px 0; }
.golf-board li > :last-child { text-align: right; font-weight: 600; }
.golf-board .state { font-size: 14px; color: #c5cacb; }
.golf [data-me] { color: var(--orange-light); font-weight: 600; }
.golf .dot { width: 12px; height: 12px; border-radius: 50%; }
.golf .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.golf-tip { left: 14px; bottom: 14px; max-width: calc(100% - 230px); padding: 9px 16px; }
.golf-tip:empty { display: none; }
/* The bottom right corner belongs to the platform's reactions button. */
.golf-sound { right: 70px; bottom: 14px; min-height: 44px; padding: 0 16px; color: #fff; }

.golf-banner { position: absolute; inset: 24% 16px auto; text-align: center; pointer-events: none; }
.golf-banner strong {
  display: block; font-weight: 600; font-size: clamp(40px, 8vw, 104px); line-height: 1; letter-spacing: -.015em;
  text-shadow: -3px 0 rgb(90 190 225 / .7), 3px 0 rgb(241 130 67 / .7), 0 2px #f49b67, 0 4px #d9753c, 0 6px #d9753c, 0 8px #a9552a, 0 10px #a9552a, 0 22px 34px rgb(0 0 0 / .6);
}
.golf-banner span { display: inline-block; margin-top: 24px; padding: 8px 18px; border-radius: 12px; background: rgb(15 19 23 / .84); font-size: 18px; }
.golf-banner :empty { display: none; }

.golf-results { position: absolute; inset: 0; display: grid; place-content: center; padding: 16px; background: rgb(15 19 23 / .6); overflow: auto; touch-action: pan-y; }
.golf-card { position: static; padding: 20px 28px; }
.golf-card h2 { width: max-content; max-width: 100%; padding-bottom: 6px; border-bottom: 2px solid var(--orange); font-size: 32px; line-height: 1.1; }
.golf-card p { margin: 10px 0; }
.golf-table { margin: 0; padding: 0; list-style: none; column-gap: 44px; }
.golf-table[data-wide] { columns: 2; }
.golf-table li { display: grid; grid-template-columns: 24px 12px minmax(0, 1fr) 104px 48px 44px; align-items: center; gap: 8px; width: 420px; max-width: 100%; padding: 4px 0; break-inside: avoid; }
.golf-table li > :nth-child(n+4) { text-align: right; }
.golf-table .head { font-size: 14px; color: #c5cacb; }

.golf[data-big] .golf-board { width: 270px; font-size: 20px; }
.golf[data-big] .golf-sound { display: none; }

.golf[data-tall] .golf-board { display: none; }
.golf[data-tall] .golf-hole { left: 8px; top: 6px; gap: 14px; padding: 6px 12px 5px; border-radius: 14px; }
.golf[data-tall] .golf-hole b { font-size: 17px; }
.golf[data-tall] .golf-strokes b { font-size: 24px; }
.golf[data-tall] .golf-clock { left: auto; right: 8px; top: 6px; min-width: 76px; padding: 8px 12px; transform: none; border-radius: 14px; font-size: 28px; }
.golf[data-tall] .golf-tip { left: 8px; bottom: 10px; max-width: calc(100% - 190px); padding: 6px 12px; border-radius: 14px; font-size: 14px; line-height: 1.25; }
.golf[data-tall] .golf-sound { padding: 0 12px; font-size: 14px; border-radius: 14px; bottom: 10px; }

.golf[data-low] .golf-board { display: none; }
.golf[data-low] .golf-hole { left: 8px; top: 6px; width: 138px; display: block; padding: 6px 12px; border-radius: 14px; }
.golf[data-low] .golf-hole b { font-size: 16px; }
.golf[data-low] .golf-strokes { margin-top: 6px; text-align: left; }
.golf[data-low] .golf-strokes b { font-size: 24px; }
.golf[data-low] .golf-clock { left: 8px; top: 136px; width: 138px; transform: none; border-radius: 14px; font-size: 24px; }
.golf[data-low] .golf-tip { display: none; }
.golf[data-low] .golf-sound { right: auto; left: 8px; bottom: 8px; width: 138px; padding: 0; border-radius: 14px; }
.golf[data-tall] .golf-results, .golf[data-low] .golf-results { place-content: start stretch; }
.golf[data-tall] .golf-card, .golf[data-low] .golf-card { padding: 14px 16px; }
.golf[data-tall] .golf-table[data-wide] { columns: 1; }
.golf[data-tall] .golf-table li, .golf[data-low] .golf-table li { width: auto; grid-template-columns: 20px 12px minmax(0, 1fr) 84px 46px 36px; font-size: 15px; }
`;
