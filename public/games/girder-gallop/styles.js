export const styles = `
.gallop {
  --panel: linear-gradient(135deg, rgb(255 255 255 / .16), rgb(255 255 255 / .05)), rgb(15 19 23 / .82);
  position: absolute;
  inset: 0;
  overflow: hidden;
  color: #fff;
  background:
    radial-gradient(circle at 100% 0, rgb(241 130 67 / .3), transparent 55%),
    radial-gradient(circle at 0 100%, rgb(0 122 165 / .5), transparent 60%),
    #0f1317;
  font: 400 16px/1.3 'Albert Sans', Arial, sans-serif;
  font-variant-numeric: tabular-nums;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  touch-action: none;
}
.gallop * { margin: 0; }
.gallop-view { display: block; position: absolute; inset: 0; width: 100%; height: 100%; }
.gallop-panel {
  position: absolute;
  background: var(--panel);
  border: 1px solid rgb(255 255 255 / .24);
  border-bottom: 6px solid #0b3a4b;
  border-radius: 18px;
  box-shadow: inset 0 1px 0 rgb(255 255 255 / .25), 0 14px 30px rgb(0 0 0 / .4);
}
.gallop-place { top: 14px; left: 14px; padding: 8px 18px 10px; }
.gallop-rank { display: flex; align-items: baseline; gap: 1px; font-size: 50px; font-weight: 600; line-height: 1; color: var(--orange); }
.gallop-rank small { font-size: 17px; font-weight: 400; color: #fff; }
.gallop-clock { margin-top: 4px; font-size: 18px; font-weight: 600; }

.gallop-way { position: absolute; top: 30px; left: 220px; right: 260px; height: 6px; border-radius: 3px; background: rgb(255 255 255 / .22); pointer-events: none; }
.gallop-way i { position: absolute; top: 50%; width: 12px; height: 12px; margin: -6px; border-radius: 50%; }
.gallop-way i.flag { width: 2px; height: 16px; margin: -8px -1px; border-radius: 0; background: rgb(255 255 255 / .5); }
.gallop-way i[data-me] { z-index: 1; width: 20px; height: 20px; margin: -10px; border: 3px solid #fff; background: var(--orange); }

.gallop-order { top: 14px; right: 14px; width: 220px; padding: 10px 14px; list-style: none; }
.gallop-order li { display: grid; grid-template-columns: 24px 12px minmax(0, 1fr); align-items: center; gap: 8px; padding: 2px 0; }
.gallop [data-me] { color: var(--orange-light); font-weight: 600; }
.gallop .dot { width: 12px; height: 12px; border-radius: 50%; }
.gallop .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gallop-sound { right: 14px; bottom: 14px; min-height: 44px; padding: 0 16px; font-weight: 400; }
[data-big] .gallop-place, [data-big] .gallop-way, [data-big] .gallop-sound { display: none; }
[data-big] .gallop-order { width: 270px; font-size: 20px; }

.gallop-banner { position: absolute; inset: 15% 16px auto; text-align: center; pointer-events: none; }
.gallop-banner strong {
  display: block;
  font-size: clamp(44px, 10vw, 120px);
  line-height: 1;
  text-shadow: -3px 0 rgb(90 190 225 / .7), 3px 0 rgb(241 130 67 / .7), 0 2px #f49b67, 0 4px #d9753c, 0 6px #d9753c, 0 8px #a9552a, 0 10px #a9552a, 0 22px 34px rgb(0 0 0 / .6);
}
.gallop-banner span { display: inline-block; margin-top: 22px; padding: 8px 18px; border-radius: 12px; background: rgb(15 19 23 / .82); font-size: 18px; }
.gallop-banner strong:empty, .gallop-banner span:empty { display: none; }

.gallop-results { position: absolute; inset: 0; z-index: 2; display: grid; grid-template-columns: minmax(0, 1fr); padding: 16px; background: rgb(15 19 23 / .6); overflow: auto; touch-action: pan-y; }
.gallop-card { position: static; max-width: 100%; margin: auto; padding: 22px 28px; }
.gallop-card h2 { width: max-content; max-width: 100%; padding-bottom: 6px; border-bottom: 2px solid var(--orange); font-size: 34px; line-height: 1.1; }
.gallop-card p { margin: 10px 0 12px; }
.gallop-table { list-style: none; padding: 0; column-gap: 44px; }
.gallop-table[data-wide] { columns: 2; }
.gallop-table li { display: grid; width: 420px; max-width: 100%; break-inside: avoid; align-items: center; gap: 8px; padding: 4px 0; grid-template-columns: 26px 12px minmax(0, 1fr) 66px 42px 42px 44px; }
.gallop-table li > :nth-child(n+4) { text-align: right; }
.gallop-table .head { font-size: 14px; color: #c5cacb; }

.gallop-pad {
  position: absolute; z-index: 1; bottom: calc(18px + env(safe-area-inset-bottom)); height: 92px; display: flex; overflow: hidden;
  border: 1px solid rgb(255 255 255 / .4); border-bottom: 6px solid #0b3a4b; border-radius: 26px; background: rgb(40 52 62 / .5); touch-action: none;
}
.gallop-pad span { flex: 1; display: grid; place-items: center; font-size: 20px; font-weight: 600; }
.gallop-pad svg { width: 40px; fill: #fff; }
.gallop-pad [data-down] { background: rgb(241 130 67 / .75); }
.gallop-steer { left: 14px; width: min(46%, 210px); }
.gallop-steer span + span { border-left: 1px solid rgb(255 255 255 / .25); }
.gallop-jump { right: 14px; width: min(38%, 170px); }
[data-touch] .gallop-sound { top: 14px; bottom: auto; }

@media (max-width: 1000px) {
  .gallop:not([data-big]) .gallop-order { display: none; }
  .gallop-way { right: 24px; }
  [data-touch] .gallop-way { right: 150px; }
}
@media (max-width: 640px), (max-height: 480px) {
  .gallop-place { top: 8px; left: 8px; padding: 6px 14px 6px; border-radius: 14px; }
  .gallop-rank { font-size: 34px; }
  .gallop-rank small { font-size: 15px; }
  .gallop-clock { margin-top: 2px; font-size: 15px; }
  [data-touch] .gallop-sound { top: 8px; right: 8px; padding: 0 12px; font-size: 15px; }
  .gallop-way { left: 170px; top: 26px; }
  .gallop-card { padding: 16px; }
  .gallop-card h2 { font-size: 26px; }
  .gallop-table { font-size: 15px; }
  .gallop-table li { gap: 6px; grid-template-columns: 22px 12px minmax(60px, 1fr) 56px 36px 36px 36px; }
}
@media (max-width: 640px) {
  .gallop-way, [data-touch] .gallop-way { top: 98px; left: 22px; right: 22px; }
  .gallop-banner { top: 19%; }
  .gallop-table[data-wide] { columns: 1; }
}
`;
