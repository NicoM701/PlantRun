export const memoryStyles = `
  .setup-form:has(.reminder-choices) .rule-numbers { grid-template-columns:repeat(auto-fit,minmax(125px,1fr)); }
  .setup-form [data-action=save-rule] { position:sticky;bottom:0;box-shadow:0 10px 0 var(--surface),0 -5px 0 var(--surface); }
  .setup-form:has(.reminder-choices) { scroll-padding-bottom:72px; }
  .setup-form [data-quiet-warning][hidden] { display:none; }
  .app .setup-form .reminder-settings p { margin:8px 0; }
  .app .setup-form:has(.reminder-choices) .dialog-error { position:sticky;top:0;z-index:1;background:var(--surface);padding:10px; }
  .memory-shot>span b { display:block; }
  .app .garden-shelf button,.app .memory-shot { border:0; }
  .app .memory-line { border-width:1px 0 0; }
  .app .garden-shelf button:focus-visible { outline-offset:-3px; }
  .sunday-note,.collection-goals>div { display:flex;align-items:center;gap:12px;padding:12px 16px;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-group);font:800 15px var(--round); }
  .sunday-note { width:min(600px,98%);margin:8px auto 16px;text-align:left; }
  .sunday-note .glyph,.collection-goals .unlocked .glyph { color:var(--accent-strong); }
  .sunday-note>span:nth-child(2) { flex:1; }
  .sunday-note small,.collection-goals small { color:var(--muted);display:block;font:700 12px var(--round); }
  .collection-goals { display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0 0 18px; }
  .collection-goals>div .glyph:last-child { margin-left:auto; }
  .reminder-choices,.week-spread,.comparison,.souvenir-film { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px; }
  .reminder-choices>div { padding:14px;background:var(--surface-2);border-radius:var(--radius-group); }
  .reminder-choices .enable-door { min-height:44px; }
  .app .reminder-choices p { font:600 14px/1.45 var(--round); }
  .app .week header { display:flex;flex-wrap:wrap;gap:6px 16px; }
  .week header h2 { margin-right:auto; }
  .week .quiet,.journal-week { min-height:44px; }
  .journal-week { justify-self:end;margin:-12px 0 6px; }
  .return-note,.week-turn,.week-letter>header,.memory-line,.week-counts>div,.reading-pair,.souvenir-line,.garden-shelf,.souvenir-history,.souvenir-history>span { display:flex;align-items:center;gap:10px; }
  .return-note { margin:12px auto 22px;padding:14px 20px;width:min(100%,980px);background:var(--surface);border:2px solid var(--accent);border-radius:var(--radius-work); }
  .return-note>div { flex:1; }
  .return-note>button { min-height:44px; }
  .return-note h2 { font-size:19px; }
  .return-note p,.week-letter p { font:600 14px/1.45 var(--round);margin:4px 0; }
  .return-note>.glyph { color:var(--accent-strong);width:36px;height:36px; }
  .week-page { width:min(984px,100%);margin:0 auto;overflow-wrap:anywhere; }
  .screen-week main { padding-top:16px; }
  .week-page .trail { margin:0 0 12px; }
  .week-page .trail select { width:min(50%,280px);font:800 15px var(--round); }
  .week-letter,.memory-garden { border:1px solid var(--line);border-radius:var(--radius-work);overflow:hidden;background:var(--surface); }
  .week-letter>header { padding:22px 7%;justify-content:space-between;min-height:188px; }
  .week-letter>header>div,.garden-label,.garden-shelf b,.memory-shot>span:last-child { padding:16px 21px 18px;font:800 14px/1.35 var(--round);background:#fff8df;color:#372744; }
  .look-pixel :is(.week-letter>header>div,.garden-label,.garden-shelf b,.memory-shot>span:last-child) { box-shadow:0 0 0 3px #261d33,inset 0 -4px #d6bc9a,4px 5px #261d33; }
  .look-island :is(.week-letter>header>div,.garden-label,.garden-shelf b,.memory-shot>span:last-child) { border-radius:24px;color:#523823;box-shadow:0 5px 0 #67451444; }
  .week-letter>header>div { min-width:0;max-width:72%; }
  .week-letter>header .buddy { width:114px; }
  .week-letter h1,.garden-label h1 { font:800 32px/1.15 var(--headline);margin:4px 0 9px;overflow-wrap:anywhere;text-wrap:pretty; }
  .week-turn { justify-content:space-between;text-align:center; }
  .week-turn b span { white-space:nowrap; }
  .week-turn b small { font-size:inherit; }
  .week-turn button { flex:none;width:44px;height:44px;background:#ffe17f;color:#3e2944;border:2px solid #563b4b; }
  .look-island .week-turn button { background:#126957;color:white;border:0; }
  .week-counts { display:grid;grid-template-columns:repeat(4,minmax(0,1fr));background:var(--surface-2);padding:16px; }
  .week-counts>div { justify-content:center;flex-wrap:wrap;font:800 14px var(--round); }
  .week-counts>div+div { border-left:1px solid var(--line); }
  .week-counts strong { font:800 24px var(--headline); }
  .week-counts .glyph,.reading-pair .glyph,.memory-line .glyph,.souvenir-line .glyph { color:var(--accent-strong); }
  .week-spread { padding:24px 26px;gap:26px;align-items:start; }
  .week-spread h2 { margin-bottom:12px; }
  .comparison { margin-bottom:22px;gap:10px; }
  .app .memory-shot { position:relative;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(min-content,1fr) auto;place-items:center;gap:6px;min-width:0;padding:10px 10px 14px;overflow:hidden;min-height:196px;border-radius:var(--radius-group);background-color:var(--surface-2); }
  .memory-shot .buddy { width:90px;max-width:100%; }
  .memory-shot img { width:100%;height:100%;object-fit:cover;position:absolute;inset:0; }
  .memory-shot>span:last-child { position:relative;grid-row:2;max-width:100%;padding:8px 14px 10px;font-size:12px;text-align:center;text-wrap:balance;overflow-wrap:anywhere; }
  .app.look-island .memory-shot>span:last-child,.app.look-island .garden-shelf b { border-radius:16px; }
  .memory-shot>.glyph { width:52px;height:52px;color:white;filter:drop-shadow(0 2px 3px #222); }
  .memory-line,.reading-pair { min-height:56px;padding:10px 0;background:none;text-align:left;width:100%;border-top:1px solid var(--line);font:700 14px var(--round); }
  .memory-line time { min-width:58px;color:var(--muted);font-size:12px; }
  .memory-line .glyph-arrow { margin-left:auto;width:15px; }
  .memory-line span:not(.glyph) { display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden; }
  button.memory-line:hover,.revisit-entry:hover { color:var(--accent-strong); }
  .reading-pair { display:grid;grid-template-columns:auto minmax(0,1fr) minmax(0,1fr) auto minmax(0,1fr);gap:8px; }
  .reading-pair small,.souvenir-history small { display:block;color:var(--muted);font:600 12px var(--round);margin-top:3px; }
  .reading-pair>.glyph { width:16px; }
  .memory-garden { margin-bottom:18px;padding:22px 20px 10px; }
  .garden-label { width:fit-content;max-width:100%;padding:15px 20px 17px; }
  .garden-label h1 { margin:0 0 6px; }
  .garden-label>div { display:flex;flex-wrap:wrap;gap:4px 12px; }
  .garden-label>div span { min-width:0;overflow-wrap:anywhere; }
  .garden-shelf { padding:16px 5px 14px;overflow:auto;align-items:stretch;gap:10px;scroll-snap-type:x proximity; }
  .garden-shelf button { flex:0 0 min(30%,164px);display:flex;flex-direction:column;align-items:center;gap:10px;min-width:0;background:transparent;padding:2px;scroll-snap-align:start; }
  .garden-shelf .buddy { width:88px;transition:translate .2s ease; }
  .garden-shelf button:hover .buddy { translate:0 -6px; }
  .garden-shelf b { display:grid;grid-template-columns:minmax(0,1fr);align-items:center;flex:auto;max-width:100%;min-width:0;font-size:14px;padding:8px 14px 10px; }
  .garden-shelf b span { display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;overflow-wrap:anywhere;text-wrap:balance; }
  .archive-list article { scroll-margin-block:12px; }
  .archive-list article:focus-within { border-color:var(--accent); }
  .app .keepsake:focus-visible { outline-offset:-5px; }
  .souvenir-line,.souvenir-history { justify-content:space-between;margin:0 20px;font:800 14px var(--round); }
  .souvenir-line { border-top:1px solid var(--line); }
  .souvenir-line .quiet { min-height:46px; }
  .souvenir-history { flex-wrap:wrap;padding:6px 0 14px;justify-content:start;gap:14px; }
  .souvenir-history>span { min-width:0;max-width:100%; }
  .souvenir-history .buddy { width:38px; }
  .souvenir-film { margin:6px 20px 14px;grid-template-columns:repeat(auto-fit,minmax(90px,1fr)); }
  .app .souvenir-film .memory-shot { min-height:168px; }
  .scenery .atmosphere { position:absolute;inset:0;z-index:-1;overflow:hidden;pointer-events:none; }
  .app .scenery.sleeping:before { filter:brightness(.62) saturate(.76) hue-rotate(25deg); }
  .scenery.sleeping .atmosphere { background:linear-gradient(#1b174cb3,#40298140 60%,transparent); }
  .scenery .atmosphere .glyph { position:absolute;left:34%;top:13%;width:48px;height:48px;color:#fff4ab;filter:drop-shadow(0 0 12px #fff3a877); }
  .sleeping .atmosphere:before { content:"";position:absolute;width:3px;height:3px;background:#fff8bc;left:20%;top:23%;box-shadow:32px -10px white,10vw 23px white,16vw 36px #fcdb99,23vw -12px white,26vw 11px #fcdb99,28vw -39px #fff9ab,38vw 44px white,40vw -16px white,50vw 27px #fffcca; }
  .scenery:is(.sky-rain,.sky-snow) .atmosphere:after { content:"";position:absolute;inset:-72px 0 0;mask-image:linear-gradient(transparent,black,transparent); }
  .scenery.sky-rain .atmosphere:after { background:radial-gradient(ellipse 1px 5px at 10% 12%,#b4e5ffa6 70%,transparent 100%) 0 0/46px 62px,radial-gradient(ellipse 1px 4px at 62% 56%,#c9eeffaa 70%,transparent 100%) 0 0/61px 62px; }
  .scenery.sky-snow .atmosphere:after { background:radial-gradient(circle at 22% 40%,#fff 1px,transparent 3px) 0 0/58px 62px,radial-gradient(circle at 83% 70%,#fff8df 2px,transparent 3px) 0 0/88px 62px; }
  .scenery.sky-clouds .atmosphere:after { content:"";position:absolute;inset:0;background:linear-gradient(#d5d9f780,transparent 70%); }
  .sleep-sign { display:none; }
  .sleeping .sleep-sign { display:block;position:absolute;top:-8%;right:-18%;color:#fffce3;text-shadow:1px 2px 1px #211538,-1px -1px 1px #211538;font-weight:900;font-size:22px;rotate:-12deg; }
  .sleeping .reward { top:22%; }
  .sleep-sign span { vertical-align:super;font-size:15px; }
  .figure .cheer { position:absolute;top:10%;left:-24%;pointer-events:none;background:#fff7d4;color:#5a3159;display:grid;place-items:center;padding:8px;border-radius:var(--radius-control);box-shadow:0 3px #3a2436;opacity:0; }
  .badge-pop { display:inline-grid;place-items:center; }
  .friend-0 { --hop:-12px;--turn:4deg; }
  .friend-1 { --hop:-5px;--turn:-12deg; }
  .friend-2 { --hop:-20px;--turn:0deg; }
  .friend-3 { --hop:-7px;--turn:12deg; }
  @media(prefers-reduced-motion:no-preference) {
    .sleep-sign { animation:dream 4s ease-in-out infinite; }
    .sleeping .figure .buddy { animation:breathe 4s ease-in-out infinite; }
    .scenery:is(.sky-rain,.sky-snow) .atmosphere:after { animation:fall 1.5s linear infinite; }
    .scenery.sky-snow .atmosphere:after { animation-duration:5s; }
    .figure:has(.cheer) .buddy { animation:hop .65s ease-out; }
    .figure .cheer { animation:cheer 1.35s ease-out; }
    .badge-pop { animation:badge-pop .65s ease-out; }
    @keyframes dream { 50% { translate:3px -6px;opacity:.72; } }
    @keyframes breathe { 50% { translate:0 3px; } }
    @keyframes fall { to { translate:0 62px; } }
    @keyframes hop { 35% { translate:0 var(--hop);rotate:var(--turn); } 75% { rotate:0deg; } }
    @keyframes cheer { 0% { opacity:0;translate:0 12px; } 20%,70% { opacity:1; } 100% { opacity:0;translate:0 -36px; } }
    @keyframes badge-pop { 0% { scale:.3;rotate:-35deg; } 60% { scale:1.55;rotate:18deg; } }
  }
  @container(max-width:850px) {
    .week-spread { grid-template-columns:minmax(0,1fr); }
    .week-counts>div { gap:5px; }
    .week-counts>div>span:last-child { width:100%;text-align:center; }
  }
  @container(max-width:370px) {
    .app .week-letter>header { gap:8px;padding-inline:11px; }
    .app .week-letter>header>div { padding:14px 12px; }
    .week-letter>header .week-turn { gap:4px; }
    .app .week-counts { grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 0; }
    .app .week-counts>div:nth-child(odd) { border-left:0; }
    .app .week-counts>div>span:last-child { width:auto; }
    .app .week-spread { padding-inline:12px; }
    .app .collection-goals>div { flex-direction:row;align-items:center;gap:10px;text-align:start;padding:9px 14px; }
    .app .collection-goals { grid-template-columns:1fr; }
    .app .collection-goals small { margin-top:1px; }
    .app .garden-label h1 { font-size:20px; }
    .app .garden-label>div { column-gap:8px; }
  }
  @container(max-width:720px) {
    .collection-goals>div { flex-direction:column;gap:6px;text-align:center;padding:13px 10px;font-size:12px;text-wrap:balance;overflow-wrap:anywhere; }
    .collection-goals small { font-size:11px; }
    .collection-goals>div .glyph:last-child { display:none; }
    .setup-form:has(.reminder-choices) .rule-numbers { grid-template-columns:repeat(2,minmax(0,1fr)); }
    .reminder-choices { grid-template-columns:minmax(0,1fr);gap:8px; }
    .reminder-choices>div { padding:6px 12px 12px; }
    .app .week header { gap:2px 10px; }
    .week header h2 { flex-basis:100%; }
    .week header .quiet { font-size:13px; }
    .return-note { display:grid;grid-template-columns:1fr auto;padding:12px;gap:8px; }
    .return-note>div { grid-column:1/-1; }
    .return-note>.glyph { display:none; }
    .return-note button { font-size:13px;padding:4px 8px; }
    .week-letter>header { padding:17px 14px 20px;gap:10px;min-height:160px; }
    .week-letter>header>div { flex:1;max-width:360px;padding:15px 16px 16px; }
    .week-letter>header .buddy { width:clamp(54px,16cqw,100px); }
    .week-letter h1,.garden-label h1 { font-size:22px; }
    .week-turn { font-size:12px;gap:7px;line-height:1.35; }
    .week-turn small { display:block; }
    .week-counts { padding:12px 2px; }
    .week-counts>div { font-size:clamp(10px,2.7cqw,13px); }
    .week-counts .glyph { width:15px; }
    .week-counts strong { font-size:18px; }
    .week-spread { padding:19px 15px;gap:20px; }
    .week-spread h2 { font-size:19px; }
    .app .memory-shot { min-height:174px;padding:9px 9px 14px; }
    .memory-shot .buddy { width:72px; }
    .memory-shot>span:last-child { font-size:12px;padding:8px 12px 10px; }
    .reading-pair { grid-template-columns:auto minmax(0,1fr) auto minmax(0,1fr); }
    .reading-pair b { grid-column:2/-1; }
    .reading-pair>span:nth-child(3) { grid-column:2; }
    .memory-garden { padding:18px 14px 6px; }
    .garden-shelf { padding-inline:2px;gap:8px; }
    .garden-shelf button { flex-basis:calc((100% - 16px) / 3); }
    .garden-shelf b { font-size:12px;padding:9px 10px 11px; }
    .garden-shelf .buddy { width:70px; }
    .garden-label { padding:14px 18px 15px;font-size:12px; }
    .souvenir-line,.souvenir-history,.souvenir-film { margin-inline:12px; }
    .souvenir-line,.souvenir-history,.souvenir-line button { font-size:12px; }
    .souvenir-film { grid-template-columns:repeat(auto-fit,minmax(min(126px,100%),1fr));gap:9px; }
    .app .souvenir-film .memory-shot { min-height:138px; }
    .souvenir-history { gap:10px; }
    .souvenir-history .buddy { width:27px; }
    .scenery .atmosphere .glyph { width:32px;height:32px;top:32%;left:10%; }
    .sleep-sign { font-size:17px; }
    .run-workspace .trail button { font-size:12px; }
    .run-workspace .trail { gap:6px;flex-wrap:wrap; }
  }
`;
