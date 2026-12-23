export const css = `
.tt { position: absolute; inset: 0; overflow: hidden; display: flex; flex-direction: column; gap: 6px; padding: 4px 16px 14px;
  user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: none; }
.tt-top { flex: none; display: flex; align-items: stretch; gap: 10px; }
.tt-crews { flex: 1; display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0 0 6px; list-style: none; }
.tt-crews li { flex: 1 1 0; min-width: 76px; padding: 5px 12px 7px; border: 1px solid rgba(255, 255, 255, .24); border-radius: 14px; background: var(--glass);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .3), 0 4px 0 -1px var(--edge); display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 8px; align-items: center; }
.tt-crews li.mine { border-color: var(--crew); }
.tt-crews b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--crew); }
.tt-crews small { grid-row: 2; grid-column: 1; font-size: 14px; line-height: 1.2; color: #c5cacb; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tt-crews strong { grid-row: 1 / 3; grid-column: 2; font-size: 30px; line-height: 1; font-variant-numeric: tabular-nums; }
.tt-info { flex: none; display: flex; flex-direction: column; align-items: flex-end; justify-content: center; gap: 2px; font-weight: 600; white-space: nowrap; }
.tt-info button { min-height: 44px; padding: 0 14px; font-size: 16px; }
.tt-field { position: relative; flex: 1; min-height: 0; }
.tt-lane { position: relative; flex: none; height: clamp(84px, 17vh, 150px); }
.tt canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.tt-grade { position: absolute; left: 50%; bottom: 0; transform: translateX(-50%); font-size: clamp(22px, 3.4vw, 36px); font-weight: 600; line-height: 1.1; white-space: nowrap; pointer-events: none;
  text-shadow: 0 0 18px var(--ground), 0 0 8px var(--ground), 0 2px 0 var(--ground); }
.tt-grade.pop { animation: tt-pop .5s ease-out both; }
@keyframes tt-pop { 0% { transform: translateX(-50%) scale(1.3); } 25% { transform: translateX(-50%); opacity: 1; } 70% { opacity: 1; } 100% { opacity: 0; } }
.tt-say { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: max-content; max-width: min(560px, 96%); padding: 18px 28px 22px; display: grid; justify-items: center; gap: 8px;
  text-align: center; pointer-events: none; border: var(--glass-line); border-radius: 22px; background: var(--glass), rgba(15, 19, 23, .84); box-shadow: var(--glass-depth); }
.tt-say:empty { display: none; }
.tt-say b { text-wrap: balance; font-size: clamp(24px, 3vw, 38px); line-height: 1.12; padding-bottom: 8px; border-bottom: 2px solid var(--orange); }
.tt-say ol { width: 100%; margin: 4px 0 0; padding: 0; list-style: none; }
.tt-say li { display: flex; justify-content: space-between; gap: 32px; padding: 2px 0; }
.tt-say li span:first-child { color: var(--crew); font-weight: 600; }
.tt-say .tt-count { font-size: clamp(48px, 8vw, 88px); line-height: 1; font-weight: 600; font-variant-numeric: tabular-nums; text-shadow: -2px 0 var(--orange), 2px 0 var(--holo), 0 0 28px rgba(143, 220, 245, .7); }
.tt.big { font-size: 26px; }
.tt.big .tt-crews small { font-size: 20px; }
.tt.big .tt-crews strong { font-size: 46px; }
.tt.big .tt-say { max-width: min(900px, 96%); }
.tt.big .tt-say b { font-size: 52px; }
@media (max-width: 640px) {
  .tt { padding: 2px 10px 10px; }
  .tt-top { flex-direction: column; gap: 4px; }
  .tt-info { flex-direction: row; align-items: center; justify-content: space-between; }
  .tt-crews { gap: 6px; }
  .tt-crews li { padding: 3px 7px 5px; border-radius: 12px; }
  .tt-crews b { grid-column: 1 / 3; font-size: 15px; }
  .tt-crews small { visibility: hidden; }
  .tt-crews strong { grid-row: 2; font-size: 22px; }
  .tt-say { padding: 14px 18px 18px; }
}
@media (max-height: 520px) {
  .tt-crews small { display: none; }
  .tt-crews li { min-width: 60px; padding: 2px 10px 3px; }
  .tt-crews strong { grid-row: 1; font-size: 22px; }
  .tt { gap: 2px; padding-bottom: 6px; }
  .tt-lane { height: 64px; }
  .tt-info > span { display: none; }
  .tt-say { padding: 8px 20px 12px; gap: 3px; font-size: 15px; line-height: 1.3; }
  .tt-say b { font-size: 22px; padding-bottom: 4px; }
  .tt-say .tt-count { font-size: 40px; }
}
@media (prefers-reduced-motion: reduce) { .tt-grade.pop { animation-timing-function: step-end; } }
`;
