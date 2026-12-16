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
    const n = Number(v);
    if (!Number.isFinite(n)) return '--';
    if (Math.abs(n) >= 1000) return n.toFixed(2);
    if (Math.abs(n) >= 100) return n.toFixed(2);
    if (Math.abs(n) >= 10) return n.toFixed(3);
    return n.toFixed(4);
  }

  function fPct(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return '--';
    return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
  }

  function fUsd(v) {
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

    const pnlCls = Number(meta.net_pnl_usd || 0) >= 0 ? 'pos' : 'neg';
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
    <span class="tc-kpi-item"><span>净盈亏</span><b class="${pnlCls}">${esc(fUsd(meta.net_pnl_usd))} (${esc(fPct(meta.net_pnl_pct))})</b></span>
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
        ctx.fillStyle = Number(meta.net_pnl_usd || 0) >= 0 ? C.holdWin : C.holdLoss;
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
      if (meta.exit_px) hLine(meta.exit_px, Number(meta.net_pnl_usd || 0) >= 0 ? C.exitWin : C.exitLoss, [2, 3], '平 ' + fPx(meta.exit_px));
      hLine(meta.sl_px, C.sl, [5, 3], '止 ' + fPx(meta.sl_px));

      // Milestones + Entry / Exit / MFE / MAE markers
      const lanes = [];
      for (const ev of events) {
        if (!['news', 'sip', 'fill', 'anti_wick', 'close'].includes(ev.kind)) continue;
        if (ev.ms < tStart || ev.ms > tEnd) continue;
        const x = xOfMs(ev.ms);
        const col = ev.kind === 'close' ? (Number(meta.net_pnl_usd || 0) >= 0 ? C.exitWin : C.exitLoss) : eventColor(ev.kind, C);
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
        drawMarker(meta.closed_ms, meta.exit_px, Number(meta.net_pnl_usd || 0) >= 0 ? C.exitWin : C.exitLoss, 'circle', '');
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
      hostEl.innerHTML = '<div class="tc-wrap"><div class="tc-state">该笔实盘成交正在等待后台补拉 K 线与逐笔快照（通常于平仓或下一次同步后自动就绪）。</div></div>';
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

  function reset() {
    _resetGen++;
    _bundle = null;
    _bundleVer = '';
    _inflight = null;
    _openPids.clear();
    _viewState.clear();
    for (const [el, inst] of _mounted.entries()) {
      try { inst.destroy(); } catch (_) {}
      try { el.innerHTML = ''; } catch (_) {}
    }
    _mounted.clear();
  }

  globalThis.EWCharts = { open, mount, reset, syncVer, destroyAt };
})();
