import { memoryStyles } from "./plantrun-panel-memory-styles.js?v=0.10.0";

export const bookStyles = `
  /* Journal, archive and plant pages share the same landscape and signs. */
  .app:is(.screen-run,.screen-journal,.screen-archive) main { padding-top:14px; }
  .app main { scrollbar-gutter:stable; }
  .book-cover,.finish-scene,.cast,.trail,.phase-tools,.archive-list footer,.totals,.totals>span,.plan-add { display:flex;align-items:center;gap:12px; }
  .book-cover,.trail,.phase-tools,.archive-list footer { justify-content:space-between; }
  .book-cover,.plant-book,.archive-list article { border-radius:var(--radius-work);overflow:hidden;background:var(--surface);border:1px solid var(--line); }
  .book-cover { min-height:138px;padding:12px 26px;gap:14px;margin-bottom:18px;position:relative; }
  .app .book-cover,.app .lifecycle-rail { background-position:50% 63%; }
  .app .archive-screen .book-cover { background-position:50% 36%; }
  .book-cover>div:first-child,.finish-scene>div,.change-preview b,.stage-target>span:last-child,.book-cover .primary { color:#2b2041;background:#fff9de;box-shadow:0 0 0 3px #241b36,inset 0 -4px #d6bc9a,4px 5px #241b36;padding:10px 18px 13px;font-weight:800; }
  .look-pixel :is(.book-cover,.plant-book,.archive-list article) { border:4px double var(--line); }
  .book-cover h1 { font-size:32px;margin:0 0 2px; }
  .book-cover>div:first-child { min-width:154px;font-size:14px; }
  .book-cover .primary,.stage-target.current>span:last-child { background:#ffdf72; }
  .look-island :is(.book-cover>div:first-child,.finish-scene>div,.change-preview b,.stage-target>span:last-child,.book-cover .primary) { border-radius:22px;box-shadow:0 4px 0 #74482144;background:#fff9df;color:#543d2b; }
  .look-island :is(.book-cover .primary,.stage-target.current>span:last-child) { background:#11664f;color:white;box-shadow:0 0 0 3px #fff9df; }
  .cast { align-items:end;align-self:end; }
  .cast .buddy { width:80px;filter:drop-shadow(0 4px 2px #271c2744); }
  .book-cover .reset-day { display:inline-flex;align-items:center;gap:6px;padding:0;color:inherit;background:none;font:inherit; }
  .journal-screen .activity-week { gap:5px;margin:12px 0 0; }
  .journal-history h2 { gap:12px; }
  .journal-history h2:after { content:"";flex:1;height:1px;background:var(--line); }
  .journal-history article { background:var(--surface);border-bottom-color:var(--line); }
  .journal-history h2+article { border-radius:var(--radius-group) var(--radius-group) 0 0; }
  .journal-history article:has(+h2),.journal-history article:last-child { border-radius:0 0 var(--radius-group) var(--radius-group);border-bottom:0; }
  .journal-history h2+article:is(:has(+h2),:last-child) { border-radius:var(--radius-group); }
  .journal-history .event-line { padding-inline:16px;border-radius:inherit; }
  .journal-history .event-line:is(:hover,[aria-expanded=true]) { background:var(--surface-2); }
  .event-icon.kind-drop { color:#154666;background:#aee8ff; }
  .event-icon.kind-inspect { color:#164e35;background:#b8efa7; }
  .event-icon.kind-pen { color:#724024;background:#ffcd94; }
  .event-icon.kind-camera { color:#542c70;background:#e6c6ff; }
  .event-extra .glyph-arrow { transition:rotate .16s ease; }
  .entry-copy { border-radius:inherit;font-family:var(--round); }
  .empty-journal,.system-state,.empty-garden { border:0;background:var(--surface);min-height:240px; }
  :is(.empty-journal,.system-state,.empty-garden)>.glyph { color:var(--accent-strong);width:38px;height:38px; }
  .archive-screen { width:min(940px,100%);grid-template-columns:minmax(0,1fr); }
  .archive-list { gap:18px;border:0;grid-template-columns:minmax(0,1fr); }
  .archive-list article .keepsake { grid-template-columns:154px minmax(0,1fr) 24px;gap:24px;padding:16px 22px 16px 16px; }
  .archive-list .archive-photo { width:100%;height:148px;overflow:hidden;border-radius:var(--radius-group); }
  .archive-list .archive-photo .buddy { height:122px; }
  .archive-photo .portrait.avatar { background:transparent; }
  .archive-list .archive-label { min-width:0;grid-template-columns:minmax(0,1fr);font:700 15px var(--round); }
  .archive-label strong { font:800 28px/1.1 var(--headline); }
  .keepsake:hover strong { text-decoration:underline; }
  .archive-list footer { padding:8px 20px;border-top:1px solid var(--line); }
  .archive-list footer p { font:600 15px/1.4 var(--round); }
  .archive-list footer button { margin-left:auto;flex-shrink:0;min-height:44px; }
  .totals { margin-top:10px;flex-wrap:wrap;gap:6px 18px;font-size:14px; }
  .totals>span { gap:6px; }
  .totals .glyph { color:var(--accent-strong);width:16px;height:16px; }
  .totals b { color:var(--accent-strong); }
  .run-workspace { gap:18px;grid-template-columns:minmax(0,1fr); }
  .trail { margin-block:-8px; }
  .trail button,.phase-tools button,.fact-actions button,.run-footer button { min-height:44px; }
  .workspace-identity { grid-template-columns:84px minmax(0,1fr) auto;gap:16px;padding:13px 22px; }
  .app .workspace-photo { width:84px;height:84px; }
  .workspace-photo .portrait small { inset:auto 0 0;padding:2px;text-align:center; }
  .plant-book .workspace-identity>div { gap:3px; }
  .workspace-identity h1 { margin:0; }
  .workspace-identity p,.phase-tools p,.outcome p,.facts-strip dl { font:600 14px/1.45 var(--round); }
  .plant-book .lifecycle-rail { margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(126px,100%),1fr));gap:10px 4px;align-items:start;padding:14px 8px; }
  .app .stage-target { grid-template-columns:minmax(0,1fr);background:transparent;text-align:center;display:grid;grid-template-rows:auto 1fr;justify-items:center;gap:6px;min-width:0;padding:4px 0 8px;border:0; }
  .app .stage-target .stage-name { max-width:100%;text-align:start; }
  .app .stage-target>span:last-child { min-width:0;max-width:100%;display:flex;align-items:center;justify-content:center;gap:4px;padding:7px 10px 9px;min-height:32px;font-size:14px; }
  .stage-target .glyph { width:14px;height:14px; }
  .stage-target .buddy { width:78px;margin:0;transition:translate .18s ease; }
  .stage-target.future .buddy { filter:saturate(.38); }
  .stage-target.current .buddy,.stage-target:hover .buddy { translate:0 -6px;filter:drop-shadow(0 4px 1px #37230c44); }
  .stage-target:focus-visible { outline:3px solid white;outline-offset:-3px; }
  .phase-tools { padding:3px 20px;align-items:start;flex-wrap:wrap;gap:0 16px; }
  .phase-tools .extras { margin:0;border:0; }
  .phase-tools>span { margin-left:auto;color:var(--muted);font:700 14px/44px var(--round); }
  .outcome { padding:12px 22px;border-top:1px solid var(--line); }
  .outcome h2 { font-size:18px;display:inline;margin-right:12px; }
  .outcome strong { color:var(--accent-strong); }
  .app .recorder-workspace { grid-template-columns:264px minmax(0,1fr); }
  .app .environment-list { grid-template-columns:minmax(0,1fr);padding:10px; }
  .app .environment-row { grid-template-columns:20px minmax(0,1fr) auto;min-height:57px;padding:8px;gap:8px; }
  .app .environment-row b { grid-column:auto; }
  .environment-row.selected { box-shadow:inset 4px 0 var(--accent); }
  .app .chart-panel { padding:16px 20px; }
  .chart-heading { min-height:88px;align-items:center; }
  .chart-heading h2 { font-size:22px; }
  .chart-heading .current-reading { gap:2px; }
  .chart-wrap,.chart-state { height:192px;margin:10px 0 0; }
  .chart-wrap { display:grid;grid-template-columns:auto minmax(0,1fr);grid-template-rows:minmax(0,1fr) 22px;gap:4px 10px;border:0; }
  .plot-axis,.plot-times { color:var(--muted);display:flex;justify-content:space-between;font:700 12px var(--round); }
  .plot-axis { flex-direction:column;text-align:right; }
  .plot-axis:has(span:only-child) { justify-content:center; }
  .plot-times { grid-column:2; }
  .target-zone { fill:#54c17c;opacity:.22; }
  .app .chart-context { grid-template-columns:repeat(auto-fit,minmax(98px,1fr));gap:12px 6px;border-top:1px solid var(--line);padding-top:12px; }
  .chart-context span { border:0;padding:0;font:700 14px var(--round);color:var(--text);align-content:start; }
  .chart-context b,.facts-strip dt { font:700 12px var(--round);color:var(--muted);letter-spacing:0;text-transform:none; }
  .app .facts-strip>header { display:grid;grid-template-columns:1fr auto;align-items:center; }
  .facts-strip .overline { grid-column:1/-1; }
  .facts-strip dl { margin-top:12px; }
  .facts-strip dd { font-size:15px; }
  .latest-entry,.facts-strip { padding:18px 22px; }

  /* Keep the actions outside the scrolling content of each editor. */
  .app .sheet,.app .journal-drawer,.app .collection,.app .world-picker { width:min(708px,100%);max-height:100%;display:grid;grid-template-rows:auto minmax(0,1fr) auto;grid-template-columns:minmax(0,1fr);overflow:hidden; }
  .app :is(.sheet,.journal-drawer,.collection,.world-picker)>:is(header,footer) { padding:12px 20px;min-height:68px;gap:12px; }
  .app :is(.sheet,.journal-drawer,.collection,.world-picker)>:is(.confirm-body,.drawer-body,.album-body,.looks) { overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable;align-content:start; }
  .app .sheet .confirm-body,.app .drawer-body { grid-auto-rows:max-content;grid-template-columns:minmax(0,1fr);padding:20px 24px;gap:16px; }
  .sheet .confirm-body,.drawer-body,.compact-modal .confirm-body { font:600 15px/1.4 var(--round);overflow-wrap:anywhere; }
  .sheet .field,.journal-drawer .field { font:800 14px/1.25 var(--round);color:var(--text); }
  .sheet .field input,.journal-drawer .field input,.sheet select,.journal-drawer select,.journal-drawer textarea { font:600 16px/1.3 var(--round); }
  .paired-fields,.journal-subject,.write-kind,.binding-now { display:grid;gap:14px;grid-template-columns:repeat(2,minmax(0,1fr));align-items:center; }
  .paired-fields .field:nth-child(3) { grid-column:1/-1; }
  .app .drawer-layer { grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr);place-items:center;padding:20px; }
  .app .journal-drawer { height:min(772px,100%);border:2px solid var(--line);border-radius:var(--radius-work); }
  .app .drawer-body { gap:12px; }
  .journal-subject { grid-template-columns:136px minmax(0,1fr) minmax(224px,1fr); }
  .journal-subject .panorama { display:grid;place-items:center;height:108px;border-radius:var(--radius-group); }
  .journal-subject .buddy { width:70px; }
  .journal-subject .glyph { color:#372749;background:#fff8df;border-radius:var(--radius-control);padding:10px;width:54px;height:54px; }
  .write-kind { grid-template-columns:repeat(4,minmax(0,1fr));gap:6px; }
  .write-kind .secondary,.write-kind select { min-width:0;padding:4px;min-height:48px;font-weight:800; }
  .write-kind button[aria-pressed=true],.write-kind .picked { background:var(--action-bg);color:var(--action-ink); }
  .write-note { display:grid;height:170px;gap:8px;grid-template-rows:minmax(0,1fr); }
  .write-note:has(.quantity) { grid-template-rows:auto minmax(0,1fr); }
  .write-note>.field { grid-template-rows:auto 1fr; }
  .write-note textarea { height:100%;resize:none; }
  .journal-drawer .journal-media { gap:4px;border:0;padding:0; }
  .journal-drawer .attachment-upload { min-height:44px;font-size:14px; }
  .journal-drawer details { margin:0;padding:0; }
  .journal-drawer .extras summary,.sensor-sheet summary { line-height:1.35;padding:12px 0;font:800 14px/1.4 var(--round); }
  .journal-drawer .extras .glyph { margin-right:6px; }
  .app .journal-drawer>footer>span { font:700 13px var(--round); }
  .journal-drawer>footer .primary { min-width:164px; }
  .app .sensor-sheet { height:min(624px,100%); }
  .sensor-sheet .journal-subject { grid-template-columns:136px repeat(2,minmax(0,1fr)); }
  .binding-now { grid-template-columns:auto minmax(0,1fr) auto;background:var(--surface-2);border-radius:var(--radius-group);padding:16px;min-height:88px; }
  .binding-now>.glyph,.binding-now strong { color:var(--accent-strong);font-size:20px; }
  .binding-now small,.plan-row small { display:block; }
  .binding-now>div { min-width:0; }
  .binding-now>strong { max-width:18ch; }
  .app .collection .custom-stage { overflow-wrap:anywhere; }
  .trail .back-button { min-width:0;width:auto; }
  .trail .back-button span:not(.glyph) { display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden; }
  .trail .quiet { flex-shrink:0; }
  .binding-now .caution { grid-column:1/-1; }
  .sensor-sheet .sensor-create-row { grid-template-columns:minmax(0,1fr) auto;border-top:1px solid var(--line);padding-block:10px; }
  .sensor-sheet .sensor-create-row small { display:block; }
  .sensor-sheet .sensor-create-row button { min-height:44px; }
  .app .plan-sheet { height:min(698px,100%); }
  .app .plan-sheet .confirm-body { gap:6px; }
  .plan-row { padding-block:6px;border-bottom:1px solid var(--line); }
  .plan-row>span:first-child { width:24px;color:var(--muted); }
  .plan-row .buddy { width:42px; }
  .plan-row button { width:44px;height:44px;flex-shrink:0; }
  .plan-row [data-step="-1"] .glyph { rotate:-90deg; }
  .plan-row [data-step="1"] .glyph { rotate:90deg; }
  .plan-add { margin-top:10px; }
  .change-preview,.finish-scene { padding:20px;justify-content:center;gap:26px;border-radius:var(--radius-group); }
  .change-preview>div { min-width:0; }
  .change-preview>.glyph { background:#fff8dd;color:#392744;width:42px;height:42px;padding:8px;border-radius:var(--radius-control); }
  .finish-scene .buddy { width:100px; }
  .finish-scene>div { display:grid;gap:4px;min-width:0; }
  .finish-scene b { font-size:22px; }
  .step-sheet>header>div { min-width:0;overflow-wrap:anywhere; }
  .step-sheet>header .overline { white-space:nowrap;overflow:hidden;text-overflow:ellipsis; }
  .app .looks { display:grid;padding:20px;gap:16px;grid-template-columns:1fr 1fr; }
  .app .looks button { grid-template-columns:minmax(0,1fr) 24px;align-content:start;align-items:start;gap:12px;padding:10px; }
  .looks .sample { display:flex;align-items:end;justify-content:center;grid-column:1/-1;height:152px;gap:6px;padding-bottom:14px; }
  .sample .buddy { width:82px; }
  .sample.pixel { border-radius:0; }
  .looks button:first-child b { font:800 21px var(--pixel); }
  .looks button:last-child b { font:900 20px var(--round); }
  .looks button>.glyph { color:var(--accent-strong); }
  .app .collection { width:min(760px,100%); }
  .collection .evolution { margin:18px;border-radius:var(--radius-group);padding:14px 6px; }
  .collection .evolution>* { color:#2b2041;gap:2px;border:0;background:transparent; }
  .evolution b,.evolution small { width:92%;background:#fff8df;font:800 14px var(--round);padding:4px 2px; }
  .evolution small { margin-top:-2px;color:#543d2b;font-size:12px;padding-top:0; }
  .evolution .now :is(b,small) { background:#ffdf72; }
  .look-island .evolution b { border-radius:14px 14px 0 0; }
  .look-island .evolution small { border-radius:0 0 14px 14px; }
  .look-island .evolution .now :is(b,small) { color:white;background:#126957; }
  .collection .evolution .buddy { opacity:1; }
  .collection .evolution .now .buddy { translate:0 -6px; }
  .collection .album-tip { text-align:center; }
  .achievement progress { display:block;width:100%;height:6px;margin-top:6px; }
  .achievement>div { flex:1; }
  .round-progress { width:80px;height:7px; }
  .app :is(.round-progress,.achievement progress) { appearance:none;border:0;border-radius:var(--radius-control);overflow:hidden;background:var(--surface-3);color:var(--accent-strong); }
  .app progress::-webkit-progress-bar { background:var(--surface-3); }
  .app progress::-webkit-progress-value { background:var(--accent-strong); }
  .app progress::-moz-progress-bar { background:var(--accent-strong); }

  @container(max-width:900px) {
    .app .recorder-workspace { grid-template-columns:minmax(0,1fr); }
    .app .environment-list { grid-template-columns:repeat(4,minmax(0,1fr));border:0;gap:4px; }
    .app .environment-row { grid-template-columns:auto minmax(0,1fr);align-content:center;gap:3px 6px; }
    .app .environment-row b { grid-column:2; }
    .app .environment-row small { display:none; }
    .plant-book .lifecycle-rail { grid-template-columns:repeat(auto-fit,minmax(92px,1fr)); }
    .app .stage-target>span:last-child { padding-inline:5px;font:800 13px var(--round); }
    .app .facts-strip dl { grid-template-columns:repeat(auto-fit,minmax(130px,1fr)); }
  }
  @container(max-width:720px) {
    .app main { scrollbar-gutter:auto; }
    .app .book-cover { padding:12px;gap:8px;min-height:112px;margin-bottom:12px; }
    .book-cover h1 { font-size:clamp(20px,5.6cqw,26px); }
    .app .book-cover>div:first-child { padding:8px 10px 11px;min-width:0;font:800 12px var(--round); }
    .book-cover .primary { gap:3px;padding:8px;font-size:13px; }
    .cast { gap:3px; }
    .cast .buddy { width:clamp(46px,12cqw,70px); }
    .book-cover .cast .buddy:nth-child(n+3) { display:none; }
    .journal-history .event-line { padding-inline:10px; }
    .app .archive-list article .keepsake { grid-template-columns:88px minmax(0,1fr) 20px;gap:12px;padding:15px; }

    .app .archive-list .archive-photo { height:104px; }
    .app .archive-list .archive-photo .buddy { width:68px;height:auto; }
    .archive-list .archive-label { font-size:13px; }
    .archive-label strong { font-size:22px; }
    .archive-list footer { padding:10px 14px;flex-wrap:wrap;gap:6px; }
    .totals { gap:4px 10px;margin-top:3px;font-size:12px; }
    .app .plant-book .workspace-identity { grid-template-columns:62px minmax(0,1fr) auto;gap:10px;padding:15px; }
    .app .workspace-photo { width:62px;height:68px; }
    .app .workspace-identity h1 { font-size:24px; }
    .app .workspace-identity p,.stage-label { font-size:12px; }
    .app .workspace-cta { min-width:44px;width:44px;padding:0; }
    .workspace-cta .create-label { display:none; }
    .plant-book .lifecycle-rail { display:flex;flex-wrap:wrap;gap:8px 2px;justify-content:center;padding:16px 3px 10px; }
    .app .stage-target { flex:1 0 18%;max-width:23%; }
    .stage-target .buddy { width:min(90%,60px); }
    .app .stage-target>span:last-child { font-size:clamp(9px,2.52cqw,12px);padding:6px 5px 7px;min-height:26px;max-width:100%;border-radius:var(--radius-control); }
    .app.look-island .stage-target>span:last-child { border-radius:10px; }
    .stage-target .glyph { display:none; }
    .phase-tools { padding:0 10px;gap:0 6px; }
    .phase-tools .quiet,.phase-tools .extras { font-size:12px; }
    .phase-tools .glyph { display:none; }
    .app .environment-list { grid-template-columns:repeat(2,minmax(0,1fr));padding:6px; }
    .app .environment-row { display:flex;justify-content:space-between;align-items:center;min-height:46px;padding:5px 8px; }
    .app .environment-row .glyph { display:none; }
    .app .environment-row strong,.app .environment-row b { font:800 12px var(--round); }
    .app .chart-panel,.app .latest-entry,.app .facts-strip { padding:12px; }
    .chart-heading { gap:6px; }
    .chart-heading h2,.current-reading strong { font-size:18px; }
    .app .chart-heading .overline { font-size:10px; }
    .app .current-reading .quiet { font-size:12px; }
    .app .facts-strip>header { grid-template-columns:minmax(0,1fr); }
    .facts-strip .fact-actions { gap:0 10px; }
    .facts-strip .fact-actions button { font-size:13px; }
    .app .run-footer { gap:8px;flex-wrap:wrap; }
    .run-footer .danger-link { margin-left:auto; }
    .app .drawer-layer { padding:8px; }
    .app :is(.sheet,.journal-drawer,.world-picker,.collection)>:is(header,footer) { padding:8px 12px;min-height:60px;gap:8px; }
    .app .modal.sheet .confirm-body,.app .drawer-body { padding:14px;gap:12px;scrollbar-gutter:auto; }
    .app .sheet h2,.journal-drawer h2 { font-size:18px; }
    .app .journal-subject { grid-template-columns:minmax(68px,1fr) minmax(0,2fr);gap:10px; }
    .journal-subject .panorama { grid-row:1/3;height:100%; }
    .journal-subject .buddy { width:min(88%,84px); }
    .write-kind { grid-template-columns:repeat(3,minmax(0,1fr)) minmax(78px,1.3fr);gap:4px; }
    .app .write-kind .secondary { display:grid;justify-items:center;gap:3px; }
    .app .write-kind .secondary,.app .write-kind select { font:800 12px var(--round);min-height:52px;padding:3px; }
    .app .journal-drawer .field,.app .sheet .field { font-size:13px;gap:4px; }
    .app .journal-drawer .field :is(input,textarea,select),.app .sheet .field :is(input,select) { padding-inline:8px;font-size:14px; }
    .app .journal-drawer>footer>span,.journal-drawer .photo-hint { display:none; }
    .app .journal-drawer>footer .primary { width:100%; }
    .app .journal-drawer .write-note:has(.quantity) { height:auto;min-height:170px;grid-template-rows:auto minmax(94px,1fr); }
    .journal-drawer .quantity { flex-wrap:nowrap; }
    .quantity label { min-width:0; }
    .quantity .secondary { max-width:54%;font:800 12px var(--round);padding:6px 10px; }
    .journal-drawer .extras summary { font-size:13px; }
    .journal-drawer .journal-media-heading { gap:6px; }
    .app .plan-sheet .plan-row { gap:5px;font-size:13px; }
    .plan-row>span:first-child { display:none; }
    .plan-row .buddy { width:32px; }
    .plan-row b { min-width:0; }
    .app .step-sheet .change-preview { padding:14px 6px;gap:6px;grid-template-columns:minmax(0,1fr) 28px minmax(0,1fr); }
    .change-preview>.glyph { width:28px;height:28px;padding:4px; }
    .app .change-preview b { padding:8px 12px 10px;font-size:13px;border-radius:14px;max-width:100%; }
    .app .change-preview>div { align-self:start;grid-template-columns:minmax(0,1fr); }
    .finish-scene { padding:12px;gap:10px; }
    .finish-scene .buddy { width:72px; }
    .app .finish-scene>div { font-size:13px;padding:13px 15px 15px;border-radius:17px; }
    .app .looks { gap:4px;padding:10px;scrollbar-gutter:auto; }
    .app .looks button { grid-template-columns:minmax(0,1fr) 18px;gap:8px 3px;padding:8px; }
    .app .looks button b { font-size:16px; }
    .app .looks .sample { height:106px;gap:2px; }
    .app .looks .buddy { width:min(48%,60px); }
    .app .looks small { font-size:12px; }
    .app .world-picker footer button,.app .sheet footer button,.app .collection footer button { padding:5px 10px;font-size:13px; }
    .app .collection .album-body { scrollbar-gutter:auto; }
    .app .collection .evolution { margin:10px 6px;padding:10px 0;gap:0; }
    .app .evolution :is(b,small) { font-size:clamp(9px,2.55cqw,12px);width:98%;padding-inline:0; }
    .app .collection .achievements { padding:8px 14px; }
    .app .achievement { padding-block:8px; }
  }
  @container(max-width:520px) {
    .app .journal-screen .book-cover { display:grid;grid-template-columns:auto minmax(0,1fr);justify-items:start;gap:0; }
    .app .journal-screen .book-cover .primary { grid-column:1;grid-row:2;min-height:44px;padding:8px 13px; }
    .app .journal-screen .book-cover>div:first-child { padding:11px 15px 13px;margin-bottom:12px; }
    .app .journal-screen .cast { grid-column:2;grid-row:1/3;min-width:0;justify-content:end; }
    .app .journal-screen .cast .buddy { width:min(45%,16cqw); }
    .app .journal-screen .book-cover { background-position:65% 58%; }
    .binding-now { grid-template-columns:auto minmax(0,1fr);gap:6px 12px; }
    .binding-now>strong { grid-column:2;max-width:none; }
    .app .sensor-sheet .sensor-create-row { grid-template-columns:minmax(0,1fr);gap:0; }
    .sensor-sheet .sensor-create-row .quiet { justify-self:start; }
  }
  @container(max-width:366px) {
    .app .journal-subject { grid-template-columns:minmax(0,1fr) minmax(0,2.8fr); }
    .app .journal-drawer .field input[type=datetime-local] { font-size:12px;padding:6px 3px; }
    .app .plan-sheet .plan-row { gap:2px; }
    .app .evolution small { display:none; }
    .app .evolution b { border-radius:var(--radius-control); }
    .app .world-picker footer button { font-size:12px; }
    .app .archive-list article .keepsake { grid-template-columns:66px minmax(0,1fr) 20px;gap:8px;padding:13px; }
    .app .archive-list .archive-photo .buddy { width:54px; }
    .app .stage-target>span:last-child { font-size:9px; }
    .app .stage-target { max-width:22%; }
  }
  @media(prefers-reduced-motion:reduce) {
    .stage-target .buddy,.event-extra .glyph-arrow { transition:none; }
  }

  .app .evolution>* { text-align:center; }
  .app .plan-add button { flex-shrink:0; }
  .journal-drawer .sensor-context { border:0;border-top:1px solid var(--line);border-radius:0; }
  .app .journal-drawer>footer .primary .glyph { color:inherit; }
  .app .sheet [role=alert],.app .drawer-body [role=alert] { margin:0;color:var(--danger);font:800 14px var(--round); }
  .app .binding-now .caution { color:var(--warning); }
  .app .photo-page { display:grid;gap:8px;scroll-snap-align:start;padding:8px;margin-block:14px;background:var(--surface);border-radius:var(--radius-work);font:700 14px var(--round); }
  .app .photo-page img { border-radius:var(--radius-group); }
  .photo-page .glyph { color:var(--accent-strong); }
  .entry-copy .journal-attachment { width:min(100%,274px); }
  .entry-copy .journal-attachment>img { width:100%;height:auto;max-height:380px;object-fit:contain; }
  .entry-copy .journal-attachment figcaption>span { font-size:14px;white-space:normal;overflow-wrap:anywhere; }
  .entry-copy .journal-attachment figcaption .quiet { min-height:44px;font-size:14px; }
  .journal-attachment-item input { font:600 14px var(--round);min-height:44px; }
  .entry-copy details summary { min-height:44px;padding-block:12px; }
  .entry-copy dl>div { padding:10px;border-radius:var(--radius-group);background:var(--surface-2);overflow-wrap:anywhere; }
  .entry-copy dd { font-weight:800; }
  .revisit-entry,.welcome-actions { display:flex;align-items:center;gap:12px; }
  .revisit-entry { flex:1;min-width:0;background:transparent;text-align:left;padding:0; }
  .revisit-entry span:last-child { display:grid;min-width:0;gap:4px; }
  .revisit-entry small { overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--muted);font:600 14px var(--round); }
  .revisit-entry .buddy { width:40px; }
  .upcoming>div { border-bottom:1px solid var(--line);gap:8px;padding:12px 0; }
  .upcoming .due { min-height:44px; }
  .app .welcome .quiet { margin:8px 0 0;min-height:44px; }
  .welcome-actions { flex-wrap:wrap;gap:8px; }
  .welcome-actions button { overflow-wrap:anywhere;max-width:290px; }
  @container(max-width:720px) {
    .app .round-progress { display:none; }
    .upcoming>div { display:grid;grid-template-columns:minmax(0,1fr);gap:0; }
    .upcoming .due { justify-self:end; }
    .app .welcome { position:relative;padding:14px;max-width:calc(100% - 32px); }
    .app .welcome .buddy { position:absolute;bottom:calc(100% - 3px);left:calc(50% - 32px);width:64px; }
    .welcome-actions button { width:100%;max-width:none; }
    .app .empty-scene .scenery { gap:86px; }
  }
  @container(max-width:430px) {
    .app .environment-row { display:grid;grid-template-columns:minmax(0,1fr);min-height:52px;gap:2px; }
    .app .environment-row b { grid-column:1;font-size:14px; }
    .app .environment-row strong { font-size:11px; }
    .app .chart-heading { display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start; }
    .app .chart-heading .overline { line-height:1.35; }
    .app .chart-heading .current-reading { text-align:right; }
    .app .current-reading .quiet { padding:4px;min-height:44px; }
  }
  ${memoryStyles}
`;
