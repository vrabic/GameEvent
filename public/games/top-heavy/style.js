export const HTML = `
<style>
.th { position: absolute; inset: 0; overflow: hidden; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: none; font: 600 16px/1.3 'Albert Sans', Arial, sans-serif; font-variant-numeric: tabular-nums; }
.th .scene { position: absolute; inset: 0; width: 100%; height: 100%; }
.th .glass { background: linear-gradient(135deg, rgb(51 57 66 / .93), rgb(21 26 30 / .88)); border: var(--glass-line); border-radius: 12px; box-shadow: inset 0 1px 0 rgb(255 255 255 / .2), 0 4px 0 var(--edge); }
.th .top { position: absolute; top: 4px; left: max(10px, env(safe-area-inset-left)); right: max(10px, env(safe-area-inset-right)); display: flex; align-items: center; gap: 16px; height: 44px; pointer-events: none; white-space: nowrap; }
.th .top .left-count { color: var(--orange-light); }
.th .top .mute { margin-left: auto; min-height: 40px; padding: 0 14px; font: inherit; pointer-events: auto; }
.th .note { position: absolute; pointer-events: none; font-size: 15px; line-height: 1.25; }
.th .note b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.th .note .soft { color: #c5cacb; font-weight: 400; }
.th .note .hot { color: #ff9a80; }
.th .next { text-align: left; }
.th .incoming { text-align: right; }
.th .feed { position: absolute; left: 14px; bottom: 12px; display: grid; gap: 2px; pointer-events: none; font-size: 15px; text-shadow: 0 0 4px #0f1317, 0 1px 3px #0f1317; }
.th .big { position: absolute; padding: 0 8px; text-align: center; font-size: var(--size, 84px); line-height: 1; pointer-events: none; transform: translate(-50%, -50%);
  text-shadow: 0 1px 0 #f8d2b0, 0 2px 0 #f18243, 0 3px 0 #d9753c, 0 4px 0 #a9552a, 0 10px 30px rgb(0 0 0 / .7), 0 0 40px rgb(241 130 67 / .6); }
.th .big small { display: block; width: fit-content; margin: 16px auto 0; font-size: clamp(14px, 1.4vw, 19px); line-height: 1.35; text-shadow: none; white-space: pre-line; }
.th .big.brief { font-size: calc(var(--size, 84px) * .55); }
.th .big.brief small { margin-top: 8px; }
.th .big small:empty { display: none; }
.th .big small:not(:empty) { padding: 8px 14px; border-radius: 12px; background: rgb(15 19 23 / .86); }
.th .result { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(540px, calc(100% - 24px)); max-height: calc(100% - 20px); overflow: auto; padding: 18px 22px; border-radius: 22px; touch-action: pan-y; }
.th .result h2 { width: fit-content; margin: 0 0 12px; padding: 0 14px 8px 0; border-bottom: 2px solid var(--orange); font-size: 26px; line-height: 1.15; }
.th table { width: 100%; border-collapse: collapse; }
.th th, .th td { padding: 3px 6px; text-align: right; font-weight: 600; }
.th th { color: #c5cacb; font-weight: 400; white-space: nowrap; }
.th th:nth-child(2), .th td:nth-child(2) { width: 48%; text-align: left; overflow-wrap: anywhere; }
.th tr.me td { background: rgb(241 130 67 / .28); }
.th .touch { position: absolute; display: none; }
.th.touching .touch { display: contents; }
.th .touch button { position: absolute; min-height: 0; padding: 0; display: grid; place-items: center; touch-action: none; }
.th .touch svg { width: 30px; height: 30px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
.th .touch .drop { border: 1px solid var(--orange-light); background: linear-gradient(135deg, #f49b67, #f18243 50%, #d9753c); box-shadow: 0 4px 0 var(--orange-edge); color: var(--dark); }
.th .touch button:active { translate: 0 3px; }
.th .haunt { position: absolute; min-height: 0; padding: 0 6px; line-height: 1.2; border: 1px solid var(--orange-light); background: linear-gradient(135deg, #f49b67, #f18243 50%, #d9753c); box-shadow: 0 4px 0 var(--orange-edge); color: var(--dark); }
.th .haunt:disabled { opacity: 1; background: #3a424b; border-color: #6a747e; box-shadow: 0 4px 0 var(--edge); color: #fff; }
@media (max-width: 600px) { .th { font-size: 15px; } .th .note { font-size: 13px; } .th .feed { display: none; } .th .top { gap: 12px; } .th .result { padding: 14px; } .th th:nth-child(4), .th td:nth-child(4) { display: none; } }
</style>
<canvas class="scene"></canvas>
<div class="top"><span class="round"></span><span class="left-count"></span><span class="kos"></span><button class="glass mute" type="button"></button></div>
<div class="note incoming"><b class="label">Incoming</b><div class="target"><span class="soft">Aim</span><b class="aim"></b><span class="hot danger"></span></div></div>
<div class="note next"><b class="label">Next</b></div>
<div class="feed"></div>
<div class="big" role="status"></div>
<div class="touch">
  <button class="glass go-left" type="button" aria-label="Left"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
  <button class="glass go-right" type="button" aria-label="Right"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
  <button class="glass turn" type="button" aria-label="Turn"><svg viewBox="0 0 24 24"><path d="M19 12a7 7 0 1 1-2.5-5.4M17 2.5v4.6h-4.6"/></svg></button>
  <button class="drop" type="button" aria-label="Drop"><svg viewBox="0 0 24 24"><path d="M12 3v12M6 10l6 6 6-6M5 21h14"/></svg></button>
</div>
<button class="haunt" type="button" hidden></button>
<div class="result glass" hidden><h2></h2><table><thead><tr><th>#</th><th>Player</th><th>KOs</th><th>Sent</th><th>Points</th><th>Total</th></tr></thead><tbody></tbody></table></div>`;
