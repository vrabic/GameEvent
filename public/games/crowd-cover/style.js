export const CSS = `
.crowd { position: absolute; inset: 0; overflow: hidden; font-size: 16px; line-height: 1.35; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.crowd canvas.field { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: pointer; }
.crowd .panel { border: var(--glass-line); border-radius: 18px; background: linear-gradient(135deg, rgba(52,68,80,.94), rgba(22,30,37,.92)); box-shadow: inset 0 1px 0 rgba(255,255,255,.35), 0 5px 0 -1px var(--edge), 0 14px 26px rgba(0,0,0,.4); }
.crowd .top { position: absolute; top: 8px; left: 12px; display: flex; gap: 8px; align-items: center; }
.crowd .pill { min-height: 44px; padding: 4px 16px; display: flex; align-items: center; gap: 8px; border-radius: 14px; font-variant-numeric: tabular-nums; }
.crowd .pill b { font-size: 24px; line-height: 1.2; }
.crowd .time.last { background: #a8341f; }
.crowd .sound { min-height: 44px; padding: 0 14px; background: rgba(24,32,39,.84); font-size: 15px; }
.crowd .feed { position: absolute; top: 8px; right: 12px; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; pointer-events: none; }
.crowd .feed div { padding: 6px 14px; border-radius: 12px; background: rgba(15,19,23,.88); border: 1px solid rgba(255,255,255,.2); font-weight: 600; animation: crowd-in .25s ease-out; }
.crowd .feed .mine { background: var(--lit); color: var(--dark); border-color: transparent; }
.crowd .call { position: absolute; top: 8px; left: 50%; transform: translateX(-50%); width: max-content; max-width: min(560px, calc(100% - 24px)); padding: 8px 26px 12px; text-align: center; pointer-events: none; }
.crowd .call b { display: block; font-size: 28px; line-height: 1.2; }
.crowd .call.now { background: linear-gradient(135deg, #c9f1ff, #5abee1); color: var(--dark); }
.crowd .dock { position: absolute; left: 50%; bottom: 12px; transform: translateX(-50%); width: max-content; max-width: calc(100% - 20px); display: flex; gap: 12px; align-items: stretch; }
.crowd .errand { display: flex; align-items: center; gap: 12px; padding: 6px 20px 8px 10px; pointer-events: none; }
.crowd .errand canvas { flex: none; width: 58px; height: 58px; }
.crowd .errand b { display: block; font-size: 20px; line-height: 1.2; }
.crowd .unmask { min-width: 190px; min-height: 64px; font-size: 20px; line-height: 1.15; touch-action: none; }
.crowd .unmask:not(.lit) { background: rgba(38,50,59,.94); font-size: 16px; opacity: 1; cursor: default; }
.crowd .unmask.lit { border: 0; background: var(--lit); box-shadow: var(--lit-depth); color: var(--dark); }
.crowd .rules { position: absolute; right: 20px; top: 50%; transform: translateY(-50%); width: min(400px, calc(100% - 24px)); padding: 20px 24px 24px; pointer-events: none; }
.crowd .rules h2 { font-size: 26px; line-height: 1.15; display: flex; justify-content: space-between; gap: 12px; }
.crowd .rules h2 output { color: var(--orange); font-size: 40px; line-height: .8; font-variant-numeric: tabular-nums; }
.crowd .rules ol { margin: 14px 0 0; padding: 0; list-style: none; display: grid; gap: 12px; }
.crowd .rules li b { display: block; color: var(--orange-light); }
.crowd .out, .crowd .final { position: absolute; left: 50%; top: 34%; transform: translate(-50%, -50%); width: max-content; max-width: calc(100% - 32px); padding: 14px 28px 18px; text-align: center; pointer-events: none; }
.crowd .out b, .crowd .final b { display: block; font-size: 28px; line-height: 1.2; }
.crowd .final { top: 8px; transform: translateX(-50%); }
.crowd .board { position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); display: flex; gap: 22px; padding: 10px 26px 14px; font-size: 22px; white-space: nowrap; }
.crowd .board span::before { content: ''; display: inline-block; width: 13px; height: 13px; margin-right: 8px; border-radius: 50%; background: var(--seat); }
.crowd .board b { margin-left: 8px; }
.crowd.watching canvas.field { cursor: default; }
.crowd.watching .rules { width: min(600px, 42%); font-size: 22px; }
.crowd.watching .rules h2 { font-size: 38px; }
.crowd.watching .feed { font-size: 22px; }
.crowd.watching .pill b { font-size: 34px; }
@keyframes crowd-in { from { opacity: 0; transform: translateY(-8px); } }
@media (max-width: 760px) {
  .crowd .top { left: 8px; gap: 6px; }
  .crowd .pill { min-height: 40px; padding: 2px 12px; font-size: 14px; }
  .crowd .pill b { font-size: 19px; }
  .crowd .feed { top: 56px; right: 8px; font-size: 14px; }
  .crowd .call { top: 56px; padding: 6px 18px 10px; font-size: 14px; }
  .crowd .call b { font-size: 22px; }
  .crowd .call:not([hidden]) ~ .feed { top: 142px; }
  .crowd .final { top: 56px; }
}
@media (max-width: 560px) {
  .crowd .dock { width: calc(100% - 16px); flex-direction: column; gap: 9px; bottom: 10px; }
  .crowd .errand { padding: 4px 14px 7px 8px; }
  .crowd .errand canvas { width: 46px; height: 46px; }
  .crowd .errand b { font-size: 18px; }
  .crowd .unmask { min-height: 56px; }
  .crowd .rules { right: 12px; top: auto; bottom: 14px; transform: none; padding: 14px 18px 18px; font-size: 15px; }
  .crowd .rules h2 { font-size: 21px; }
  .crowd .rules ol { gap: 8px; margin-top: 10px; }
}
@media (max-height: 480px) {
  .crowd .dock { bottom: 8px; }
  .crowd .errand { padding: 2px 14px 4px 6px; font-size: 14px; }
  .crowd .errand canvas { width: 40px; height: 40px; }
  .crowd .errand b { font-size: 16px; }
  .crowd .unmask { min-height: 48px; min-width: 160px; font-size: 17px; }
  .crowd .rules { top: 8px; right: 8px; transform: none; padding: 10px 16px 12px; font-size: 14px; line-height: 1.25; width: 340px; }
  .crowd .rules h2 { font-size: 19px; }
  .crowd .rules ol { gap: 5px; margin-top: 6px; }
}
@media (prefers-reduced-motion: reduce) { .crowd .feed div { animation: none; } }
`;
