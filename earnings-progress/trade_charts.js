/* Interactive per-trade entry K-line (±4H 1m) & millisecond entry tick-window engine.
 * Zero CDN dependencies, zero credentials, zero web-storage persistence.
 * Decrypted chart bundle is held strictly in closure memory and wiped on EWCharts.reset().
 */
(() => {
  'use strict';

  let _bundle = null;
  let _bundleVer = '';
  let _inflight = null;
  let _resetGen = 0;
  let _styleInjected = false;
  let _simGroup = 'all';
  let _todoAttBundle = null;
  let _todoAttVer = '';
  let _todoAttInflight = null;
  const _todoAttRuntime = new Map();
  const _todoBlobUrls = new Map();
  let _todoFilter = 'all';
  let _todoQuery = '';
  let _todoEditor = null;
  let _todoSaving = false;
  let _todoMsg = { cls: '', text: '' };
  let _todoConfirmDelId = '';
  let _todoLastArgs = null;
  let _todoSyncBusy = false;
  let _todoPatMsg = { cls: '', text: '' };
  let _todoDoneOpen = false;
  const _mounted = new Map();
  const _openPids = new Set();
  const _viewState = new Map();

  const BJ_OFFSET_MS = 8 * 3600 * 1000;
  const PAD_L = 14;
  const PAD_R = 82;
  const PAD_T_KL = 42;
  const PAD_T_MS = 64;
  const PAD_B = 24;
  const VOL_GAP = 10;

  function injectStyles() {
    if (_styleInjected || typeof document === 'undefined' || !document.head) return;
    _styleInjected = true;
    const st = document.createElement('style');
    st.id = 'ew-tc-css';
    st.textContent = `
.tc-wrap{position:sticky;left:0;background:var(--s2,var(--surface-2,rgba(15,23,42,.55)));border:1px solid var(--b,var(--border,rgba(148,163,184,.18)));border-radius:10px;padding:10px 12px 12px;margin:4px 0 6px;box-sizing:border-box;width:100%;max-width:calc(100vw - 48px);overflow:hidden}
.tc-top{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px}
.tc-seg{display:inline-flex;background:var(--bg,#0b1120);border:1px solid var(--b,var(--border,rgba(148,163,184,.2)));border-radius:8px;padding:2px;gap:2px}
.tc-mode-btn,.tc-zbtn{background:transparent;border:0;color:var(--t2,var(--text-2,#94a3b8));font-size:12px;font-weight:600;padding:4px 10px;border-radius:6px;cursor:pointer;line-height:1.35;white-space:nowrap}
.tc-mode-btn:hover,.tc-zbtn:hover{color:var(--t,var(--text,#e2e8f0))}
.tc-mode-btn.active{background:var(--a,var(--accent,#38bdf8));color:#06121f}
.tc-zbtn{border:1px solid var(--b,var(--border,rgba(148,163,184,.22)));padding:3px 8px;font-size:11px;font-weight:500}
.tc-zbtn.active{border-color:var(--a,var(--accent,#38bdf8));color:var(--a,var(--accent,#38bdf8));background:rgba(56,189,248,.12)}
.tc-ctrl{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.tc-chk{display:inline-flex;align-items:center;gap:4px;font-size:11px;color:var(--t2,var(--text-2,#94a3b8));cursor:pointer;user-select:none;padding:2px 6px;border-radius:6px;border:1px solid var(--b,var(--border,rgba(148,163,184,.18)))}
.sim-head{padding:11px 14px;border-bottom:1px solid var(--b,var(--border));background:var(--s2,var(--surface-2));display:flex;flex-direction:column;gap:8px}
.sim-note{font-size:12px;color:var(--t2,var(--text-2));line-height:1.48}
.sim-chips{display:flex;flex-wrap:wrap;gap:6px}
.sim-chip{display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:6px;border:1px solid var(--bs,var(--border-strong));background:var(--s,var(--surface));color:var(--t2,var(--text-2));font-size:11.5px;font-weight:600;cursor:pointer;transition:.12s}
.sim-chip:hover{color:var(--t,var(--text));border-color:var(--ca,var(--a,var(--accent)))}
.sim-chip.on{background:var(--as,var(--accent-soft));border-color:var(--a,var(--accent));color:var(--a,var(--accent))}
.sim-stat{padding:7px 11px;border-radius:7px;border:1px solid var(--b,var(--border));background:var(--s,var(--surface));font-size:12px;color:var(--t2,var(--text-2));line-height:1.5;font-family:var(--fm,var(--font-mono,monospace))}
.sim-stat b{color:var(--t,var(--text))}
.sim-pos{color:var(--g,var(--green))!important;font-weight:700}.sim-neg{color:var(--r,var(--red))!important;font-weight:700}
.sim-tbl{width:100%;border-collapse:collapse;font-size:12.5px;table-layout:fixed}
.sim-tbl th{text-align:left;font-size:11.5px;font-weight:600;color:var(--t3,var(--text-3));padding:8px 11px;border-bottom:1px solid var(--b,var(--border));background:var(--s,var(--surface))}
.sim-tbl td{padding:9px 11px;border-bottom:1px solid var(--cb,var(--b,var(--border)));vertical-align:top;white-space:normal;word-break:break-word;overflow-wrap:anywhere;color:var(--t,var(--text))}
.sim-tbl tbody tr:hover{background:var(--sh,var(--surface-hover))}
.sim-tbl th:nth-child(1){width:118px}.sim-tbl th:nth-child(3){width:138px}.sim-tbl th:nth-child(4){width:146px}.sim-tbl th:nth-child(5){width:138px}.sim-tbl th:nth-child(6){width:24%}
.sim-num{text-align:right!important;font-family:var(--fm,var(--font-mono,monospace));font-variant-numeric:tabular-nums}
.sim-sub{display:block;font-size:11px;color:var(--t3,var(--text-3));margin-top:2px;line-height:1.4}
.sim-sub2{display:block;font-size:11.5px;color:var(--t2,var(--text-2));margin-top:3px;line-height:1.48}
.sim-hd{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px}
.sim-tkr{font-weight:700;font-size:13px;color:var(--t,var(--text))}
.sim-b{display:inline-block;padding:1px 7px;border-radius:4px;font-size:11px;font-weight:600}
.sim-b.long,.sim-b.green{background:var(--gs,var(--green-soft));color:var(--g,var(--green))}
.sim-b.short,.sim-b.red{background:var(--rs,var(--red-soft));color:var(--r,var(--red))}
.sim-b.amber{background:var(--ms,var(--amber-soft));color:var(--m,var(--amber))}
.sim-b.blue{background:var(--as,var(--accent-soft));color:var(--a,var(--accent))}
.sim-b.muted{background:rgba(148,163,184,.16);color:var(--t2,var(--text-2))}
.sim-deck{display:grid;grid-template-columns:1.1fr 1fr;gap:10px;padding:10px 14px;border-bottom:1px solid var(--b,var(--border));background:var(--s,var(--surface))}
.sim-card{border:1px solid var(--b,var(--border));border-radius:8px;background:var(--s2,var(--surface-2));padding:9px 11px;display:flex;flex-direction:column;gap:6px;min-width:0}
.sim-card-h{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;font-weight:700;color:var(--t,var(--text))}
.sim-card-sub{font-size:11px;font-weight:500;color:var(--t3,var(--text-3))}
.sim-svg-wrap{width:100%;height:132px;display:flex;align-items:center;justify-content:center}
.sim-svg-wrap svg{width:100%;height:100%;display:block}
.sim-pk{width:100%;border-collapse:collapse;font-size:11.5px}
.sim-pk th{text-align:left;padding:4px 6px;color:var(--t3,var(--text-3));font-weight:600;border-bottom:1px solid var(--b,var(--border));white-space:nowrap}
.sim-pk td{padding:5px 6px;border-bottom:1px solid var(--cb,var(--b,var(--border)));color:var(--t,var(--text));white-space:nowrap}
.sim-pk tbody tr{cursor:pointer}.sim-pk tbody tr:hover,.sim-pk tbody tr.on{background:var(--as,var(--accent-soft))}
.sim-src{display:inline-block;margin-top:3px;font-size:10.5px;padding:0 5px;border-radius:4px;border:1px solid var(--b,var(--border));color:var(--t3,var(--text-3));font-family:var(--fm,var(--font-mono,monospace))}
.sim-v{display:inline-block;font-size:10.5px;font-weight:600;padding:1px 5px;border-radius:4px;border:1px solid var(--bs,var(--border-strong));color:var(--t2,var(--text-2))}
.sim-v.bn{color:#f59e0b;border-color:rgba(245,158,11,.35);background:rgba(245,158,11,.1)}
.sim-v.hl{color:#38bdf8;border-color:rgba(56,189,248,.35);background:rgba(56,189,248,.1)}
.sim-empty{padding:26px 18px;text-align:center;color:var(--t2,var(--text-2));font-size:13px;line-height:1.6}
.td-bar,.td-sync-bar,.td-msg,.td-form,.td-sec,.td-det{flex:none}
.td-sec{display:flex;flex-direction:column;gap:9px;margin-bottom:14px}
.td-sec-h{display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:700;color:var(--t,var(--text));padding-bottom:6px;border-bottom:1px solid var(--b,var(--border))}
.td-card{border:1px solid var(--b,var(--border));border-radius:8px;background:var(--s2,var(--surface-2));padding:11px 14px;display:flex;flex-direction:column;gap:6px}
.td-card.hi{border-left:3px solid var(--a,var(--accent))}
.td-hd{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.td-t{font-size:13.5px;font-weight:700;color:var(--t,var(--text));flex:1;min-width:160px}
.td-s{font-size:12.5px;color:var(--t2,var(--text-2));line-height:1.52;white-space:pre-line}
.td-ul{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--t2,var(--text-2));line-height:1.55}
.td-det{border:1px solid var(--b,var(--border));border-radius:8px;background:var(--s2,var(--surface-2));margin-bottom:16px}
.td-det>summary{list-style:none;padding:9px 13px;font-size:12.5px;font-weight:700;color:var(--t,var(--text));cursor:pointer;user-select:none}
.td-det>summary::-webkit-details-marker{display:none}
.td-det>summary::before{content:'▸ ';color:var(--a,var(--accent))}
.td-det[open]>summary::before{content:'▾ '}
.td-det-b{padding:10px 13px 12px;border-top:1px solid var(--b,var(--border));border-radius:0 0 8px 8px;display:flex;flex-direction:column;gap:8px;background:var(--s,var(--surface))}
.td-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:9px 12px;margin-bottom:12px;border:1px solid var(--b,var(--border));border-radius:8px;background:var(--s2,var(--surface-2))}
.td-bar-l,.td-bar-r{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.td-btn{display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:6px;border:1px solid var(--bs,var(--border-strong));background:var(--s,var(--surface));color:var(--t,var(--text));font-size:12px;font-weight:600;cursor:pointer;line-height:1.4;white-space:nowrap}
.td-btn:hover{border-color:var(--a,var(--accent));color:var(--a,var(--accent))}
.td-btn.pri{background:var(--a,var(--accent));border-color:var(--a,var(--accent));color:#06121f}
[data-theme="light"] .td-btn.pri{color:#ffffff}
.td-btn.pri:hover{opacity:.92;color:#06121f}
[data-theme="light"] .td-btn.pri:hover{color:#ffffff}
.td-btn.sm{padding:2px 7px;font-size:11px}
.td-btn.del{color:var(--r,var(--red));border-color:rgba(239,68,68,.35)}
.td-btn.del:hover{background:var(--rs,var(--red-soft))}
.td-btn:disabled{opacity:.5;cursor:not-allowed}
.td-inp,.td-sel,.td-ta{background:var(--s,var(--surface));color:var(--t,var(--text));border:1px solid var(--bs,var(--border-strong));border-radius:6px;padding:6px 9px;font-size:12.5px;font-family:inherit;box-sizing:border-box}
.td-inp:focus,.td-sel:focus,.td-ta:focus{outline:none;border-color:var(--a,var(--accent))}
.td-q{width:190px;padding:4px 9px;font-size:12px}
.td-sync-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 12px;margin-bottom:12px;border:1px dashed var(--bs,var(--border-strong));border-radius:8px;background:var(--s,var(--surface));font-size:12px;color:var(--t2,var(--text-2))}
.td-msg{padding:7px 11px;margin-bottom:10px;border-radius:7px;font-size:12px;border:1px solid var(--b,var(--border));background:var(--s2,var(--surface-2));color:var(--t2,var(--text-2))}
.td-msg.ok{border-color:rgba(34,197,94,.4);color:var(--g,var(--green));background:var(--gs,var(--green-soft))}
.td-msg.err{border-color:rgba(239,68,68,.4);color:var(--r,var(--red));background:var(--rs,var(--red-soft))}
.td-form{border:1px solid var(--a,var(--accent));border-radius:10px;background:var(--s,var(--surface));padding:13px 15px;margin-bottom:14px;display:flex;flex-direction:column;gap:9px}
.td-fgrid{display:grid;grid-template-columns:2fr 1fr 1fr 1fr;gap:8px}
.td-fld{display:flex;flex-direction:column;gap:4px;font-size:11.5px;color:var(--t2,var(--text-2));font-weight:600}
.td-ta{min-height:84px;resize:vertical;line-height:1.5}
.td-drop{border:1.5px dashed var(--bs,var(--border-strong));border-radius:8px;padding:10px 12px;background:var(--s2,var(--surface-2));display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:12px;color:var(--t2,var(--text-2));transition:.12s}
.td-drop.over{border-color:var(--a,var(--accent));background:var(--as,var(--accent-soft))}
.td-acts{display:inline-flex;align-items:center;gap:5px;margin-left:auto;flex-wrap:wrap}
.td-atts{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px;align-items:flex-start}
.td-img-tile{position:relative;display:flex;flex-direction:column;align-items:center;width:96px;border:1px solid var(--b,var(--border));border-radius:7px;background:var(--s,var(--surface));overflow:hidden;cursor:pointer;padding:0;text-align:left}
.td-img-tile:hover{border-color:var(--a,var(--accent))}
.td-img-tile img{width:96px;height:66px;object-fit:cover;display:block;background:var(--bg,#0b1120)}
.td-img-ph{width:96px;height:66px;display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--t3,var(--text-3));background:var(--bg,#0b1120)}
.td-img-cap{width:100%;padding:2px 5px;font-size:10.5px;color:var(--t2,var(--text-2));white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-sizing:border-box}
.td-att-rm{position:absolute;top:2px;right:2px;width:18px;height:18px;border-radius:50%;border:0;background:rgba(15,23,42,.82);color:#fff;font-size:11px;line-height:18px;text-align:center;cursor:pointer;padding:0}
.td-file-chip{display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:6px;border:1px solid var(--bs,var(--border-strong));background:var(--s,var(--surface));color:var(--t,var(--text));font-size:11.5px;cursor:pointer;max-width:260px}
.td-file-chip:hover{border-color:var(--a,var(--accent));color:var(--a,var(--accent))}
.td-file-nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:165px}
.td-lb{position:fixed;inset:0;z-index:9999;background:rgba(2,6,23,.88);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:18px;gap:10px}
.td-lb-img{max-width:92vw;max-height:78vh;border-radius:8px;box-shadow:0 16px 48px rgba(0,0,0,.6);background:#090f1d}
.td-lb-bar{display:flex;align-items:center;gap:10px;color:#e2e8f0;font-size:12.5px;flex-wrap:wrap;justify-content:center}
@media(max-width:900px){.td-fgrid{grid-template-columns:1fr 1fr}.td-q{width:140px}}
@media(max-width:1080px){.sim-deck{grid-template-columns:1fr}.sim-tbl{table-layout:auto;min-width:760px}.sim-tbl th:nth-child(n+2){width:auto}.sim-tbl td:first-child{white-space:nowrap}}
.tc-chk input{margin:0;accent-color:#38bdf8}
.tc-src{font-size:11px;color:var(--t2,var(--text-2,#94a3b8));padding:2px 8px;border-radius:999px;border:1px solid var(--b,var(--border,rgba(148,163,184,.2)));background:var(--bg,rgba(2,6,23,.45));white-space:nowrap}
.tc-src.warn{color:var(--m,var(--amber,#f59e0b));border-color:rgba(245,158,11,.35);background:rgba(245,158,11,.08)}
.tc-kpi{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:6px 10px;margin-bottom:8px;border-radius:8px;background:var(--bg,rgba(2,6,23,.45));border:1px solid var(--b,var(--border,rgba(148,163,184,.14)));font-size:11.5px;line-height:1.4}
.tc-kpi-item{display:inline-flex;align-items:baseline;gap:4px;white-space:nowrap}
.tc-kpi-item span{color:var(--t2,var(--text-2,#94a3b8))}
.tc-kpi-item b{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-weight:600;color:var(--t,var(--text,#e2e8f0))}
.tc-kpi-item b.pos{color:var(--g,var(--green,#22c55e))}.tc-kpi-item b.neg{color:var(--r,var(--red,#ef4444))}.tc-kpi-item b.warn{color:var(--m,var(--amber,#f59e0b))}
.tc-stage{position:relative;width:100%;height:340px;background:var(--bg,#090f1d);border:1px solid var(--b,var(--border,rgba(148,163,184,.16)));border-radius:8px;overflow:hidden;touch-action:none;cursor:crosshair}
.tc-stage canvas{display:block;width:100%;height:100%}
.tc-tip{position:absolute;pointer-events:none;z-index:5;background:rgba(9,14,26,.94);color:#e2e8f0;border:1px solid rgba(148,163,184,.32);border-radius:7px;padding:7px 9px;font-size:11px;line-height:1.45;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;box-shadow:0 8px 22px rgba(0,0,0,.35);max-width:270px;white-space:normal}
[data-theme="light"] .tc-tip{background:rgba(255,255,255,.96);color:#0f172a;border-color:rgba(15,23,42,.18);box-shadow:0 8px 22px rgba(15,23,42,.14)}
[data-theme="light"] .tc-mode-btn.active{color:#ffffff}
.tc-tip-hd{font-weight:700;margin-bottom:3px;border-bottom:1px solid rgba(148,163,184,.2);padding-bottom:2px}
.tc-tip-row{display:flex;justify-content:space-between;gap:12px}
.tc-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:6px;font-size:11px;color:var(--t2,var(--text-2,#94a3b8))}
.tc-legend{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.tc-lg{display:inline-flex;align-items:center;gap:4px}
.tc-dot{width:8px;height:8px;border-radius:50%;display:inline-block}
.tc-state{padding:26px 14px;text-align:center;font-size:12.5px;color:var(--t2,var(--text-2,#94a3b8))}
.tc-btn{display:inline-flex;align-items:center;gap:3px;font-size:11px;padding:2px 7px;border-radius:5px;border:1px solid rgba(56,189,248,.4);background:rgba(56,189,248,.11);color:var(--a,var(--accent,#38bdf8));cursor:pointer;font-weight:600;line-height:1.35}
.tc-btn:hover{background:rgba(56,189,248,.22)}
.tc-btn[aria-expanded="true"]{background:var(--a,var(--accent,#38bdf8));color:#06121f;border-color:var(--a,var(--accent,#38bdf8))}
[data-theme="light"] .tc-btn[aria-expanded="true"]{color:#ffffff}
@media(max-width:960px){.tc-stage{height:300px}.tc-kpi{gap:8px}}
`;
    document.head.appendChild(st);
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fPx(v) {
    if (v === null || v === undefined || v === '') return '--';
    const n = Number(v);
    if (!Number.isFinite(n)) return '--';
    if (Math.abs(n) >= 1000) return n.toFixed(2);
    if (Math.abs(n) >= 100) return n.toFixed(2);
    if (Math.abs(n) >= 10) return n.toFixed(3);
    return n.toFixed(4);
  }

  function fPct(v) {
    if (v === null || v === undefined || v === '') return '--';
    const n = Number(v);
    if (!Number.isFinite(n)) return '--';
    return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
  }

  function fUsd(v) {
    if (v === null || v === undefined || v === '') return '--';
    const n = Number(v);
    if (!Number.isFinite(n)) return '--';
    return `${n >= 0 ? '+' : '-'}$${Math.abs(n).toFixed(2)}`;
  }

  function fVol(v) {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return '0';
    if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
    return n >= 10 ? n.toFixed(1) : n.toFixed(3);
  }

  function fmtBjClock(epochMs, withDate, withMs) {
    const d = new Date(epochMs + BJ_OFFSET_MS);
    const pad = (x, l = 2) => String(x).padStart(l, '0');
    const dm = `${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    const hm = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
    if (!withMs) return withDate ? `${dm} ${hm}` : hm;
    const sc = `${pad(d.getUTCSeconds())}.${pad(d.getUTCMilliseconds(), 3)}`;
    return withDate ? `${dm} ${hm}:${sc}` : `${hm}:${sc}`;
  }

  function fmtRelMs(dtMs) {
    const n = Math.round(dtMs);
    if (n === 0) return 'T0';
    const sg = n > 0 ? '+' : '-';
    const a = Math.abs(n);
    if (a < 1000) return `${sg}${a}ms`;
    if (a < 10000) return `${sg}${(a / 1000).toFixed(2)}s`;
    return `${sg}${(a / 1000).toFixed(1)}s`;
  }

  function themeColors() {
    const isLight = typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'light';
    return isLight
      ? {
          bg: '#f8fafc',
          grid: 'rgba(15,23,42,0.08)',
          axis: '#475569',
          text: '#0f172a',
          up: '#16a34a',
          down: '#dc2626',
          us: '#0284c7',
          venueLine: '#0f172a',
          entry: '#d97706',
          sl: '#dc2626',
          exitWin: '#16a34a',
          exitLoss: '#e11d48',
          anchor: '#64748b',
          holdWin: 'rgba(22,163,74,0.09)',
          holdLoss: 'rgba(220,38,38,0.09)',
          slipBand: 'rgba(217,119,6,0.10)',
          bboBand: 'rgba(14,165,233,0.14)',
          cross: 'rgba(15,23,42,0.38)',
          pillBg: '#0f172a',
          pillTxt: '#f8fafc',
        }
      : {
          bg: '#090f1d',
          grid: 'rgba(148,163,184,0.10)',
          axis: '#94a3b8',
          text: '#e2e8f0',
          up: '#22c55e',
          down: '#ef4444',
          us: '#38bdf8',
          venueLine: '#e2e8f0',
          entry: '#f59e0b',
          sl: '#f43f5e',
          exitWin: '#22c55e',
          exitLoss: '#fb7185',
          anchor: '#64748b',
          holdWin: 'rgba(34,197,94,0.09)',
          holdLoss: 'rgba(244,63,94,0.09)',
          slipBand: 'rgba(245,158,11,0.10)',
          bboBand: 'rgba(56,189,248,0.14)',
          cross: 'rgba(226,232,240,0.40)',
          pillBg: '#1e293b',
          pillTxt: '#f8fafc',
        };
  }

  function eventColor(kind, C) {
    switch (kind) {
      case 'news': return '#a855f7';
      case 'sip': return C.us;
      case 'submit': return '#818cf8';
      case 'fill': return C.entry;
      case 'sl_placed': return '#fb923c';
      case 'confirm_3s': return '#14b8a6';
      case 'anti_wick': return '#f59e0b';
      case 'close': return '#22c55e';
      default: return C.axis;
    }
  }

  function drawPriceTag(ctx, xRight, y, text, bg, fg, padT, usedYs) {
    ctx.font = '600 10.5px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace';
    const w = Math.min(PAD_R - 4, Math.max(50, ctx.measureText(text).width + 10));
    const h = 16;
    const x = xRight + 3;
    const minY = padT;
    const maxY = ctx.canvas._cssH - PAD_B - h;
    let yy = Math.max(minY, Math.min(y - h / 2, maxY));
    if (Array.isArray(usedYs)) {
      for (let step = 0; step < 6; step++) {
        if (!usedYs.some(oy => Math.abs(oy - yy) < h + 1)) break;
        yy = (yy + h + 2 <= maxY) ? yy + h + 2 : Math.max(minY, yy - h - 2);
      }
      usedYs.push(yy);
    }
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, yy, w, h, 3) : ctx.rect(x, yy, w, h);
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 4, yy + h / 2 + 0.5);
  }

  function drawStaggeredPin(ctx, x, plotTop, plotBot, label, color, usedLanes, plotLeft, plotRight, maxLanes) {
    if (x < plotLeft - 2 || x > plotRight + 2) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(x, plotTop);
    ctx.lineTo(x, plotBot);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '600 10px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
    const tw = ctx.measureText(label).width + 10;
    const x0 = Math.max(plotLeft, Math.min(plotRight - tw, x - tw / 2));
    const x1 = x0 + tw;
    const lim = maxLanes || 4;
    let lane = 0;
    while (lane < lim) {
      const taken = usedLanes[lane] || [];
      if (!taken.some(([a, b]) => !(x1 + 3 < a || x0 - 3 > b))) break;
      lane++;
    }
    if (lane >= lim) lane = lim - 1;
    if (!usedLanes[lane]) usedLanes[lane] = [];
    usedLanes[lane].push([x0, x1]);
    const yBox = 3 + lane * 15;
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.16;
    ctx.fillRect(x0, yBox, tw, 13);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.8;
    ctx.strokeRect(x0, yBox, tw, 13);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x0 + tw / 2, yBox + 7);
    ctx.restore();
  }

  function createWidget(hostEl, trade, rec) {
    injectStyles();
    const meta = rec.meta || {};
    const kl = rec.klines || {};
    const tks = rec.ticks || {};
    const events = Array.isArray(rec.events) ? rec.events : [];
    const t0Ms = Number(rec.t0_ms || meta.opened_ms || 0);
    // Anchor millisecond zero-point cleanly on SIP/trigger milestone when within 5s of opened_ms
    const sipEv = events.find(e => e.kind === 'sip' && Math.abs(e.ms - t0Ms) <= 5000);
    const msZeroMs = sipEv ? Number(sipEv.ms) : t0Ms;
    const msShift = t0Ms - msZeroMs; // add to raw tick dt (relative to t0Ms) to get dt relative to msZeroMs
    const hasVenueTicks = Array.isArray(tks.venue) && tks.venue.length > 0;
    const hasUsTicks = Array.isArray(tks.us) && tks.us.length > 0;
    const hasVenueBars = Array.isArray(kl.bars) && kl.bars.length > 0;
    const hasUsBars = Array.isArray(kl.us_bars) && kl.us_bars.length > 0;

    const state = {
      mode: (hasVenueTicks || hasUsTicks) ? 'ms' : 'kline',
      msRange: [-4000, 12000],
      klSource: hasVenueBars ? 'venue' : 'us',
      showUsOverlay: hasUsTicks || hasUsBars,
      klStartIdx: 0,
      klEndIdx: 0,
      hoverX: null,
      hoverY: null,
      dragging: false,
      dragStartX: 0,
      dragAnchor: null,
      ro: null,
      mo: null,
    };

    function smartMsRange() {
      let lo = -3000;
      let hi = 10000;
      for (const ev of events) {
        if (ev.kind === 'close') continue;
        const dt = ev.ms - msZeroMs;
        if (dt >= -15000 && dt <= 60000) {
          if (dt < lo) lo = Math.max(-15000, dt - 1200);
          if (dt > hi && dt <= 15000) hi = Math.min(60000, dt + 2500);
        }
      }
      return [lo, Math.max(lo + 4000, hi)];
    }

    function activeBars() {
      return state.klSource === 'us' && hasUsBars ? kl.us_bars : (kl.bars || []);
    }

    function focusHoldRange() {
      const bars = activeBars();
      if (!bars.length) { state.klStartIdx = 0; state.klEndIdx = 0; return; }
      const opMs = Number(meta.opened_ms || t0Ms);
      const clMs = Number(meta.closed_ms || (opMs + 1800_000));
      const holdMs = Math.max(600_000, clMs - opMs);
      const loT = opMs - Math.max(25 * 60_000, holdMs * 0.45);
      const hiT = clMs + Math.max(45 * 60_000, holdMs * 0.9);
      let i0 = 0;
      let i1 = bars.length - 1;
      for (let i = 0; i < bars.length; i++) { if (bars[i][0] >= loT) { i0 = Math.max(0, i - 2); break; } }
      for (let i = bars.length - 1; i >= 0; i--) { if (bars[i][0] <= hiT) { i1 = Math.min(bars.length - 1, i + 2); break; } }
      if (i1 - i0 < 28) {
        const mid = Math.round((i0 + i1) / 2);
        i0 = Math.max(0, mid - 20);
        i1 = Math.min(bars.length - 1, i0 + 40);
      }
      state.klStartIdx = i0;
      state.klEndIdx = i1;
    }

    function full4hRange() {
      const bars = activeBars();
      state.klStartIdx = 0;
      state.klEndIdx = Math.max(0, bars.length - 1);
    }

    state.msRange = smartMsRange();
    focusHoldRange();

    const pidKey = String(trade.position_id || rec.pid || '').trim();
    const saved = pidKey ? _viewState.get(pidKey) : null;
    if (saved) {
      if (saved.mode === 'ms' || saved.mode === 'kline') state.mode = saved.mode;
      if (Array.isArray(saved.msRange) && saved.msRange.length === 2) state.msRange = [saved.msRange[0], saved.msRange[1]];
      if ((saved.klSource === 'venue' && hasVenueBars) || (saved.klSource === 'us' && hasUsBars)) state.klSource = saved.klSource;
      if (typeof saved.showUsOverlay === 'boolean') state.showUsOverlay = saved.showUsOverlay;
      const curBars = activeBars();
      if (Number.isInteger(saved.klStartIdx) && Number.isInteger(saved.klEndIdx) && curBars.length > 0) {
        state.klStartIdx = Math.max(0, Math.min(curBars.length - 1, saved.klStartIdx));
        state.klEndIdx = Math.max(state.klStartIdx, Math.min(curBars.length - 1, saved.klEndIdx));
      }
    }
    function persistView() {
      if (!pidKey) return;
      _viewState.set(pidKey, {
        mode: state.mode,
        msRange: [state.msRange[0], state.msRange[1]],
        klSource: state.klSource,
        showUsOverlay: state.showUsOverlay,
        klStartIdx: state.klStartIdx,
        klEndIdx: state.klEndIdx,
      });
    }

    const pnlUsdN = _fin(meta.net_pnl_usd);
    const pnlPctN = _fin(meta.net_pnl_pct);
    const pnlRef = pnlUsdN !== null ? pnlUsdN : pnlPctN;
    const isPnlPos = pnlRef === null || pnlRef >= 0;
    const pnlCls = pnlRef === null ? '' : (pnlRef >= 0 ? 'pos' : 'neg');
    const pnlDisp = pnlUsdN !== null
      ? `${fUsd(pnlUsdN)}${pnlPctN !== null ? ` (${fPct(pnlPctN)})` : ''}`
      : (pnlPctN !== null ? fPct(pnlPctN) : '--');
    const slipStr = meta.total_slip_bps != null
      ? `${Number(meta.total_slip_bps) >= 0 ? '+' : ''}${Number(meta.total_slip_bps).toFixed(1)} bps`
      : '--';
    const e2eStr = meta.e2e_ms != null ? `${Number(meta.e2e_ms).toFixed(0)} ms` : (meta.ws_ms != null ? `发单 ${Number(meta.ws_ms).toFixed(0)} ms` : '--');
    const mfeStr = meta.mfe_pct != null ? `${fPct(meta.mfe_pct)} @ $${fPx(meta.mfe_px)}` : '--';
    const maeStr = meta.mae_pct != null ? `${fPct(meta.mae_pct)} @ $${fPx(meta.mae_px)}` : '--';

    hostEl.innerHTML = `
<div class="tc-wrap">
  <div class="tc-top">
    <div class="tc-seg" role="tablist">
      <button type="button" class="tc-mode-btn${state.mode === 'ms' ? ' active' : ''}" data-m="ms">⚡ 毫秒级瞬时入场窗</button>
      <button type="button" class="tc-mode-btn${state.mode === 'kline' ? ' active' : ''}" data-m="kline">🕯 前后 4 小时 K 线</button>
    </div>
    <div class="tc-ctrl" data-tc-ctrl></div>
    <span class="tc-src" data-tc-src></span>
  </div>
  <div class="tc-kpi">
    <span class="tc-kpi-item"><span>开仓价</span><b>$${esc(fPx(meta.entry_px))}</b></span>
    <span class="tc-kpi-item"><span>平仓价</span><b>${meta.exit_px != null ? '$' + esc(fPx(meta.exit_px)) : '持仓中'}</b></span>
    <span class="tc-kpi-item"><span>止损线</span><b class="neg">${meta.sl_px != null ? '$' + esc(fPx(meta.sl_px)) + ' (' + esc(meta.hard_sl_pct ?? '') + '%)' : '--'}</b></span>
    <span class="tc-kpi-item"><span>T0→成交</span><b>${esc(e2eStr)}</b></span>
    <span class="tc-kpi-item"><span>总滑点</span><b class="warn">${esc(slipStr)}</b></span>
    <span class="tc-kpi-item"><span>最高浮盈 MFE</span><b class="pos">${esc(mfeStr)}</b></span>
    <span class="tc-kpi-item"><span>最大回撤 MAE</span><b class="neg">${esc(maeStr)}</b></span>
    <span class="tc-kpi-item"><span>净盈亏</span><b class="${pnlCls}">${esc(pnlDisp)}</b></span>
  </div>
  <div class="tc-stage"><canvas></canvas><div class="tc-tip" hidden></div></div>
  <div class="tc-foot">
    <div class="tc-legend" data-tc-lg></div>
    <span>滚轮缩放 · 拖拽平移 · 双击重置</span>
  </div>
</div>`;

    const wrap = hostEl.querySelector('.tc-wrap');
    const ctrlEl = wrap.querySelector('[data-tc-ctrl]');
    const srcEl = wrap.querySelector('[data-tc-src]');
    const lgEl = wrap.querySelector('[data-tc-lg]');
    const stage = wrap.querySelector('.tc-stage');
    const canvas = stage.querySelector('canvas');
    const tip = stage.querySelector('.tc-tip');

    function syncControls() {
      const C = themeColors();
      wrap.querySelectorAll('.tc-mode-btn').forEach(b => b.classList.toggle('active', b.dataset.m === state.mode));
      if (state.mode === 'ms') {
        const [lo, hi] = state.msRange;
        ctrlEl.innerHTML = `
          <button type="button" class="tc-zbtn${lo >= -4500 && hi <= 13000 ? ' active' : ''}" data-act="ms-core">入场核心</button>
          <button type="button" class="tc-zbtn${lo === -10000 && hi === 30000 ? ' active' : ''}" data-act="ms-30">±10s~+30s</button>
          <button type="button" class="tc-zbtn${lo === -15000 && hi === 60000 ? ' active' : ''}" data-act="ms-all">全窗 -15s~+60s</button>
          ${hasUsTicks ? `<label class="tc-chk"><input type="checkbox" data-act="us-ov"${state.showUsOverlay ? ' checked' : ''}>美股正股 SIP 叠加</label>` : ''}
        `;
        const isWarn = !hasVenueTicks;
        srcEl.className = 'tc-src' + (isWarn ? ' warn' : '');
        srcEl.textContent = hasVenueTicks
          ? `${tks.venue_source_zh || '合约逐笔'}${hasUsTicks ? ' + 美股 SIP' : ''}`
          : (tks.venue_source_zh || '仅美股 SIP 逐笔');
        lgEl.innerHTML = [
          hasVenueTicks ? `<span class="tc-lg"><i class="tc-dot" style="background:${C.venueLine}"></i>${esc(tks.venue_source_zh || '合约逐笔')}</span>` : '',
          hasUsTicks && state.showUsOverlay ? `<span class="tc-lg"><i class="tc-dot" style="background:${C.us}"></i>美股 SIP 正股</span>` : '',
          `<span class="tc-lg"><i class="tc-dot" style="background:${C.entry}"></i>开仓价</span>`,
          `<span class="tc-lg"><i class="tc-dot" style="background:${C.sl}"></i>止损线</span>`,
        ].filter(Boolean).join('');
      } else {
        const bars = activeBars();
        const isFull = state.klStartIdx === 0 && state.klEndIdx >= Math.max(0, bars.length - 1);
        ctrlEl.innerHTML = `
          <button type="button" class="tc-zbtn${!isFull ? ' active' : ''}" data-act="kl-hold">聚焦持仓</button>
          <button type="button" class="tc-zbtn${isFull ? ' active' : ''}" data-act="kl-all">全览 ±4H</button>
          ${hasVenueBars && hasUsBars ? `<button type="button" class="tc-zbtn${state.klSource === 'venue' ? ' active' : ''}" data-act="src-v">合约(${esc(kl.interval || '1m')})</button><button type="button" class="tc-zbtn${state.klSource === 'us' ? ' active' : ''}" data-act="src-u">美股SIP(1m)</button>` : ''}
          ${hasUsBars && state.klSource === 'venue' ? `<label class="tc-chk"><input type="checkbox" data-act="us-ov"${state.showUsOverlay ? ' checked' : ''}>叠加美股走势</label>` : ''}
        `;
        const is3m = state.klSource === 'venue' && kl.interval && kl.interval !== '1m';
        srcEl.className = 'tc-src' + (is3m ? ' warn' : '');
        srcEl.textContent = state.klSource === 'us'
          ? (kl.us_source_zh || '美股正股 SIP 1m K线')
          : `${kl.source_zh || '合约 K 线'} (${bars.length} 根)`;
        lgEl.innerHTML = [
          `<span class="tc-lg"><i class="tc-dot" style="background:${C.up}"></i>阳线 / MFE 最高浮盈</span>`,
          `<span class="tc-lg"><i class="tc-dot" style="background:${C.down}"></i>阴线 / MAE 最大回撤 / 止损</span>`,
          `<span class="tc-lg"><i class="tc-dot" style="background:${C.entry}"></i>开仓价</span>`,
          state.showUsOverlay && state.klSource === 'venue' && hasUsBars ? `<span class="tc-lg"><i class="tc-dot" style="background:${C.us}"></i>美股 SIP 收盘线</span>` : '',
        ].filter(Boolean).join('');
      }
    }

    function draw() {
      const rect = stage.getBoundingClientRect();
      const cssW = Math.max(260, Math.floor(rect.width));
      const cssH = Math.max(220, Math.floor(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }
      canvas._cssW = cssW;
      canvas._cssH = cssH;
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const C = themeColors();
      ctx.fillStyle = C.bg;
      ctx.fillRect(0, 0, cssW, cssH);

      const padT = state.mode === 'ms' ? PAD_T_MS : PAD_T_KL;
      const plotL = PAD_L;
      const plotR = cssW - PAD_R;
      const plotW = Math.max(60, plotR - plotL);
      const innerH = cssH - padT - PAD_B;
      const priceH = Math.floor(innerH * 0.74);
      const volTop = padT + priceH + VOL_GAP;
      const volH = Math.max(28, innerH - priceH - VOL_GAP);
      const priceBot = padT + priceH;
      const volBot = volTop + volH;

      if (state.mode === 'ms') {
        drawMsMode(ctx, C, { padT, plotL, plotR, plotW, priceH, priceBot, volTop, volH, volBot, cssW, cssH });
      } else {
        drawKlineMode(ctx, C, { padT, plotL, plotR, plotW, priceH, priceBot, volTop, volH, volBot, cssW, cssH });
      }
    }

    function drawMsMode(ctx, C, g) {
      const [xMin, xMax] = state.msRange;
      const span = Math.max(100, xMax - xMin);
      const vRows = (tks.venue || []).map(r => [r[0] + msShift, ...r.slice(1)]).filter(r => r[0] >= xMin && r[0] <= xMax);
      const uRows = (state.showUsOverlay ? (tks.us || []) : []).map(r => [r[0] + msShift, ...r.slice(1)]).filter(r => r[0] >= xMin && r[0] <= xMax);

      if (!vRows.length && !uRows.length) {
        ctx.fillStyle = C.axis;
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('该时间窗暂无毫秒逐笔数据，可点「全窗」或切至「前后 4 小时 K 线」查看', g.plotL + g.plotW / 2, g.padT + g.priceH / 2);
        tip.hidden = true;
        return;
      }

      let pMin = Infinity;
      let pMax = -Infinity;
      let vMax = 0;
      const pushP = p => { const n = Number(p); if (Number.isFinite(n) && n > 0) { if (n < pMin) pMin = n; if (n > pMax) pMax = n; } };
      for (const r of vRows) { pushP(r[1]); if (r[4]) pushP(r[4]); if (r[5]) pushP(r[5]); if (r[2] > vMax) vMax = r[2]; }
      for (const r of uRows) { pushP(r[1]); if (!vRows.length && r[2] > vMax) vMax = r[2]; }
      pushP(meta.entry_px);
      pushP(meta.pre_anchor_px);
      if (meta.sl_px != null && pMin !== Infinity) {
        const bandMid = (pMin + pMax) / 2;
        if (Math.abs(meta.sl_px - bandMid) / bandMid <= 0.045) pushP(meta.sl_px);
      }
      if (!Number.isFinite(pMin) || !Number.isFinite(pMax)) return;
      const pPad = Math.max((pMax - pMin) * 0.14, pMax * 0.0012);
      pMin -= pPad;
      pMax += pPad;

      const xOf = dt => g.plotL + ((dt - xMin) / span) * g.plotW;
      const yOf = p => g.padT + ((pMax - p) / (pMax - pMin)) * g.priceH;

      // Grid lines (price + time)
      ctx.strokeStyle = C.grid;
      ctx.lineWidth = 1;
      ctx.font = '10.5px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace';
      ctx.fillStyle = C.axis;
      for (let i = 0; i <= 4; i++) {
        const y = g.padT + (g.priceH * i) / 4;
        const pv = pMax - ((pMax - pMin) * i) / 4;
        ctx.beginPath(); ctx.moveTo(g.plotL, y); ctx.lineTo(g.plotR, y); ctx.stroke();
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(fPx(pv), g.plotR + 6, y);
      }
      const xTicks = 6;
      for (let i = 0; i <= xTicks; i++) {
        const dt = xMin + (span * i) / xTicks;
        const x = xOf(dt);
        ctx.beginPath(); ctx.moveTo(x, g.padT); ctx.lineTo(x, g.volBot); ctx.stroke();
        ctx.textAlign = i === 0 ? 'left' : (i === xTicks ? 'right' : 'center');
        ctx.textBaseline = 'top';
        ctx.fillText(fmtRelMs(dt), x, g.volBot + 5);
      }

      // Slippage band between pre_anchor_px and entry_px
      if (meta.pre_anchor_px > 0 && meta.entry_px > 0) {
        const yA = yOf(meta.pre_anchor_px);
        const yE = yOf(meta.entry_px);
        ctx.fillStyle = C.slipBand;
        ctx.fillRect(g.plotL, Math.min(yA, yE), g.plotW, Math.max(1.5, Math.abs(yE - yA)));
      }

      // Reference horizontal lines with anti-overlap right tags
      const usedTagYs = [];
      const hLine = (px, col, dash, tag) => {
        if (!px || px < pMin || px > pMax) return;
        const y = yOf(px);
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.1;
        ctx.setLineDash(dash);
        ctx.beginPath(); ctx.moveTo(g.plotL, y); ctx.lineTo(g.plotR, y); ctx.stroke();
        ctx.restore();
        drawPriceTag(ctx, g.plotR, y, tag, col, '#ffffff', g.padT, usedTagYs);
      };
      hLine(meta.entry_px, C.entry, [4, 2], '开 ' + fPx(meta.entry_px));
      hLine(meta.pre_anchor_px, C.anchor, [2, 3], '基 ' + fPx(meta.pre_anchor_px));
      hLine(meta.sl_px, C.sl, [5, 3], '止 ' + fPx(meta.sl_px));

      // Volume sub-pane
      const volRows = vRows.length ? vRows : uRows;
      if (vMax > 0) {
        for (const r of volRows) {
          if (!r[2]) continue;
          const x = xOf(r[0]);
          const h = Math.max(1.5, (r[2] / vMax) * (g.volH - 4));
          ctx.fillStyle = vRows.length ? (r[3] < 0 ? C.down : C.up) : C.us;
          ctx.globalAlpha = 0.65;
          ctx.fillRect(x - 1, g.volBot - h, 2, h);
        }
        ctx.globalAlpha = 1;
      }

      // US SIP overlay line
      if (uRows.length) {
        ctx.save();
        ctx.strokeStyle = C.us;
        ctx.lineWidth = vRows.length ? 1.5 : 2;
        ctx.setLineDash(vRows.length ? [4, 3] : []);
        ctx.beginPath();
        for (let i = 0; i < uRows.length; i++) {
          const x = xOf(uRows[i][0]);
          const y = yOf(uRows[i][1]);
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Venue BBO bid/ask band (for Tokyo live BBO captures) & venue tick curve
      if (vRows.length) {
        const hasBidAsk = vRows.some(r => r.length >= 6 && r[4] > 0 && r[5] > 0);
        if (hasBidAsk) {
          ctx.fillStyle = C.bboBand;
          ctx.beginPath();
          let started = false;
          for (const r of vRows) {
            if (r.length >= 6 && r[5] > 0) {
              const x = xOf(r[0]); const y = yOf(r[5]);
              if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
            }
          }
          for (let i = vRows.length - 1; i >= 0; i--) {
            const r = vRows[i];
            if (r.length >= 6 && r[4] > 0) ctx.lineTo(xOf(r[0]), yOf(r[4]));
          }
          ctx.closePath();
          ctx.fill();
        }
        ctx.strokeStyle = C.venueLine;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (let i = 0; i < vRows.length; i++) {
          const x = xOf(vRows[i][0]);
          const y = yOf(vRows[i][1]);
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
        if (vRows.length <= 420) {
          for (const r of vRows) {
            ctx.fillStyle = r[3] < 0 ? C.down : (r[3] > 0 ? C.up : C.venueLine);
            ctx.beginPath();
            ctx.arc(xOf(r[0]), yOf(r[1]), 2.1, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Vertical milestone pins anchored consistently to msZeroMs
      const lanes = [];
      for (const ev of events) {
        const dt = ev.ms - msZeroMs;
        if (dt < xMin || dt > xMax) continue;
        const x = xOf(dt);
        const col = eventColor(ev.kind, C);
        const tag = `${ev.label} ${fmtRelMs(dt)}`;
        drawStaggeredPin(ctx, x, g.padT, g.priceBot, tag, col, lanes, g.plotL, g.plotR, 4);
        if (ev.px && ev.px >= pMin && ev.px <= pMax) {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(x, yOf(ev.px), 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }

      // Hover crosshair & tooltip
      if (state.hoverX != null && state.hoverX >= g.plotL && state.hoverX <= g.plotR) {
        const dtH = xMin + ((state.hoverX - g.plotL) / g.plotW) * span;
        const nearest = arr => {
          if (!arr.length) return null;
          let lo = 0, hi = arr.length - 1;
          while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid][0] < dtH) lo = mid + 1; else hi = mid; }
          if (lo > 0 && Math.abs(arr[lo - 1][0] - dtH) < Math.abs(arr[lo][0] - dtH)) return arr[lo - 1];
          return arr[lo];
        };
        const nv = nearest(vRows);
        const nu = nearest(uRows);
        const snapDt = nv ? nv[0] : (nu ? nu[0] : dtH);
        const xC = xOf(snapDt);
        ctx.save();
        ctx.strokeStyle = C.cross;
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(xC, g.padT); ctx.lineTo(xC, g.volBot); ctx.stroke();
        if (state.hoverY >= g.padT && state.hoverY <= g.priceBot) {
          ctx.beginPath(); ctx.moveTo(g.plotL, state.hoverY); ctx.lineTo(g.plotR, state.hoverY); ctx.stroke();
        }
        ctx.restore();
        const refPx = nv ? nv[1] : (nu ? nu[1] : null);
        const vsEntry = (refPx && meta.entry_px)
          ? ((trade.side === 'SELL' ? (meta.entry_px - refPx) : (refPx - meta.entry_px)) / meta.entry_px) * 100
          : null;
        const basisBps = (nv && nu && nu[1] > 0 && Math.abs(nv[0] - nu[0]) <= 5000) ? ((nv[1] - nu[1]) / nu[1]) * 10000 : null;
        const rowsHtml = [
          nv ? `<div class="tc-tip-row"><span>合约价</span><b>$${esc(fPx(nv[1]))}${nv[2] ? ' · ' + esc(fVol(nv[2])) : ''}</b></div>` : '',
          nu ? `<div class="tc-tip-row"><span>美股 SIP</span><b style="color:${C.us}">$${esc(fPx(nu[1]))}</b></div>` : '',
          basisBps != null ? `<div class="tc-tip-row"><span>合约-美股价差</span><b>${basisBps >= 0 ? '+' : ''}${basisBps.toFixed(1)} bps</b></div>` : '',
          vsEntry != null ? `<div class="tc-tip-row"><span>较开仓浮盈</span><b style="color:${vsEntry >= 0 ? C.up : C.down}">${esc(fPct(vsEntry))}</b></div>` : '',
        ].filter(Boolean).join('');
        tip.innerHTML = `<div class="tc-tip-hd">${esc(fmtBjClock(msZeroMs + snapDt, false, true))} BJ (${esc(fmtRelMs(snapDt))})</div>${rowsHtml}`;
        tip.hidden = false;
        const tw = tip.offsetWidth || 210;
        tip.style.left = `${(xC + tw + 18 > g.cssW) ? Math.max(8, xC - tw - 12) : xC + 12}px`;
        tip.style.top = `${Math.max(8, Math.min(g.cssH - (tip.offsetHeight || 90) - 8, (state.hoverY || 50) - 20))}px`;
      } else {
        tip.hidden = true;
      }
    }

    function drawKlineMode(ctx, C, g) {
      const bars = activeBars();
      if (!bars.length) {
        ctx.fillStyle = C.axis;
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('暂无 ±4H K 线数据', g.plotL + g.plotW / 2, g.padT + g.priceH / 2);
        tip.hidden = true;
        return;
      }
      const i0 = Math.max(0, Math.min(bars.length - 1, state.klStartIdx));
      const i1 = Math.max(i0, Math.min(bars.length - 1, state.klEndIdx));
      const vis = bars.slice(i0, i1 + 1);
      const n = vis.length;
      const barSec = state.klSource === 'us' ? 60 : Number(kl.bar_sec || 60);
      const barMs = barSec * 1000;
      const tStart = vis[0][0];
      const tEnd = vis[n - 1][0] + barMs;

      let pMin = Infinity;
      let pMax = -Infinity;
      let vMax = 0;
      const pushP = p => { const v = Number(p); if (Number.isFinite(v) && v > 0) { if (v < pMin) pMin = v; if (v > pMax) pMax = v; } };
      for (const b of vis) { pushP(b[2]); pushP(b[3]); if (b[5] > vMax) vMax = b[5]; }
      pushP(meta.entry_px);
      if (meta.exit_px) pushP(meta.exit_px);
      if (meta.sl_px && pMin !== Infinity) {
        const mid = (pMin + pMax) / 2;
        if (Math.abs(meta.sl_px - mid) / mid <= 0.16) pushP(meta.sl_px);
      }
      if (!Number.isFinite(pMin) || !Number.isFinite(pMax)) {
        tip.hidden = true;
        return;
      }
      const pPad = Math.max((pMax - pMin) * 0.10, pMax * 0.002);
      pMin -= pPad;
      pMax += pPad;

      const stepW = g.plotW / Math.max(1, n);
      const xOfIdx = idx => g.plotL + (idx + 0.5) * stepW;
      const xOfMs = ms => {
        if (ms <= tStart) return g.plotL;
        if (ms >= tEnd) return g.plotR;
        let lo = 0, hi = n - 1;
        while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (vis[mid][0] <= ms) lo = mid; else hi = mid - 1; }
        const frac = Math.max(0, Math.min(1, (ms - vis[lo][0]) / barMs));
        return g.plotL + (lo + frac) * stepW;
      };
      const yOf = p => g.padT + ((pMax - p) / (pMax - pMin)) * g.priceH;

      // Holding zone shading
      const opMs = Number(meta.opened_ms || t0Ms);
      const clMs = Number(meta.closed_ms || tEnd);
      if (clMs >= tStart && opMs <= tEnd) {
        const hx0 = Math.max(g.plotL, xOfMs(opMs));
        const hx1 = Math.min(g.plotR, xOfMs(clMs));
        ctx.fillStyle = isPnlPos ? C.holdWin : C.holdLoss;
        ctx.fillRect(hx0, g.padT, Math.max(2, hx1 - hx0), g.priceH);
      }

      // Grid lines
      ctx.strokeStyle = C.grid;
      ctx.lineWidth = 1;
      ctx.font = '10.5px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace';
      ctx.fillStyle = C.axis;
      for (let i = 0; i <= 4; i++) {
        const y = g.padT + (g.priceH * i) / 4;
        const pv = pMax - ((pMax - pMin) * i) / 4;
        ctx.beginPath(); ctx.moveTo(g.plotL, y); ctx.lineTo(g.plotR, y); ctx.stroke();
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(fPx(pv), g.plotR + 6, y);
      }
      const xStep = Math.max(1, Math.floor(n / 6));
      for (let i = 0; i < n; i += xStep) {
        const x = xOfIdx(i);
        ctx.beginPath(); ctx.moveTo(x, g.padT); ctx.lineTo(x, g.volBot); ctx.stroke();
        ctx.textAlign = i === 0 ? 'left' : 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(fmtBjClock(vis[i][0], false, false), x, g.volBot + 5);
      }

      // Candlesticks & Volume bars
      const bodyW = Math.max(1.2, Math.min(11, stepW * 0.68));
      for (let i = 0; i < n; i++) {
        const b = vis[i];
        const x = xOfIdx(i);
        const up = b[4] >= b[1];
        const col = up ? C.up : C.down;
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, yOf(b[2]));
        ctx.lineTo(x, yOf(b[3]));
        ctx.stroke();
        const yO = yOf(b[1]);
        const yC = yOf(b[4]);
        const yTop = Math.min(yO, yC);
        const bh = Math.max(1.2, Math.abs(yC - yO));
        ctx.fillRect(x - bodyW / 2, yTop, bodyW, bh);
        if (vMax > 0 && b[5] > 0) {
          const vh = Math.max(1, (b[5] / vMax) * (g.volH - 4));
          ctx.globalAlpha = 0.52;
          ctx.fillRect(x - bodyW / 2, g.volBot - vh, bodyW, vh);
          ctx.globalAlpha = 1;
        }
      }

      // Optional US SIP 1m close overlay clipped strictly inside the price pane
      if (state.showUsOverlay && state.klSource === 'venue' && hasUsBars) {
        const uVis = kl.us_bars.filter(b => b[0] >= tStart && b[0] <= tEnd);
        if (uVis.length > 1) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(g.plotL, g.padT, g.plotW, g.priceH);
          ctx.clip();
          ctx.strokeStyle = C.us;
          ctx.lineWidth = 1.3;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          for (let i = 0; i < uVis.length; i++) {
            const x = xOfMs(uVis[i][0] + 30_000);
            const y = yOf(uVis[i][4]);
            i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
          }
          ctx.stroke();
          ctx.restore();
        }
      }

      // Horizontal price lines (Entry, Exit, SL) with anti-overlap tags
      const usedTagYs = [];
      const hLine = (px, col, dash, tag) => {
        if (!px || px < pMin || px > pMax) return;
        const y = yOf(px);
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.1;
        ctx.setLineDash(dash);
        ctx.beginPath(); ctx.moveTo(g.plotL, y); ctx.lineTo(g.plotR, y); ctx.stroke();
        ctx.restore();
        drawPriceTag(ctx, g.plotR, y, tag, col, '#ffffff', g.padT, usedTagYs);
      };
      hLine(meta.entry_px, C.entry, [4, 2], '开 ' + fPx(meta.entry_px));
      if (meta.exit_px) hLine(meta.exit_px, isPnlPos ? C.exitWin : C.exitLoss, [2, 3], '平 ' + fPx(meta.exit_px));
      hLine(meta.sl_px, C.sl, [5, 3], '止 ' + fPx(meta.sl_px));

      // Milestones + Entry / Exit / MFE / MAE markers
      const lanes = [];
      for (const ev of events) {
        if (!['news', 'sip', 'fill', 'anti_wick', 'close'].includes(ev.kind)) continue;
        if (ev.ms < tStart || ev.ms > tEnd) continue;
        const x = xOfMs(ev.ms);
        const col = ev.kind === 'close' ? (isPnlPos ? C.exitWin : C.exitLoss) : eventColor(ev.kind, C);
        const lb = ev.kind === 'fill' ? (trade.side === 'SELL' ? '▼ 开空' : '▲ 开多') : (ev.kind === 'close' ? '● 平仓' : ev.label);
        drawStaggeredPin(ctx, x, g.padT, g.priceBot, lb, col, lanes, g.plotL, g.plotR, 2);
      }

      const drawMarker = (ms, px, col, shape, text) => {
        if (!ms || !px || ms < tStart || ms > tEnd || px < pMin || px > pMax) return;
        const x = xOfMs(ms);
        const y = yOf(px);
        ctx.save();
        ctx.fillStyle = col;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        if (shape === 'up') {
          ctx.moveTo(x, y - 6); ctx.lineTo(x + 5, y + 4); ctx.lineTo(x - 5, y + 4); ctx.closePath();
        } else if (shape === 'down') {
          ctx.moveTo(x, y + 6); ctx.lineTo(x + 5, y - 4); ctx.lineTo(x - 5, y - 4); ctx.closePath();
        } else if (shape === 'diamond') {
          ctx.moveTo(x, y - 5); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 5, y); ctx.closePath();
        } else {
          ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.stroke();
        if (text) {
          ctx.font = '600 10px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace';
          const tw = ctx.measureText(text).width + 8;
          const tx = Math.max(g.plotL + 2, Math.min(g.plotR - tw - 2, x - tw / 2));
          const ty = shape === 'down' ? Math.min(g.priceBot - 15, y + 9) : Math.max(g.padT + 2, y - 20);
          ctx.fillStyle = col;
          ctx.fillRect(tx, ty, tw, 14);
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, tx + tw / 2, ty + 7.5);
        }
        ctx.restore();
      };

      drawMarker(opMs, meta.entry_px, C.entry, trade.side === 'SELL' ? 'down' : 'up', '');
      if (meta.closed_ms && meta.exit_px) {
        drawMarker(meta.closed_ms, meta.exit_px, isPnlPos ? C.exitWin : C.exitLoss, 'circle', '');
      }
      if (meta.mfe_ms && meta.mfe_px && meta.mfe_pct != null && Math.abs(meta.mfe_pct) >= 0.05) {
        drawMarker(meta.mfe_ms, meta.mfe_px, C.up, 'diamond', `MFE ${fPct(meta.mfe_pct)}`);
      }
      if (meta.mae_ms && meta.mae_px && meta.mae_pct != null && Math.abs(meta.mae_pct) >= 0.05) {
        drawMarker(meta.mae_ms, meta.mae_px, C.down, 'diamond', `MAE ${fPct(meta.mae_pct)}`);
      }

      // Hover crosshair & OHLCV tooltip
      if (state.hoverX != null && state.hoverX >= g.plotL && state.hoverX <= g.plotR) {
        const idx = Math.max(0, Math.min(n - 1, Math.floor((state.hoverX - g.plotL) / stepW)));
        const b = vis[idx];
        const xC = xOfIdx(idx);
        ctx.save();
        ctx.strokeStyle = C.cross;
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(xC, g.padT); ctx.lineTo(xC, g.volBot); ctx.stroke();
        if (state.hoverY >= g.padT && state.hoverY <= g.priceBot) {
          ctx.beginPath(); ctx.moveTo(g.plotL, state.hoverY); ctx.lineTo(g.plotR, state.hoverY); ctx.stroke();
        }
        ctx.restore();
        const barChg = b[1] > 0 ? ((b[4] - b[1]) / b[1]) * 100 : 0;
        const vsEntry = meta.entry_px > 0
          ? ((trade.side === 'SELL' ? (meta.entry_px - b[4]) : (b[4] - meta.entry_px)) / meta.entry_px) * 100
          : null;
        tip.innerHTML = `<div class="tc-tip-hd">${esc(fmtBjClock(b[0], true, false))} BJ (${esc(state.klSource === 'us' ? '1m 美股' : (kl.interval || '1m'))})</div>`
          + `<div class="tc-tip-row"><span>开 / 收</span><b>$${esc(fPx(b[1]))} / $${esc(fPx(b[4]))}</b></div>`
          + `<div class="tc-tip-row"><span>高 / 低</span><b>$${esc(fPx(b[2]))} / $${esc(fPx(b[3]))}</b></div>`
          + `<div class="tc-tip-row"><span>单根涨跌</span><b style="color:${barChg >= 0 ? C.up : C.down}">${esc(fPct(barChg))}</b></div>`
          + `<div class="tc-tip-row"><span>成交量</span><b>${esc(fVol(b[5]))}</b></div>`
          + (vsEntry != null ? `<div class="tc-tip-row"><span>较开仓浮盈</span><b style="color:${vsEntry >= 0 ? C.up : C.down}">${esc(fPct(vsEntry))}</b></div>` : '');
        tip.hidden = false;
        const tw = tip.offsetWidth || 215;
        tip.style.left = `${(xC + tw + 18 > g.cssW) ? Math.max(8, xC - tw - 12) : xC + 12}px`;
        tip.style.top = `${Math.max(8, Math.min(g.cssH - (tip.offsetHeight || 115) - 8, (state.hoverY || 50) - 24))}px`;
      } else {
        tip.hidden = true;
      }
    }

    // Mode switch & toolbar actions
    wrap.addEventListener('click', e => {
      const mb = e.target.closest('.tc-mode-btn');
      if (mb && mb.dataset.m) {
        state.mode = mb.dataset.m;
        persistView();
        syncControls();
        draw();
        return;
      }
      const zb = e.target.closest('.tc-zbtn');
      if (!zb) return;
      const act = zb.dataset.act;
      if (act === 'ms-core') state.msRange = smartMsRange();
      else if (act === 'ms-30') state.msRange = [-10000, 30000];
      else if (act === 'ms-all') state.msRange = [-15000, 60000];
      else if (act === 'kl-hold') focusHoldRange();
      else if (act === 'kl-all') full4hRange();
      else if (act === 'src-v') { state.klSource = 'venue'; focusHoldRange(); }
      else if (act === 'src-u') { state.klSource = 'us'; focusHoldRange(); }
      persistView();
      syncControls();
      draw();
    });
    wrap.addEventListener('change', e => {
      if (e.target && e.target.dataset && e.target.dataset.act === 'us-ov') {
        state.showUsOverlay = Boolean(e.target.checked);
        persistView();
        syncControls();
        draw();
      }
    });

    // Pointer pan + hover + wheel zoom + dblclick reset
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      state.dragging = true;
      state.dragStartX = e.clientX;
      state.dragAnchor = state.mode === 'ms' ? [...state.msRange] : [state.klStartIdx, state.klEndIdx];
      canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      const r = canvas.getBoundingClientRect();
      state.hoverX = e.clientX - r.left;
      state.hoverY = e.clientY - r.top;
      if (state.dragging && state.dragAnchor) {
        const dx = e.clientX - state.dragStartX;
        const plotW = Math.max(60, r.width - PAD_L - PAD_R);
        if (state.mode === 'ms') {
          const span = state.dragAnchor[1] - state.dragAnchor[0];
          const shift = -(dx / plotW) * span;
          let n0 = state.dragAnchor[0] + shift;
          let n1 = state.dragAnchor[1] + shift;
          if (n0 < -15000) { n1 += (-15000 - n0); n0 = -15000; }
          if (n1 > 60000) { n0 -= (n1 - 60000); n1 = 60000; }
          state.msRange = [Math.max(-15000, n0), Math.min(60000, n1)];
        } else {
          const bars = activeBars();
          const span = Math.max(1, state.dragAnchor[1] - state.dragAnchor[0]);
          const shift = Math.round(-(dx / plotW) * span);
          let i0 = state.dragAnchor[0] + shift;
          let i1 = state.dragAnchor[1] + shift;
          if (i0 < 0) { i1 += -i0; i0 = 0; }
          if (i1 > bars.length - 1) { i0 -= (i1 - (bars.length - 1)); i1 = bars.length - 1; }
          state.klStartIdx = Math.max(0, i0);
          state.klEndIdx = Math.min(Math.max(0, bars.length - 1), i1);
        }
      }
      draw();
    });
    const endDrag = () => { if (state.dragging) persistView(); state.dragging = false; state.dragAnchor = null; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('pointerleave', () => { endDrag(); state.hoverX = null; state.hoverY = null; tip.hidden = true; draw(); });
    canvas.addEventListener('dblclick', () => {
      if (state.mode === 'ms') state.msRange = smartMsRange();
      else focusHoldRange();
      persistView();
      syncControls();
      draw();
    });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      const plotW = Math.max(60, r.width - PAD_L - PAD_R);
      const ratio = Math.max(0, Math.min(1, (e.clientX - r.left - PAD_L) / plotW));
      const factor = e.deltaY > 0 ? 1.25 : 0.78;
      if (state.mode === 'ms') {
        const [a, b] = state.msRange;
        const cur = b - a;
        const nxt = Math.max(800, Math.min(75000, cur * factor));
        const foc = a + cur * ratio;
        let n0 = foc - nxt * ratio;
        let n1 = n0 + nxt;
        if (n0 < -15000) { n1 += (-15000 - n0); n0 = -15000; }
        if (n1 > 60000) { n0 -= (n1 - 60000); n1 = 60000; }
        state.msRange = [Math.max(-15000, n0), Math.min(60000, n1)];
      } else {
        const bars = activeBars();
        if (bars.length <= 16) return;
        const cur = Math.max(1, state.klEndIdx - state.klStartIdx);
        const nxt = Math.max(16, Math.min(bars.length - 1, Math.round(cur * factor)));
        const foc = state.klStartIdx + cur * ratio;
        let i0 = Math.round(foc - nxt * ratio);
        let i1 = i0 + nxt;
        if (i0 < 0) { i1 += -i0; i0 = 0; }
        if (i1 > bars.length - 1) { i0 -= (i1 - (bars.length - 1)); i1 = bars.length - 1; }
        state.klStartIdx = Math.max(0, i0);
        state.klEndIdx = Math.min(bars.length - 1, i1);
      }
      persistView();
      syncControls();
      draw();
    }, { passive: false });

    if (typeof ResizeObserver !== 'undefined') {
      state.ro = new ResizeObserver(() => draw());
      state.ro.observe(stage);
    }
    if (typeof MutationObserver !== 'undefined') {
      state.mo = new MutationObserver(() => { syncControls(); draw(); });
      state.mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }

    syncControls();
    draw();
    return {
      destroy() {
        try { state.ro && state.ro.disconnect(); } catch (_) {}
        try { state.mo && state.mo.disconnect(); } catch (_) {}
      },
    };
  }

  function destroyAt(hostEl) {
    const prev = _mounted.get(hostEl);
    if (prev) {
      prev.destroy();
      _mounted.delete(hostEl);
    }
  }

  function pruneDetached() {
    for (const [el, inst] of _mounted.entries()) {
      if (!el || !el.isConnected) {
        try { inst.destroy(); } catch (_) {}
        _mounted.delete(el);
      }
    }
  }

  async function open(hostEl, trade, loaderFn, ver) {
    if (!hostEl || !trade) return;
    injectStyles();
    destroyAt(hostEl);
    const pid = String(trade.position_id || '').trim();
    if (!pid) {
      hostEl.innerHTML = '<div class="tc-wrap"><div class="tc-state">该记录缺少持仓编号，无法匹配 K 线数据。</div></div>';
      return;
    }
    const gen = _resetGen;
    const wantVer = String(ver || '');
    if (_bundle && wantVer && _bundleVer && wantVer !== _bundleVer) {
      _bundle = null;
      _bundleVer = '';
    }
    if (!_bundle) {
      hostEl.innerHTML = '<div class="tc-wrap"><div class="tc-state">正在加载并解密开仓 K 线与毫秒逐笔数据…</div></div>';
      try {
        let p = _inflight;
        if (!p) {
          p = Promise.resolve().then(() => loaderFn());
          _inflight = p;
          const clr = () => { if (_inflight === p) _inflight = null; };
          p.then(clr, clr);
        }
        const loaded = await p;
        // Guard strictly against relock/reset or detached DOM BEFORE caching decrypted bundle in closure memory!
        if (gen !== _resetGen || !hostEl.isConnected) return;
        if (!loaded || typeof loaded !== 'object') {
          hostEl.innerHTML = '<div class="tc-wrap"><div class="tc-state">图表数据未就绪或已锁屏中止。</div></div>';
          return;
        }
        _bundle = loaded;
        _bundleVer = String(loaded.ver || wantVer || '');
      } catch (err) {
        if (gen !== _resetGen || !hostEl.isConnected) return;
        hostEl.innerHTML = `<div class="tc-wrap"><div class="tc-state">K 线数据加载失败（${esc(err && err.message ? err.message : '网络或解密异常')}），请刷新重试。</div></div>`;
        return;
      }
    }
    if (gen !== _resetGen || !hostEl.isConnected) return;
    const chartsMap = (_bundle && _bundle.charts && typeof _bundle.charts === 'object') ? _bundle.charts : null;
    const rec = (chartsMap && Object.prototype.hasOwnProperty.call(chartsMap, pid)) ? chartsMap[pid] : null;
    if (!rec) {
      const missTxt = trade && trade.is_simulated
        ? '该笔模拟单正在等待后台补拉 K 线快照（下一次同步后自动就绪）。'
        : '该笔实盘成交正在等待后台补拉 K 线与逐笔快照（通常于平仓或下一次同步后自动就绪）。';
      hostEl.innerHTML = `<div class="tc-wrap"><div class="tc-state">${missTxt}</div></div>`;
      return;
    }
    const inst = createWidget(hostEl, trade, rec);
    _mounted.set(hostEl, inst);
  }

  function syncVer(ver) {
    const v = String(ver || '');
    if (v && _bundleVer && v !== _bundleVer) {
      _bundle = null;
      _bundleVer = '';
    }
  }

  function mount(box, trades, loaderFn, ver) {
    // Always prune detached observers/canvases left over from rTrd() innerHTML replacement, even if filtered trades is empty!
    pruneDetached();
    if (!box || !Array.isArray(trades) || !trades.length) return;
    injectStyles();
    syncVer(ver);
    const rows = box.querySelectorAll('tr[data-tr-idx]');
    rows.forEach(trEl => {
      const idx = Number(trEl.getAttribute('data-tr-idx'));
      const trade = trades[idx];
      if (!trade) return;
      const pid = String(trade.position_id || '').trim();
      if (!pid) return;
      const symCell = trEl.children && trEl.children[1];
      if (!symCell) return;
      let subBox = symCell.querySelector('[data-sub-btns]') || symCell.lastElementChild;
      if (!subBox || subBox.tagName !== 'DIV') {
        subBox = document.createElement('div');
        subBox.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin-top:5px';
        symCell.appendChild(subBox);
      }
      const isOpen = _openPids.has(pid);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tc-btn';
      btn.setAttribute('data-ch-pid', pid);
      btn.setAttribute('aria-expanded', String(isOpen));
      btn.title = '展开/收起开仓瞬时 K 线（毫秒级入场窗 + 前后 4 小时分钟级 K 线）';
      btn.innerHTML = `<span class="ch-caret">${isOpen ? '▾' : '▸'}</span> 📈 开仓K线`;
      subBox.appendChild(btn);

      const panelRow = document.createElement('tr');
      panelRow.className = 'tc-row';
      panelRow.setAttribute('data-ch-panel', pid);
      panelRow.hidden = !isOpen;
      const td = document.createElement('td');
      td.colSpan = 7;
      panelRow.appendChild(td);
      trEl.parentNode.insertBefore(panelRow, trEl.nextSibling);

      if (isOpen) open(td, trade, loaderFn, ver);
      btn.addEventListener('click', () => {
        const nextOpen = !_openPids.has(pid);
        if (nextOpen) _openPids.add(pid);
        else _openPids.delete(pid);
        btn.setAttribute('aria-expanded', String(nextOpen));
        const ct = btn.querySelector('.ch-caret');
        if (ct) ct.textContent = nextOpen ? '▾' : '▸';
        panelRow.hidden = !nextOpen;
        if (nextOpen) open(td, trade, loaderFn, ver);
        else { destroyAt(td); td.innerHTML = ''; }
      });
    });
  }

  function _fin(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function _fPct(v) {
    const n = _fin(v);
    if (n === null) return '--';
    return `${n > 0 ? '+' : (n < 0 ? '-' : '')}${Math.abs(n).toFixed(2)}%`;
  }

  function _sBadge(cls, txt) {
    return txt ? `<span class="sim-b ${cls}">${esc(txt)}</span>` : '';
  }

  function _vTags(venues) {
    if (!Array.isArray(venues) || !venues.length) return '';
    return venues.map(v => {
      const l = String(v || '').toLowerCase();
      const c = l.includes('bin') ? 'bn' : (l.includes('$0') ? '' : (l.includes('hyp') ? 'hl' : ''));
      const t = c === 'bn' ? 'BN' : (c === 'hl' ? 'HL' : v);
      return `<span class="sim-v ${c}">${esc(t)}</span>`;
    }).join(' ');
  }

  function _fmtHold(sec) {
    const n = _fin(sec);
    if (n === null || n < 0) return '';
    const s = Math.round(n);
    if (s < 60) return `${s}s`;
    if (s < 3600) return `${Math.floor(s / 60)}m${s % 60 ? `${s % 60}s` : ''}`;
    return `${(s / 3600).toFixed(1)}h`;
  }

  function _barSrcZh(src) {
    const s = String(src || '').toLowerCase();
    if (s === 'binance_1m+ticks') return 'Binance 1m+逐笔';
    if (s === 'binance_1m') return 'Binance 1m K线';
    if (s === 'hyperliquid_1m+ticks') return 'HL 1m+逐笔';
    if (s === 'hyperliquid_1m') return 'HL 1m K线';
    if (s === 'alpaca_sip_1m+ticks') return '美股 SIP 1m+逐笔';
    if (s === 'alpaca_sip_1m' || s === 'alpaca_rest_sip_v2' || s === 'alpaca_sip_live') return '美股 SIP 1m K线';
    return '';
  }

  function _simEffPct(c) {
    const pl = _fin(c.sim_net_pct_lev);
    if (pl !== null) return pl;
    const p2 = _fin(c.sim_net_pct_2x);
    if (p2 !== null) return p2;
    return _fin(c.sim_net_pct_1x);
  }

  function _buildSimCurveSvg(settledRows) {
    const pts = settledRows
      .filter(c => _simEffPct(c) !== null)
      .slice()
      .sort((a, b) => (Date.parse(a.ts_utc || '') || 0) - (Date.parse(b.ts_utc || '') || 0));
    if (!pts.length) {
      return '<div class="sim-sub" style="text-align:center">产生已模拟平仓记录后自动绘制累计收益曲线</div>';
    }
    let acc = 0;
    const series = [{ lbl: '起点', sym: '', pct: 0, tradePct: 0, usd: null, ex: '' }];
    pts.forEach(c => {
      const tp = _simEffPct(c) || 0;
      acc += tp;
      series.push({
        lbl: c.ts_bj || '',
        sym: c.symbol || '',
        pct: Math.round(acc * 100) / 100,
        tradePct: tp,
        usd: _fin(c.sim_pnl_usd),
        ex: c.exit_reason_zh || '',
      });
    });
    const W = 420, H = 128, pL = 42, pR = 14, pT = 14, pB = 22, pW = W - pL - pR, pH = H - pT - pB;
    const vals = series.map(p => p.pct);
    let yMin = Math.min(0, ...vals), yMax = Math.max(0, ...vals);
    const pad = Math.max(1.5, (yMax - yMin) * 0.18);
    yMin -= pad; yMax += pad;
    const xAt = i => series.length <= 1 ? (pL + pW / 2) : (pL + (pW * i) / (series.length - 1));
    const yAt = v => pT + pH - ((v - yMin) / Math.max(0.01, yMax - yMin)) * pH;
    const zY = yAt(0);
    const stroke = acc >= 0 ? 'var(--g,var(--green,#22c55e))' : 'var(--r,var(--red,#ef4444))';
    const coords = series.map((p, i) => ({ x: xAt(i), y: yAt(p.pct), p, i }));
    const poly = coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const area = `${coords[0].x.toFixed(1)},${zY.toFixed(1)} ${poly} ${coords[coords.length - 1].x.toFixed(1)},${zY.toFixed(1)}`;
    const dots = coords.slice(1).map(c => {
      const fill = c.p.tradePct >= 0 ? 'var(--g,var(--green,#22c55e))' : 'var(--r,var(--red,#ef4444))';
      const tip = `${c.p.lbl} ${c.p.sym}｜单笔 ${_fPct(c.p.tradePct)}${c.p.usd !== null ? ` (${fUsd(c.p.usd)})` : ''}｜${c.p.ex}｜累计 ${_fPct(c.p.pct)}`;
      return `<g><title>${esc(tip)}</title><circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.6" fill="${fill}" stroke="var(--s2,#0f172a)" stroke-width="1.2"/></g>`;
    }).join('');
    const lastC = coords[coords.length - 1];
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" style="font-family:var(--fm,monospace)">`
      + `<line x1="${pL}" y1="${zY.toFixed(1)}" x2="${W - pR}" y2="${zY.toFixed(1)}" stroke="var(--bs,rgba(148,163,184,.35))" stroke-dasharray="3 3"/>`
      + `<text x="${pL - 5}" y="${pT + 6}" text-anchor="end" font-size="9.5" fill="var(--t3,#94a3b8)">${esc(_fPct(yMax))}</text>`
      + `<text x="${pL - 5}" y="${(zY + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="var(--t3,#94a3b8)">0%</text>`
      + `<text x="${pL - 5}" y="${pT + pH + 3}" text-anchor="end" font-size="9.5" fill="var(--t3,#94a3b8)">${esc(_fPct(yMin))}</text>`
      + `<polygon points="${area}" fill="${stroke}" opacity="0.14"/>`
      + `<polyline points="${poly}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`
      + dots
      + `<text x="${Math.min(W - pR, lastC.x).toFixed(1)}" y="${Math.max(11, lastC.y - 6).toFixed(1)}" text-anchor="end" font-size="10" font-weight="700" fill="${stroke}">${esc(_fPct(acc))}</text>`
      + `<text x="${pL}" y="${H - 5}" font-size="9.5" fill="var(--t3,#94a3b8)">${esc(series[1].lbl.slice(0, 5))}</text>`
      + `<text x="${W - pR}" y="${H - 5}" text-anchor="end" font-size="9.5" fill="var(--t3,#94a3b8)">${esc(series[series.length - 1].lbl.slice(0, 5))} (${pts.length}笔)</text>`
      + `</svg>`;
  }

  function _simToChartTrade(c) {
    const isSettled = c.status === 'SETTLED';
    const rawV = String(c.venue || '').toLowerCase();
    const ven = (rawV === 'binance' || rawV === 'hyperliquid')
      ? rawV
      : (Array.isArray(c.venue_keys) && c.venue_keys.length ? String(c.venue_keys[0]).toLowerCase() : '');
    const inst = c.instrument || (ven === 'binance' ? `${c.symbol}USDT` : (ven === 'hyperliquid' ? `xyz:${c.symbol}` : ''));
    return {
      position_id: c.id,
      symbol: c.symbol,
      venue: ven,
      venue_label: ven === 'binance' ? 'Binance' : (ven === 'hyperliquid' ? 'Hyperliquid' : '模拟美股'),
      instrument: inst,
      side: c.side || 'BUY',
      side_zh: c.side_zh || '做多',
      state: isSettled ? 'CLOSED' : 'OPEN',
      signal_bucket: c.track === 'earnings' ? 'earnings' : 'non_earnings',
      opened_utc: c.ts_utc || '',
      closed_utc: c.exit_ts_utc || '',
      entry_px: c.entry_px,
      exit_px: c.exit_px,
      hard_sl_pct: _fin(c.hard_sl_pct),
      net_pnl_usd: _fin(c.sim_pnl_usd),
      net_pnl_pct: _simEffPct(c),
      exit_reason_zh: c.exit_reason_zh || '',
      is_simulated: true,
    };
  }

  function renderSimLab(box, rows, summary, opts) {
    if (!box) return;
    injectStyles();
    pruneDetached();
    const o = opts || {};
    const allBase = Array.isArray(rows) ? rows : [];
    const sSum = (summary && typeof summary === 'object') ? summary : {};
    const grps = Array.isArray(sSum.groups) ? sSum.groups : [];
    const validIds = new Set(['all', ...grps.map(g => String(g.id || ''))]);
    if (!validIds.has(_simGroup)) _simGroup = 'all';

    const filtered = _simGroup === 'all' ? allBase : allBase.filter(c => c.sim_group === _simGroup);
    const settled = filtered.filter(c => c.status === 'SETTLED');
    const scored = settled.filter(c => _simEffPct(c) !== null);
    const winRows = scored.filter(c => (_fin(c.sim_net_pct_1x) ?? _simEffPct(c)) > 0);
    const lossRows = scored.filter(c => (_fin(c.sim_net_pct_1x) ?? _simEffPct(c)) <= 0);
    const wins = winRows.length;
    const sum1 = settled.reduce((a, c) => a + (_fin(c.sim_net_pct_1x) || 0), 0);
    const sumLev = settled.reduce((a, c) => a + (_simEffPct(c) || 0), 0);
    const avgW = winRows.length ? (winRows.reduce((a, c) => a + (_simEffPct(c) || 0), 0) / winRows.length) : null;
    const avgL = lossRows.length ? (lossRows.reduce((a, c) => a + (_simEffPct(c) || 0), 0) / lossRows.length) : null;
    const usdRows = settled.filter(c => _fin(c.sim_pnl_usd) !== null);
    const sumUsd = usdRows.length ? usdRows.reduce((a, c) => a + (_fin(c.sim_pnl_usd) || 0), 0) : null;
    const wrStr = scored.length ? `${((wins / scored.length) * 100).toFixed(1)}%` : '--';
    if (typeof o.setSubtitle === 'function') {
      const usdPart = sumUsd !== null ? ` · 参考盈亏 ${fUsd(sumUsd)}` : '';
      o.setSubtitle(`模拟测试 · 共 ${filtered.length} 笔达标未开/排除模拟单（已按实盘规则平仓 ${settled.length} 笔 · 胜率 ${wrStr} · 累计 ${_fPct(sumLev)}${usdPart}，绝不计入实盘盈亏）`);
    }

    const statsByG = Object.create(null);
    allBase.forEach(c => {
      const k = String(c.sim_group || '');
      const st = statsByG[k] || (statsByG[k] = { n: 0, set: 0, sc: 0, w: 0, wSum: 0, l: 0, lSum: 0, sumLev: 0, usdSum: 0, usdN: 0 });
      st.n++;
      if (c.status === 'SETTLED') {
        st.set++;
        const pe = _simEffPct(c);
        const p1 = _fin(c.sim_net_pct_1x);
        if (pe !== null) {
          st.sc++;
          st.sumLev += pe;
          if ((p1 !== null ? p1 : pe) > 0) { st.w++; st.wSum += pe; }
          else { st.l++; st.lSum += pe; }
        }
        const u = _fin(c.sim_pnl_usd);
        if (u !== null) { st.usdSum += u; st.usdN++; }
      }
    });
    const chips = [
      `<button type="button" class="sim-chip${_simGroup === 'all' ? ' on' : ''}" data-simg="all">全部分组 <span>${allBase.length}</span></button>`,
    ].concat(grps.map(g => {
      const gid = String(g.id || '');
      const gst = statsByG[gid] || { n: 0, sc: 0, w: 0 };
      const gMeta = gst.sc > 0 ? ` · ${((gst.w / gst.sc) * 100).toFixed(0)}%` : '';
      return `<button type="button" class="sim-chip${_simGroup === gid ? ' on' : ''}" data-simg="${esc(gid)}" title="${esc(g.desc_zh || '')}">${esc(g.short_label || gid)} <span>${gst.n}${gMeta}</span></button>`;
    })).join('');

    const actG = grps.find(g => g.id === _simGroup);
    const noteTxt = actG
      ? `${actG.title_zh}：${actG.desc_zh}`
      : (sSum.scope_note || '收录财报（E1 不计市值）与非财报（B1–B6）全部满足开单条件但未开成或单边失败的模拟单，按当时实盘平仓规则与 40bps 成本结算');
    const c1 = sum1 > 0 ? 'sim-pos' : (sum1 < 0 ? 'sim-neg' : '');
    const cL = sumLev > 0 ? 'sim-pos' : (sumLev < 0 ? 'sim-neg' : '');
    const cU = (sumUsd || 0) > 0 ? 'sim-pos' : ((sumUsd || 0) < 0 ? 'sim-neg' : '');
    const avgPart = (avgW !== null || avgL !== null)
      ? ` · 均盈 <b class="sim-pos">${esc(_fPct(avgW))}</b> / 均亏 <b class="sim-neg">${esc(_fPct(avgL))}</b>`
      : '';
    const usdStat = sumUsd !== null
      ? ` · 参考净盈亏 <b class="${cU}">${esc(fUsd(sumUsd))}</b><span class="sim-sub" style="display:inline">（${usdRows.length}笔含实盘保证金口径）</span>`
      : '';
    const statBar = `<div class="sim-stat">模拟单 <b>${filtered.length}</b> 笔 · 已按规则平仓 <b>${settled.length}</b> 笔 · 待结算 <b>${filtered.length - settled.length}</b> 笔 · 胜率 <b>${wrStr}</b>${avgPart} · 按实盘杠杆累计 <b class="${cL}">${esc(_fPct(sumLev))}</b>（1x <b class="${c1}">${esc(_fPct(sum1))}</b>）${usdStat}</div>`;
    const headHtml = `<div class="sim-head"><div class="sim-note">${esc(noteTxt)}</div><div class="sim-chips" id="sim-group-chips">${chips}</div>${statBar}</div>`;

    let deckHtml = '';
    if (allBase.length > 0) {
      const pkRows = grps
        .filter(g => (statsByG[g.id] && statsByG[g.id].n > 0))
        .map(g => {
          const st = statsByG[g.id];
          const wr = st.sc > 0 ? `${((st.w / st.sc) * 100).toFixed(0)}%` : '--';
          const aw = st.w > 0 ? _fPct(st.wSum / st.w) : '--';
          const al = st.l > 0 ? _fPct(st.lSum / st.l) : '--';
          const cls = st.sumLev > 0 ? 'sim-pos' : (st.sumLev < 0 ? 'sim-neg' : '');
          const uCls = st.usdSum > 0 ? 'sim-pos' : (st.usdSum < 0 ? 'sim-neg' : '');
          const uStr = st.usdN > 0 ? fUsd(st.usdSum) : '--';
          return `<tr data-simg="${esc(g.id)}" class="${_simGroup === g.id ? 'on' : ''}">`
            + `<td><strong>${esc(g.short_label || g.id)}</strong></td>`
            + `<td class="sim-num">${st.n} <span class="sim-sub" style="display:inline">(${st.set}平)</span></td>`
            + `<td class="sim-num">${wr}</td>`
            + `<td class="sim-num"><span class="sim-pos">${esc(aw)}</span> / <span class="sim-neg">${esc(al)}</span></td>`
            + `<td class="sim-num ${cls}">${esc(_fPct(st.sumLev))}</td>`
            + `<td class="sim-num ${uCls}">${esc(uStr)}</td>`
            + `</tr>`;
        }).join('');
      const curveSvg = _buildSimCurveSvg(settled);
      deckHtml = `<div class="sim-deck">`
        + `<div class="sim-card"><div class="sim-card-h"><span>模拟按实盘规则累计收益曲线</span><span class="sim-card-sub">悬停看每笔平仓详情（已扣 40bps 成本）</span></div><div class="sim-svg-wrap">${curveSvg}</div></div>`
        + `<div class="sim-card"><div class="sim-card-h"><span>各分组实盘规则模拟对比</span><span class="sim-card-sub">点击分组行切换筛选</span></div>`
        + (pkRows ? `<div style="overflow-x:auto"><table class="sim-pk"><thead><tr><th>分组</th><th class="sim-num">笔数</th><th class="sim-num">胜率</th><th class="sim-num">均盈/均亏</th><th class="sim-num">累计</th><th class="sim-num">参考$</th></tr></thead><tbody>${pkRows}</tbody></table></div>` : '<div class="sim-sub">暂无已触发分组数据</div>')
        + `</div></div>`;
    }

    const canChart = typeof o.loadChart === 'function';
    if (!filtered.length) {
      const emp = o.totalRaw > 0
        ? '当前分组或筛选条件下暂无满足开单条件的模拟单。'
        : '当前暂无满足真实开单条件的模拟单；财报与非财报达标未开或符合 B1–B6 的排除单将在真实触发后自动按实盘平仓规则结算入表（绝不堆砌纯资讯）。';
      box.innerHTML = `${headHtml}${deckHtml}<div class="sim-empty">${emp}</div>`;
    } else {
      const bodyRows = filtered.map(c => {
        const pid = String(c.id || '');
        const isOpenCh = canChart && _openPids.has(pid);
        const holdTxt = _fmtHold(c.hold_s);
        const timeSub = c.exit_ts_bj
          ? `→ ${esc(c.exit_ts_bj)}${holdTxt ? ` · ${esc(holdTxt)}` : ''}`
          : (holdTxt ? `已持 ${esc(holdTxt)}` : esc(c.date_label || ''));
        const pxStr = c.entry_px
          ? (c.exit_px ? `${fPx(c.entry_px)} → ${fPx(c.exit_px)}` : (c.latest_px ? `${fPx(c.entry_px)} · 现${fPx(c.latest_px)}` : fPx(c.entry_px)))
          : '--';
        const mfe = _fin(c.mfe_pct);
        const mae = _fin(c.mae_pct);
        const mfeMaeH = (mfe !== null || mae !== null)
          ? `<span class="sim-sub">MFE <b class="sim-pos">${esc(_fPct(mfe))}</b> / MAE <b class="sim-neg">${esc(_fPct(mae))}</b></span>`
          : '';
        const p1 = _fin(c.sim_net_pct_1x);
        const pLev = _simEffPct(c);
        const levN = _fin(c.leverage) || (c.track === 'earnings' ? 1 : 2);
        const pnlUsd = _fin(c.sim_pnl_usd);
        const refMgn = _fin(c.ref_margin_usd);
        const pCls = (pLev || 0) > 0 ? 'sim-pos' : ((pLev || 0) < 0 ? 'sim-neg' : '');
        let pnlH;
        if (c.status === 'SETTLED' && pLev !== null) {
          const usdLine = pnlUsd !== null
            ? `<span class="sim-sub"><b class="${pCls}">${esc(fUsd(pnlUsd))}</b>${refMgn !== null ? ` · 保证金 $${refMgn.toFixed(0)}` : ''}</span>`
            : '';
          const levTxt = Math.abs(levN - Math.round(levN)) > 0.01 ? `等效${levN}x` : `${levN}x模拟`;
          const levSub = Math.abs(levN - 1) > 0.01 && p1 !== null
            ? `<span class="sim-sub">${levTxt} · 1x ${esc(_fPct(p1))}</span>`
            : `<span class="sim-sub">${levN}x · 扣40bps成本</span>`;
          pnlH = `<strong class="${pCls}">${esc(_fPct(pLev))}</strong>${usdLine}${levSub}`;
        } else {
          const unr = _fin(c.unrealized_pct_1x);
          pnlH = _sBadge('amber', c.status_zh || '待结算')
            + (unr !== null ? `<span class="sim-sub">浮盈 ${esc(_fPct(unr))}</span>` : '');
        }
        const semTag = c.rule_label_zh || (c.semantic_tier ? `${c.semantic_tier}${c.semantic_impact ? ` · ${c.semantic_impact}分` : ''}` : '');
        const hlT = c.headline_zh || c.headline || '';
        const vCls = (c.ai_verdict === '利多' || c.ai_verdict === '偏多') ? 'long' : 'short';
        const hlB = (c.ai_verdict_badge ? _sBadge(vCls, c.ai_verdict_badge) + ' ' : '') + (hlT ? `<strong>${esc(hlT)}</strong>` : '');
        const lgB = c.ai_core_logic ? `<span class="sim-sub2">${esc(c.ai_core_logic)}</span>` : (c.summary_zh ? `<span class="sim-sub2">${esc(c.summary_zh)}</span>` : '');
        const grpCls = c.sim_group === 'earnings_missed' ? 'blue' : (c.sim_kind === 'strategy_experiment' ? 'green' : 'amber');
        const sCls = c.side === 'BUY' ? 'long' : (c.side === 'SELL' ? 'short' : 'muted');
        const mcapN = c.track === 'earnings' ? null : _fin(c.mcap_b);
        const chBtn = canChart
          ? `<div style="margin-top:5px"><button type="button" class="tc-btn" data-sim-ch-pid="${esc(pid)}" aria-expanded="${isOpenCh}"><span class="ch-caret">${isOpenCh ? '▾' : '▸'}</span> 📈 模拟K线</button></div>`
          : '';
        const srcTag = _barSrcZh(c.bar_source);
        return `<tr>`
          + `<td><strong>${esc(c.ts_bj || '--')}</strong><span class="sim-sub">${timeSub}</span></td>`
          + `<td><div class="sim-hd"><span class="sim-tkr">${esc(c.symbol || '')}</span>${_sBadge(grpCls, c.sim_group_short || c.category_zh || '模拟')}${mcapN !== null ? `<span class="sim-sub" style="display:inline">$${mcapN.toFixed(1)}B</span>` : ''}${_vTags(c.venues)}</div>${hlB ? `<div>${hlB}</div>` : ''}${lgB}${chBtn}</td>`
          + `<td>${_sBadge(sCls, c.side_zh || '待定')}<span class="sim-sub">${esc(semTag)}</span></td>`
          + `<td class="sim-num"><strong>${esc(pxStr)}</strong><span class="sim-sub">${esc(c.exit_reason_zh || c.status_zh || '')}</span>${mfeMaeH}</td>`
          + `<td class="sim-num">${pnlH}</td>`
          + `<td>${_sBadge('muted', c.category_zh || '')}<span class="sim-sub2">${esc(c.reason_zh || '')}</span>${srcTag ? `<span class="sim-src">${esc(srcTag)}</span>` : ''}</td>`
          + `</tr>`
          + (canChart ? `<tr class="tc-row" data-sim-ch-panel="${esc(pid)}"${isOpenCh ? '' : ' hidden'}><td colspan="6"></td></tr>` : '');
      }).join('');
      box.innerHTML = `${headHtml}${deckHtml}<table class="sim-tbl"><thead><tr><th>开平仓时间 (BJ)</th><th>标的 / 分组 / 模拟K线</th><th>方向 / 实盘平仓规则</th><th class="sim-num">模拟进出价 / 退场</th><th class="sim-num">按规则模拟盈亏</th><th>未开成原因 / 口径</th></tr></thead><tbody>${bodyRows}</tbody></table>`;

      if (typeof o.afterRender === 'function') o.afterRender();
      if (canChart) {
        const byPid = new Map();
        filtered.forEach(c => { if (c.id) byPid.set(String(c.id), c); });
        const panelByPid = new Map();
        box.querySelectorAll('tr[data-sim-ch-panel]').forEach(tr => {
          panelByPid.set(tr.getAttribute('data-sim-ch-panel') || '', tr);
        });
        box.querySelectorAll('button[data-sim-ch-pid]').forEach(btn => {
          const pid = btn.getAttribute('data-sim-ch-pid') || '';
          const cObj = byPid.get(pid);
          const panelRow = panelByPid.get(pid);
          const td = panelRow && panelRow.querySelector('td');
          if (!cObj || !panelRow || !td) return;
          const simTr = _simToChartTrade(cObj);
          if (_openPids.has(pid)) open(td, simTr, o.loadChart, o.chartsVer);
          btn.addEventListener('click', () => {
            const nextOpen = !_openPids.has(pid);
            if (nextOpen) _openPids.add(pid);
            else _openPids.delete(pid);
            btn.setAttribute('aria-expanded', String(nextOpen));
            const ct = btn.querySelector('.ch-caret');
            if (ct) ct.textContent = nextOpen ? '▾' : '▸';
            panelRow.hidden = !nextOpen;
            if (nextOpen) open(td, simTr, o.loadChart, o.chartsVer);
            else { destroyAt(td); td.innerHTML = ''; }
          });
        });
      }
    }
    if (!filtered.length && typeof o.afterRender === 'function') o.afterRender();
    box.querySelectorAll('#sim-group-chips .sim-chip, .sim-pk tbody tr[data-simg]').forEach(b => {
      b.addEventListener('click', () => {
        _simGroup = b.getAttribute('data-simg') || 'all';
        renderSimLab(box, rows, summary, opts);
      });
    });
  }

  const _TD_IMG_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
  const _TD_FILE_MIME = {
    pdf: 'application/pdf', md: 'text/markdown', txt: 'text/plain', csv: 'text/csv', json: 'application/json',
    log: 'text/plain', zip: 'application/zip', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    xls: 'application/vnd.ms-excel', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword',
  };
  const _TD_ALL_MIME = { ..._TD_IMG_MIME, ..._TD_FILE_MIME };
  const _TD_MAX_BYTES = 4 * 1024 * 1024;
  const _TD_MAX_ATTS = 10;
  const _TD_STOR_RE = /^todo_attachments\/[a-z0-9][a-z0-9_-]{7,47}\.[a-z0-9]{2,5}$/;

  function _checkImgMagicJs(ext, u8) {
    if (!u8 || u8.length < 4) return false;
    if (ext === 'png') return u8.length >= 8 && u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47 && u8[4] === 0x0d && u8[5] === 0x0a && u8[6] === 0x1a && u8[7] === 0x0a;
    if (ext === 'jpg' || ext === 'jpeg') return u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff;
    if (ext === 'gif') return u8.length >= 6 && u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x38 && (u8[4] === 0x37 || u8[4] === 0x39) && u8[5] === 0x61;
    if (ext === 'webp') return u8.length >= 12 && u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 && u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50;
    return false;
  }

  async function _locAuthHdr(o) {
    const hdr = {};
    if (o && typeof o.getLockProof === 'function') {
      const pr = await o.getLockProof();
      if (pr) hdr['X-Cockpit-Lock-Proof'] = pr;
    }
    return hdr;
  }

  function _canonItemStr(it) {
    const keys = Object.keys(it || {}).sort();
    const out = {};
    keys.forEach(k => { out[k] = it[k]; });
    return JSON.stringify(out);
  }

  function _bytesToB64(u8) {
    let bin = '';
    const step = 0x8000;
    for (let i = 0; i < u8.length; i += step) {
      bin += String.fromCharCode.apply(null, u8.subarray(i, i + step));
    }
    return btoa(bin);
  }

  function _b64ToBytes(b64) {
    const clean = String(b64 || '').replace(/\s+/g, '');
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function _fmtBytes(n) {
    const x = _fin(n);
    if (x === null || x <= 0) return '';
    if (x >= 1024 * 1024) return `${(x / (1024 * 1024)).toFixed(1)} MB`;
    if (x >= 1024) return `${Math.round(x / 1024)} KB`;
    return `${Math.round(x)} B`;
  }

  function _parseIsoMs(s) {
    const t = Date.parse(String(s || ''));
    return Number.isFinite(t) ? t : 0;
  }

  function _fmtBjNow(iso) {
    const ms = _parseIsoMs(iso || new Date().toISOString());
    if (!ms) return '';
    const d = new Date(ms + BJ_OFFSET_MS);
    const pad = v => String(v).padStart(2, '0');
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} BJ`;
  }

  function _mergeSharedStatesJs(loc, rem) {
    const norm = st => (st && typeof st === 'object' && Array.isArray(st.items)) ? st : { schema_v: 2, updated_at_utc: '', items: [] };
    const a = norm(loc), b = norm(rem);
    const byId = Object.create(null);
    a.items.forEach(it => { if (it && it.id) byId[String(it.id)] = it; });
    b.items.forEach(it => {
      if (!it || !it.id) return;
      const id = String(it.id), prev = byId[id];
      if (!prev) { byId[id] = it; return; }
      const pMs = _parseIsoMs(prev.updated_at_utc), nMs = _parseIsoMs(it.updated_at_utc);
      if (nMs > pMs) { byId[id] = it; return; }
      if (nMs === pMs) {
        const pd = prev.deleted ? 0 : 1, nd = it.deleted ? 0 : 1;
        const pa = Array.isArray(prev.attachments) ? prev.attachments.length : 0;
        const na = Array.isArray(it.attachments) ? it.attachments.length : 0;
        if (nd > pd || (nd === pd && na > pa) || (nd === pd && na === pa && _canonItemStr(it) > _canonItemStr(prev))) {
          byId[id] = it;
        }
      }
    });
    const items = Object.values(byId).sort((x, y) => _parseIsoMs(y.updated_at_utc) - _parseIsoMs(x.updated_at_utc));
    let maxIso = _parseIsoMs(b.updated_at_utc) >= _parseIsoMs(a.updated_at_utc) ? (b.updated_at_utc || '') : (a.updated_at_utc || '');
    items.forEach(it => { if (_parseIsoMs(it.updated_at_utc) > _parseIsoMs(maxIso)) maxIso = it.updated_at_utc || maxIso; });
    return { schema_v: 2, updated_at_utc: maxIso, items };
  }

  function _overlaySharedOnTodos(baseTd, sharedState) {
    const base = (baseTd && typeof baseTd === 'object') ? baseTd : { active: [], optional: [], done: [], done_count: 0 };
    const shared = _mergeSharedStatesJs(base.shared_state, sharedState);
    const ovMap = Object.create(null);
    shared.items.forEach(it => { if (it && it.id) ovMap[String(it.id)] = it; });
    const seen = new Set();
    const act = [], opt = [], dn = [];
    const place = (entry, front) => {
      const b = String(entry.bucket || (entry.done ? 'done' : 'active')).toLowerCase();
      const rec = { ...entry, bucket: b, done: b === 'done', attachments: Array.isArray(entry.attachments) ? entry.attachments : [] };
      if (b === 'done') { rec.status_zh = '已完成'; front ? dn.unshift(rec) : dn.push(rec); }
      else if (b === 'optional') { front ? opt.unshift(rec) : opt.push(rec); }
      else { front ? act.unshift(rec) : act.push(rec); }
    };
    ['active', 'optional', 'done'].forEach(gk => {
      (Array.isArray(base[gk]) ? base[gk] : []).forEach(it => {
        if (!it || typeof it !== 'object') return;
        const tid = String(it.id || '').trim();
        if (tid && Object.prototype.hasOwnProperty.call(ovMap, tid)) {
          seen.add(tid);
          const ov = ovMap[tid];
          if (!ov.deleted) place(ov, String(ov.bucket || '') === 'done');
        } else {
          if (tid) seen.add(tid);
          place({ ...it, bucket: it.bucket || gk }, false);
        }
      });
    });
    const added = shared.items.filter(it => it && it.id && !seen.has(String(it.id)) && !it.deleted)
      .sort((x, y) => _parseIsoMs(x.created_at_utc || x.updated_at_utc) - _parseIsoMs(y.created_at_utc || y.updated_at_utc));
    added.forEach(it => place(it, true));
    const baseDoneExtra = Math.max(0, (_fin(base.done_count) || 0) - (Array.isArray(base.done) ? base.done.length : 0));
    const attCnt = act.concat(opt, dn).reduce((s, x) => s + (Array.isArray(x.attachments) ? x.attachments.length : 0), 0);
    return {
      ...base,
      schema_v: 2,
      updated_at_utc: shared.updated_at_utc || base.updated_at_utc || '',
      updated_bj: shared.updated_at_utc ? _fmtBjNow(shared.updated_at_utc) : (base.updated_bj || ''),
      open_count: act.length,
      optional_count: opt.length,
      done_count: dn.length + baseDoneExtra,
      attachment_count: attCnt,
      has_attachments: attCnt > 0,
      active: act,
      optional: opt,
      done: dn,
      shared_state: shared,
    };
  }

  function _clearTodoBlobUrls() {
    for (const u of _todoBlobUrls.values()) {
      try { URL.revokeObjectURL(u); } catch (_) {}
    }
    _todoBlobUrls.clear();
  }

  function _closeLightbox() {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    const old = document.getElementById('td-lightbox');
    if (old) old.remove();
  }

  async function _ensureTodoAttBundle(opts) {
    const o = opts || {};
    const ver = String(o.attVer || '');
    if (ver && _todoAttVer && ver !== _todoAttVer) {
      _todoAttBundle = null;
      _todoAttVer = '';
    }
    if (_todoAttBundle) return _todoAttBundle;
    if (typeof o.loadAttBundle !== 'function') return null;
    const gen = _resetGen;
    if (!_todoAttInflight) {
      _todoAttInflight = Promise.resolve().then(() => o.loadAttBundle()).finally(() => { _todoAttInflight = null; });
    }
    try {
      const b = await _todoAttInflight;
      if (gen !== _resetGen) return null;
      if (b && typeof b === 'object') {
        _todoAttBundle = b;
        _todoAttVer = ver || String(b.ver || '');
      }
      return _todoAttBundle;
    } catch (_) {
      return null;
    }
  }

  async function _fetchGhBlobBytes(repo, pat, relPath, sig) {
    const hdr = { Authorization: `Bearer ${pat}`, Accept: 'application/vnd.github.object+json' };
    const api = `https://api.github.com/repos/${repo}`;
    const r = await fetch(`${api}/contents/${relPath}?ref=main&_=${Date.now()}`, { cache: 'no-store', headers: hdr, signal: sig });
    if (r.status === 403) {
      const rr = await fetch(`${api}/contents/${relPath}?ref=main&_=${Date.now()}`, { cache: 'no-store', headers: { Authorization: `Bearer ${pat}`, Accept: 'application/vnd.github.raw+json' }, signal: sig });
      return rr.ok ? new Uint8Array(await rr.arrayBuffer()) : null;
    }
    if (!r.ok) return null;
    const j = await r.json();
    if (j && j.content) return _b64ToBytes(j.content);
    if (j && j.sha) {
      const br = await fetch(`${api}/git/blobs/${j.sha}`, { cache: 'no-store', headers: { Authorization: `Bearer ${pat}`, Accept: 'application/vnd.github+json' }, signal: sig });
      if (!br.ok) return null;
      const bj = await br.json();
      if (bj && bj.content) return _b64ToBytes(bj.content);
    }
    return null;
  }

  async function _resolveAttBytes(att, opts) {
    if (!att || !att.att_id) return null;
    const aid = String(att.att_id);
    if (_todoAttRuntime.has(aid)) return _todoAttRuntime.get(aid);
    const o = opts || {};
    const gen = _resetGen;
    const bun = await _ensureTodoAttBundle(o);
    if (gen !== _resetGen) return null;
    const hit = bun && bun.items && Object.prototype.hasOwnProperty.call(bun.items, aid) ? bun.items[aid] : null;
    if (hit && hit.b64) {
      const bytes = _b64ToBytes(hit.b64);
      const rec = { bytes, mime: hit.mime || att.mime || 'application/octet-stream', name: hit.name || att.name || aid };
      _todoAttRuntime.set(aid, rec);
      return rec;
    }
    if (o.isLoc) {
      try {
        const hdr = await _locAuthHdr(o);
        if (gen !== _resetGen) return null;
        const r = await fetch(`/v1/todos/attachment/${encodeURIComponent(aid)}`, { cache: 'no-store', headers: hdr, signal: typeof o.lkSig === 'function' ? o.lkSig() : undefined });
        if (gen === _resetGen && r.ok) {
          const bytes = new Uint8Array(await r.arrayBuffer());
          if (gen !== _resetGen) return null;
          const rec = { bytes, mime: r.headers.get('Content-Type') || att.mime || 'application/octet-stream', name: att.name || aid };
          _todoAttRuntime.set(aid, rec);
          return rec;
        }
      } catch (_) {}
    }
    const pat = typeof o.getPat === 'function' ? o.getPat() : '';
    const repo = typeof o.ghRepo === 'function' ? o.ghRepo() : '';
    const sp = String(att.storage_path || '');
    if (pat && repo && _TD_STOR_RE.test(sp)) {
      try {
        const bytes = await _fetchGhBlobBytes(repo, pat, sp, typeof o.lkSig === 'function' ? o.lkSig() : undefined);
        if (gen === _resetGen && bytes && bytes.length) {
          const rec = { bytes, mime: att.mime || 'application/octet-stream', name: att.name || aid };
          _todoAttRuntime.set(aid, rec);
          return rec;
        }
      } catch (_) {}
    }
    return null;
  }

  async function _getImgBlobUrl(att, opts) {
    const aid = String(att.att_id || '');
    if (_todoBlobUrls.has(aid)) return _todoBlobUrls.get(aid);
    const gen = _resetGen;
    const rec = await _resolveAttBytes(att, opts);
    if (gen !== _resetGen || !rec) return '';
    const mime = String(rec.mime || '').split(';')[0].trim().toLowerCase();
    if (!Object.values(_TD_IMG_MIME).includes(mime)) return '';
    const u = URL.createObjectURL(new Blob([rec.bytes], { type: mime }));
    if (gen !== _resetGen) { try { URL.revokeObjectURL(u); } catch (_) {} return ''; }
    _todoBlobUrls.set(aid, u);
    return u;
  }

  function _openLightbox(images, startIdx, opts) {
    if (typeof document === 'undefined' || !images.length) return;
    _closeLightbox();
    let idx = Math.max(0, Math.min(images.length - 1, startIdx || 0));
    const ov = document.createElement('div');
    ov.id = 'td-lightbox';
    ov.className = 'td-lb';
    ov.innerHTML = `<img class="td-lb-img" id="td-lb-img" alt=""><div class="td-lb-bar"><span id="td-lb-cap"></span>${images.length > 1 ? '<button type="button" class="td-btn sm" id="td-lb-prev">← 上一张</button><button type="button" class="td-btn sm" id="td-lb-next">下一张 →</button>' : ''}<button type="button" class="td-btn sm" id="td-lb-dl">⬇ 下载原图</button><button type="button" class="td-btn sm" id="td-lb-close">✕ 关闭</button></div>`;
    document.body.appendChild(ov);
    const show = async () => {
      const att = images[idx];
      const cap = ov.querySelector('#td-lb-cap');
      const img = ov.querySelector('#td-lb-img');
      if (cap) cap.textContent = `${att.name || att.att_id} (${idx + 1}/${images.length})`;
      if (img) {
        const u = await _getImgBlobUrl(att, opts);
        if (u && ov.isConnected) img.src = u;
      }
    };
    ov.addEventListener('click', e => { if (e.target === ov) _closeLightbox(); });
    const btnC = ov.querySelector('#td-lb-close'); if (btnC) btnC.onclick = _closeLightbox;
    const btnP = ov.querySelector('#td-lb-prev'); if (btnP) btnP.onclick = () => { idx = (idx - 1 + images.length) % images.length; show(); };
    const btnN = ov.querySelector('#td-lb-next'); if (btnN) btnN.onclick = () => { idx = (idx + 1) % images.length; show(); };
    const btnD = ov.querySelector('#td-lb-dl'); if (btnD) btnD.onclick = () => _downloadAtt(images[idx], opts);
    const onKey = e => {
      if (!ov.isConnected) { window.removeEventListener('keydown', onKey); return; }
      if (e.key === 'Escape') { _closeLightbox(); window.removeEventListener('keydown', onKey); }
      else if (e.key === 'ArrowLeft' && images.length > 1) { idx = (idx - 1 + images.length) % images.length; show(); }
      else if (e.key === 'ArrowRight' && images.length > 1) { idx = (idx + 1) % images.length; show(); }
    };
    window.addEventListener('keydown', onKey);
    show();
  }

  async function _downloadAtt(att, opts) {
    const gen = _resetGen;
    const rec = await _resolveAttBytes(att, opts);
    if (gen !== _resetGen) return;
    if (!rec || typeof document === 'undefined') {
      _todoMsg = { cls: 'err', text: `附件 ${att?.name || ''} 正在同步中或暂无访问权限，请稍后重试。` };
      if (_todoLastArgs) renderTodos(_todoLastArgs.box, _todoLastArgs.td, _todoLastArgs.opts);
      return;
    }
    const u = URL.createObjectURL(new Blob([rec.bytes], { type: rec.mime || 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = u;
    a.download = String(rec.name || att.name || 'attachment').replace(/[\\/:*?"<>|]/g, '_');
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(u); } catch (_) {} }, 3500);
  }

  async function _prepareUploadFile(file, gen) {
    if (!file) throw new Error('无效文件');
    const rawName = String(file.name || '').trim() || 'screenshot.png';
    const rawMime = String(file.type || '').split(';')[0].trim().toLowerCase();
    const hasDot = rawName.includes('.');
    let ext = hasDot ? rawName.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') : '';
    if (hasDot && !Object.prototype.hasOwnProperty.call(_TD_ALL_MIME, ext)) {
      throw new Error(`不支持的文件类型：${rawName}（支持 PNG/JPG/WEBP/GIF 及 PDF/MD/TXT/CSV/JSON/XLSX/DOCX/ZIP）`);
    }
    if (!hasDot) {
      const mHit = Object.entries(_TD_ALL_MIME).find(([, m]) => m === rawMime);
      ext = mHit ? mHit[0] : '';
    }
    if (!ext || !Object.prototype.hasOwnProperty.call(_TD_ALL_MIME, ext)) {
      throw new Error(`不支持的文件类型：${rawName}（支持 PNG/JPG/WEBP/GIF 及 PDF/MD/TXT/CSV/JSON/XLSX/DOCX/ZIP）`);
    }
    const isImg = Object.prototype.hasOwnProperty.call(_TD_IMG_MIME, ext);
    let bytes = new Uint8Array(await file.arrayBuffer());
    if (gen !== _resetGen) return null;
    let finalName = hasDot ? rawName : `${rawName}.${ext}`;
    let finalExt = ext;
    let finalMime = _TD_ALL_MIME[ext];
    if (!bytes.length) throw new Error(`文件内容为空：${finalName}`);
    if (isImg && !_checkImgMagicJs(finalExt, bytes)) {
      throw new Error(`图片内容与 .${finalExt} 格式不符（拒绝伪装文件）：${finalName}`);
    }
    // Auto-downscale oversized PNG/JPEG screenshots (>1.2 MB) to crisp JPEG
    if (isImg && ext !== 'gif' && bytes.length > 1_200_000 && typeof document !== 'undefined' && typeof createImageBitmap === 'function') {
      try {
        const bmp = await createImageBitmap(new Blob([bytes], { type: finalMime }));
        if (gen !== _resetGen) { try { bmp.close(); } catch (_) {} return null; }
        const maxW = 1920;
        const scale = bmp.width > maxW ? (maxW / bmp.width) : 1;
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(bmp.width * scale));
        cv.height = Math.max(1, Math.round(bmp.height * scale));
        const cx = cv.getContext('2d');
        if (cx) {
          cx.drawImage(bmp, 0, 0, cv.width, cv.height);
          const blob = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.86));
          if (gen !== _resetGen) { try { bmp.close(); } catch (_) {} return null; }
          if (blob && blob.size > 0 && blob.size < bytes.length) {
            bytes = new Uint8Array(await blob.arrayBuffer());
            if (gen !== _resetGen) { try { bmp.close(); } catch (_) {} return null; }
            finalExt = 'jpg';
            finalMime = 'image/jpeg';
            finalName = finalName.replace(/\.[^.]+$/, '') + '.jpg';
          }
        }
        try { bmp.close(); } catch (_) {}
      } catch (_) {}
    }
    if (bytes.length > _TD_MAX_BYTES) throw new Error(`${finalName} 超过 4 MB 单文件上限`);
    if (gen !== _resetGen) return null;
    const aid = `att_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
    const previewUrl = isImg ? URL.createObjectURL(new Blob([bytes], { type: finalMime })) : '';
    if (previewUrl) {
      if (gen !== _resetGen) { try { URL.revokeObjectURL(previewUrl); } catch (_) {} return null; }
      _todoBlobUrls.set(aid, previewUrl);
    }
    return {
      att_id: aid,
      name: finalName.slice(0, 120),
      mime: finalMime,
      kind: isImg ? 'image' : 'file',
      size_bytes: bytes.length,
      ext: finalExt,
      storage_path: `todo_attachments/${aid}.${finalExt}`,
      created_at_utc: new Date().toISOString(),
      _pendingBytes: bytes,
    };
  }

  async function _uploadPendingAttachment(att, opts, gen) {
    const bytes = att._pendingBytes;
    if (!bytes) return { ...att };
    const o = opts || {};
    const b64 = _bytesToB64(bytes);
    const sig = typeof o.lkSig === 'function' ? o.lkSig() : undefined;
    if (o.isLoc) {
      const authHdr = await _locAuthHdr(o);
      if (gen !== _resetGen) return null;
      const r = await fetch('/v1/todos/attachment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdr },
        body: JSON.stringify({ filename: att.name, mime: att.mime, content_b64: b64 }),
        signal: sig,
      });
      if (gen !== _resetGen) return null;
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.attachment) throw new Error(j.message || `附件上传失败 (HTTP ${r.status})`);
      _todoAttRuntime.set(j.attachment.att_id, { bytes, mime: j.attachment.mime, name: j.attachment.name });
      return j.attachment;
    }
    const pat = typeof o.getPat === 'function' ? o.getPat() : '';
    const repo = typeof o.ghRepo === 'function' ? o.ghRepo() : '';
    if (!pat || !repo) throw new Error('请先输入云同步密钥以保存图片和附件');
    if (!_TD_STOR_RE.test(String(att.storage_path || ''))) throw new Error('非法附件存储路径');
    const api = `https://api.github.com/repos/${repo}/contents/${att.storage_path}`;
    const pr = await fetch(api, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${pat}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: `Upload todo attachment ${att.att_id}.${att.ext}`, content: b64, branch: 'main' }),
      signal: sig,
    });
    if (gen !== _resetGen) return null;
    if (!pr.ok) {
      let alreadyExists = false;
      if (pr.status === 422) {
        const vr = await fetch(`${api}?ref=main`, { cache: 'no-store', headers: { Authorization: `Bearer ${pat}`, Accept: 'application/vnd.github.object+json' }, signal: sig });
        if (gen !== _resetGen) return null;
        alreadyExists = vr.status === 200;
      }
      if (!alreadyExists) throw new Error(`云端附件上传失败 (HTTP ${pr.status})`);
    }
    _todoAttRuntime.set(att.att_id, { bytes, mime: att.mime, name: att.name });
    const clean = { ...att };
    delete clean._pendingBytes;
    return clean;
  }

  async function _commitTodoMutation(action, payload, baseTd, opts) {
    const o = opts || {};
    const gen = _resetGen;
    const sig = typeof o.lkSig === 'function' ? o.lkSig() : undefined;
    if (o.isLoc) {
      const authHdr = await _locAuthHdr(o);
      if (gen !== _resetGen) return null;
      const r = await fetch('/v1/todos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHdr },
        body: JSON.stringify({ action, ...payload }),
        signal: sig,
      });
      if (gen !== _resetGen) return null;
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.saved) throw new Error(j.message || `保存失败 (HTTP ${r.status})`);
      if (gen !== _resetGen) return null;
      return j.project_todos;
    }
    const pat = typeof o.getPat === 'function' ? o.getPat() : '';
    const repo = typeof o.ghRepo === 'function' ? o.ghRepo() : '';
    if (!pat || !repo) throw new Error('请先输入云同步密钥（与「实盘操作仓」共用）再编辑或增减待办');
    const hdr = { Authorization: `Bearer ${pat}`, Accept: 'application/vnd.github.object+json' };
    const api = `https://api.github.com/repos/${repo}/contents/shared_todos.json`;
    for (let attempt = 0; attempt < 2; attempt++) {
      let remSha = null;
      let remState = { schema_v: 2, updated_at_utc: '', items: [] };
      const gr = await fetch(`${api}?ref=main&_=${Date.now()}`, { cache: 'no-store', headers: hdr, signal: sig });
      if (gen !== _resetGen) return null;
      if (gr.status === 200) {
        const gj = await gr.json();
        remSha = gj.sha || null;
        let rawBytesRem = gj.content ? _b64ToBytes(gj.content) : null;
        if (!rawBytesRem && remSha) {
          const br = await fetch(`https://api.github.com/repos/${repo}/git/blobs/${remSha}`, { cache: 'no-store', headers: { Authorization: `Bearer ${pat}`, Accept: 'application/vnd.github+json' }, signal: sig });
          if (gen !== _resetGen) return null;
          if (br.ok) { const bj = await br.json(); if (bj && bj.content) rawBytesRem = _b64ToBytes(bj.content); }
        }
        if (!rawBytesRem) throw new Error('云端待办文件存在但无法读取内容，已拒绝覆写');
        try {
          const parsedRem = JSON.parse(new TextDecoder('utf-8').decode(rawBytesRem));
          if (!parsedRem || typeof parsedRem !== 'object' || Array.isArray(parsedRem)) throw new Error('格式非对象');
          remState = parsedRem;
        } catch (_) {
          throw new Error('云端 shared_todos.json 格式异常，已拒绝覆盖');
        }
      } else if (gr.status !== 404) {
        throw new Error(`云端待办读取失败 (HTTP ${gr.status})`);
      }
      const curState = _mergeSharedStatesJs(baseTd?.shared_state, remState);
      let maxPrevMs = _parseIsoMs(curState.updated_at_utc);
      curState.items.forEach(x => { const m = _parseIsoMs(x?.updated_at_utc); if (m > maxPrevMs) maxPrevMs = m; });
      const nowIso = new Date(Math.max(Date.now(), maxPrevMs + 1)).toISOString();
      const byId = Object.create(null);
      curState.items.forEach(it => { if (it && it.id) byId[String(it.id)] = it; });
      if (action === 'delete') {
        const tid = String(payload.id || '');
        const prev = byId[tid] || {};
        byId[tid] = { id: tid, deleted: true, created_at_utc: prev.created_at_utc || nowIso, updated_at_utc: nowIso };
      } else if (action === 'toggle') {
        const it = payload.item || {};
        const tid = String(it.id || '');
        const existing = byId[tid];
        const baseRec = (existing && !existing.deleted && existing.title) ? existing : it;
        if (!String(baseRec.title || '').trim()) throw new Error('待办缺少标题，无法切换状态');
        const nextDone = Boolean(payload.done);
        const nb = nextDone ? 'done' : (payload.restore_bucket || 'active');
        byId[tid] = {
          ...baseRec,
          id: tid,
          done: nextDone,
          bucket: nb,
          status_zh: nextDone ? '已完成' : (nb === 'optional' ? '按需可选' : '待推进'),
          deleted: false,
          created_at_utc: (existing && existing.created_at_utc) || it.created_at_utc || nowIso,
          updated_at_utc: nowIso,
        };
      } else {
        const it = payload.item || {};
        const tid = String(it.id || `u-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`);
        const prev = byId[tid] || {};
        byId[tid] = {
          ...prev,
          ...it,
          id: tid,
          deleted: false,
          created_at_utc: prev.created_at_utc || it.created_at_utc || nowIso,
          updated_at_utc: nowIso,
        };
      }
      const nextState = _mergeSharedStatesJs({ schema_v: 2, updated_at_utc: nowIso, items: Object.values(byId) }, null);
      const rawBytes = new TextEncoder().encode(JSON.stringify(nextState, null, 2) + '\n');
      const pr = await fetch(api, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${pat}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: `Update shared_todos.json (${nowIso})`, content: _bytesToB64(rawBytes), branch: 'main', ...(remSha ? { sha: remSha } : {}) }),
        signal: sig,
      });
      if (gen !== _resetGen) return null;
      if (pr.status === 409 && attempt === 0) continue;
      if (!pr.ok) throw new Error(`云端待办写入失败 (HTTP ${pr.status})`);
      return _overlaySharedOnTodos(baseTd, nextState);
    }
    throw new Error('并发写入冲突，请稍后重试');
  }

  async function syncRemoteTodos(baseTd, opts) {
    const o = opts || {};
    if (_todoSyncBusy || isTodoEditing()) return null;
    const gen = _resetGen;
    const pat = typeof o.getPat === 'function' ? o.getPat() : '';
    const repo = typeof o.ghRepo === 'function' ? o.ghRepo() : '';
    if (!o.isLoc && (!pat || !repo)) return null;
    _todoSyncBusy = true;
    try {
      const sig = typeof o.lkSig === 'function' ? o.lkSig() : undefined;
      if (o.isLoc) {
        const authHdr = await _locAuthHdr(o);
        if (gen !== _resetGen) return null;
        const r = await fetch('/v1/todos', { cache: 'no-store', headers: authHdr, signal: sig });
        if (gen !== _resetGen || !r.ok) return null;
        const j = await r.json();
        if (gen !== _resetGen || !j.project_todos) return null;
        if (typeof o.onTodosUpdated === 'function') o.onTodosUpdated(j.project_todos);
        return j.project_todos;
      }
      const bytes = await _fetchGhBlobBytes(repo, pat, 'shared_todos.json', sig);
      if (gen !== _resetGen || !bytes) return null;
      const remState = JSON.parse(new TextDecoder('utf-8').decode(bytes));
      if (!remState || typeof remState !== 'object' || Array.isArray(remState)) return null;
      const mergedTd = _overlaySharedOnTodos(baseTd, remState);
      if (typeof o.onTodosUpdated === 'function') o.onTodosUpdated(mergedTd);
      return mergedTd;
    } catch (_) {
      return null;
    } finally {
      if (gen === _resetGen) _todoSyncBusy = false;
    }
  }

  function isTodoEditing() {
    if (_todoEditor || _todoSaving || _todoConfirmDelId) return true;
    if (typeof document !== 'undefined' && typeof document.getElementById === 'function') {
      const pInp = document.getElementById('td-gh-pat');
      if (pInp && pInp.value && String(pInp.value).trim()) return true;
      const box = document.getElementById('todos-body');
      const ae = document.activeElement;
      if (box && ae && box.contains(ae) && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ae.tagName)) return true;
    }
    return false;
  }

  function renderTodos(box, td, opts) {
    if (!box) return;
    injectStyles();
    const o = opts || {};
    _todoLastArgs = { box, td, opts: o };
    if (!td || typeof td !== 'object') {
      if (typeof o.setSubtitle === 'function') o.setSubtitle(o.truncated ? '正在加载项目待办…' : '暂无同步待办');
      if (typeof o.setUpdated === 'function') o.setUpdated('');
      box.innerHTML = `<div class="sim-empty">${o.truncated ? '正在加载完整项目待办清单…' : '暂无项目待办记录。'}</div>`;
      return;
    }
    const act = Array.isArray(td.active) ? td.active : [];
    const opt = Array.isArray(td.optional) ? td.optional : [];
    const dn = Array.isArray(td.done) ? td.done : [];
    const dc = _fin(td.done_count);
    const doneTotal = dc !== null && dc >= 0 ? dc : dn.length;
    const attTotal = _fin(td.attachment_count) || 0;
    if (typeof o.setSubtitle === 'function') {
      o.setSubtitle(`待推进 ${act.length} 项${opt.length ? ` · 按需可选 ${opt.length} 项` : ''} · 已完成 ${doneTotal} 项${attTotal ? ` · 附件 ${attTotal} 个` : ''}`);
    }
    if (typeof o.setUpdated === 'function') {
      o.setUpdated(td.updated_bj ? `同步于 ${td.updated_bj}` : '');
    }

    const pat = typeof o.getPat === 'function' ? o.getPat() : '';
    const canWrite = Boolean(o.isLoc || pat);
    const allItems = Object.create(null);
    act.concat(opt, dn).forEach(it => { if (it && it.id) allItems[String(it.id)] = it; });

    const q = _todoQuery.trim().toLowerCase();
    const matchQ = it => {
      if (!q) return true;
      const hay = [
        it.code, it.title, it.tag, it.summary, it.author,
        ...(Array.isArray(it.details) ? it.details : []),
        ...(Array.isArray(it.attachments) ? it.attachments.map(a => a.name) : []),
      ].join(' ').toLowerCase();
      return hay.includes(q);
    };
    const fAct = (_todoFilter === 'all' || _todoFilter === 'active') ? act.filter(matchQ) : [];
    const fOpt = (_todoFilter === 'all' || _todoFilter === 'optional') ? opt.filter(matchQ) : [];
    const fDn = (_todoFilter === 'all' || _todoFilter === 'done') ? dn.filter(matchQ) : [];

    const syncTag = o.isLoc
      ? _sBadge('green', '🟢 本地实时写入 · 自动同步云端')
      : (pat ? _sBadge('green', '🟢 云端双向协作已就绪') : _sBadge('muted', '🔒 只读模式（输入云同步密钥即可增删改）'));

    const toolbar = `<div class="td-bar">`
      + `<div class="td-bar-l">`
      + `<button type="button" class="td-btn pri" id="td-btn-new">＋ 新增待办</button>`
      + `<button type="button" class="sim-chip${_todoFilter === 'all' ? ' on' : ''}" data-tdf="all">全部 <span>${act.length + opt.length + dn.length}</span></button>`
      + `<button type="button" class="sim-chip${_todoFilter === 'active' ? ' on' : ''}" data-tdf="active">待推进 <span>${act.length}</span></button>`
      + `<button type="button" class="sim-chip${_todoFilter === 'optional' ? ' on' : ''}" data-tdf="optional">按需/择窗 <span>${opt.length}</span></button>`
      + `<button type="button" class="sim-chip${_todoFilter === 'done' ? ' on' : ''}" data-tdf="done">已完成 <span>${doneTotal}</span></button>`
      + `</div>`
      + `<div class="td-bar-r">`
      + `<input type="search" id="td-search" class="td-inp td-q" autocomplete="off" readonly placeholder="搜索待办或附件…" value="${esc(_todoQuery)}">`
      + `${syncTag}`
      + `${canWrite ? `<button type="button" class="td-btn sm" id="td-btn-pull" ${_todoSyncBusy ? 'disabled' : ''}>↻ 拉取最新</button>` : ''}`
      + `</div></div>`;

    const patBar = (!o.isLoc && !pat && typeof o.setPat === 'function')
      ? `<div class="td-sync-bar" id="td-pat-bar"><span>🔑 雇主/开发协作写入：</span><input type="password" id="td-gh-pat" class="td-inp" autocomplete="new-password" readonly placeholder="粘贴云同步密钥（与实盘操作仓共用，仅存内存）" style="width:280px"><button type="button" class="td-btn sm pri" id="td-btn-pat-save">启用协作写入</button>${_todoPatMsg.text ? `<span class="${_todoPatMsg.cls === 'err' ? 'sim-neg' : 'sim-pos'}">${esc(_todoPatMsg.text)}</span>` : ''}</div>`
      : '';

    const msgBar = _todoMsg.text ? `<div class="td-msg ${esc(_todoMsg.cls)}">${esc(_todoMsg.text)}</div>` : '';

    let formHtml = '';
    if (_todoEditor) {
      const ed = _todoEditor;
      const edAtts = Array.isArray(ed.attachments) ? ed.attachments : [];
      const edAttHtml = edAtts.length
        ? `<div class="td-atts">${edAtts.map((a, idx) => a.kind === 'image'
            ? `<div class="td-img-tile" data-ed-att="${esc(a.att_id)}">${_todoBlobUrls.has(a.att_id) ? `<img src="${esc(_todoBlobUrls.get(a.att_id))}" alt="${esc(a.name)}">` : `<div class="td-img-ph" data-lazy-img="${esc(a.att_id)}">图片</div>`}<span class="td-img-cap" title="${esc(a.name)}">${esc(a.name)}</span><button type="button" class="td-att-rm" data-rm-att="${idx}" title="移除">×</button></div>`
            : `<span class="td-file-chip"><span>📎</span><span class="td-file-nm" title="${esc(a.name)}">${esc(a.name)}</span><span class="sim-sub" style="display:inline;margin:0">${esc(_fmtBytes(a.size_bytes))}</span><button type="button" class="td-btn sm del" data-rm-att="${idx}" style="padding:0 5px">×</button></span>`).join('')}</div>`
        : '';
      formHtml = `<div class="td-form" id="td-editor-form">`
        + `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><strong style="font-size:13.5px">${ed.id ? '✎ 编辑待办' : '＋ 新增共享待办'}</strong><button type="button" class="td-btn sm" id="td-ed-cancel">取消</button></div>`
        + `<div class="td-fgrid">`
        + `<label class="td-fld">标题（必填）<input type="text" id="td-ed-title" class="td-inp" maxlength="200" placeholder="例如：新 AWS 账号美东 16 核服务器迁移验收" value="${esc(ed.title || '')}"></label>`
        + `<label class="td-fld">归属分组<select id="td-ed-bucket" class="td-sel"><option value="active"${ed.bucket === 'active' ? ' selected' : ''}>近期优先与待推进</option><option value="optional"${ed.bucket === 'optional' ? ' selected' : ''}>按需可选 / 择窗运维</option><option value="done"${ed.bucket === 'done' ? ' selected' : ''}>已完成</option></select></label>`
        + `<label class="td-fld">提出人<select id="td-ed-author" class="td-sel"><option value=""${!ed.author ? ' selected' : ''}>未指定</option><option value="雇主"${ed.author === '雇主' ? ' selected' : ''}>雇主</option><option value="开发"${ed.author === '开发' ? ' selected' : ''}>开发</option><option value="共同"${ed.author === '共同' ? ' selected' : ''}>共同</option></select></label>`
        + `<label class="td-fld">编号 / 标签（可选）<input type="text" id="td-ed-tag" class="td-inp" maxlength="32" placeholder="如 高优 / 策略 / 迁移" value="${esc(ed.tag || '')}"></label>`
        + `</div>`
        + `<label class="td-fld">详细说明（支持多行，换行自动分条展示）<textarea id="td-ed-body" class="td-ta" maxlength="3500" placeholder="写清楚需求目标、验收标准或讨论要点；也可直接按 Ctrl+V 粘贴多张截图…">${esc(ed.bodyText || '')}</textarea></label>`
        + `<div class="td-drop" id="td-dropzone"><div><strong>📎 多图 / 多附件</strong>（支持多选、拖拽放入、或直接 <b>Ctrl+V 粘贴截图</b> · 单文件 ≤4 MB · 最多 10 个）</div><label class="td-btn sm" style="cursor:pointer">选择图片 / 文件<input type="file" id="td-file-inp" multiple accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.md,.txt,.csv,.json,.log,.zip,.xlsx,.xls,.docx,.doc" hidden></label></div>`
        + `${edAttHtml}`
        + `<div style="display:flex;justify-content:flex-end;gap:8px;align-items:center">${_todoSaving ? '<span class="sim-sub" style="margin:0">正在上传附件并同步…</span>' : ''}<button type="button" class="td-btn" id="td-ed-cancel2" ${_todoSaving ? 'disabled' : ''}>取消</button><button type="button" class="td-btn pri" id="td-ed-save" ${_todoSaving ? 'disabled' : ''}>${_todoSaving ? '保存中…' : '💾 保存并同步'}</button></div>`
        + `</div>`;
    }

    const mkAttsHtml = it => {
      const atts = Array.isArray(it.attachments) ? it.attachments : [];
      if (!atts.length) return '';
      const imgs = atts.filter(a => a && a.kind === 'image');
      const files = atts.filter(a => a && a.kind !== 'image');
      const imgHtml = imgs.map((a, idx) => `<button type="button" class="td-img-tile" data-lb-todo="${esc(it.id)}" data-lb-idx="${idx}" title="点击放大查看：${esc(a.name)}">${_todoBlobUrls.has(a.att_id) ? `<img src="${esc(_todoBlobUrls.get(a.att_id))}" alt="${esc(a.name)}">` : `<div class="td-img-ph" data-lazy-img="${esc(a.att_id)}">🖼 加载中</div>`}<span class="td-img-cap">${esc(a.name)}</span></button>`).join('');
      const fileHtml = files.map(a => `<button type="button" class="td-file-chip" data-dl-todo="${esc(it.id)}" data-dl-att="${esc(a.att_id)}" title="下载附件：${esc(a.name)}"><span>📄</span><span class="td-file-nm">${esc(a.name)}</span><span class="sim-sub" style="display:inline;margin:0">${esc(_fmtBytes(a.size_bytes))} ⬇</span></button>`).join('');
      return `<div class="td-atts">${imgHtml}${fileHtml}</div>`;
    };

    const mkCard = (it, hi) => {
      const tid = String(it.id || '');
      const attN = Array.isArray(it.attachments) ? it.attachments.length : 0;
      const isDelConfirm = _todoConfirmDelId && _todoConfirmDelId === tid;
      const acts = tid ? `<span class="td-acts">`
        + `<button type="button" class="td-btn sm" data-act="toggle" data-tid="${esc(tid)}" ${_todoSaving ? 'disabled' : ''}>${it.done ? '↺ 重开' : '✓ 完成'}</button>`
        + `<button type="button" class="td-btn sm" data-act="edit" data-tid="${esc(tid)}" ${_todoSaving ? 'disabled' : ''}>✎ 编辑</button>`
        + (isDelConfirm
            ? `<button type="button" class="td-btn sm del" data-act="del-yes" data-tid="${esc(tid)}" ${_todoSaving ? 'disabled' : ''}>确认删除</button><button type="button" class="td-btn sm" data-act="del-no" data-tid="${esc(tid)}">取消</button>`
            : `<button type="button" class="td-btn sm del" data-act="del" data-tid="${esc(tid)}" ${_todoSaving ? 'disabled' : ''}>删除</button>`)
        + `</span>` : '';
      return `<div class="td-card${hi ? ' hi' : ''}" data-todo-id="${esc(tid)}">`
        + `<div class="td-hd">${_sBadge(hi ? 'amber' : 'muted', it.code)}${_sBadge(hi ? 'green' : 'muted', it.status_zh)}${_sBadge('muted', it.tag)}${it.author ? _sBadge('muted', `👤 ${it.author}`) : ''}${attN ? _sBadge('amber', `📎 ${attN}`) : ''}<span class="td-t">${esc(it.title || '')}</span>${acts}</div>`
        + (it.summary ? `<div class="td-s">${esc(it.summary)}</div>` : '')
        + (Array.isArray(it.details) && it.details.length ? `<ul class="td-ul">${it.details.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : '')
        + mkAttsHtml(it)
        + `</div>`;
    };

    const showAct = _todoFilter === 'all' || _todoFilter === 'active';
    const showOpt = (_todoFilter === 'all' || _todoFilter === 'optional') && (fOpt.length > 0 || _todoFilter === 'optional');
    const showDn = (_todoFilter === 'all' || _todoFilter === 'done') && (fDn.length > 0 || _todoFilter === 'done');
    const sAct = showAct ? `<div class="td-sec"><div class="td-sec-h">近期优先与待推进 ${_sBadge('amber', `${fAct.length} 项`)}</div>${fAct.length ? fAct.map(x => mkCard(x, true)).join('') : '<div class="sim-empty">当前筛选条件下无未完成的核心待办。</div>'}</div>` : '';
    const sOpt = showOpt ? `<div class="td-sec"><div class="td-sec-h">按需可选 / 择窗运维 ${_sBadge('muted', `${fOpt.length} 项`)}</div>${fOpt.length ? fOpt.map(x => mkCard(x, false)).join('') : '<div class="sim-empty">当前筛选条件下无按需可选待办。</div>'}</div>` : '';
    const sDn = showDn
      ? (_todoFilter === 'done'
          ? `<div class="td-sec"><div class="td-sec-h">已完成里程碑 ${_sBadge('muted', `${fDn.length} / ${doneTotal} 项`)}</div>${fDn.length ? fDn.map(x => mkCard({ ...x, status_zh: '已完成' }, false)).join('') : '<div class="sim-empty">无匹配已完成记录。</div>'}</div>`
          : `<details class="td-det"${_todoDoneOpen ? ' open' : ''}><summary>近期已完成里程碑（展示最近 ${fDn.length} 项 / 累计 ${doneTotal} 项）</summary><div class="td-det-b">${fDn.map(x => mkCard({ ...x, status_zh: '已完成' }, false)).join('')}</div></details>`)
      : '';

    box.innerHTML = `${toolbar}${patBar}${msgBar}${formHtml}${sAct}${sOpt}${sDn}`;

    const doneDet = box.querySelector('details.td-det');
    if (doneDet) doneDet.addEventListener('toggle', () => { _todoDoneOpen = Boolean(doneDet.open); });

    // Bind anti-autofill on search & PAT inputs
    ['td-search', 'td-gh-pat'].forEach(id => {
      const el = box.querySelector(`#${id}`);
      if (!el) return;
      el.readOnly = true;
      ['pointerdown', 'focus'].forEach(ev => el.addEventListener(ev, () => { el.readOnly = false; }));
      el.addEventListener('blur', () => { if (!el.value) el.readOnly = true; });
    });

    const searchInp = box.querySelector('#td-search');
    if (searchInp) {
      searchInp.addEventListener('input', e => {
        _todoQuery = e.target.value;
        const pos = e.target.selectionStart;
        renderTodos(box, td, o);
        const reInp = box.querySelector('#td-search');
        if (reInp) { reInp.readOnly = false; reInp.focus(); try { reInp.setSelectionRange(pos, pos); } catch (_) {} }
      });
    }

    box.querySelectorAll('[data-tdf]').forEach(b => b.addEventListener('click', () => {
      _todoFilter = b.getAttribute('data-tdf') || 'all';
      renderTodos(box, td, o);
    }));

    const btnPat = box.querySelector('#td-btn-pat-save');
    if (btnPat && typeof o.setPat === 'function') {
      btnPat.addEventListener('click', async () => {
        const gen = _resetGen;
        const inp = box.querySelector('#td-gh-pat');
        const raw = String(inp?.value || '').trim();
        if (!raw) { _todoPatMsg = { cls: 'err', text: '请先粘贴云同步密钥' }; renderTodos(box, td, o); return; }
        btnPat.disabled = true;
        _todoPatMsg = { cls: '', text: '正在校验密钥…' };
        const res = await o.setPat(raw);
        if (gen !== _resetGen) return;
        if (res && res.ok) {
          _todoPatMsg = { cls: 'ok', text: '' };
          _todoMsg = { cls: 'ok', text: '✓ 云端协作已启用（与实盘操作仓共用密钥），正在拉取最新待办…' };
          const nextTd = await syncRemoteTodos(td, o);
          if (gen !== _resetGen) return;
          renderTodos(box, nextTd || td, o);
        } else {
          _todoPatMsg = { cls: 'err', text: (res && res.error) || '密钥校验失败' };
          renderTodos(box, td, o);
        }
      });
    }

    const btnPull = box.querySelector('#td-btn-pull');
    if (btnPull) {
      btnPull.addEventListener('click', async () => {
        const gen = _resetGen;
        _todoMsg = { cls: '', text: '正在同步最新待办与附件…' };
        renderTodos(box, td, o);
        const nextTd = await syncRemoteTodos(td, o);
        if (gen !== _resetGen) return;
        _todoMsg = nextTd ? { cls: 'ok', text: '✓ 已同步最新待办列表' } : { cls: '', text: '当前已是最新状态' };
        renderTodos(box, nextTd || td, o);
      });
    }

    const btnNew = box.querySelector('#td-btn-new');
    if (btnNew) {
      btnNew.addEventListener('click', () => {
        if (!canWrite) {
          _todoMsg = { cls: 'err', text: '请先在上方输入云同步密钥启用协作写入（仅驻留当前页内存，锁屏即清除）。' };
          renderTodos(box, td, o);
          const pEl = box.querySelector('#td-gh-pat'); if (pEl) { pEl.readOnly = false; pEl.focus(); }
          return;
        }
        _todoConfirmDelId = '';
        _todoMsg = { cls: '', text: '' };
        _todoEditor = { id: '', code: '', title: '', tag: '', author: o.isLoc ? '开发' : '雇主', bucket: 'active', bodyText: '', attachments: [] };
        renderTodos(box, td, o);
        const tEl = box.querySelector('#td-ed-title'); if (tEl) tEl.focus();
      });
    }

    // Bind editor form events
    const edForm = box.querySelector('#td-editor-form');
    if (edForm && _todoEditor) {
      const syncFormDraft = () => {
        if (!_todoEditor) return;
        const g = id => { const el = edForm.querySelector(`#${id}`); return el ? el.value : ''; };
        _todoEditor.title = g('td-ed-title');
        _todoEditor.bucket = g('td-ed-bucket') || 'active';
        _todoEditor.author = g('td-ed-author') || '';
        _todoEditor.tag = g('td-ed-tag') || '';
        _todoEditor.bodyText = g('td-ed-body') || '';
      };
      const revokePendingUrl = att => {
        if (att && att._pendingBytes && att.att_id && _todoBlobUrls.has(att.att_id)) {
          try { URL.revokeObjectURL(_todoBlobUrls.get(att.att_id)); } catch (_) {}
          _todoBlobUrls.delete(att.att_id);
        }
      };
      const addFiles = async fileList => {
        const gen = _resetGen;
        syncFormDraft();
        const files = Array.from(fileList || []).filter(Boolean);
        if (!files.length || !_todoEditor) return;
        const curAtts = Array.isArray(_todoEditor.attachments) ? _todoEditor.attachments : [];
        const errs = [];
        let addedN = 0;
        for (const f of files) {
          if (gen !== _resetGen || !_todoEditor) return;
          if (curAtts.length >= _TD_MAX_ATTS) { errs.push(`每条待办最多附 ${_TD_MAX_ATTS} 个图片/附件`); break; }
          try {
            const prepared = await _prepareUploadFile(f, gen);
            if (gen !== _resetGen || !_todoEditor) { revokePendingUrl(prepared); return; }
            if (prepared) { curAtts.push(prepared); addedN++; }
          } catch (e) {
            if (gen !== _resetGen || !_todoEditor) return;
            errs.push(e && e.message ? e.message : String(e));
          }
        }
        if (gen !== _resetGen || !_todoEditor) return;
        _todoEditor.attachments = curAtts;
        _todoMsg = errs.length ? { cls: 'err', text: errs.join('；') } : (addedN ? { cls: 'ok', text: `✓ 已加入 ${addedN} 个附件（点击「保存并同步」正式提交）` } : { cls: '', text: '' });
        renderTodos(box, td, o);
      };
      const cancelFn = () => {
        if (_todoEditor && Array.isArray(_todoEditor.attachments)) _todoEditor.attachments.forEach(revokePendingUrl);
        _todoEditor = null; _todoMsg = { cls: '', text: '' }; renderTodos(box, td, o);
      };
      const c1 = edForm.querySelector('#td-ed-cancel'); if (c1) c1.onclick = cancelFn;
      const c2 = edForm.querySelector('#td-ed-cancel2'); if (c2) c2.onclick = cancelFn;
      const fInp = edForm.querySelector('#td-file-inp'); if (fInp) fInp.addEventListener('change', e => addFiles(e.target.files));
      const dz = edForm.querySelector('#td-dropzone');
      if (dz) {
        dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); });
        dz.addEventListener('dragleave', () => dz.classList.remove('over'));
        dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('over'); addFiles(e.dataTransfer && e.dataTransfer.files); });
      }
      edForm.addEventListener('paste', e => {
        const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
        const pastedFiles = [];
        items.forEach((it, idx) => {
          if (it.kind === 'file') {
            const f = it.getAsFile();
            if (f) {
              const nm = f.name && f.name !== 'image.png' ? f.name : `screenshot_${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}_${idx + 1}.png`;
              try { pastedFiles.push(new File([f], nm, { type: f.type || 'image/png' })); } catch (_) { pastedFiles.push(f); }
            }
          }
        });
        if (pastedFiles.length) { e.preventDefault(); addFiles(pastedFiles); }
      });
      edForm.querySelectorAll('[data-rm-att]').forEach(b => b.addEventListener('click', () => {
        syncFormDraft();
        const idx = Number(b.getAttribute('data-rm-att'));
        if (Number.isInteger(idx) && idx >= 0 && _todoEditor && Array.isArray(_todoEditor.attachments)) {
          const [removed] = _todoEditor.attachments.splice(idx, 1);
          revokePendingUrl(removed);
          renderTodos(box, td, o);
        }
      }));
      const saveBtn = edForm.querySelector('#td-ed-save');
      if (saveBtn) {
        saveBtn.addEventListener('click', async () => {
          syncFormDraft();
          const title = String(_todoEditor.title || '').trim();
          if (!title) { _todoMsg = { cls: 'err', text: '请先填写待办标题。' }; renderTodos(box, td, o); return; }
          _todoSaving = true;
          _todoMsg = { cls: '', text: '正在上传附件并同步待办…' };
          renderTodos(box, td, o);
          const gen = _resetGen;
          try {
            const edAtts = Array.isArray(_todoEditor.attachments) ? _todoEditor.attachments : [];
            const finalAtts = [];
            for (let i = 0; i < edAtts.length; i++) {
              const uploaded = await _uploadPendingAttachment(edAtts[i], o, gen);
              if (gen !== _resetGen || !_todoEditor) return;
              // Replace pending entry immediately so retry after partial failure never re-uploads succeeded attachments!
              edAtts[i] = uploaded;
              finalAtts.push(uploaded);
            }
            const lines = String(_todoEditor.bodyText || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
            const summary = lines.length === 1 ? lines[0] : '';
            const details = lines.length > 1 ? lines : [];
            const bkt = _todoEditor.bucket || 'active';
            const itemPayload = {
              id: _todoEditor.id || '',
              code: _todoEditor.code || '',
              title,
              tag: String(_todoEditor.tag || '').trim(),
              author: String(_todoEditor.author || '').trim(),
              bucket: bkt,
              done: bkt === 'done',
              status_zh: bkt === 'done' ? '已完成' : (bkt === 'optional' ? '按需可选' : '近期优先'),
              summary,
              details,
              attachments: finalAtts,
            };
            const nextTd = await _commitTodoMutation('upsert', { item: itemPayload }, td, o);
            if (gen !== _resetGen) return;
            _todoSaving = false;
            _todoEditor = null;
            _todoMsg = { cls: 'ok', text: o.isLoc ? '✓ 已保存并同步至本地与云端私有仓' : '✓ 已保存并推送云端私有仓（双方立即可见）' };
            if (nextTd && typeof o.onTodosUpdated === 'function') o.onTodosUpdated(nextTd);
            renderTodos(box, nextTd || td, o);
          } catch (e) {
            if (gen !== _resetGen) return;
            _todoSaving = false;
            _todoMsg = { cls: 'err', text: `保存失败：${e && e.message ? e.message : e}` };
            renderTodos(box, td, o);
          } finally {
            if (gen === _resetGen) _todoSaving = false;
          }
        });
      }
    }

    // Bind per-card actions (toggle, edit, delete)
    box.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', async () => {
      const actType = b.getAttribute('data-act');
      const tid = b.getAttribute('data-tid') || '';
      const item = allItems[tid];
      if (!item) return;
      if (actType === 'del-no') { _todoConfirmDelId = ''; renderTodos(box, td, o); return; }
      if (!canWrite) {
        _todoMsg = { cls: 'err', text: '请先在上方输入云同步密钥启用协作写入。' };
        renderTodos(box, td, o);
        const pEl = box.querySelector('#td-gh-pat'); if (pEl) { pEl.readOnly = false; pEl.focus(); }
        return;
      }
      if (actType === 'del') { _todoConfirmDelId = tid; renderTodos(box, td, o); return; }
      if (actType === 'edit') {
        const bodyLines = [];
        if (item.summary) bodyLines.push(item.summary);
        if (Array.isArray(item.details)) item.details.forEach(d => { if (d) bodyLines.push(d); });
        _todoConfirmDelId = '';
        _todoMsg = { cls: '', text: '' };
        _todoEditor = {
          id: tid,
          code: item.code || '',
          title: item.title || '',
          tag: item.tag || '',
          author: item.author || '',
          bucket: item.bucket || (item.done ? 'done' : 'active'),
          bodyText: bodyLines.join('\n'),
          attachments: Array.isArray(item.attachments) ? item.attachments.map(a => ({ ...a })) : [],
        };
        renderTodos(box, td, o);
        const tEl = box.querySelector('#td-ed-title'); if (tEl) tEl.focus();
        return;
      }
      _todoSaving = true;
      const gen = _resetGen;
      renderTodos(box, td, o);
      try {
        let nextTd = null;
        if (actType === 'del-yes') {
          nextTd = await _commitTodoMutation('delete', { id: tid }, td, o);
          if (gen !== _resetGen) return;
          _todoConfirmDelId = '';
          _todoMsg = { cls: 'ok', text: '✓ 已删除该待办并同步云端' };
        } else if (actType === 'toggle') {
          const nextDone = !item.done;
          nextTd = await _commitTodoMutation('toggle', { item, done: nextDone, restore_bucket: 'active' }, td, o);
          if (gen !== _resetGen) return;
          _todoMsg = { cls: 'ok', text: nextDone ? '✓ 已标记为完成并同步' : '✓ 已重新打开至待推进列表' };
        }
        if (nextTd && typeof o.onTodosUpdated === 'function') o.onTodosUpdated(nextTd);
        _todoSaving = false;
        renderTodos(box, nextTd || td, o);
      } catch (e) {
        if (gen !== _resetGen) return;
        _todoSaving = false;
        _todoMsg = { cls: 'err', text: `操作失败：${e && e.message ? e.message : e}` };
        renderTodos(box, td, o);
      } finally {
        if (gen === _resetGen) _todoSaving = false;
      }
    }));

    // Bind lightbox & attachment download handlers + lazy-load encrypted thumbnails
    box.querySelectorAll('[data-lb-todo]').forEach(el => el.addEventListener('click', () => {
      const it = allItems[el.getAttribute('data-lb-todo') || ''];
      const imgs = it && Array.isArray(it.attachments) ? it.attachments.filter(a => a && a.kind === 'image') : [];
      _openLightbox(imgs, Number(el.getAttribute('data-lb-idx') || 0), o);
    }));
    box.querySelectorAll('[data-dl-todo]').forEach(el => el.addEventListener('click', () => {
      const it = allItems[el.getAttribute('data-dl-todo') || ''];
      const aid = el.getAttribute('data-dl-att') || '';
      const att = it && Array.isArray(it.attachments) ? it.attachments.find(a => a && a.att_id === aid) : null;
      if (att) _downloadAtt(att, o);
    }));
    const lazyEls = Array.from(box.querySelectorAll('[data-lazy-img]'));
    if (lazyEls.length) {
      const gen = _resetGen;
      const allAtts = Object.create(null);
      Object.values(allItems).forEach(it => (it.attachments || []).forEach(a => { if (a && a.att_id) allAtts[a.att_id] = a; }));
      if (_todoEditor && Array.isArray(_todoEditor.attachments)) {
        _todoEditor.attachments.forEach(a => { if (a && a.att_id) allAtts[a.att_id] = a; });
      }
      lazyEls.forEach(ph => {
        const aid = ph.getAttribute('data-lazy-img') || '';
        const att = allAtts[aid];
        if (!att) return;
        _getImgBlobUrl(att, o).then(u => {
          if (gen !== _resetGen || !ph.isConnected) return;
          if (u) {
            const img = document.createElement('img');
            img.src = u;
            img.alt = att.name || '';
            ph.replaceWith(img);
          } else {
            ph.textContent = '🖼 点击查看';
          }
        });
      });
    }
  }

  function reset() {
    _resetGen++;
    _bundle = null;
    _bundleVer = '';
    _inflight = null;
    _simGroup = 'all';
    _todoAttBundle = null;
    _todoAttVer = '';
    _todoAttInflight = null;
    _todoAttRuntime.clear();
    _clearTodoBlobUrls();
    _closeLightbox();
    _todoFilter = 'all';
    _todoQuery = '';
    _todoEditor = null;
    _todoSaving = false;
    _todoMsg = { cls: '', text: '' };
    _todoConfirmDelId = '';
    _todoLastArgs = null;
    _todoSyncBusy = false;
    _todoPatMsg = { cls: '', text: '' };
    _todoDoneOpen = false;
    _openPids.clear();
    _viewState.clear();
    for (const [el, inst] of _mounted.entries()) {
      try { inst.destroy(); } catch (_) {}
      try { el.innerHTML = ''; } catch (_) {}
    }
    _mounted.clear();
  }

  globalThis.EWCharts = { open, mount, reset, syncVer, destroyAt, renderSimLab, renderTodos, syncRemoteTodos, isTodoEditing };
})();
