import { worldStyles } from "./plantrun-panel-world-styles.js?v=0.9.0";
export const dailyStyles = `
  .app {
    --bg:#111a18; --surface:#1c2925; --surface-2:#24332e; --surface-3:#30443b;
    --line:#3a4b43; --line-soft:#304039; --bg-soft:#15201c;
    --text:#f2f6ee; --muted:#acbdb4; --quiet:var(--muted);
    --accent:#9cd8af; --accent-strong:#b0e2be; --action-bg:#b0e2be; --action-ink:#102d1f;
    --water:#8dc9e7; --headline:Georgia,"Times New Roman",serif;
    --mdc-icon-size:20px; font-variant-numeric:tabular-nums;
  }
  .app.theme-light { --water:#246494; --quiet:var(--muted); }
  .glyph { width:20px;height:20px;flex-shrink:0;vertical-align:middle; }
  button { cursor:pointer; font-size:14px; }
  button:active:not(:disabled) { translate:0 1px; }
  .mast,.desktop-nav,.rail-brand,.nav-button,.look-button,.climate,.climate>span,.stamps,.plan-row,.selector,.upcoming>div {
    display:flex;align-items:center;
  }
  .mast { width:min(1152px,100%);margin:auto;min-height:76px;justify-content:space-between;gap:14px; }
  .rail-brand { width:auto;height:auto;gap:9px;padding:0; }
  .brand-name { font:600 25px/1 var(--headline);letter-spacing:-1px; }
  .brand-flip,.brand-leaf { width:36px;height:36px; }
  .brand-leaf { border-radius:50% 50% 50% 12%;background:var(--action-bg);color:var(--action-ink); }
  .brand-leaf .glyph { width:24px;height:24px; }
  .version-peek .brand-flip { width:96px; }
  .version-peek .brand-name { display:none; }
  .brand-back { background:var(--surface); }
  .desktop-nav { gap:8px;margin-right:auto;margin-left:clamp(8px,4vw,66px); }
  .nav-button,.look-button { border:none;gap:8px;min-height:42px;padding:0 16px;font-size:14px;border-radius:12px; }
  .look-button,.theme-toggle { color:var(--muted);background:none; }
  .look-button:hover,.theme-toggle:hover,.stamp:hover,.recent-line:hover { background:var(--surface-2);color:var(--text); }
  .nav-button .glyph { --mdc-icon-size:19px; }
  .upcoming>div { justify-content:space-between;gap:16px; }
  .photos figcaption,.looks small,.excerpt { color:var(--muted);font-size:13px; }
  h1,.workspace-identity h1 { font:500 clamp(32px,3.2vw,44px)/1.1 var(--headline);margin-top:5px;letter-spacing:-.04em; }
  h2 { font-size:19px; }
  .climate { gap:clamp(16px,2.4vw,36px);flex-wrap:wrap; }
  .climate>span { gap:9px;font-size:16px;font-weight:650; }
  .climate small { display:block;color:var(--muted);font-size:12px;font-weight:450;margin-bottom:1px; }
  .climate .glyph { color:var(--accent);--mdc-icon-size:22px; }
  .portrait { display:block;position:relative;overflow:hidden;width:100%;height:100%;border-radius:inherit; }
  .portrait img,.portrait svg { display:block;width:100%;height:100%;object-fit:cover;transition:transform .4s; }

  .portrait small { position:absolute;bottom:12px;right:14px;color:#fff;background:#101b18ca;padding:4px 9px;border-radius:8px;font-size:11px; }
  .archive-photo small { display:none; }
  .stamps { gap:8px; }
  .stamp,.stamps .primary { display:flex;align-items:center;justify-content:center;flex:1;border:0;gap:7px;min-height:44px;font-weight:600;border-radius:12px;padding:4px; }
  .stamp { background:var(--surface-2); }
  .stamps button { min-width:0;overflow-wrap:anywhere; }
  .stamp:hover { box-shadow:inset 0 0 0 1px var(--accent); }
  .stamp.marked { color:var(--accent-strong); }
  .upcoming { border-left:3px solid var(--accent);padding:4px 16px;margin-bottom:20px; }
  .upcoming>div { flex-wrap:wrap;gap:4px; }
  .upcoming span { overflow-wrap:anywhere; }
  .due { font-size:13px;min-height:44px; }
  .looks { padding:10px; }
  .looks button { width:100%;display:grid;grid-template-columns:70px 1fr 22px;align-items:center;gap:12px;text-align:left;border:0;background:none;border-radius:14px;padding:12px; }
  .looks button:hover,.looks button[aria-pressed=true] { background:var(--surface-2); }
  .looks small { display:block;margin-top:3px; }
  .filmstrip { display:flex;gap:8px;overflow-x:auto;padding-block:12px 4px; }
  .filmstrip button { display:grid;gap:4px;padding:0;border:0;background:none;color:var(--muted);font-size:12px; }
  .filmstrip img { width:92px;height:76px;border-radius:12px;object-fit:cover; }
  .selector { overflow:auto;gap:10px;padding-bottom:14px; }
  .selector button { border:0;background:none;min-height:44px;border-radius:12px;padding:0 16px;white-space:nowrap; }
  .fact-actions { display:flex;flex-wrap:wrap;gap:4px 18px; }
  .lifecycle-panel details { color:var(--muted);font-size:13px;margin-top:8px; }
  .lifecycle-panel summary { cursor:pointer;color:var(--accent); }
  .history-link { font-size:12px; }
  .toast { display:flex;flex-wrap:wrap;overflow-wrap:anywhere;align-items:center;justify-content:center;gap:12px;max-width:calc(100% - 24px); }
  .toast button { border:0;background:transparent;text-decoration:underline;min-height:44px;font-weight:bold; }
  .photos,.run-workspace>*,.journal-screen>*,.archive-screen>*,.drawer-body>* { min-width:0; }
  .photos>div { display:flex;gap:14px;overflow:auto;scroll-snap-type:x proximity; }
  .photos figure { margin:12px 0;scroll-snap-align:start; }
  .photos img { width:clamp(200px,28vw,360px);height:260px;object-fit:cover;border-radius:18px; }
  .journal-entry,.plan-row,.workspace-identity,.outcome,.dialog-error,.sensor-context,.archive-list { overflow-wrap:anywhere; }
  .plan-row { gap:8px; }
  .plan-row b { flex:1; }
  .plan-row input { min-width:0; }
  .field,.field-label,.attachment-upload,.sensor-context,.entry-type,.journal-filters label,.optional-details { font-size:13px; }
  input,textarea,select { font-size:16px;max-width:100%;min-width:0; }
  .sensor-create-row { grid-template-columns:minmax(0,1fr) minmax(0,1.3fr) minmax(0,1fr) auto; }
  .compact-modal .sensor-create-row { grid-template-columns:1fr; }
  .stage-choice input:focus-visible+span,.attachment-upload:focus-within { outline:2px solid var(--focus); }
  .journal-media-heading { align-items:center;display:flex; }
  .journal-drawer { height:100dvh; }
  .drawer-body { grid-template-columns:minmax(0,1fr);gap:14px; }
  .stage-target { overflow-wrap:anywhere; }
  .stage-target.current { opacity:1; }
  .environment-list { grid-auto-rows:min-content; }
  .journal-filters label { max-width:100%;border-radius:12px; }
  .journal-filters select { font-size:14px; }
  .environment-row { grid-template-columns:20px minmax(0,1fr) auto; }
  .environment-row b { white-space:normal;overflow-wrap:anywhere; }
  .chart-heading,.run-footer { flex-wrap:wrap;gap:14px; }
  .chart-state { height:140px; }
  .chart-context { grid-template-columns:repeat(auto-fit,minmax(108px,1fr)); }
  .overline { text-transform:none;letter-spacing:0;font-size:12px; }
  @container(max-width:1050px) {
    .environment-list { grid-template-columns:repeat(3,minmax(0,1fr)); }
    .environment-row { grid-template-columns:20px minmax(0,1fr); }
    .desktop-nav { margin:0;gap:0; }
    .desktop-nav .nav-button { padding:0 10px; }
    .look-button>span:not(.glyph),.desktop-nav .glyph { display:none; }
    .stamp,.stamps .primary { font-size:13px;gap:4px; }
  }
  @container(max-width:780px) {
    .topbar .primary .create-label { display:none; }
  }
  @container(max-width:720px) {
    .desktop-nav { display:none; }
    .mast { min-height:42px;gap:2px; }
    .brand-name { font-size:21px; }
    .topbar-actions { gap:2px; }
    .topbar .primary,.theme-toggle,.look-button { display:grid;place-items:center;min-height:44px;width:44px;padding:0; }
    .mobile-nav .nav-button { display:grid;gap:2px;min-height:54px;font-size:12px; }
    .greeting h1,.workspace-identity h1 { font-size:28px; }
    .climate { gap:10px;width:100%;justify-content:space-between; }
    .climate>span { font-size:14px;gap:3px; }
    .climate small { font-size:11px; }
    .climate .glyph { display:none; }
    .environment-list { grid-template-columns:repeat(2,minmax(0,1fr)); }
    .sensor-create-row { grid-template-columns:minmax(0,1fr) 42px; }
    .toast { bottom:76px;padding:8px;gap:0 10px; }
    .workspace-photo small { display:none; }
    .journal-drawer>header,.journal-drawer>footer { min-height:64px;padding:12px 18px; }
    .drawer-body { padding:16px 18px; }
    .run-footer { display:grid; }
    .journal-entry { grid-template-columns:minmax(0,1fr); }
    .archive-list article>button { grid-template-columns:54px minmax(0,1fr) 28px; }
  }
  @container(max-width:880px) {
    .mast { gap:8px; }
    .desktop-nav { margin:0;gap:0; }
    .desktop-nav .nav-button { padding:0 10px; }
    .look-button>span:not(.glyph),.desktop-nav .glyph,.topbar .primary .create-label { display:none; }
  }
  @container(max-width:400px) {
    .stamps .glyph { display:none; }
    .environment-row .glyph { display:none; }
    .environment-row { grid-template-columns:1fr; }
    .environment-row b { grid-column:1; }
    .week button { font-size:11px; }
  }
  ${worldStyles}
`;
