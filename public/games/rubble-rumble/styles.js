export const styles = `
.rr { position: absolute; inset: 0; overflow: hidden; background: #0f1317; color: #fff;
  font: 16px/1.35 "Albert Sans", system-ui, sans-serif; touch-action: none; user-select: none; -webkit-user-select: none;
  -webkit-touch-callout: none; }
.rr canvas { display: block; }
.rr .field { position: absolute; inset: 0; width: 100%; height: 100%; }
.rr .glass { background: linear-gradient(135deg, rgba(75,84,93,.72), rgba(29,37,44,.6)); border: 1px solid rgba(255,255,255,.22);
  border-radius: 16px; box-shadow: inset 0 1px 0 rgba(255,255,255,.3), 0 5px 0 -1px rgba(10,60,80,.9), 0 16px 28px rgba(0,0,0,.4); }
.rr .rank, .rr .top, .rr .map, .rr .feed { position: absolute; pointer-events: none; }
.rr .rank { left: 16px; top: 16px; width: 216px; padding: 8px; margin: 0; list-style: none; display: grid; gap: 2px;
  transform: perspective(900px) rotateY(9deg); transform-origin: left; }
.rr .rank li { display: grid; grid-template-columns: 1.5em 10px minmax(0,1fr) auto; gap: 8px; align-items: center; padding: 3px 10px;
  border-radius: 9px; font-variant-numeric: tabular-nums; font-size: 15px; }
.rr .rank i { width: 10px; height: 10px; border-radius: 3px; transform: rotate(45deg); }
.rr .rank span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rr .rank b { font-weight: 600; }
.rr .rank .me { background: linear-gradient(100deg, #f8d2b0, #f18243); color: #151a1e; }
.rr .top { left: 50%; top: 10px; transform: translateX(-50%); font-size: 40px; line-height: 1.1; font-weight: 600; letter-spacing: -.02em;
  font-variant-numeric: tabular-nums; text-shadow: 0 1px 0 #f8d2b0, 0 2px 0 #f18243, 0 3px 0 #a9552a, -4px 0 14px rgba(0,160,215,.75), 4px 0 22px rgba(241,130,67,.7); }
.rr .top.hot { color: #ffb3a3; }
.rr .map { right: 72px; /* the portal's reaction button sits in the corner */ bottom: 16px; width: 208px; height: 130px; }
.rr .feed { right: 16px; top: 68px; display: grid; gap: 5px; justify-items: end; font-size: 15px; }
.rr .feed div { padding: 4px 12px; border-radius: 10px; background: rgba(29,37,44,.72); }
.rr .feed .me { background: #7a4526; }
.rr .mute { position: absolute; right: 16px; top: 14px; height: 44px; padding: 0 16px; font: inherit; font-weight: 600; color: #fff; cursor: pointer; }
.rr .mute:focus-visible { outline: 3px solid #f8d2b0; outline-offset: 2px; }
.rr .note { position: absolute; left: 50%; top: 30%; transform: translate(-50%, -50%); width: min(92%, 620px); text-align: center; pointer-events: none;
  text-shadow: 0 2px 14px #0f1317, 0 0 4px #0f1317; }
.rr .note strong { display: block; font-size: clamp(36px, 7vw, 64px); line-height: 1.1; font-weight: 600; letter-spacing: -.02em; overflow-wrap: anywhere; }
.rr .note p { margin: 8px 0 0; font-size: 18px; }
.rr .note:empty { display: none; }
.rr .stick, .rr .fire { display: none; position: absolute; bottom: calc(26px + env(safe-area-inset-bottom, 0px)); border-radius: 50%; pointer-events: none; }
.rr .stick { left: 26px; width: 124px; height: 124px; }
.rr .stick i { position: absolute; left: 35px; top: 35px; width: 54px; height: 54px; border-radius: 50%; background: linear-gradient(#8fdcf5, #007aa5); box-shadow: 0 0 22px rgba(90,190,225,.6); }
.rr .fire { right: 70px; width: 104px; height: 104px; place-items: center; font-weight: 600; font-size: 18px; color: #151a1e;
  background: linear-gradient(#f8d2b0, #f18243); box-shadow: 0 7px 0 #a9552a, 0 0 34px rgba(241,130,67,.45); }
.rr .fire.on { transform: translateY(5px); box-shadow: 0 2px 0 #a9552a, 0 0 44px rgba(241,130,67,.8); }
.rr .keys { display: inline; } .rr .thumbs { display: none; }
.rr.touch .stick { display: block; } .rr.touch .fire { display: grid; }
.rr.touch .keys { display: none; } .rr.touch .thumbs { display: inline; }
.rr.touch .map { bottom: auto; top: 64px; right: 12px; width: 112px; height: 70px; border-radius: 10px; }
.rr.touch .feed { display: none; }
.rr.watching .map, .rr.watching .mute { display: none; }
.rr.watching .feed { top: 16px; font-size: 20px; }
@media (max-width: 700px), (max-height: 480px) {
  .rr .rank { width: 158px; left: 10px; top: 10px; padding: 5px; }
  .rr .rank li { font-size: 13px; padding: 2px 7px; gap: 6px; }
  .rr .top { font-size: 28px; left: 56%; }
  .rr .map { width: 130px; height: 82px; right: 68px; bottom: 12px; }
  .rr .mute { right: 12px; top: 10px; padding: 0 12px; font-size: 14px; }
  .rr .feed { display: none; }
}
`;
