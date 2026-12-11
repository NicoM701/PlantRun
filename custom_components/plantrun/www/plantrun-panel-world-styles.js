import { art } from "./plantrun-panel-art.js?v=0.9.0";

export const worldStyles = `
  .app .page-frame,.app .plant-gallery,.specimen,.dialogue,.dialogue>div,.console,.mast,.journal-screen { min-width:0;overflow-wrap:anywhere; }
  .open-details,.console,.dialogue,.sky,.guide,.guide>* { display:flex;align-items:center;gap:12px; }
  .glyph { display:inline-grid;place-items:center;line-height:1; }
  .glyph svg { width:100%;height:100%; }
  .glyph-back { transform:rotate(180deg); }
  .look-pixel .glyph .curve,.look-island .glyph .tile { display:none; }
  .glyph-sun { color:#ffbd41; }
  .glyph-moon { color:var(--accent-strong); }
  .theme-toggle .glyph { width:24px;height:24px; }
  .look-pixel .glyph-sun { filter:drop-shadow(2px 2px #ad4b2b); }
  .look-island .glyph-sun { color:#ffb82f;fill:#ffd873; }
  .look-island .glyph-sun path { fill:#ffda65; }
  .look-island .glyph-moon path { fill:#e7ad60;stroke:#85502d; }
  .look-pixel :is(.climate,.sky time,.stat,.drink,.tag small,.latest-line,.event-line,.chart-panel,.environment-row,.toast,.stage-label,.entry-type,.journal-filters) { font-family:Consolas,"Courier New",monospace;font-weight:700;letter-spacing:-.03em; }
  .app { --round:PRIsland,system-ui,sans-serif;--pixel:PRPixel,monospace; }
  .plant-gallery { display:block; }
  .screen-overview main { padding-top:0; }
  .screen-overview main:has(.empty-garden) { padding-top:34px; }
  .stamps { display:flex;align-items:stretch; }
  .stamps .glyph { width:18px;height:18px; }
  .open-details,.actor { background:none;border:0;padding:0; }
  .open-details { min-height:44px;font-weight:700;color:var(--accent-strong);justify-content:center; }
  .open-details:hover { text-decoration:underline; }
  .upcoming { margin-top:24px; }
  .sample { background:#151922;color:white;display:grid;place-items:center;height:48px;font:900 32px/1 system-ui;border-radius:8px; }
  .sample.pixel { background:center/cover url("${art("pixel.webp")}"); }
  .sample.island { background:center/cover url("${art("island.webp")}"); }
  .photo-hint { color:var(--muted);font:500 13px/1.35 var(--round); }
  .app .looks button[aria-pressed=true] { box-shadow:inset 0 0 0 2px var(--accent); }
  .app .looks small { font:500 13px/1.35 var(--round); }
  .app .looks { background:var(--surface); }
  .look-button { color:var(--text);font-weight:700; }
  .screen-overview .topbar { z-index:5; }
  .landscape .selector { padding:20px; }
  .landscape .selector button { background:var(--surface-2); }
  .landscape .selector button[aria-pressed=true] { background:var(--action-bg);color:var(--action-ink); }
  .scenery { position:relative;isolation:isolate; }
  .scenery:before { content:"";position:absolute;inset:0;z-index:-1;background-position:center;background-size:100% 100%; }
  .sky { align-items:flex-start;justify-content:space-between;margin:auto;padding:20px 24px; }
  .sky h1 { font-size:26px;line-height:1;margin:0 0 4px; }
  .sky time { font-size:14px; }
  .sky .climate { gap:18px; }
  .sky .climate>span { gap:5px;font-size:15px; }
  .sky .climate .glyph { color:inherit; }
  .sky .climate small { color:inherit;font-size:11px; }
  .scenery { display:grid;grid-template-rows:auto 1fr;min-height:clamp(500px,43cqw,575px); }
  .sky { width:100%; }
  .party { display:flex;align-items:stretch;justify-content:space-evenly;gap:14px;padding:60px 4% 24px;align-self:end; }
  .actor { display:flex;flex-direction:column;align-items:center;position:relative;width:min(34%,314px);min-width:0; }
  .figure { display:grid;place-items:center;position:relative; }
  .figure:after { content:"";position:absolute;width:96%;height:10%;border-radius:50%;background:#29361a45;z-index:-1;bottom:2px; }
  .look-pixel .figure:after { bottom:7%; }
  .figure .buddy { transition:translate .18s ease; }
  .actor[aria-pressed=false]:hover .buddy { translate:0 -4px; }
  .figure .reward { width:28px;height:28px;top:3%;right:-6%; }
  .figure .reward .glyph { width:16px;height:16px; }
  .look-pixel .reward { border-radius:0;border-color:var(--outline);background:#78efa3;color:var(--outline); }
  .actor[aria-pressed=true] .figure:before { content:"";position:absolute; }
  .look-pixel .actor[aria-pressed=true] .figure:before {
    background:#382242;top:-18px;width:32px;height:21px;
    clip-path:polygon(0 0,100% 0,100% 33%,81% 33%,81% 66%,62% 66%,62% 100%,38% 100%,38% 66%,19% 66%,19% 33%,0 33%);
  }
  .look-pixel .actor[aria-pressed=true] .figure .buddy:before {
    content:"";position:absolute;left:50%;translate:-50%;top:-14px;width:22px;height:12px;background:#ffdd4c;
    clip-path:polygon(0 0,100% 0,100% 33%,76% 33%,76% 67%,60% 67%,60% 100%,40% 100%,40% 67%,24% 67%,24% 33%,0 33%);
  }
  .look-pixel .buddy { background-image:url("${art("sprouts.webp")}");image-rendering:pixelated;width:clamp(100px,10.5cqw,144px); }
  .look-island .buddy { width:clamp(92px,10cqw,148px);background-image:url("${art("garden.webp")}");filter:drop-shadow(3px 6px 3px #7f611644); }
  .look-island .actor[aria-pressed=true] .figure:before { clip-path:none;top:-35px;width:20px;height:20px;border-radius:9px 9px 2px;background:#ffe174;border:4px solid white;rotate:45deg;box-shadow:2px 2px #8a743b40; }
  .look-island .scenery { min-height:clamp(540px,48cqw,720px); }
  .look-island .party { padding:68px 14% 76px; }
  .look-island .actor { width:min(45%,302px); }
  .actor .tag { width:100%;display:flex;flex-direction:column;flex:1;gap:5px;text-align:left;overflow-wrap:anywhere;min-width:0;line-height:1.2; }
  .tag-head,.phase-now,.stat,.drink,.attention { display:flex;gap:6px;align-items:center;font-size:14px;min-width:0; }
  .tag-head { justify-content:space-between; }
  .tag-head b { font-size:22px;line-height:1.04;overflow-wrap:anywhere; }
  .tag-head small,.phase-now small { font-size:13px;flex-shrink:0; }
  .phase-now { font-weight:800; }
  .phase-now small { margin-left:auto; }
  .phase-now .glyph,.drink .glyph,.attention .glyph { width:16px;height:16px; }
  .phase-now .glyph { color:#197448; }
  .drink .glyph { color:#176690; }
  .attention { color:#963719;font-weight:900; }
  .tag .strain { font:800 16px/1.2 var(--round); }
  .tag .stat { margin-top:auto;padding-top:6px;border-top:1px solid #55422a42; }
  .look-pixel .tag { margin-top:-1px; }
  .guide strong { font:800 14px var(--round); }
  .screen-overview .toast.over-controls { top:76px;bottom:auto; }
  .toast .receipt { overflow:hidden;white-space:nowrap;max-width:100%;text-overflow:ellipsis; }
  .app .selector button { max-width:min(65cqw,285px);overflow:hidden;text-overflow:ellipsis;flex:none; }
  .app .selector { padding:10px 12px; }
  .selector .glyph { width:14px;height:14px; }
  .look-pixel .phase-now { font-size:16px; }
  .look-pixel .journal-screen h2 { font-size:21px; }
  .look-pixel .event-who b { font:700 17px var(--pixel); }
  .look-pixel .event-line time { font-size:14px; }
  .look-pixel .tag small { font-size:14px; }
  .look-pixel .tag .drink { font-size:14px; }
  .look-pixel .tag .stat { font-size:14px; }
  .look-island .event-line { border-radius:16px; }
  .look-pixel .actor[aria-pressed=true] .tag { background:#ffdf72; }
  .look-island .actor .tag { margin-top:10px;padding:12px 18px 14px;border:3px solid #fff9dd;border-radius:24px;background:#fff9dd;color:#544124;box-shadow:0 5px #7b581c44; }
  .look-island .actor[aria-pressed=true] .tag { border-color:#117563;box-shadow:0 5px #117563; }
  .look-island .tag-head b { color:#116957;font-weight:1000; }
  .look-island .stat>i { border:none;height:9px;overflow:hidden;border-radius:20px;background:#d3d9bd; }
  .look-island .stat>i>i { background:#2f95b7;border-radius:20px; }
  .tag .drink { font-size:13px; }
  .guide { justify-content:space-between;padding:4px 20px;gap:10px; }
  .guide strong,.guide button { display:flex;gap:6px;align-items:center; }
  .guide strong { margin-right:auto; }
  .guide button { min-height:42px;border:0;background:transparent;color:var(--accent-strong);font-weight:800; }
  .guide button:hover { text-decoration:underline; }
  .look-island .guide { width:min(92%,1020px);margin:10px auto 0; }
  .look-pixel .guide { background:var(--surface); }
  .look-pixel .guide button { font-size:16px; }
  .dialogue h2 small { font:700 15px var(--round); }
  .latest-line { font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:3px; }
  .last-link { text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%;display:block;min-height:30px;font:inherit;background:none;padding:0;border:0; }
  .last-link:hover { text-decoration:underline; }
  .change { display:block;font:800 13px var(--round); }
  .look-pixel .change { color:#31537a; }
  .latest-line .glyph { width:16px;height:16px; }
  .dialogue>div { flex:1; }
  .dialogue .open-details { flex-shrink:0; }
  .stamp { position:relative; }
  .stamp.marked .glyph-check { position:absolute;top:2px;right:2px;width:12px!important;height:12px!important; }
  .look-island .stamp.marked .glyph-check { top:6px;right:10px; }
  .week { width:min(94%,990px);margin:28px auto; }
  .week header { display:flex;align-items:center;justify-content:space-between;gap:14px; }
  .week h2 { overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
  .week header button { flex-shrink:0; }
  .activity-week { display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;margin-top:12px; }
  .activity-week button { display:grid;place-items:center;min-height:78px;border:0;border-radius:var(--radius-control);padding:5px 0;background:var(--surface);color:var(--muted);font:700 13px var(--round); }
  .activity-week b { font-size:17px;color:var(--text); }
  .activity-week .today { background:var(--surface-2);color:var(--accent-strong); }
  .activity-week button:hover,.activity-week button[aria-pressed=true] { box-shadow:inset 0 0 0 2px var(--accent); }
  .marks { display:flex;align-items:center;gap:2px;min-height:18px; }
  .marks .glyph { width:16px;height:16px; }
  .marks .glyph-drop,.kind-drop { color:var(--water); }
  .marks .glyph-inspect,.kind-inspect { color:var(--accent); }
  .marks .glyph-pen,.kind-pen { color:var(--text); }
  .app.theme-light .marks .glyph-drop,.app.theme-light .kind-drop { color:#195e94; }
  .app.theme-light .marks .glyph-inspect,.app.theme-light .kind-inspect { color:#146043; }

  .buddy { flex-shrink:0;display:block;background-position:var(--sprite) center;background-size:400% 100%;aspect-ratio:3/4; }
  .dialogue { flex:1; }
  .dialogue .open-details { margin-left:auto; }
  .console .stamps { flex:1; }
  .app.look-pixel {
    --bg:#211d37;--surface:#302948;--surface-2:#40365a;--surface-3:#514565;--bg-soft:#271f3d;
    --text:#fff5da;--muted:#cdc4e8;--line:#615678;--line-soft:#433b60;--accent:#ffd366;--accent-strong:#ffe18a;
    --focus:#ff9e44;--action-ink:#201936;--action-bg:#ffdc76;--headline:var(--pixel);--water:#74efff;
    --radius-group:2px;--radius-work:4px;--radius-control:1px;--outline:#211930;
    font-family:var(--pixel);
  }
  .app.look-pixel.theme-light { --bg:#fff5d8;--surface:#fffcee;--surface-2:#f0e2c7;--surface-3:#e5d6b3;--bg-soft:#f9f2dd;--text:#251d34;--muted:#594964;--accent:#67419b;--accent-strong:#463064;--line:#9583a2;--line-soft:#deceb5; }
  .look-pixel :is(.brand-leaf,.nav-button,.week button,.looks button,.look-button,.stamp,.selector button) { border-radius:0; }
  .look-pixel .brand-name { font:700 29px var(--pixel);letter-spacing:-1px; }
  .look-pixel .brand-leaf { background:url("${art("sprouts.webp")}") left center/400% 100%;width:40px;height:50px; }
  .look-pixel .brand-leaf svg { display:none; }
  .look-pixel .mast { min-height:72px; }
  .look-pixel .brand-flip { height:50px; }
  .look-pixel .nav-button,.look-pixel .topbar button { font-size:17px; }
  .look-pixel .nav-button.selected { box-shadow:inset 0 -3px var(--accent); }
  .look-pixel .topbar { border-bottom:0; }
  .look-pixel .topbar .primary { box-shadow:inset -4px -4px #db8643,inset 4px 4px #ffedaf; }
  .look-pixel .landscape { margin:6px 5px 0;box-shadow:0 0 0 4px #100f21,0 0 0 7px #685a7d; }
  .look-pixel .scenery:before { background-image:url("${art("pixel.webp")}"); }
  .look-pixel .sky>div,.look-pixel .tag {
    color:#2b2041;background:#fff9de;box-shadow:0 0 0 3px var(--outline),inset 0 -4px #d6bc9a,4px 5px var(--outline);padding:10px 15px 12px;
  }
  .look-pixel .sky .climate { background:#2a2144;color:#fff4d2;box-shadow:0 0 0 3px #201936,inset 0 -4px #54426d,4px 5px #201936; }
  .look-pixel .sky .climate .glyph { color:#ffda69; }
  .look-pixel .sky h1 { font-size:27px; }
  .look-pixel .stat { width:100%;display:flex;align-items:center;font-size:13px;gap:6px; }
  .stat>i { flex:1;border:2px solid #2b2041;height:12px;background:#fffcdf; }
  .stat>i>i { display:block;background:#2eabdf;height:100%; }
  .look-pixel .console { background:#fffae8;color:#281e37;border:5px solid var(--outline);padding:18px 22px;box-shadow:inset 0 0 0 4px #b69e89,inset 0 0 0 7px #fff5d8,inset 0 0 0 9px #514463;gap:20px; }
  .look-pixel .dialogue h2 { font-size:24px; }
  .look-pixel .open-details { color:#533780;font-size:16px; }
  .look-pixel .console .stamps button { border-radius:0;color:#231a33;font-size:17px;border:3px solid #241b36;box-shadow:inset 0 -5px #20193629,3px 3px #241b36;padding:8px 4px 12px;background:#8be2f9; }
  .look-pixel .console .stamps button:nth-child(2) { background:#abec99; }
  .look-pixel .console .stamps button:last-child { background:#ffc18a; }
  .look-pixel .console .stamps button:hover { filter:brightness(1.07);box-shadow:inset 0 -3px #20193622,2px 2px #241b36; }
  .look-pixel .console .stamps .glyph { color:inherit; }
  .look-pixel :is(input,textarea,select,.field,.entry-copy) { font-family:var(--round); }
  .avatar { display:grid;place-items:center; }
  .portrait.avatar .buddy { width:auto;height:85%; }
  .look-pixel .avatar { background:#fed76d; }
  .look-island .avatar { background:#9edfd0; }
  .look-pixel .workspace-identity,.look-island .workspace-identity { padding:18px;border-radius:var(--radius-work);background:var(--surface); }
  .look-pixel :is(.modal,.lifecycle-panel,.workspace-identity,.recorder-workspace,.facts-strip,.latest-entry) { border:4px double var(--line); }
  .look-island .workspace-identity h1 { font-weight:900; }
  .reward { position:absolute;right:9%;top:0;display:grid;place-items:center;border-radius:50%;width:35px;height:35px;color:white;background:#06735a;border:2px solid white;animation:notify-done .36s ease-out; }
  @keyframes notify-done { from { opacity:0;translate:0 12px; } }
  .app.look-island {
    --bg:#183b42;--surface:#215258;--surface-2:#265c64;--surface-3:#396c73;--bg-soft:#16434b;--text:#fff6d8;--muted:#badad7;
    --accent:#ffcf77;--accent-strong:#ffde89;--line:#427278;--line-soft:#386269;--action-bg:#ffcb6e;--action-ink:#412d1f;
    --headline:var(--round);--radius-control:24px;--radius-work:32px;--radius-group:24px;--focus:#ce7935;
    font:650 15px/1.35 var(--round);
  }
  .app.look-island.theme-light {
    --bg:#fff8e4;--surface:#fffdf1;--surface-2:#f6ebcd;--surface-3:#ebddbb;--bg-soft:#fffaf0;--text:#57442d;--muted:#746345;
    --accent:#167a69;--accent-strong:#126a59;--line:#ddcda3;--line-soft:#efe0bc;--action-bg:#137664;--action-ink:#fff;
  }
  .look-island .brand-name,.look-island h1 { font-family:var(--round);font-weight:1000; }
  .look-island .brand-leaf { border-radius:50%;rotate:-15deg;background:#179379;color:white; }
  .look-island .topbar { background:var(--surface);border-bottom:0; }
  .look-island .topbar button { font-weight:900;border-radius:28px; }
  .look-island .nav-button.selected { background:#ffe398;color:#705226;rotate:-3deg; }
  .look-island.screen-overview main { padding-inline:0;background:radial-gradient(var(--line-soft) 1px, transparent 1.5px) 0 0/14px 14px; }
  .look-island .tent-overview { width:100%;max-width:1800px; }
  .look-island .scenery:before { background-image:url("${art("island.webp")}");border-radius:0 0 45% 45% / 0 0 10% 10%; }
  .look-island.theme-dark .scenery:before { filter:brightness(.7) saturate(.8) hue-rotate(15deg); }
  .look-island .sky { max-width:1370px;padding:24px 4%; }
  .look-island .sky>div { background:#fff9dd;color:#694e2c;border-radius:35px;padding:13px 22px;box-shadow:0 5px #85472e30; }
  .look-island .sky>div:first-child { border-radius:58% 42% 52% 48% / 50% 50% 50% 50%;rotate:-5deg;padding:19px 30px;text-align:center; }
  .look-island .sky h1 { color:#147661; }
  .look-island .sky .climate .glyph { color:#007e70; }
  .look-island .console { background:var(--surface);position:relative;margin:-52px auto 0;width:min(92%,1020px);padding:24px 30px;gap:30px;border-radius:46px;box-shadow:0 7px #805a2921; }
  .look-island .selector { margin-bottom:52px; }
  .look-island .dialogue h2 { font-size:26px;font-weight:1000; }
  .look-island .ground { gap:3px; }
  .look-island .ground svg { width:16px; }
  .look-island .stamps button { flex-direction:column;border-radius:24px;min-height:76px;font-weight:900;gap:4px;box-shadow:inset 0 -4px #633f291a; }
  .look-island .stamps button .glyph { width:24px;height:24px; }
  .look-island .stamps button:first-child { background:#c2edfa;color:#245571; }
  .look-island .stamps button:first-child .glyph { color:#237396;fill:#85d5f8; }
  .look-island .stamps button:nth-child(2) { background:#ffe2a1;color:#784b16; }
  .look-island :is(.recap,.filmstrip,.upcoming,.empty-garden) { width:min(91%,990px);margin:28px auto; }
  .look-island .week button.today { border-radius:40px; }
  @container(max-width:1050px) {
    .console { flex-direction:column;align-items:stretch; }
    .look-pixel .console { gap:8px;padding:14px 20px 20px; }
    .look-island .console { gap:14px; }
    .sky .climate .glyph { display:none; }
  }
  @container(max-width:780px) {
    .look-pixel .mast { min-height:48px; }
    .look-pixel .workspace-identity,.look-island .workspace-identity { padding:9px; }
    .look-pixel .sky time { font-size:11px; }
    .look-pixel .stat { letter-spacing:-.06em; }
    .look-pixel .brand-name { font-size:24px; }
    .look-pixel .brand-flip,.look-pixel .brand-leaf { width:32px;height:40px; }
    .look-pixel.screen-overview main { padding-inline:10px; }
    .sky { align-items:center;flex-direction:column;padding:12px;gap:8px; }
    .sky .climate { width:auto;gap:12px;max-width:100%;justify-content:center; }
    .sky .climate>span { font-size:13px; }
    .sky .climate small { font-size:10px; }
    .sky>div:first-child { display:flex;align-items:center;gap:10px; }
    .sky time { font-size:12px; }
    .look-pixel .sky h1,.look-island .sky h1 { font-size:19px;margin:0; }
    .look-pixel .sky>div,.look-pixel .sky .climate { padding:5px 10px 8px;box-shadow:0 0 0 2px var(--outline),inset 0 -3px #20193630; }
    .look-pixel .scenery:before { background-size:cover; }
    .look-pixel .tag small,.look-pixel .stat { font-size:12px; }
    .look-pixel .tag-head small { font-size:12px; }
    .look-pixel .dialogue h2 { font-size:20px; }
    .look-pixel .console .stamps button { font-size:15px; }
    .look-island .scenery:before { background-size:auto 100%;background-position:92% center; }
    .look-island .sky>div:first-child { rotate:-2deg;border-radius:22px;padding:8px 16px; }
    .look-island .sky .climate { border-radius:22px;padding:8px 16px; }
    .look-island .console { border-radius:28px;padding:14px;margin-top:-30px; }
    .look-island .selector { margin-bottom:30px; }
    .look-island .dialogue h2 { font-size:21px; }
    .look-island .stamps button { border-radius:18px;min-height:62px; }
    .look-island .stamps button .glyph { display:block;width:20px;height:20px; }

  }
  @container(max-width:530px) {
    .look-pixel .console .stamps .glyph:not(.glyph-check),.look-pixel .dialogue .open-details .glyph { display:none; }
    .look-pixel .scenery:before { background-position:37% center; }
    .look-pixel .console .stamps button { font-size:14px;padding-inline:0; }
    .look-pixel .console { padding:16px; }
    .look-island .sky .climate,.sky .climate { gap:6px 9px;padding-inline:9px; }
    .look-island .dialogue .open-details .glyph { display:none; }
    .look-island .stamps button { font-size:12px; }
    .look-pixel .brand-name { font-size:21px; }
    .look-pixel .looks button { grid-template-columns:48px 1fr 18px; }
  }
  .journal-screen { width:min(940px,100%);grid-template-columns:minmax(0,1fr); }
  .journal-screen .page-heading { align-items:center;display:flex; }
  .journal-filters,.type-tabs,.entry-actions,.event-who,.event-extra,.quantity { display:flex;align-items:center;gap:8px;min-width:0; }
  .journal-filters,.entry-actions { justify-content:space-between; }
  .journal-filters { flex-wrap:wrap;gap:12px; }
  .journal-filters select { width:auto;max-width:min(100%,224px); }
  .type-tabs { flex-wrap:wrap;gap:4px; }
  .type-tabs select { max-width:110px; }
  .type-tabs button { display:flex;align-items:center;justify-content:center;gap:5px;border:none;border-radius:var(--radius-control);background:var(--surface-2);min-height:44px;padding:4px 12px;font-weight:700; }
  .type-tabs button[aria-pressed=true] { color:var(--action-ink);background:var(--action-bg); }
  .type-tabs .glyph { width:16px;height:16px; }
  .journal-history { min-width:0; }
  .journal-history h2 { margin:24px 0 6px;display:flex;align-items:baseline;gap:10px;font-size:19px; }
  .journal-history h2 small { color:var(--muted);font:700 13px var(--round); }
  .journal-entry { border-bottom:1px solid var(--line);min-width:0; }
  .event-line { width:100%;display:grid;grid-template-columns:52px 36px minmax(100px,23%) minmax(0,1fr) auto;align-items:center;padding:11px 6px;gap:12px;background:none;border:0;text-align:left;min-height:66px; }
  .event-line:hover,.event-line[aria-expanded=true] { background:var(--surface); }
  .event-line time { font:700 13px var(--round);color:var(--muted); }
  .event-icon { display:grid;place-items:center;width:34px;height:34px;background:var(--surface-2);border-radius:var(--radius-control); }
  .event-who .buddy { width:28px; }
  .event-who b,.event-what span { overflow:hidden;white-space:nowrap;text-overflow:ellipsis; }
  .event-what { display:flex;align-items:center;gap:12px;min-width:0; }
  .event-what b { flex-shrink:0;max-width:65%; }
  .event-what span { font:600 14px var(--round);color:var(--muted); }
  .event-extra img { width:38px;height:38px;border-radius:8px;object-fit:cover; }
  .event-extra .glyph-arrow { rotate:90deg;width:16px;color:var(--muted); }
  .event-extra .glyph-clock { color:var(--accent); }
  .event-line[aria-expanded=true] .glyph-arrow { rotate:-90deg; }
  .entry-copy { display:grid;gap:10px;min-width:0;padding:10px 18px 12px;background:var(--surface); }
  .entry-copy p { white-space:pre-wrap;color:var(--text); }
  .entry-copy dl { display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px; }
  .entry-copy summary { cursor:pointer;font-size:13px;color:var(--muted); }
  .entry-actions .quiet { min-height:44px; }
  .quantity { align-items:end;flex-wrap:wrap; }
  .quantity label { flex:1;min-width:100px; }
  .quantity button { font-size:12px; }
  .journal-entry.compact { border:0; }
  .compact .event-line { grid-template-columns:120px 36px minmax(90px,23%) 1fr auto; }
  .empty-journal { min-height:160px; }
  @container(max-width:1050px) {
    .look-island .party { padding-inline:8%; }
    .look-island .actor,.actor { width:min(46%,292px); }
    .type-tabs { flex:1 0 100%; }
  }
  @container(max-width:780px) {
    .scenery { min-height:425px; }
    .look-island .scenery { min-height:446px; }
    .look-island .party,.party { padding:55px 10px 18px;gap:12px; }
    .look-island .party { padding-bottom:51px; }
    .look-island .actor,.actor { width:min(49%,272px); }
    .look-pixel .buddy,.look-island .buddy { width:clamp(72px,21cqw,100px); }
    .look-island .actor .tag,.look-pixel .actor .tag { padding:8px 10px 10px;gap:4px; }
    .tag-head b { font-size:19px; }
    .tag .strain { font-size:14px; }
    .tag-head small,.phase-now small,.phase-now,.tag .stat,.tag .drink { font-size:12px; }
    .tag .stat { padding-top:4px; }
    .tag .drink span:not(.glyph) { display:none; }
    .look-pixel .phase-now,.look-pixel .tag .drink,.look-pixel .tag .stat { font-size:13px; }
    .look-pixel .event-who b { font:700 14px var(--round); }
    .event-what b { max-width:76%; }
    .tag .drink .glyph,.phase-now .glyph { width:14px;height:14px; }
    .look-island .actor[aria-pressed=true] .figure:before { top:-22px;width:13px;height:13px;border-width:2px; }
    .figure .reward { width:22px;height:22px;right:-12%; }
    .dialogue h2 small { font-size:13px; }
    .latest-line { font-size:12px; }
    .guide { padding:4px 10px;gap:4px; }
    .guide button,.guide strong,.look-pixel .guide button { font-size:14px;gap:4px; }
    .look-island .guide { padding-inline:0; }
    .activity-week { gap:3px; }
    .activity-week button { font-size:11px;min-height:66px; }
    .marks .glyph { width:13px;height:13px; }
    .week { margin-top:14px; }
    .week h2 { font-size:17px; }
    .type-tabs { display:grid;grid-template-columns:repeat(5,minmax(0,1fr)) 100px; }
    .type-tabs button { display:grid;font:800 12px var(--round);justify-items:center;gap:2px;padding:6px 1px; }
    .type-tabs select { padding:3px;width:100%;font-size:12px; }
    .journal-filters { display:grid;grid-template-columns:minmax(0,1fr); }
    .journal-filters>select { width:100%;max-width:100%; }
    .journal-history h2 { margin:16px 0 4px; }
    .event-line,.compact .event-line { grid-template-columns:36px minmax(0,1fr) auto;gap:3px 8px;padding:10px 3px; }
    .event-line time { grid-area:1/3;justify-self:end; }
    .event-icon { grid-area:1/1/3; }
    .event-extra { grid-area:2/3;justify-self:end; }
    .event-extra img { width:24px;height:24px; }
    .event-who { grid-area:1/2; }
    .event-who .buddy { display:none; }
    .event-who b { font:700 12px var(--round);color:var(--muted); }
    .event-what { grid-area:2/2;gap:6px; }
    .event-what span { font-size:13px; }
    .entry-copy { padding:10px; }
  }
  @container(max-width:540px) {
    .actor .tag .phase-now small { display:none; }
    .tag .strain { font-size:13px; }
    .tag-head b { font-size:17px; }
    .look-pixel .actor .tag,.look-island .actor .tag { padding-inline:7px; }
    .dialogue h2 small { display:none; }
    .change { font-size:12px; }
    .look-pixel .console .latest-line .glyph { display:inline-grid; }
    .tag .drink { gap:4px; }
    .look-island .tag .drink span:not(.glyph) { display:inline; }
    .look-island .tag .drink { flex-wrap:wrap; }
    .look-pixel .party { padding-inline:8px;gap:11px; }
    .type-tabs { display:contents; }
    .type-tabs select { grid-row:1;max-width:none; }
    .journal-filters { grid-template-columns:repeat(5,minmax(0,1fr));gap:6px; }
    .journal-filters>select { grid-column:1/4; }
    .type-tabs select { grid-column:4/6; }
    .activity-week b { font-size:14px; }
    .look-pixel .stamp.marked .glyph-check { top:0;right:0;width:10px!important;height:10px!important; }
    .look-pixel .guide .glyph { width:16px;height:16px; }
    .guide strong,.guide button,.look-pixel .guide button { font-size:13px; }
    .compact .event-line time { font-size:11px; }
    .event-what b { font-size:13px; }
  }
  @container(max-width:370px) {
    .guide .glyph,.look-pixel .dialogue .open-details .glyph { display:none; }
    .look-pixel .stat>i { display:none; }
    .look-pixel .stat { justify-content:space-between; }
    .tag-head small { font-size:11px; }
    .look-island .tag .drink span:not(.glyph) { display:none; }
    .tag .strain { font-size:12px; }
    .look-pixel .console .stamps button { font-size:13px; }
    .marks .glyph { width:12px;height:12px; }
  }
  /* Different source rows have different headroom. Align feet and pot bases. */
  .look-pixel .buddy:not([data-growth=leaves]) { background-image:url("${art("sprouts-stages.webp")}");background-size:400% 400%; }
  .look-island .buddy:not([data-growth=leaves]) { background-image:url("${art("garden-stages.webp")}");background-size:400% 400%; }
  .buddy[data-growth=seed] { background-position-y:0; }
  .buddy[data-growth=young] { background-position-y:33.33%; }
  .buddy[data-growth=bloom] { background-position-y:66.67%; }
  .buddy[data-growth=jar] { background-position-y:100%; }
  .buddy[data-growth=neutral] { background-position-y:33.33%;filter:grayscale(.8); }
  .look-island .buddy[data-growth=seed] { background-size:400% 442%;background-position-y:0; }
  .look-island .buddy[data-growth=young],.look-island .buddy[data-growth=neutral] { background-size:400% 435%;background-position-y:30.6%; }
  .look-island .buddy[data-growth=bloom] { background-size:400% 333%;background-position-y:67.2%; }
  .look-island .buddy[data-growth=jar] { background-size:400% 444%; }
  .figure .buddy { transform-origin:50% 95%; }
  .figure .buddy[data-growth=seed] { transform:scale(.76); }
  .figure .buddy[data-growth=young] { transform:scale(.88); }
  .figure .buddy[data-growth=bloom] { transform:scale(1.09); }
  .look-pixel .actor[aria-pressed=true] .figure .buddy:before { display:none; }
  .look-pixel .actor[aria-pressed=true] .figure:before { background:#ffdf72;filter:drop-shadow(0 3px #241b36); }
  .stage-target .buddy { width:52px;margin:0 auto 4px; }
  .lifecycle-rail .stage-target { text-align:center; }
  .collection { width:min(720px,100%); }
  .evolution,.companions { display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;align-items:end;padding:18px; }
  .evolution>*,.companions button { display:grid;justify-items:center;gap:6px;padding:8px 0;font-size:14px;border:2px solid transparent;border-radius:var(--radius-control); }
  .evolution .buddy,.companions .buddy { width:min(95%,92px); }
  .evolution .later .buddy { filter:saturate(.5);opacity:.68; }
  .evolution .now,.companions button[aria-pressed=true] { border-color:var(--accent);background:var(--surface-2); }
  .evolution small,.achievement small { display:block;color:var(--muted);font:700 12px var(--round); }
  .companions { grid-template-columns:repeat(4,minmax(0,1fr));padding:0; }
  .companions button { background:var(--bg); }
  .achievements { padding:8px 24px 24px; }
  .achievements>p { font:600 14px var(--round);margin-block:8px; }
  .achievements>div { display:grid;grid-template-columns:1fr 1fr;gap:0 20px; }
  .achievement { display:flex;align-items:center;gap:10px;padding-block:12px;border-top:1px solid var(--line); }
  .achievement strong { margin-left:auto;font:800 13px var(--round); }
  .achievement .glyph { color:var(--muted); }
  .achievement.earned .glyph,.achievement.earned strong,.album-link .glyph { color:var(--accent); }
  .look-island.theme-light .album-link .glyph { color:#9c5716; }
  .guide .album-link { margin-left:auto; }
  .guide { flex-wrap:wrap;gap:6px; }
  @container(max-width:600px) {
    .guide>strong,.guide .album-link,.look-pixel .guide button,.guide button { font-size:12px;padding:0; }
    .guide .glyph { width:14px;height:14px; }
    .guide>strong { margin-right:0; }
    .guide .album-link { margin:auto; }
    .guide [data-action=start-round] .glyph { display:none; }
    .evolution { padding:10px 4px;gap:2px; }
    .evolution>* { font-size:10px;overflow-wrap:anywhere; }
    .evolution b { font:800 10px var(--round); }
    .evolution small { font-size:9px; }
    .stage-target .buddy { width:85%;max-width:48px; }
    .achievements { padding:12px; }
    .achievements>div { grid-template-columns:1fr; }
    .achievement { padding:7px 0; }
    .collection>footer { padding-inline:10px; }
    .collection>footer button { font-size:13px;padding:6px 10px; }
  }
  .setup-button { position:relative;background:transparent;color:var(--text); }
  .setup-button b { position:absolute;right:2px;top:3px;background:#ffb450;color:#231932;font:900 12px/16px var(--round);width:16px;border-radius:50%; }
  .setup-form { font:650 14px/1.35 var(--round);gap:13px; }
  .setup-form h3 { font-family:var(--headline); }
  .enable-door { display:flex;align-items:center;gap:12px; }
  .enable-door input { width:20px;min-height:20px;accent-color:var(--accent); }
  .rule-numbers { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px; }
  .source-line,.source-group header { display:flex;align-items:center;gap:12px;justify-content:space-between; }
  .source-line { border-top:1px solid var(--line);padding:10px 0; }
  .source-line small,.binding-list small { display:block;overflow-wrap:anywhere; }
  .source-line strong { text-align:right; }
  .setup-form .caution,.binding-list .caution { color:var(--danger); }
  .setup-form :is(select,input),.source-line>* { min-width:0; }
  @container(max-width:410px) {
    .topbar-actions { gap:0; }
    .topbar .theme-toggle,.topbar .look-button,.topbar .setup-button,.topbar .primary { width:39px;min-height:44px; }
    .topbar { padding-inline:8px; }
    .brand-name,.look-pixel .brand-name { font-size:19px; }
    .rail-brand { gap:4px; }
    .setup-form { padding:16px; }
  }
  @container(max-width:350px) {
    .look-pixel .rail-brand .brand-name,.look-island .rail-brand .brand-name { font-size:17px; }
    .brand-leaf,.brand-flip,.look-pixel .brand-flip,.look-pixel .brand-leaf { width:26px;height:30px; }
  }
  .sky .climate { flex-wrap:wrap;justify-content:center;max-width:100%; }
  .custom-stage { padding:14px 18px 0; }
  .look-pixel .collection .overline,.look-pixel .achievements h3,.look-pixel .album-link { font-family:var(--round); }
  .collection .achievement strong { font-size:15px; }
  .app .album-link { font-family:var(--round); }
  .app .achievement.earned .glyph { color:var(--accent-strong); }
  @container(max-width:450px) {
    .guide>strong,.guide .album-link,.look-pixel .guide button,.guide button { font:800 12px var(--round); }
    .guide .glyph { display:none; }
    .app .guide .album-link .glyph { display:inline-grid; }
    .app .guide { gap:3px;padding-inline:5px; }
    .app .guide>strong { font-size:11px; }
    .app .guide [data-action=stop-round] { padding-inline:2px; }
  }
  .evolution>button { background:transparent; }
  .evolution>button:hover { background:var(--surface-2);border-color:var(--accent); }
  .evolution>button:hover .buddy { filter:none;opacity:1; }
  .album-tip { padding:0 12px 10px;text-align:center;font:650 13px var(--round); }
  .change-preview { display:grid;grid-template-columns:1fr 30px 1fr;align-items:center;text-align:center; }
  .change-preview>div { display:grid;justify-items:center;gap:8px;overflow-wrap:anywhere; }
  .change-preview .buddy { width:min(90%,125px); }
  .change-preview .glyph { color:var(--accent);width:30px;height:30px; }
  .meter { display:block;position:relative;background:var(--track,#a294b1);height:9px;min-width:24px;flex:1;margin:7px 2px;box-shadow:inset 0 0 0 1px #100f2138; }
  .meter i { position:absolute;top:0;bottom:0;background:#38bb74; }
  .meter b { position:absolute;top:50%;width:5px;height:15px;translate:-50% -50%;background:#fff;box-shadow:0 0 0 2px #19172c; }
  .range-out .meter b { background:#ff8a43; }
  .look-island .meter,.look-island .meter i,.look-island .meter b { border-radius:12px; }
  .actor .meter { --track:#b9b298;min-width:16px;margin-block:4px; }
  .actor .meter b { width:3px;height:12px; }
  .sky .climate { border:0;display:grid;grid-template-columns:minmax(0,1fr);padding:12px 16px;gap:8px;max-width:min(780px,75%);text-align:left; }
  .sky .climate-title { display:flex;align-items:center;width:100%;gap:8px; }
  .sky .climate-title strong { margin-left:auto;display:flex;align-items:center;gap:4px;font-size:13px; }
  .sky .climate-title .glyph { width:16px;height:16px;display:inline-grid; }
  .sky .climate-values { display:flex;flex-wrap:wrap;gap:14px;align-items:start; }
  .climate-values>span { display:flex;flex-direction:column;align-items:stretch;min-width:82px;flex:1; }
  .climate-values>span b { font-size:15px;white-space:nowrap; }
  .climate-values .meter { flex:none; }
  .climate .reading-state { font-size:11px; }
  .look-pixel .sky .climate .range-good,.look-pixel .sky .climate .range-good small { color:#8ef3ae; }
  .look-pixel .sky .climate :is(.range-out,.range-fault) { color:#ffbc7b; }
  .look-island .sky .climate .range-good { color:#116347; }
  .look-island .sky .climate :is(.range-out,.range-fault) { color:#9c3811; }
  .look-island .sky .climate { --track:#d8d1b3;border-radius:26px; }
  .look-island .sky .climate .glyph { color:inherit; }
  .climate .range-plain .reading-state { opacity:.78; }
  .setup-modal { width:min(680px,100%); }
  .setup-modal>header { padding:10px 20px;min-height:60px; }
  .setup-heading { display:grid;place-items:end center;min-height:108px;padding:12px; }
  .look-island .setup-heading { background:url("${art("island.webp")}") center 46%/cover; }
  .look-pixel .setup-heading { background:url("${art("pixel.webp")}") center 40%/cover; }
  .style-switch,.check-tabs,.status-banner { display:flex;align-items:center;gap:5px; }
  .style-switch { background:var(--surface);padding:5px;border-radius:var(--radius-control);box-shadow:0 4px #17112544; }
  .check-tabs { padding:10px 16px 0; }
  .style-switch button,.check-tabs button { border:none;background:transparent;font-weight:800;border-radius:var(--radius-control);min-height:40px;padding:6px 12px; }
  .style-switch button[aria-pressed=true] { background:var(--action-bg);color:var(--action-ink); }
  .check-tabs button { flex:1;color:var(--muted); }
  .check-tabs button[aria-pressed=true] { background:var(--surface-3);color:var(--text); }
  .look-pixel .setup-modal :is(h2,h3,.style-switch button,.check-tabs button,.source-group header,.status-banner b) { font-family:var(--pixel); }
  .look-pixel .setup-modal h2 { font-size:24px; }
  .look-pixel .setup-modal .check-tabs button[aria-pressed=true] { box-shadow:inset 0 -3px var(--accent); }
  .look-island .setup-modal .source-group { padding:10px 16px 16px;border-radius:23px;background:var(--bg); }
  .look-island .setup-form .meter { --track:#bdb9a4; }
  .setup-form { padding-top:14px; }
  .status-banner { gap:8px; }
  .status-banner .quiet { margin-left:auto; }
  .range-good .reading-state,.readout.range-good>div>b,.status-banner.range-good>b { color:var(--accent-strong); }
  .theme-dark .readout.range-good>div>b,.theme-dark .status-banner.range-good>b { color:#94efad; }
  .theme-light .readout.range-good>div>b,.theme-light .status-banner.range-good>b { color:#116347; }
  .readout:is(.range-out,.range-fault)>div>b,.status-banner.range-out>b { color:var(--danger); }
  .meter-list { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 22px; }
  .readout { padding-top:10px;display:grid;align-content:start;border-top:1px solid var(--line); }
  .readout>div { display:flex;align-items:center;justify-content:space-between;gap:4px; }
  .readout b,.readout small { font-size:12px; }
  .readout .source-id { color:var(--muted);overflow-wrap:anywhere; }
  .readout .meter { height:10px;flex:none;margin-block:10px; }
  .readout strong { font-size:17px; }
  .limit { display:grid;grid-template-columns:minmax(0,1.3fr) repeat(2,minmax(0,1fr)) auto;gap:10px;align-items:end;margin-top:8px; }
  .limit strong { align-self:center;overflow-wrap:anywhere; }
  .limit .quiet { font-size:12px;min-height:44px; }
  .empty-scene .welcome { padding:20px;display:flex;align-self:end;justify-self:center;gap:16px;align-items:center;margin:32px 16px;background:var(--surface);border-radius:var(--radius-work); }
  .empty-scene .welcome h2 { margin-bottom:12px; }
  .empty-scene .welcome .quiet { margin-left:12px; }
  .empty-scene .buddy { width:82px; }
  .look-pixel .welcome { box-shadow:0 0 0 4px var(--outline),inset 0 0 0 3px #8f7cab; }
  @container(max-width:780px) {
    .sky .climate { width:100%;max-width:100%;gap:6px; }
    .sky .climate-values { gap:7px;display:grid;grid-template-columns:repeat(auto-fit,minmax(68px,1fr)); }
    .climate-values>span { min-width:0; }
    .climate-values>span b { font-size:13px; }
    .sky .climate-title,.sky .climate-title strong { font-size:12px; }
    .sky .climate-title small { display:none; }
    .sky .climate .reading-state { font-size:10px; }
    .empty-scene .welcome { padding:15px; }
    .empty-scene .welcome .quiet { display:flex;margin:6px 0 0; }
    .setup-form .meter-list { grid-template-columns:minmax(0,1fr); }
    .limit { grid-template-columns:1fr 1fr auto;gap:6px; }
    .limit strong { grid-column:1/-1; }
    .check-tabs button { font-size:13px;padding:4px 6px; }
  }
  .look-island .sky .climate { color:#584029;background:#fff9dd;box-shadow:0 5px #85472e30; }
  .sky .climate-values>span { gap:3px; }
  .sky .climate-values .meter { margin-block:5px; }
  .sky .climate-values .reading-state { color:inherit; }
  .status-banner .quiet { flex-shrink:0; }
  .readout { grid-template-columns:minmax(0,1fr); }
  .sky button.climate:focus-visible { outline:4px solid var(--focus); }
  @container(max-width:780px) {
    .sky .climate-values:has(.meter) .range-plain { display:none; }
    .sky .climate-values { gap:8px;grid-template-columns:repeat(auto-fit,minmax(78px,1fr)); }
    .sky .climate-values>span { flex-direction:row;align-items:center;flex-wrap:wrap;justify-content:space-between; }
    .sky .climate-values .meter { flex:0 0 calc(100% - 6px); }
    .sky .climate-values .reading-state { display:none; }
    .sky .climate-values .range-out .reading-state,.sky .climate-values .range-fault .reading-state { display:block; }
    .sky .climate-values .range-fault b { white-space:normal; }
    .look-island .sky { padding:12px; }
    .look-island .sky .climate,.look-pixel .sky .climate { padding:8px 11px; }
    .look-island .party,.party { padding-top:45px; }
    .sky .climate-title small { display:block; }
    .sky .climate-title strong { font-size:11px; }
    .sky .climate-title { flex-wrap:wrap; }
    .sky .climate-values b { font-size:12px; }
    .sky .climate-title .glyph { width:14px;height:14px; }
  }
  @container(max-width:375px) {
    .sky .climate-title small { display:none; }
    .sky .climate-values>span { flex-direction:column;align-items:stretch; }
    .sky .climate-values .meter { flex:none; }
    .empty-scene .buddy { width:58px; }
    .welcome h2 { font-size:16px; }
    .welcome button { font-size:12px; }
  }
`;
