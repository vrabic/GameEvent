export const styles = `
.derby {
  --panel: linear-gradient(135deg, rgb(255 255 255 / .16), rgb(255 255 255 / .05)), rgb(15 19 23 / .82);
  --orange: #f18243;
  --pale: #f8d2b0;
  --holo: #8fdcf5;
  position: absolute;
  inset: 0;
  overflow: hidden;
  color: #fff;
  background:
    radial-gradient(circle at 100% 0, rgb(241 130 67 / .3), transparent 55%),
    radial-gradient(circle at 0 100%, rgb(0 122 165 / .5), transparent 60%),
    #0f1317;
  font: 400 16px/1.3 'Albert Sans', Archivo, Arial, sans-serif;
  font-variant-numeric: tabular-nums;
  user-select: none;
  -webkit-user-select: none;
  touch-action: none;
}
.derby * { box-sizing: border-box; margin: 0; min-width: 0; }
.derby [hidden] { display: none !important; }
.derby-view { display: block; position: absolute; inset: 0; width: 100%; height: 100%; }

.derby-panel {
  position: absolute;
  background: var(--panel);
  border: 1px solid rgb(255 255 255 / .24);
  border-bottom: 6px solid #0b3a4b;
  border-radius: 18px;
  box-shadow: inset 0 1px 0 rgb(255 255 255 / .25), 0 14px 30px rgb(0 0 0 / .4);
}
.derby-place { top: 14px; left: 14px; padding: 10px 18px 12px; }
.derby-rank { display: flex; align-items: baseline; gap: 2px; font-size: 54px; font-weight: 600; line-height: 1; color: var(--orange); }
.derby-rank small { font-size: 17px; font-weight: 400; color: #fff; }
.derby-lap { margin-top: 4px; font-size: 18px; font-weight: 600; }
.derby-nitros { display: flex; gap: 6px; margin-top: 10px; }
.derby-nitros i { width: 32px; height: 10px; border-radius: 5px; background: rgb(255 255 255 / .18); }
.derby-nitros i[data-full] { background: linear-gradient(90deg, var(--holo), #007aa5); box-shadow: 0 0 10px #5abee1; }

.derby-order { top: 14px; right: 14px; width: 210px; padding: 10px 14px; list-style: none; }
.derby-order li { display: grid; grid-template-columns: 22px 12px minmax(0, 1fr); align-items: center; gap: 8px; padding: 2px 0; }
.derby-order [data-me], .derby-table [data-me] { color: var(--pale); font-weight: 600; }
.derby .dot { width: 12px; height: 12px; border-radius: 50%; }
.derby .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.derby-map { left: 14px; bottom: 14px; padding: 8px; }
.derby-map canvas { display: block; }
[data-big] .derby-map, [data-big] .derby-sound { display: none; }
[data-big] .derby-order { font-size: 20px; width: 260px; }
/* The bottom right corner belongs to the platform's reactions button. */
.derby-sound { right: 70px; bottom: 14px; min-height: 44px; padding: 0 16px; color: #fff; font: inherit; cursor: pointer; }

.derby-banner { position: absolute; inset: 16% 16px auto; text-align: center; pointer-events: none; }
.derby-banner strong {
  display: block;
  font-weight: 600;
  font-size: clamp(44px, 10vw, 128px);
  line-height: 1;
  text-shadow: -3px 0 rgb(90 190 225 / .7), 3px 0 rgb(241 130 67 / .7), 0 2px #f49b67, 0 4px #d9753c, 0 6px #d9753c, 0 8px #a9552a, 0 10px #a9552a, 0 22px 34px rgb(0 0 0 / .6);
}
.derby-banner span {
  display: inline-block;
  margin-top: 22px;
  padding: 8px 18px;
  border-radius: 12px;
  background: rgb(15 19 23 / .78);
  font-size: 18px;
}
.derby-banner span:empty { display: none; }

.derby-results { position: absolute; inset: 0; display: grid; place-content: center; padding: 16px; background: rgb(15 19 23 / .6); overflow: auto; touch-action: pan-y; }
.derby-card { position: static; padding: 22px 28px; }
.derby-card h2 { width: max-content; max-width: 100%; padding-bottom: 6px; border-bottom: 2px solid var(--orange); font-size: 34px; font-weight: 600; line-height: 1.1; }
.derby-card p { margin: 10px 0 12px; }
.derby-table { list-style: none; padding: 0; column-gap: 44px; }
.derby-table[data-wide] { columns: 2; }
.derby-table li { display: grid; width: 380px; max-width: 100%; break-inside: avoid; align-items: center; gap: 8px; padding: 4px 0; grid-template-columns: 26px 12px minmax(0, 1fr) 72px 42px 44px; }
.derby-table li > :nth-child(n+4) { text-align: right; }
.derby-table .head { font-size: 14px; color: #c5cacb; }

.derby-touch button {
  position: absolute;
  bottom: calc(16px + env(safe-area-inset-bottom));
  width: 82px;
  height: 82px;
  min-height: 0;
  padding: 0;
  border: 1px solid rgb(255 255 255 / .4);
  border-bottom: 6px solid #0b3a4b;
  border-radius: 24px;
  background: var(--panel);
  color: #fff;
  font: 600 16px 'Albert Sans', Archivo, Arial, sans-serif;
  touch-action: none;
}
.derby-touch button[data-down] { background: linear-gradient(#f49b67, #d9753c); border-bottom-color: #a9552a; color: #151a1e; }
.derby-touch svg { width: 34px; height: 34px; display: block; margin: auto; fill: currentColor; }
.derby-touch button:nth-child(1) { left: 14px; }
.derby-touch button:nth-child(2) { left: 104px; }
.derby-touch button:nth-child(3) { right: 104px; bottom: calc(70px + env(safe-area-inset-bottom)); }
.derby-touch button:nth-child(4) { right: 14px; bottom: calc(70px + env(safe-area-inset-bottom)); }
.derby[data-touch] .derby-map { bottom: auto; top: 176px; }
.derby[data-touch] .derby-sound { right: auto; left: 14px; bottom: 112px; }

@media (max-width: 760px), (max-height: 520px) {
  .derby { font-size: 14px; }
  .derby-panel { border-radius: 14px; }
  .derby-place { top: 8px; left: 8px; padding: 6px 12px 8px; }
  .derby-rank { font-size: 34px; }
  .derby-rank small, .derby-lap { font-size: 14px; }
  .derby-nitros { margin-top: 6px; }
  .derby-nitros i { width: 24px; height: 8px; }
  .derby-order { top: 8px; right: 8px; width: 148px; padding: 6px 10px; }
  .derby-order li:nth-child(n+4):not([data-me]) { display: none; }
  .derby-map { display: none; }
  .derby-banner { top: 8px; }
  .derby-banner strong { font-size: 60px; }
  .derby-banner span { margin-top: 16px; font-size: 15px; }
  .derby-results { place-content: start stretch; }
  .derby-card { padding: 14px 16px; }
  .derby-table[data-wide] { columns: 1; }
  .derby-table li { width: auto; grid-template-columns: 22px 12px minmax(0, 1fr) 60px 36px 36px; }
}
`;
