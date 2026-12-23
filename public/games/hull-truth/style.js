// Every class starts with ht-, so that the portal's own styles never match.
export const style = `
.hull-truth { position: absolute; inset: 0; overflow: hidden; font-size: 16px; line-height: 1.4; user-select: none; -webkit-user-select: none; }
.hull-truth canvas.ht-sea { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; }
.hull-truth .ht-glass { border: var(--glass-line); border-radius: 18px; box-shadow: var(--glass-depth);
  background: linear-gradient(135deg, rgba(255,255,255,.15), rgba(255,255,255,.04)), rgba(15,25,32,.8); }

.hull-truth .ht-hud { position: absolute; inset: 10px 12px auto; display: flex; align-items: flex-start; gap: 10px; pointer-events: none; }
.hull-truth .ht-gauges { padding: 9px 14px 11px; width: 270px; }
.hull-truth .ht-gauges p { display: flex; justify-content: space-between; gap: 8px; font-weight: 600; font-variant-numeric: tabular-nums; }
.hull-truth .ht-blocks { display: flex; gap: 2px; margin-top: 5px; }
.hull-truth .ht-blocks i { flex: 1; height: 13px; border-radius: 2px; background: rgba(255,255,255,.13); }
.hull-truth .ht-blocks i.ht-on { background: linear-gradient(var(--holo-light), var(--blue)); box-shadow: 0 0 6px rgba(90,190,225,.6); }
.hull-truth .ht-low .ht-blocks i.ht-on { background: linear-gradient(#ff9a85, var(--alarm)); box-shadow: 0 0 6px rgba(255,106,77,.7); }
.hull-truth .ht-role { pointer-events: auto; min-height: 44px; padding: 0 14px; font-size: 15px; touch-action: none; background: rgba(15,25,32,.8); }
.hull-truth .ht-plan { margin-left: auto; padding: 8px; }
.hull-truth .ht-plan canvas { display: block; width: 147px; height: 96px; }
.hull-truth .ht-ticker { position: absolute; top: 134px; left: 50%; transform: translateX(-50%); display: grid; gap: 6px; justify-items: center; width: max-content; max-width: calc(100% - 24px); pointer-events: none; }
.hull-truth .ht-ticker p { padding: 6px 14px; border-radius: 10px; background: rgba(15,19,23,.88); font-weight: 600; animation: ht-in .25s; }
.hull-truth .ht-ticker p.ht-bad { background: var(--alarm); color: var(--dark); }
@keyframes ht-in { from { opacity: 0; transform: translateY(-8px); } }

.hull-truth .ht-actions { position: absolute; right: 16px; bottom: max(22px, env(safe-area-inset-bottom)); display: flex; flex-direction: column; align-items: stretch; gap: 14px; width: 190px; }
.hull-truth .ht-actions button { display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 60px; font-size: 18px; touch-action: none; }
.hull-truth .ht-actions button:not(.primary) { background: linear-gradient(135deg, rgba(255,255,255,.18), rgba(255,255,255,.06)), rgba(15,25,32,.85); box-shadow: 0 5px 0 -1px var(--edge); }
.hull-truth .ht-actions button:disabled { opacity: .55; }
.hull-truth kbd { font: 600 14px/1 'Albert Sans', Arial, sans-serif; padding: 4px 7px; border: 1px solid currentColor; border-radius: 6px; }
@media (pointer: coarse) { .hull-truth kbd { display: none; } }
.hull-truth .ht-cover { padding: 8px 12px; border-radius: 12px; font-size: 14px; }
.hull-truth .ht-hint { position: absolute; left: 50%; bottom: 22px; transform: translateX(-50%); padding: 7px 14px; border-radius: 10px; background: rgba(15,19,23,.8); max-width: calc(100% - 440px); font-weight: 600; text-align: center; pointer-events: none; }
.hull-truth .ht-stick { position: absolute; width: 110px; height: 110px; margin: -55px 0 0 -55px; border: 2px solid rgba(255,255,255,.4); border-radius: 50%; background: rgba(255,255,255,.07); pointer-events: none; }
.hull-truth .ht-stick i { position: absolute; left: 50%; top: 50%; width: 46px; height: 46px; margin: -23px; border-radius: 50%; background: var(--lit); }

.hull-truth .ht-job { position: absolute; left: 50%; top: 52%; transform: translate(-50%, -50%); width: min(400px, calc(100% - 24px)); padding: 18px 20px 20px; display: grid; gap: 14px; justify-items: center; text-align: center; background: linear-gradient(135deg, #38434d, #1b242b); }
.hull-truth .ht-job > button { min-height: 44px; font-size: 15px; }
.hull-truth .ht-task { display: grid; gap: 16px; justify-items: center; width: 100%; }
.hull-truth .ht-code { display: flex; gap: 8px; }
.hull-truth .ht-code i { display: grid; place-items: center; width: 48px; height: 48px; border: var(--glass-line); border-radius: 10px; background: var(--glass); }
.hull-truth .ht-code .ht-next { outline: 3px solid var(--holo); }
.hull-truth .ht-code .ht-set { background: var(--lit); color: var(--dark); }
.hull-truth .ht-arrow { width: 22px; height: 22px; background: currentColor; transform: rotate(var(--turn)); clip-path: polygon(50% 0, 100% 52%, 66% 52%, 66% 100%, 34% 100%, 34% 52%, 0 52%); }
.hull-truth .ht-pad { display: grid; gap: 8px; grid-template: '. up .' 58px 'left down right' 58px / 74px 74px 74px; }
.hull-truth .ht-key { display: grid; place-items: center; min-height: 0; padding: 0; font-size: 19px; touch-action: none; }
.hull-truth .ht-up { grid-area: up; } .hull-truth .ht-right { grid-area: right; } .hull-truth .ht-down { grid-area: down; } .hull-truth .ht-left { grid-area: left; }
.hull-truth .ht-gauge { position: relative; width: 100%; height: 46px; border: var(--glass-line); border-radius: 10px; overflow: hidden; background: repeating-linear-gradient(90deg, rgba(255,255,255,.16) 0 2px, transparent 2px 10%), rgba(0,0,0,.3); }
.hull-truth .ht-zone { position: absolute; inset: 0 auto; background: var(--lit); }
.hull-truth .ht-needle { position: absolute; inset: 0 auto; width: 6px; margin-left: -3px; background: #fff; box-shadow: 0 0 0 2px var(--dark); }
.hull-truth .ht-lamps { display: flex; gap: 10px; }
.hull-truth .ht-lamps i { width: 18px; height: 18px; border-radius: 4px; background: rgba(255,255,255,.18); }
.hull-truth .ht-lamps .ht-set { background: var(--holo-light); box-shadow: 0 0 10px var(--holo); }
.hull-truth .ht-vent { width: 100%; touch-action: none; }
.hull-truth .ht-fuses { display: grid; grid-template-columns: repeat(3, 78px); grid-auto-rows: 62px; gap: 8px; }
.hull-truth .ht-hot { background: var(--lit); color: var(--dark); box-shadow: 0 0 18px rgba(241,130,67,.6); }

/* role, meeting, verdict and end */
.hull-truth .ht-page { position: absolute; inset: 0; overflow: auto; padding: clamp(14px, 2.4vw, 32px); background:
  radial-gradient(60% 70% at 84% 34%, rgba(241,130,67,.24), transparent), radial-gradient(70% 80% at 8% 96%, rgba(0,122,165,.42), transparent), #0f1317; }
.hull-truth h1 { font-size: clamp(30px, 4.4vw, 58px); width: fit-content; }
.hull-truth h2 { font-size: 19px; margin-bottom: 8px; }
.hull-truth .ht-card { margin: auto; max-width: 720px; min-height: 100%; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; gap: 18px; font-size: 19px; }
.hull-truth .ht-card h1 { max-width: 100%; }
.hull-truth .ht-steps { margin: 0; padding: 18px 22px; list-style: none; display: grid; gap: 9px; text-align: left; font-size: 17px; }
.hull-truth .ht-faces { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px 22px; }
.hull-truth .ht-faces figure { margin: 0; font-weight: 600; }
.hull-truth .ht-faces .pt-avatar { width: 84px; height: 84px; filter: drop-shadow(0 0 16px rgba(143,220,245,.55)); }
.hull-truth .ht-faces figcaption { margin-top: 4px; }
.hull-truth .ht-count { font-variant-numeric: tabular-nums; font-weight: 600; }

.hull-truth .ht-meeting { max-width: 1320px; margin: auto; display: grid; gap: 16px 22px; grid-template: 'top top' auto 'crew side' 1fr / minmax(0, 1fr) 360px; }
.hull-truth .ht-top { grid-area: top; display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; }
.hull-truth .ht-clock { font-size: clamp(44px, 6vw, 76px); line-height: 1; font-weight: 600; font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 0 #f8d2b0, 0 2px 0 #f18243, 0 3px 0 #a9552a, -4px 0 12px rgba(0,160,215,.75), 4px 0 20px rgba(241,130,67,.8); }
.hull-truth .ht-crew { grid-area: crew; }
.hull-truth .ht-people { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 14px 12px; }
.hull-truth .ht-person { position: relative; min-height: 118px; padding: 10px 8px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; border-radius: 16px; font-size: 16px; line-height: 1.25; box-shadow: 0 5px 0 -1px var(--edge); }
.hull-truth .ht-person:disabled { opacity: 1; }
.hull-truth .ht-person > * { pointer-events: none; }
.hull-truth .ht-person .pt-avatar { width: 46px; height: 46px; }
.hull-truth .ht-person small { font-size: 13px; font-weight: 400; }
.hull-truth .ht-person small b { color: var(--orange-light); }
.hull-truth .ht-person.ht-out { background: none; box-shadow: none; border-style: dashed; }
.hull-truth .ht-person.ht-out .pt-avatar { opacity: .45; }
.hull-truth .ht-person[aria-pressed=true] { background: var(--lit); color: var(--dark); box-shadow: var(--lit-depth); }
.hull-truth .ht-person[aria-pressed=true] small b { color: inherit; }
.hull-truth .ht-person .ht-ready { position: absolute; right: 8px; top: 8px; padding: 1px 7px; border-radius: 6px; background: var(--holo-light); color: var(--dark); font-size: 12px; font-weight: 600; }
.hull-truth .ht-nobody { width: 100%; margin-top: 18px; }
.hull-truth .ht-nobody[aria-pressed=true] { background: var(--lit); color: var(--dark); box-shadow: var(--lit-depth); }
.hull-truth .ht-side { grid-area: side; display: grid; gap: 18px; align-content: start; }
.hull-truth .ht-side section { padding: 14px 16px; }
.hull-truth .ht-side ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 9px; font-size: 15px; }
.hull-truth .ht-report { padding-left: 11px; border-left: 4px solid var(--alarm); }
.hull-truth .ht-report.ht-found { border-color: var(--holo-light); }
.hull-truth .ht-report p { margin: 0; }
.hull-truth .ht-says { max-height: 220px; overflow: auto; }
.hull-truth .ht-tally { width: 100%; padding: 14px 18px; display: grid; gap: 7px; text-align: left; font-size: 16px; }
.hull-truth .ht-tally p { display: grid; grid-template-columns: minmax(90px, 170px) 30px 1fr; gap: 10px; }
.hull-truth .ht-tally b { font-variant-numeric: tabular-nums; }

@media (max-width: 760px) {
  .hull-truth .ht-meeting { grid-template: 'top' auto 'crew' auto 'side' auto / minmax(0, 1fr); }
  .hull-truth .ht-people { grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 10px 8px; }
  .hull-truth .ht-person { min-height: 104px; font-size: 14px; padding: 8px 4px; }
  .hull-truth .ht-person .pt-avatar { width: 38px; height: 38px; }
  .hull-truth .ht-hud { inset: 6px 8px auto; gap: 6px; flex-wrap: wrap; }
  .hull-truth .ht-gauges { width: 196px; padding: 7px 10px 9px; font-size: 14px; }
  .hull-truth .ht-plan { padding: 6px; }
  .hull-truth .ht-plan canvas { width: 104px; height: 68px; }
  .hull-truth .ht-role { order: 3; }
  .hull-truth .ht-actions { width: 146px; right: 12px; gap: 11px; }
  .hull-truth .ht-actions button { font-size: 16px; padding: 0 8px; }
  .hull-truth .ht-hint { bottom: auto; top: 146px; max-width: calc(100% - 24px); width: max-content; font-size: 14px; }
  .hull-truth .ht-ticker { top: 190px; }
  .hull-truth .ht-card { font-size: 17px; gap: 14px; }
  .hull-truth .ht-steps { font-size: 15px; padding: 14px 16px; }
  .hull-truth .ht-tally p { grid-template-columns: 84px 22px 1fr; }
}
@media (max-height: 460px) {
  .hull-truth .ht-job { top: 50%; padding: 10px 16px; gap: 8px; width: min(560px, calc(100% - 24px)); max-height: 100%; overflow: auto; }
  .hull-truth .ht-pad { grid-template: '. up .' 46px 'left down right' 46px / 74px 74px 74px; }
  .hull-truth .ht-task { gap: 8px; }
  .hull-truth .ht-fuses { grid-auto-rows: 46px; }
  .hull-truth .ht-hint { display: none; }
  .hull-truth .ht-card { font-size: 16px; gap: 7px; }
  .hull-truth .ht-card h1 { font-size: 28px; }
  .hull-truth .ht-card h1::after { margin-top: 6px; }
  .hull-truth .ht-faces .pt-avatar { width: 46px; height: 46px; }
  .hull-truth .ht-steps { font-size: 15px; padding: 9px 16px; gap: 5px; }
  .hull-truth .ht-ticker { top: 90px; }
  .hull-truth .ht-actions button { min-height: 48px; }
}
@media (prefers-reduced-motion: reduce) { .hull-truth .ht-ticker p { animation: none; } }
`;
