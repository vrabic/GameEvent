export const COLORS = ['#f18243', '#6fe3b1', '#5abee1', '#c79bff']; // by side, see TEAMS

export const css = `
.rs { position: absolute; inset: 0; overflow: hidden; display: grid; gap: 20px; padding: 20px;
  grid-template: 'court side' minmax(0, 1fr) / minmax(0, 1fr) 264px;
  font-family: 'Albert Sans', Archivo, Arial, sans-serif; font-size: 16px; line-height: 1.4; color: #fff;
  user-select: none; -webkit-user-select: none; touch-action: none; }
.rs-court { grid-area: court; position: relative; min-width: 0; min-height: 0; cursor: none; }
.rs canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.rs-glass { background: linear-gradient(135deg, rgba(255, 255, 255, .15), rgba(255, 255, 255, .04)); border: 1px solid rgba(255, 255, 255, .24);
  border-radius: 20px; box-shadow: inset 0 1px rgba(255, 255, 255, .3), 0 6px #0b3a4b, 0 20px 36px rgba(0, 0, 0, .4); }
.rs-say { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: max-content; max-width: 92%;
  padding: 20px 32px 24px; display: grid; justify-items: center; gap: 8px; text-align: center; pointer-events: none;
  background-color: rgba(15, 19, 23, .78); }
.rs-say:empty { display: none; }
.rs-say b { font-weight: 600; font-size: clamp(24px, 3.4vw, 40px); line-height: 1.15; padding-bottom: 8px; border-bottom: 2px solid #f18243; }
.rs-say .rs-count { border: 0; padding: 0; font-size: clamp(56px, 8vw, 96px); line-height: 1; font-variant-numeric: tabular-nums;
  text-shadow: -2px 0 #f18243, 2px 0 #5abee1, 0 0 28px rgba(143, 220, 245, .7); }
.rs-side { grid-area: side; display: flex; flex-direction: column; gap: 16px; min-height: 0; }
.rs-clock { font-size: 52px; font-weight: 600; line-height: 1; font-variant-numeric: tabular-nums;
  text-shadow: -1.5px 0 #f18243, 1.5px 0 #5abee1, 0 0 22px rgba(143, 220, 245, .55); }
.rs-clock.words { font-size: 32px; line-height: 52px; }
.rs-teams { display: flex; flex-direction: column; gap: 14px; min-height: 0; overflow: auto; padding-bottom: 8px; }
.rs-team { flex: none; padding: 10px 16px 12px; }
.rs-team.mine { border-color: var(--team); }
.rs-team h2 { margin: 0; display: flex; justify-content: space-between; align-items: baseline; font-size: 18px; font-weight: 600; color: var(--team); }
.rs-team h2 span + span { font-size: 28px; line-height: 1.1; color: #fff; font-variant-numeric: tabular-nums; }
.rs-team ul { list-style: none; margin: 2px 0 0; padding: 0; font-size: 14px; line-height: 1.45; color: #c5cacb; display: flex; flex-wrap: wrap; gap: 0 10px; }
.rs-team li { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rs-team li.me { color: #fff; font-weight: 600; }
.rs-team li.off { opacity: .5; }
.rs-sound { margin-top: auto; align-self: start; min-height: 44px; padding: 0 16px; border: 1px solid rgba(255, 255, 255, .24); border-radius: 10px;
  background: rgba(255, 255, 255, .08); color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
.rs-sound:hover { background: rgba(255, 255, 255, .16); }
.rs-sound:focus-visible { outline: 3px solid #8fdcf5; outline-offset: 2px; }
@media (max-width: 800px) and (orientation: portrait) {
  .rs { grid-template: 'side' auto 'court' minmax(0, 1fr) / minmax(0, 1fr); gap: 12px; padding: 12px; }
  .rs-side { display: grid; grid-template-columns: 1fr auto; gap: 12px; align-items: center; }
  .rs-clock { font-size: 36px; }
  .rs-clock.words { font-size: 24px; line-height: 36px; }
  .rs-sound { margin: 0; }
  .rs-teams { order: 1; grid-column: 1 / -1; flex-direction: row; gap: 8px; overflow: visible; }
  .rs-team { flex: 1; min-width: 0; padding: 6px 10px; border-radius: 14px; }
  .rs-team h2 { display: block; font-size: 14px; }
  .rs-team h2 span { display: block; }
  .rs-team h2 span + span { font-size: 24px; }
  .rs-team ul { display: none; }
}
@media (max-height: 520px) and (orientation: landscape) {
  .rs { grid-template: 'court side' minmax(0, 1fr) / minmax(0, 1fr) 168px; gap: 12px; padding: 10px; }
  .rs-side { gap: 10px; }
  .rs-clock { font-size: 32px; }
  .rs-clock.words { font-size: 22px; line-height: 32px; }
  .rs-teams { gap: 10px; }
  .rs-team { padding: 2px 12px; border-radius: 12px; }
  .rs-team h2 { font-size: 15px; }
  .rs-team h2 span + span { font-size: 20px; }
  .rs-team ul { display: none; }
  .rs-say { padding: 10px 22px 12px; gap: 4px; }
}
@media (max-height: 760px) and (min-height: 521px) and (min-width: 801px) {
  .rs-team ul { font-size: 13px; line-height: 1.3; }
  .rs-teams { gap: 12px; }
  .rs-team { padding: 4px 14px 7px; border-radius: 16px; }
}
`;
