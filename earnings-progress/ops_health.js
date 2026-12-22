/* External static UI module for Tab 7: Ops Cost Management & Service Health (`./ops_health.js`).
 * Keeps `live_cockpit_template.html` under the strict 111.5 KB byte budget while providing full
 * reimbursement tracking, prepaid balance + sparkline, subscription CRUD, client-side recompute,
 * LWW private GitHub sync, and full compatibility with minified production HTML/CSS classes & vars.
 */
(function (global) {
  'use strict';

  const OPS_GH_PATH = 'ops_cost_config.json';
  const MAX_REIMBURSEMENT_RECORDS = 500;
  const MAX_SUBSCRIPTIONS = 60;
  const MAX_PREPAID_ACCOUNTS = 30;
  const MAX_RESET_HISTORY = 50;
  const HEX_COLOR_RE = /^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{5})?$/;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  let _editing = false;
  let _busy = false;
  let _activating = false;
  let _syncing = false;
  let _openForm = null; // { mode: 'topup'|'sub_edit'|'sub_add', id?: string }
  let _openTrends = new Set();
  let _showReimbLog = false;
  let _lastMsg = { text: '', err: false };
  let _lastData = null;
  let _lastOpts = null;
  let _lastHost = null;

  const esc = v => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const safeAccent = (v, fb = '#f59e0b') => {
    const s = String(v || '').trim();
    return HEX_COLOR_RE.test(s) ? s : fb;
  };
  const _isFinNum = v => v !== '' && v != null && typeof v !== 'boolean' && Number.isFinite(Number(v));
  const fUsd = v => !_isFinNum(v) ? '未填' : `$${Number(v).toFixed(2)}`;
  const fUsdOrDash = v => !_isFinNum(v) ? '--' : `$${Number(v).toFixed(2)}`;
  const _clampMoney = v => {
    if (!_isFinNum(v)) return null;
    const n = Math.min(1_000_000, Math.max(0, Number(v)));
    return Number(n.toFixed(4));
  };
  const _clampBillingDay = v => {
    if (!_isFinNum(v)) return null;
    return Math.min(31, Math.max(1, Math.round(Number(v))));
  };
  const _canonJson = obj => {
    if (obj == null || typeof obj !== 'object') return JSON.stringify(obj);
    if (Array.isArray(obj)) return '[' + obj.map(_canonJson).join(',') + ']';
    return '{' + Object.keys(obj).sort().map(k => JSON.stringify(k) + ':' + _canonJson(obj[k])).join(',') + '}';
  };
  const _pickPersistedSub = (raw, fallbackId, nowIso) => {
    const sid = String(raw?.id || fallbackId || '').trim() || genId('sub');
    const name = String(raw?.name || sid).trim().slice(0, 80);
    const autoProbe = ['newsware', 'alpaca_sip', 'tokyo_gateway', 'us_east_ec2', 'deepseek', 'aws_ec2'].includes(String(raw?.auto_probe || '').trim().toLowerCase())
      ? String(raw.auto_probe).trim().toLowerCase()
      : '';
    const remindDays = Array.isArray(raw?.remind_days)
      ? raw.remind_days.map(Number).filter(x => Number.isInteger(x) && x >= 0 && x <= 60).slice(0, 6)
      : [7, 3, 1];
    const rd = String(raw?.next_renewal_date || '').trim();
    return {
      id: sid,
      name,
      plan_tag: String(raw?.plan_tag || '').trim().slice(0, 48),
      sync_mode: raw?.sync_mode === 'auto' ? 'auto' : 'manual',
      icon: String(raw?.icon || name.slice(0, 2).toUpperCase()).trim().slice(0, 6) || 'SV',
      accent: safeAccent(raw?.accent, '#f59e0b'),
      auto_probe: autoProbe,
      monthly_price_usd: _clampMoney(raw?.monthly_price_usd),
      next_renewal_date: DATE_RE.test(rd) ? rd : '',
      billing_day: _clampBillingDay(raw?.billing_day),
      remind_days: remindDays.length ? remindDays : [7, 3, 1],
      note: String(raw?.note || '').trim().slice(0, 240),
      updated_at_utc: nowIso,
      deleted: Boolean(raw?.deleted),
    };
  };
  const parseTsMs = iso => {
    const t = Date.parse(String(iso || ''));
    return Number.isFinite(t) ? t : 0;
  };
  const bjDateIso = (nowMs = Date.now()) => new Date(nowMs + 288e5).toISOString().slice(0, 10);
  const bjDateTimeLabel = iso => {
    const ms = parseTsMs(iso);
    if (!ms) return '';
    const d = new Date(ms + 288e5);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} BJ`;
  };
  const genId = prefix => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 10)}`;

  function utf8ToB64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function b64ToUtf8(b64) {
    const clean = String(b64 || '').replace(/\s+/g, '');
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  function ensureCss() {
    if (typeof document === 'undefined' || document.getElementById('ew-ops-css')) return;
    const st = document.createElement('style');
    st.id = 'ew-ops-css';
    st.textContent = `
.ops-wrap{display:flex;flex-direction:column;gap:14px;padding:14px 16px 28px;color:var(--t,var(--text,#f8fafc))}
.ops-top{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap}
.ops-h1{margin:0;font-size:20px;font-weight:800;letter-spacing:-.2px;color:var(--t,var(--text,#f8fafc))}
.ops-sub{font-size:12.5px;color:var(--t2,var(--text-2,#94a3b8));margin-top:3px}
.ops-acts{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ops-mono{font-family:var(--fm,var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace))}
.ops-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:6px 12px;border-radius:8px;border:1px solid var(--bs,var(--border-strong,#475569));background:var(--s2,var(--surface-2,#1e293b));color:var(--t,var(--text,#f8fafc));font-size:12px;font-weight:600;cursor:pointer;line-height:1.3;transition:filter .15s,border-color .15s}
.ops-btn:hover:not(:disabled){filter:brightness(1.08);border-color:var(--a,var(--accent,#3b82f6))}
.ops-btn:disabled{opacity:.55;cursor:not-allowed}
.ops-btn-pri{border-color:var(--a,var(--accent,#3b82f6));background:var(--a,var(--accent,#3b82f6));color:#fff}
.ops-btn-sm{padding:2px 8px;font-size:11px}
.ops-btn-danger{color:var(--r,var(--red,#ef4444));margin-left:auto}
.ops-hero{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;padding:18px 20px;border-radius:12px;border:1px solid color-mix(in srgb,var(--m,var(--amber,#f59e0b)) 42%,var(--b,var(--border,#334155)));background:linear-gradient(135deg,color-mix(in srgb,var(--m,var(--amber,#f59e0b)) 14%,var(--s,var(--surface,#0f172a))),color-mix(in srgb,var(--m,var(--amber,#f59e0b)) 5%,var(--s2,var(--surface-2,#1e293b))))}
.ops-hero-lbl{font-size:12px;color:var(--t2,var(--text-2,#94a3b8));font-weight:600}
.ops-hero-val{font-size:34px;font-weight:800;font-family:var(--fm,var(--font-mono,monospace));color:var(--t,var(--text,#f8fafc));line-height:1.15;margin:4px 0}
.ops-hero-meta{font-size:12px;color:var(--t2,var(--text-2,#94a3b8));display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.ops-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.ops-kpi{padding:14px 16px;border-radius:11px;border:1px solid var(--bs,var(--border-strong,#475569));background:var(--s,var(--surface,#0f172a))}
.ops-kpi-lbl{font-size:11.5px;color:var(--t2,var(--text-2,#94a3b8));font-weight:600}
.ops-kpi-val{font-size:22px;font-weight:800;font-family:var(--fm,var(--font-mono,monospace));color:var(--t,var(--text,#f8fafc));margin:5px 0 3px}
.ops-kpi-sub{font-size:11.5px;color:var(--t3,var(--text-3,#64748b))}
.ops-sec-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:4px}
.ops-sec-t{font-size:13.5px;font-weight:700;color:var(--t,var(--text,#f8fafc))}
.ops-sec-s{font-size:12px;color:var(--t3,var(--text-3,#64748b));margin-left:6px;font-weight:500}
.ops-pre-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.ops-card{padding:14px 16px;border-radius:11px;border:1px solid var(--bs,var(--border-strong,#475569));background:var(--s,var(--surface,#0f172a));display:flex;flex-direction:column;gap:10px}
.ops-card-hd{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.ops-id-blk{display:flex;align-items:center;gap:10px;min-width:0}
.ops-ico{width:34px;height:34px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;font-family:var(--fm,var(--font-mono,monospace));color:#fff;flex:none}
.ops-name{font-size:14.5px;font-weight:700;color:var(--t,var(--text,#f8fafc))}
.ops-badges{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:2px}
.ops-pill{font-size:10.5px;font-weight:700;padding:1px 7px;border-radius:99px;border:1px solid var(--bs,var(--border-strong,#475569));color:var(--t2,var(--text-2,#94a3b8));background:var(--s2,var(--surface-2,#1e293b))}
.ops-pill.ok{color:var(--g,var(--green,#22c55e));border-color:color-mix(in srgb,var(--g,var(--green,#22c55e)) 45%,transparent);background:var(--gs,var(--green-soft,rgba(34,197,94,.14)))}
.ops-pill.warn{color:var(--m,var(--amber,#f59e0b));border-color:color-mix(in srgb,var(--m,var(--amber,#f59e0b)) 45%,transparent);background:var(--ms,var(--amber-soft,rgba(245,158,11,.14)))}
.ops-pill.err{color:var(--r,var(--red,#ef4444));border-color:color-mix(in srgb,var(--r,var(--red,#ef4444)) 45%,transparent);background:var(--rs,var(--red-soft,rgba(239,68,68,.14)))}
.ops-link-btn{background:none;border:0;color:#f87171;font-size:12px;font-weight:700;cursor:pointer;padding:2px 4px}
.ops-link-btn:hover{text-decoration:underline}
.ops-pre-metrics{display:flex;align-items:flex-end;gap:24px;flex-wrap:wrap}
.ops-bal{font-size:26px;font-weight:800;font-family:var(--fm,var(--font-mono,monospace));line-height:1.1}
.ops-bal.crit{color:var(--r,var(--red,#ef4444))}.ops-bal.warn{color:var(--m,var(--amber,#f59e0b))}.ops-bal.ok{color:var(--t,var(--text,#f8fafc))}
.ops-warn-line{font-size:11.5px;font-weight:700;margin-top:2px}
.ops-warn-line.crit{color:var(--r,var(--red,#ef4444))}.ops-warn-line.warn{color:var(--m,var(--amber,#f59e0b))}
.ops-card-ft{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--t3,var(--text-3,#64748b));padding-top:6px;border-top:1px dashed var(--b,var(--border,#334155))}
.ops-sub-list{display:flex;flex-direction:column;gap:10px}
.ops-sub-cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding-top:4px}
.ops-col-k{font-size:11px;color:var(--t3,var(--text-3,#64748b));margin-bottom:3px}
.ops-col-v{font-size:14.5px;font-weight:700;font-family:var(--fm,var(--font-mono,monospace));color:var(--t,var(--text,#f8fafc))}
.ops-col-s{font-size:11.5px;color:var(--t2,var(--text-2,#94a3b8));margin-top:2px}
.ops-col-s.soon{color:var(--m,var(--amber,#f59e0b));font-weight:700}.ops-col-s.over{color:var(--r,var(--red,#ef4444));font-weight:700}
.ops-form{padding:12px 14px;border-radius:10px;border:1px solid color-mix(in srgb,var(--a,var(--accent,#3b82f6)) 45%,var(--b,var(--border,#334155)));background:var(--s2,var(--surface-2,#1e293b));display:flex;flex-direction:column;gap:10px}
.ops-fgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.ops-fld{display:flex;flex-direction:column;gap:4px;font-size:11.5px;color:var(--t2,var(--text-2,#94a3b8))}
.ops-in{padding:6px 9px;border-radius:7px;border:1px solid var(--bs,var(--border-strong,#475569));background:var(--s,var(--surface,#0f172a));color:var(--t,var(--text,#f8fafc));font-size:12.5px}
.ops-msg{font-size:12px;font-weight:600;padding:7px 11px;border-radius:8px;border:1px solid var(--bs,var(--border-strong,#475569));background:var(--s2,var(--surface-2,#1e293b))}
.ops-msg.err{color:var(--r,var(--red,#ef4444));border-color:color-mix(in srgb,var(--r,var(--red,#ef4444)) 45%,transparent);background:var(--rs,var(--red-soft,rgba(239,68,68,.14)))}
.ops-msg.ok{color:var(--g,var(--green,#22c55e));border-color:color-mix(in srgb,var(--g,var(--green,#22c55e)) 45%,transparent);background:var(--gs,var(--green-soft,rgba(34,197,94,.14)))}
.ops-spark{width:100%;height:72px;background:var(--s2,var(--surface-2,#1e293b));border-radius:8px;padding:6px;box-sizing:border-box}
.ops-reimb-tbl{width:100%;border-collapse:collapse;font-size:12px}
.ops-reimb-tbl th,.ops-reimb-tbl td{padding:6px 8px;border-bottom:1px solid var(--b,var(--border,#334155));text-align:left}
.ops-reimb-tbl th{color:var(--t3,var(--text-3,#64748b));font-weight:600}
.ops-alert-bar{display:flex;flex-direction:column;gap:6px;padding:10px 14px;border-radius:10px;border:1px solid color-mix(in srgb,var(--m,var(--amber,#f59e0b)) 45%,transparent);background:var(--ms,var(--amber-soft,rgba(245,158,11,.14)));font-size:12px}
@media(max-width:960px){.ops-kpis,.ops-pre-grid,.ops-sub-cols,.ops-fgrid{grid-template-columns:1fr}}
`;
    document.head.appendChild(st);
  }

  function renderSparkline(pts) {
    if (!Array.isArray(pts) || pts.length < 2) {
      return '<div class="ops-spark" style="display:flex;align-items:center;justify-content:center;color:var(--t3,var(--text-3,#64748b));font-size:11.5px">积累至少 2 次余额快照后自动绘制走势</div>';
    }
    const vals = pts.map(p => Number(p.balance_usd || 0));
    const mn = Math.min(...vals), mx = Math.max(...vals), span = Math.max(0.05, mx - mn);
    const W = 320, H = 56, pL = 6, pR = 6, pT = 6, pB = 6;
    const coords = pts.map((p, i) => {
      const x = pL + ((W - pL - pR) * i) / Math.max(1, pts.length - 1);
      const y = pT + (H - pT - pB) * (1 - (Number(p.balance_usd || 0) - mn) / span);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    return `<div class="ops-spark"><svg viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none"><polyline points="${coords}" fill="none" stroke="var(--a,var(--accent,#3b82f6))" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg></div>`;
  }

  // =========================================================================
  // Pure Client-Side LWW Merge & Summary Recompute (Exact Backend Parity)
  // =========================================================================

  function _mergeLwwList(localItems, remoteItems, maxItems, sortNewestFirst) {
    const merged = new Map();
    const order = [];
    for (const item of (Array.isArray(localItems) ? localItems : [])) {
      const id = String(item?.id || '').trim();
      if (!id) continue;
      merged.set(id, { ...item });
      order.push(id);
    }
    for (const item of (Array.isArray(remoteItems) ? remoteItems : [])) {
      const id = String(item?.id || '').trim();
      if (!id) continue;
      if (!merged.has(id)) {
        merged.set(id, { ...item });
        order.push(id);
        continue;
      }
      const loc = merged.get(id);
      const locTs = parseTsMs(loc.updated_at_utc || loc.created_at_utc);
      const remTs = parseTsMs(item.updated_at_utc || item.created_at_utc);
      if (remTs > locTs) {
        merged.set(id, { ...item });
      } else if (remTs === locTs) {
        const remDel = Boolean(item.deleted);
        const locDel = Boolean(loc.deleted);
        if (remDel && !locDel) {
          merged.set(id, { ...item });
        } else if (remDel === locDel && _canonJson(item) > _canonJson(loc)) {
          merged.set(id, { ...item });
        }
      }
    }
    let out = order.map(k => merged.get(k));
    if (sortNewestFirst) {
      out.sort((a, b) => {
        const dc = parseTsMs(b.created_at_utc) - parseTsMs(a.created_at_utc);
        if (dc !== 0) return dc;
        const du = parseTsMs(b.updated_at_utc) - parseTsMs(a.updated_at_utc);
        if (du !== 0) return du;
        return String(b.id || '').localeCompare(String(a.id || ''));
      });
    } else if (maxItems != null && out.length > maxItems) {
      out.sort((a, b) => {
        const dt = parseTsMs(b.updated_at_utc || b.created_at_utc) - parseTsMs(a.updated_at_utc || a.created_at_utc);
        if (dt !== 0) return dt;
        return String(b.id || '').localeCompare(String(a.id || ''));
      });
    }
    return maxItems == null ? out : out.slice(0, maxItems);
  }

  function mergeOpsCostStates(localCfg, remoteCfg) {
    const loc = localCfg && typeof localCfg === 'object' ? localCfg : {};
    const rem = remoteCfg && typeof remoteCfg === 'object' ? remoteCfg : {};
    const pre = _mergeLwwList(loc.prepaid_accounts, rem.prepaid_accounts, MAX_PREPAID_ACCOUNTS, false);
    const subs = _mergeLwwList(loc.subscriptions, rem.subscriptions, MAX_SUBSCRIPTIONS, false);

    const locReimb = loc.reimbursement && typeof loc.reimbursement === 'object' ? loc.reimbursement : {};
    const remReimb = rem.reimbursement && typeof rem.reimbursement === 'object' ? rem.reimbursement : {};
    const locResetMs = parseTsMs(locReimb.last_reset_at_utc);
    const remResetMs = parseTsMs(remReimb.last_reset_at_utc);
    const winResetUtc = (remResetMs >= locResetMs ? remReimb.last_reset_at_utc : locReimb.last_reset_at_utc) || '';
    const effResetMs = Math.max(locResetMs, remResetMs);

    const histMap = new Map();
    for (const h of [...(locReimb.reset_history || []), ...(remReimb.reset_history || [])]) {
      const k = String(h?.reset_at_utc || '');
      if (!k) continue;
      const prevH = histMap.get(k);
      if (!prevH) {
        histMap.set(k, { ...h });
      } else {
        const prevS = Array.isArray(prevH.settled_record_ids) ? prevH.settled_record_ids : null;
        const curS = Array.isArray(h.settled_record_ids) ? h.settled_record_ids : null;
        const mergedIds = (prevS || curS) ? [...new Set([...(prevS || []), ...(curS || [])])].sort() : undefined;
        histMap.set(k, mergedIds !== undefined ? { ...prevH, ...h, settled_record_ids: mergedIds } : { ...prevH, ...h });
      }
    }
    const histSorted = [...histMap.values()]
      .sort((a, b) => parseTsMs(b.reset_at_utc) - parseTsMs(a.reset_at_utc))
      .slice(0, MAX_RESET_HISTORY);

    const settledIdSet = new Set();
    let hasExplicitSettled = false;
    let legacyResetMs = 0;
    for (const h of histSorted) {
      if (Array.isArray(h.settled_record_ids) && (h.settled_record_ids.length > 0 || Number(h.record_count || 0) === 0)) {
        hasExplicitSettled = true;
        for (const sid of h.settled_record_ids) settledIdSet.add(String(sid));
      } else {
        legacyResetMs = Math.max(legacyResetMs, parseTsMs(h.reset_at_utc));
      }
    }
    if (!hasExplicitSettled && histSorted.length === 0) {
      legacyResetMs = effResetMs;
    }

    // Union first -> filter settled/legacy pre-reset second -> newest-first third -> cap 500 last
    const rawRecs = _mergeLwwList(locReimb.records, remReimb.records, null, true);
    const keptRecs = rawRecs
      .filter(r => {
        const rid = String(r?.id || '');
        if (settledIdSet.has(rid)) return false;
        if (legacyResetMs > 0 && parseTsMs(r.created_at_utc) <= legacyResetMs) return false;
        return true;
      })
      .slice(0, MAX_REIMBURSEMENT_RECORDS);

    const locUpd = parseTsMs(loc.updated_at_utc);
    const remUpd = parseTsMs(rem.updated_at_utc);
    const winUpd = (remUpd >= locUpd ? rem.updated_at_utc : loc.updated_at_utc) || new Date().toISOString();

    return {
      schema_version: 1,
      updated_at_utc: winUpd,
      prepaid_accounts: pre,
      subscriptions: subs,
      reimbursement: {
        started_at_utc: locReimb.started_at_utc || remReimb.started_at_utc || '',
        last_reset_at_utc: winResetUtc,
        records: keptRecs,
        reset_history: histSorted,
      },
    };
  }

  function _resolveNextRenewal(sub, todayBjStr) {
    const parseYmd = s => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim());
      if (!m) return null;
      const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
      const dt = new Date(Date.UTC(y, mo - 1, d));
      if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
      return dt;
    };
    const todayDt = parseYmd(todayBjStr) || new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
    const explicit = String(sub?.next_renewal_date || '').trim();
    const expDt = parseYmd(explicit);
    if (expDt) {
      const daysLeft = Math.round((expDt.getTime() - todayDt.getTime()) / 864e5);
      return { date: explicit, daysLeft, source: '手填' };
    }
    const bday = sub?.billing_day;
    if (typeof bday === 'number' && Number.isInteger(bday) && bday >= 1 && bday <= 31) {
      let y = todayDt.getUTCFullYear();
      let mo = todayDt.getUTCMonth() + 1;
      for (let i = 0; i < 2; i++) {
        const lastDom = new Date(Date.UTC(y, mo, 0)).getUTCDate();
        const day = Math.min(bday, lastDom);
        const cand = new Date(Date.UTC(y, mo - 1, day));
        if (cand.getTime() >= todayDt.getTime()) {
          const pad = n => String(n).padStart(2, '0');
          const iso = `${y}-${pad(mo)}-${pad(day)}`;
          const daysLeft = Math.round((cand.getTime() - todayDt.getTime()) / 864e5);
          return { date: iso, daysLeft, source: `每月 ${bday} 日` };
        }
        mo += 1;
        if (mo > 12) { mo = 1; y += 1; }
      }
    }
    return { date: '', daysLeft: null, source: '' };
  }

  function recomputeOpsSummary(cfg, prevSummary, nowMs = Date.now()) {
    const prev = prevSummary && typeof prevSummary === 'object' ? prevSummary : {};
    const prevPreMap = new Map((Array.isArray(prev.prepaid_accounts) ? prev.prepaid_accounts : []).map(x => [x.id, x]));
    const prevSubMap = new Map((Array.isArray(prev.subscriptions) ? prev.subscriptions : []).map(x => [x.id, x]));
    const todayBj = bjDateIso(nowMs);

    const reimb = cfg?.reimbursement || { records: [], reset_history: [] };
    const activeRecs = (Array.isArray(reimb.records) ? reimb.records : []).filter(r => !r?.deleted);
    const pendingUsd = Number(activeRecs.reduce((s, r) => s + Number(r?.amount_usd || 0), 0).toFixed(2));
    const lastResetBj = bjDateTimeLabel(reimb.last_reset_at_utc);

    const preViews = [];
    let spend24hTotal = 0;
    let lowBalCnt = 0;
    for (const acc of (Array.isArray(cfg?.prepaid_accounts) ? cfg.prepaid_accounts : [])) {
      if (acc?.deleted) continue;
      const pOld = prevPreMap.get(acc.id) || {};
      const probeKey = String(acc.auto_probe || '');
      const isEst = typeof pOld.is_usage_estimate === 'boolean' ? pOld.is_usage_estimate : (probeKey === 'aws_ec2');
      const hasLive = (probeKey === 'deepseek' || probeKey === 'aws_ec2') && (pOld.balance_usd != null || pOld.spend_24h_usd != null || pOld.probe_error);
      const balanceUsd = hasLive ? pOld.balance_usd : (acc.manual_balance_usd != null ? Number(acc.manual_balance_usd) : null);
      const spend24h = hasLive ? pOld.spend_24h_usd : null;
      if (spend24h != null && Number.isFinite(Number(spend24h))) spend24hTotal += Number(spend24h);

      const suppressAlert = Boolean(pOld.suppress_lowbal_alert);
      let warnLevel = suppressAlert ? String(pOld.warn_level || 'warn') : 'none';
      let warnText = suppressAlert ? String(pOld.warn_text || '') : '';
      if (!isEst && !suppressAlert && balanceUsd != null) {
        const crit = Number(acc.low_balance_critical_usd || 0);
        const warn = Number(acc.low_balance_warn_usd || 0);
        if (crit > 0 && balanceUsd <= crit) {
          warnLevel = 'critical';
          warnText = probeKey === 'aws_ec2' ? '抵扣金即将耗尽' : '余额快用完了，请尽快充值';
          lowBalCnt += 1;
        } else if (warn > 0 && balanceUsd <= warn) {
          warnLevel = 'warn';
          warnText = probeKey === 'aws_ec2' ? '抵扣金偏低' : '余额偏低';
          lowBalCnt += 1;
        }
      }
      preViews.push({
        ...acc,
        accent: safeAccent(acc.accent, '#6366f1'),
        is_usage_estimate: isEst,
        balance_label: String(pOld.balance_label || (isEst ? '本月估算花费' : '余额')),
        suppress_lowbal_alert: suppressAlert,
        balance_usd: balanceUsd,
        spend_24h_usd: spend24h,
        probe_ok: hasLive ? Boolean(pOld.probe_ok) : (balanceUsd != null),
        probe_error: hasLive ? String(pOld.probe_error || '') : '',
        provenance: hasLive ? String(pOld.provenance || 'live') : 'manual',
        updated_bj: String(pOld.updated_bj || ''),
        warn_level: warnLevel,
        warn_text: warnText,
        detail_lines: Array.isArray(pOld.detail_lines) ? pOld.detail_lines : [],
        history: Array.isArray(pOld.history) ? pOld.history : [],
      });
    }

    const subViews = [];
    let monthlyTotal = 0;
    let pricedCnt = 0;
    let fixedCnt = 0;
    let nearestRenewal = null;
    let unhealthyCnt = 0;
    for (const sub of (Array.isArray(cfg?.subscriptions) ? cfg.subscriptions : [])) {
      if (sub?.deleted) continue;
      const sOld = prevSubMap.get(sub.id) || {};
      const probeKey = String(sub.auto_probe || '');
      let displayPrice = (sub.monthly_price_usd != null && sub.monthly_price_usd !== '') ? Number(sub.monthly_price_usd) : null;
      let priceProv = 'manual';
      let priceLabel = '';
      let priceSubLabel = '';
      const isUsageNode = displayPrice == null && sOld.price_provenance === 'usage_billed';
      if (isUsageNode) {
        priceProv = 'usage_billed';
        priceLabel = String(sOld.price_label || '按量实付');
        priceSubLabel = String(sOld.price_sub_label || '');
      } else if (displayPrice == null && sOld.price_provenance === 'estimated' && sOld.display_monthly_price_usd != null) {
        displayPrice = Number(sOld.display_monthly_price_usd);
        priceProv = 'estimated';
      }
      if (!isUsageNode) fixedCnt += 1;
      if (displayPrice != null && Number.isFinite(displayPrice)) {
        pricedCnt += 1;
        monthlyTotal += displayPrice;
      }
      const ren = _resolveNextRenewal(sub, todayBj);
      if (ren.date && ren.daysLeft != null && !isUsageNode) {
        if (!nearestRenewal || ren.daysLeft < nearestRenewal.days_left) {
          nearestRenewal = {
            id: sub.id,
            name: sub.name,
            icon: sub.icon || String(sub.name || 'SV').slice(0, 2).toUpperCase(),
            accent: safeAccent(sub.accent, '#f59e0b'),
            date: ren.date,
            days_left: ren.daysLeft,
          };
        }
      }
      const statusCode = String(sOld.status_code || (probeKey ? 'unknown' : 'manual'));
      const statusZh = String(sOld.status_zh || (probeKey ? '待检测' : '—'));
      if (statusCode === 'error' || statusCode === 'expired' || statusCode === 'offline') unhealthyCnt += 1;

      subViews.push({
        ...sub,
        accent: safeAccent(sub.accent, '#f59e0b'),
        display_monthly_price_usd: displayPrice,
        price_provenance: priceProv,
        price_label: priceLabel,
        price_sub_label: priceSubLabel,
        resolved_renewal_date: ren.date,
        days_until_renewal: ren.daysLeft,
        renewal_source: ren.source,
        renewal_label: isUsageNode && !ren.date ? String(sOld.renewal_label || 'AWS 月结出账') : '',
        renewal_sub_label: isUsageNode && !ren.date ? String(sOld.renewal_sub_label || '') : '',
        status_code: statusCode,
        status_zh: statusZh,
        status_detail: String(sOld.status_detail || ''),
        updated_bj: String(sOld.updated_bj || ''),
        extra_metrics: sOld.extra_metrics && typeof sOld.extra_metrics === 'object' ? sOld.extra_metrics : {},
      });
    }

    const alerts = [];
    for (const s of subViews) {
      const dl = s.days_until_renewal;
      if (dl != null && s.resolved_renewal_date) {
        const remind = Array.isArray(s.remind_days) && s.remind_days.length ? s.remind_days : [7, 3, 1];
        const maxD = Math.max(...remind.map(Number));
        if (dl < 0) {
          alerts.push({ dedup_key: `renew:${s.id}:${s.resolved_renewal_date}:overdue`, title: `订阅已逾期 · ${s.name}`, body: `原定 ${s.resolved_renewal_date} 续费，已逾期 ${Math.abs(dl)} 天。` });
        } else if (dl === 0) {
          alerts.push({ dedup_key: `renew:${s.id}:${s.resolved_renewal_date}:d0`, title: `今日到期续费 · ${s.name}`, body: `${s.name} 将于今日 (${s.resolved_renewal_date}) 到期续费。` });
        } else if (dl <= maxD) {
          alerts.push({ dedup_key: `renew:${s.id}:${s.resolved_renewal_date}:d${dl}`, title: `续费提醒 (${dl} 天后) · ${s.name}`, body: `${s.name} 下次续费日 ${s.resolved_renewal_date}（还有 ${dl} 天）。` });
        }
      }
      if (s.status_code === 'error' || s.status_code === 'expired' || s.status_code === 'offline') {
        alerts.push({ dedup_key: `outage:${s.id}:${s.status_code}`, title: `服务异常 · ${s.name}`, body: `${s.status_zh}${s.status_detail ? ` (${s.status_detail})` : ''}` });
      }
    }
    for (const p of preViews) {
      if (!p.suppress_lowbal_alert && (p.warn_level === 'critical' || p.warn_level === 'warn')) {
        alerts.push({ dedup_key: `lowbal:${p.id}:${p.warn_level}`, title: `${p.warn_level === 'critical' ? '余额告急' : '余额偏低'} · ${p.name}`, body: `当前余额 ${fUsdOrDash(p.balance_usd)}，${p.warn_text}。` });
      }
    }

    return {
      schema_version: 1,
      generated_at_bj: prev.generated_at_bj || bjDateTimeLabel(new Date(nowMs).toISOString()),
      updated_at_utc: cfg?.updated_at_utc || new Date(nowMs).toISOString(),
      hero: {
        pending_reimbursement_usd: pendingUsd,
        record_count: activeRecs.length,
        last_reset_bj: lastResetBj,
        since_label: lastResetBj ? `自 ${lastResetBj} 重置起` : '从 开始记录 起',
      },
      kpis: {
        monthly_subscription_usd: Number(monthlyTotal.toFixed(2)),
        priced_subscriptions: pricedCnt,
        fixed_subscriptions: fixedCnt,
        total_subscriptions: subViews.length,
        prepaid_24h_spend_usd: Number(spend24hTotal.toFixed(2)),
        prepaid_account_count: preViews.length,
        nearest_renewal: nearestRenewal,
        low_balance_count: lowBalCnt,
        unhealthy_count: unhealthyCnt,
      },
      prepaid_accounts: preViews,
      subscriptions: subViews,
      reimbursement_records: activeRecs.slice(0, 50),
      reset_history: (Array.isArray(reimb.reset_history) ? reimb.reset_history : []).slice(0, 10),
      active_alerts: alerts,
      raw_config: cfg,
    };
  }

  function setMsg(text, err) {
    _lastMsg = { text: String(text || ''), err: Boolean(err) };
  }

  async function postLocalAction(payload, opts) {
    const hdrs = { 'Content-Type': 'application/json' };
    const proof = opts?.getLockProof ? await opts.getLockProof() : '';
    if (proof) hdrs['X-Cockpit-Lock-Proof'] = proof;
    const r = await fetch('./v1/ops_cost', {
      method: 'POST',
      headers: hdrs,
      credentials: 'same-origin',
      body: JSON.stringify(payload),
      signal: opts?.lkSig ? opts.lkSig() : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.status !== 'ok') {
      throw new Error(j.error || j.message || `HTTP ${r.status}`);
    }
    return j.ops_cost_health;
  }

  async function _ghFetchRemoteCfg(repo, hdr, sig) {
    const url = `https://api.github.com/repos/${repo}/contents/${OPS_GH_PATH}`;
    const rCur = await fetch(url, { headers: hdr, cache: 'no-store', signal: sig });
    if (rCur.status === 404) return { sha: '', remoteCfg: null, url };
    if (!rCur.ok) throw new Error(`读取私有库失败 (${rCur.status})`);
    const cur = await rCur.json();
    let remoteCfg = null;
    if (cur?.content) {
      try {
        remoteCfg = JSON.parse(b64ToUtf8(cur.content));
      } catch (_) {
        remoteCfg = null;
      }
    }
    return { sha: cur?.sha || '', remoteCfg, url };
  }

  async function pushGithubOpsConfig(localNextCfg, opts) {
    const pat = opts?.getPat ? String(opts.getPat() || '').trim() : '';
    const repo = opts?.ghRepo ? String(opts.ghRepo() || '').trim() : '';
    if (!pat || !repo) throw new Error('远程修改请先在「实盘操作仓」填入私有仓库 PAT 密钥');
    const sig = opts?.lkSig ? opts.lkSig() : undefined;
    const hdr = {
      Authorization: `Bearer ${pat}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const rMeta = await fetch(`https://api.github.com/repos/${repo}`, { headers: hdr, cache: 'no-store', signal: sig });
    if (!rMeta.ok) throw new Error(`仓库鉴权失败 (${rMeta.status})`);
    const meta = await rMeta.json();
    if (meta?.private !== true) throw new Error('安全拦截：拒绝写入非私有仓库');

    for (let attempt = 0; attempt < 2; attempt++) {
      const { sha, remoteCfg, url } = await _ghFetchRemoteCfg(repo, hdr, sig);
      const finalCfg = remoteCfg ? mergeOpsCostStates(localNextCfg, remoteCfg) : localNextCfg;
      const body = {
        message: 'chore(ops): update ops_cost_config.json',
        content: utf8ToB64(JSON.stringify(finalCfg, null, 2)),
      };
      if (sha) body.sha = sha;
      const rPut = await fetch(url, {
        method: 'PUT',
        headers: { ...hdr, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: sig,
      });
      if (rPut.status === 409 && attempt === 0) continue;
      if (!rPut.ok) throw new Error(`同步私有库失败 (${rPut.status})`);
      return finalCfg;
    }
    throw new Error('同步私有库冲突，请重试');
  }

  async function syncRemote(curSummary, opts) {
    if (_syncing || _busy || _editing || opts?.isLoc) return null;
    const pat = opts?.getPat ? String(opts.getPat() || '').trim() : '';
    const repo = opts?.ghRepo ? String(opts.ghRepo() || '').trim() : '';
    if (!pat || !repo || repo.startsWith('example-org/')) return null;
    _syncing = true;
    try {
      const sig = opts?.lkSig ? opts.lkSig() : undefined;
      const hdr = {
        Authorization: `Bearer ${pat}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      };
      const rMeta = await fetch(`https://api.github.com/repos/${repo}`, { headers: hdr, cache: 'no-store', signal: sig });
      if (!rMeta.ok) return null;
      const meta = await rMeta.json();
      if (meta?.private !== true) return null;
      const { remoteCfg } = await _ghFetchRemoteCfg(repo, hdr, sig);
      if (sig?.aborted || !remoteCfg || typeof remoteCfg !== 'object') return null;
      const localCfg = curSummary?.raw_config || { prepaid_accounts: [], subscriptions: [], reimbursement: { records: [], reset_history: [] } };
      const merged = mergeOpsCostStates(localCfg, remoteCfg);
      if (JSON.stringify(merged) === JSON.stringify(localCfg)) return null;
      const nextSummary = recomputeOpsSummary(merged, curSummary);
      _lastData = nextSummary;
      return nextSummary;
    } catch (_) {
      return null;
    } finally {
      _syncing = false;
    }
  }

  function applyLocalFallbackMutation(curSummary, payload) {
    const baseCfg = curSummary?.raw_config || { prepaid_accounts: [], subscriptions: [], reimbursement: { records: [], reset_history: [] } };
    const cfg = JSON.parse(JSON.stringify(baseCfg));
    cfg.prepaid_accounts = Array.isArray(cfg.prepaid_accounts) ? cfg.prepaid_accounts : [];
    cfg.subscriptions = Array.isArray(cfg.subscriptions) ? cfg.subscriptions : [];
    cfg.reimbursement = cfg.reimbursement && typeof cfg.reimbursement === 'object'
      ? cfg.reimbursement
      : { started_at_utc: '', last_reset_at_utc: '', records: [], reset_history: [] };
    cfg.reimbursement.records = Array.isArray(cfg.reimbursement.records) ? cfg.reimbursement.records : [];
    cfg.reimbursement.reset_history = Array.isArray(cfg.reimbursement.reset_history) ? cfg.reimbursement.reset_history : [];

    const nowIso = new Date().toISOString();
    const act = payload.action;
    if (act === 'upsert_subscription') {
      const raw = payload.item || {};
      const sid = String(raw.id || '').trim() || genId('sub');
      const existing = cfg.subscriptions.find(s => s.id === sid) || {};
      const item = _pickPersistedSub({ ...existing, ...raw, deleted: false }, sid, nowIso);
      const idx = cfg.subscriptions.findIndex(s => s.id === sid);
      if (idx >= 0) cfg.subscriptions[idx] = item; else cfg.subscriptions.push(item);
    } else if (act === 'delete_subscription') {
      const s = cfg.subscriptions.find(x => x.id === payload.id);
      if (s) { s.deleted = true; s.updated_at_utc = nowIso; }
    } else if (act === 'record_topup') {
      const amt = _clampMoney(payload.amount_usd) ?? 0;
      const svcId = String(payload.service_id || '').trim();
      let svcName = String(payload.service_name || '').trim();
      for (const p of cfg.prepaid_accounts) {
        if (svcId && p.id === svcId) {
          if (!svcName) svcName = p.name;
          if (p.manual_balance_usd != null) {
            p.manual_balance_usd = Number((Number(p.manual_balance_usd) + amt).toFixed(4));
            p.updated_at_utc = nowIso;
          }
          break;
        }
      }
      const rawDate = String(payload.date_str || '').trim();
      const dateStr = DATE_RE.test(rawDate) ? rawDate : bjDateIso();
      if (!cfg.reimbursement.started_at_utc) cfg.reimbursement.started_at_utc = nowIso;
      cfg.reimbursement.records.unshift({
        id: genId('exp'),
        service_id: svcId,
        service_name: svcName || svcId || '充值',
        category: payload.category || 'topup',
        amount_usd: amt,
        date_str: dateStr,
        note: String(payload.note || ''),
        created_at_utc: nowIso,
        updated_at_utc: nowIso,
        deleted: false,
      });
      cfg.reimbursement.records = cfg.reimbursement.records.slice(0, MAX_REIMBURSEMENT_RECORDS);
    } else if (act === 'delete_reimbursement') {
      const r = cfg.reimbursement.records.find(x => x.id === payload.id);
      if (r) { r.deleted = true; r.updated_at_utc = nowIso; }
    } else if (act === 'reset_reimbursement') {
      const actRecs = cfg.reimbursement.records.filter(r => !r.deleted);
      const tot = actRecs.reduce((a, b) => a + Number(b.amount_usd || 0), 0);
      cfg.reimbursement.reset_history.unshift({
        reset_at_utc: nowIso,
        total_usd: Number(tot.toFixed(2)),
        record_count: actRecs.length,
        settled_record_ids: actRecs.map(r => String(r.id || '')).filter(Boolean).sort(),
        note: String(payload.note || '已报销重置'),
      });
      cfg.reimbursement.reset_history = cfg.reimbursement.reset_history.slice(0, MAX_RESET_HISTORY);
      cfg.reimbursement.last_reset_at_utc = nowIso;
      cfg.reimbursement.records = [];
    }
    cfg.updated_at_utc = nowIso;
    return cfg;
  }

  async function runAction(payload, successMsg) {
    if (_busy || !_lastOpts) return;
    _busy = true;
    setMsg('保存中…', false);
    redraw();
    try {
      let nextSummary = null;
      if (_lastOpts.isLoc) {
        nextSummary = await postLocalAction(payload, _lastOpts);
      } else {
        const localNextCfg = applyLocalFallbackMutation(_lastData, payload);
        const finalCfg = await pushGithubOpsConfig(localNextCfg, _lastOpts);
        nextSummary = recomputeOpsSummary(finalCfg, _lastData);
      }
      _openForm = null;
      _editing = false;
      setMsg(successMsg || '已保存并同步', false);
      if (nextSummary) {
        _lastData = nextSummary;
        _lastOpts.onOpsUpdated?.(nextSummary);
      }
    } catch (e) {
      setMsg(`保存失败：${e?.message || e}`, true);
    } finally {
      _busy = false;
      redraw();
    }
  }

  function renderFormHtml(data) {
    if (!_openForm) return '';
    if (_openForm.mode === 'topup') {
      const acc = (data.prepaid_accounts || []).find(x => x.id === _openForm.id) || {};
      return `<form class="ops-form" id="ops-inline-form">
        <div style="font-weight:700;font-size:13px">记一笔充值 / 支出 · ${esc(acc.name || _openForm.id || '账户')}</div>
        <div class="ops-fgrid">
          <label class="ops-fld">金额 (USD)<input class="ops-in" name="amount_usd" type="number" step="0.01" min="0.01" required placeholder="例如 20.00"></label>
          <label class="ops-fld">日期<input class="ops-in" name="date_str" type="date" value="${esc(bjDateIso())}"></label>
          <label class="ops-fld">备注<input class="ops-in" name="note" maxlength="120" placeholder="例如 DeepSeek API 充值"></label>
        </div>
        <div class="ops-acts">
          <button class="ops-btn ops-btn-pri" type="submit" ${_busy ? 'disabled' : ''}>确认记账</button>
          <button class="ops-btn" type="button" data-ops-act="cancel-form">取消</button>
        </div>
      </form>`;
    }
    const isAdd = _openForm.mode === 'sub_add';
    const cur = isAdd
      ? { id: '', name: '', plan_tag: '', monthly_price_usd: '', next_renewal_date: '', billing_day: '', note: '', sync_mode: 'manual', accent: '#f59e0b' }
      : ((data.subscriptions || []).find(x => x.id === _openForm.id) || {});
    return `<form class="ops-form" id="ops-inline-form">
      <div style="font-weight:700;font-size:13px">${isAdd ? '新增按月订阅服务' : `编辑订阅 · ${esc(cur.name || '')}`}</div>
      <div class="ops-fgrid">
        <label class="ops-fld">服务名称<input class="ops-in" name="name" required maxlength="60" value="${esc(cur.name || '')}" placeholder="例如 NewsWare / VPS"></label>
        <label class="ops-fld">每月费用 (USD，留空为未填)<input class="ops-in" name="monthly_price_usd" type="number" step="0.01" min="0" value="${cur.monthly_price_usd != null ? esc(cur.monthly_price_usd) : ''}" placeholder="例如 99.00"></label>
        <label class="ops-fld">下次续费日期<input class="ops-in" name="next_renewal_date" type="date" value="${esc(cur.next_renewal_date || '')}"></label>
        <label class="ops-fld">每月扣费日 (1–31，可选)<input class="ops-in" name="billing_day" type="number" min="1" max="31" value="${cur.billing_day != null ? esc(cur.billing_day) : ''}" placeholder="例如 15"></label>
        <label class="ops-fld">套餐标签<input class="ops-in" name="plan_tag" maxlength="36" value="${esc(cur.plan_tag || '')}" placeholder="例如 PRO / BASIC"></label>
        <label class="ops-fld">备注<input class="ops-in" name="note" maxlength="160" value="${esc(cur.note || '')}" placeholder="用途与注意事项"></label>
      </div>
      <div class="ops-acts">
        <button class="ops-btn ops-btn-pri" type="submit" ${_busy ? 'disabled' : ''}>保存订阅</button>
        <button class="ops-btn" type="button" data-ops-act="cancel-form">取消</button>
        ${!isAdd ? `<button class="ops-btn ops-btn-danger" type="button" data-ops-act="del-sub" data-id="${esc(cur.id)}">删除该订阅</button>` : ''}
      </div>
    </form>`;
  }

  function render(host, data, opts) {
    ensureCss();
    _lastHost = host;
    _lastData = data || {};
    _lastOpts = opts || {};
    if (!host) return;

    const hero = _lastData.hero || {};
    const kpis = _lastData.kpis || {};
    const pre = Array.isArray(_lastData.prepaid_accounts) ? _lastData.prepaid_accounts : [];
    const subs = Array.isArray(_lastData.subscriptions) ? _lastData.subscriptions : [];
    const recs = Array.isArray(_lastData.reimbursement_records) ? _lastData.reimbursement_records : [];
    const alerts = Array.isArray(_lastData.active_alerts) ? _lastData.active_alerts : [];
    const nr = kpis.nearest_renewal || null;

    const nrHtml = nr
      ? `<div class="ops-kpi-val" style="font-size:17px;display:flex;align-items:center;gap:8px"><span class="ops-ico" style="width:24px;height:24px;font-size:10px;background:${safeAccent(nr.accent, '#f59e0b')}">${esc(nr.icon || 'SV')}</span>${esc(nr.name)}</div><div class="ops-kpi-sub ops-mono">${esc(nr.date)} · ${nr.days_left < 0 ? `已逾期 ${Math.abs(nr.days_left)} 天` : (nr.days_left === 0 ? '今日到期' : `还有 ${nr.days_left} 天`)}</div>`
      : '<div class="ops-kpi-val" style="font-size:17px;color:var(--t3,var(--text-3,#64748b))">暂未设置</div><div class="ops-kpi-sub">在下方订阅点击「编辑」填续费日即可自动倒计时</div>';

    const alertsHtml = alerts.length
      ? `<div class="ops-alert-bar">${alerts.map(a => `<div><b>${esc(a.title)}</b> — ${esc(a.body)}</div>`).join('')}</div>`
      : '';

    const reimbLogHtml = _showReimbLog
      ? `<div class="ops-card" style="padding:10px 14px">${recs.length ? `<table class="ops-reimb-tbl"><thead><tr><th>日期</th><th>服务</th><th>类别</th><th>金额</th><th>备注</th><th></th></tr></thead><tbody>${recs.map(r => `<tr><td class="ops-mono">${esc(r.date_str || '--')}</td><td>${esc(r.service_name)}</td><td>${esc(r.category)}</td><td class="ops-mono">${fUsd(r.amount_usd)}</td><td>${esc(r.note || '')}</td><td><button class="ops-link-btn" type="button" data-ops-act="del-reimb" data-id="${esc(r.id)}">删</button></td></tr>`).join('')}</tbody></table>` : '<div class="ops-sub">暂无待报销消费记录</div>'}</div>`
      : '';

    const preHtml = pre.map(a => {
      const isEst = Boolean(a.is_usage_estimate);
      const balCls = a.warn_level === 'critical' ? 'crit' : (a.warn_level === 'warn' ? 'warn' : 'ok');
      const trendOpen = _openTrends.has(a.id);
      const detLines = Array.isArray(a.detail_lines) && a.detail_lines.length
        ? `<div style="font-size:11.5px;color:var(--t2,var(--text-2,#94a3b8));display:flex;flex-direction:column;gap:2px">${a.detail_lines.map(l => `<div>${esc(l)}</div>`).join('')}</div>`
        : '';
      const errBadge = (!a.probe_ok && a.probe_error)
        ? `<span class="ops-pill warn" title="${esc(a.probe_error)}">${esc(a.probe_error)}</span>` : '';
      return `<div class="ops-card">
        <div class="ops-card-hd">
          <div class="ops-id-blk">
            <span class="ops-ico" style="background:${safeAccent(a.accent, '#6366f1')}">${esc(a.icon || 'AC')}</span>
            <div>
              <div class="ops-name">${esc(a.name)}</div>
              <div class="ops-badges"><span class="ops-pill">${esc(a.badge || '充值')}</span>${errBadge}</div>
            </div>
          </div>
          <button class="ops-link-btn" type="button" data-ops-act="open-topup" data-id="${esc(a.id)}">记一笔充值</button>
        </div>
        <div class="ops-pre-metrics">
          <div>
            <div class="ops-col-k">${esc(a.balance_label || (isEst ? '本月估算花费' : '余额'))}</div>
            <div class="ops-bal ${balCls}">${fUsdOrDash(a.balance_usd)}</div>
            ${a.warn_text ? `<div class="ops-warn-line ${balCls}">${esc(a.warn_text)}</div>` : ''}
          </div>
          <div>
            <div class="ops-col-k">近 24 小时花费</div>
            <div class="ops-col-v">${fUsdOrDash(a.spend_24h_usd)}</div>
          </div>
        </div>
        ${detLines}
        ${trendOpen ? renderSparkline(a.history) : ''}
        <div class="ops-card-ft">
          <button class="ops-btn ops-btn-sm" type="button" data-ops-act="toggle-trend" data-id="${esc(a.id)}">${trendOpen ? '收起走势 ▴' : '看走势 ▾'}</button>
          <span class="ops-mono">${esc(a.updated_bj || '--')}</span>
        </div>
      </div>`;
    }).join('');

    const subsHtml = subs.map(s => {
      const stCls = s.status_code === 'ok' || s.status_code === 'standby' ? 'ok' : (s.status_code === 'expired' || s.status_code === 'offline' || s.status_code === 'error' ? 'err' : '');
      const dl = s.days_until_renewal;
      const dlCls = dl == null ? '' : (dl < 0 ? 'over' : (dl <= 7 ? 'soon' : ''));
      const dlTxt = dl == null ? '' : (dl < 0 ? `已逾期 ${Math.abs(dl)} 天` : (dl === 0 ? '今日到期' : `还有 ${dl} 天`));
      const priceNote = s.price_sub_label || (s.price_provenance === 'estimated' ? ' (按需估算)' : '');
      const priceDisplay = s.price_label ? esc(s.price_label) : fUsd(s.display_monthly_price_usd);
      const renTitle = s.renewal_label ? '出账周期' : `下次续费${s.renewal_source ? ` (${esc(s.renewal_source)})` : ''}`;
      const renMain = s.renewal_label ? esc(s.renewal_label) : esc(s.resolved_renewal_date || '未填');
      const renSub = s.renewal_sub_label ? `<div class="ops-col-s">${esc(s.renewal_sub_label)}</div>` : (dlTxt ? `<div class="ops-col-s ${dlCls}">${esc(dlTxt)}</div>` : '');
      return `<div class="ops-card">
        <div class="ops-card-hd">
          <div class="ops-id-blk">
            <span class="ops-ico" style="background:${safeAccent(s.accent, '#f59e0b')}">${esc(s.icon || 'SV')}</span>
            <div>
              <div class="ops-name">${esc(s.name)}</div>
              <div class="ops-badges">
                ${s.plan_tag ? `<span class="ops-pill">${esc(s.plan_tag)}</span>` : ''}
                <span class="ops-pill">${s.sync_mode === 'auto' ? '自动同步' : '手动维护'}</span>
              </div>
            </div>
          </div>
          <button class="ops-link-btn" type="button" data-ops-act="open-sub-edit" data-id="${esc(s.id)}">编辑</button>
        </div>
        <div class="ops-sub-cols">
          <div>
            <div class="ops-col-k">${s.price_label ? '计费方式' : '每月'}</div>
            <div class="ops-col-v">${priceDisplay}</div>
            ${priceNote ? `<div class="ops-col-s">${esc(priceNote)}</div>` : ''}
          </div>
          <div>
            <div class="ops-col-k">${renTitle}</div>
            <div class="ops-col-v">${renMain}</div>
            ${renSub}
          </div>
          <div>
            <div class="ops-col-k">状态</div>
            <div class="ops-col-v"><span class="ops-pill ${stCls}" style="font-size:12px;padding:2px 9px">${esc(s.status_zh || '—')}</span></div>
            ${s.status_detail ? `<div class="ops-col-s">${esc(s.status_detail)}</div>` : ''}
          </div>
        </div>
        ${s.note ? `<div class="ops-card-ft"><span>${esc(s.note)}</span><span class="ops-mono">${esc(s.updated_bj || '')}</span></div>` : ''}
      </div>`;
    }).join('');

    host.innerHTML = `<div class="ops-wrap">
      <div class="ops-top">
        <div>
          <h2 class="ops-h1">成本管理</h2>
          <div class="ops-sub">各项服务的余额、订阅、运行健康与待报销花费，一页看清（7 / 3 / 1 天自动 Bark 续费提醒）。</div>
        </div>
        <div class="ops-acts">
          <button class="ops-btn ops-btn-pri" type="button" data-ops-act="open-sub-add">+ 新增订阅</button>
          <button class="ops-btn" type="button" data-ops-act="open-topup" data-id="">+ 记一笔花费</button>
          ${_lastOpts.isLoc ? '<button class="ops-btn" type="button" data-ops-act="refresh-probes">↻ 实时探活</button>' : ''}
        </div>
      </div>
      ${_lastMsg.text ? `<div class="ops-msg ${_lastMsg.err ? 'err' : 'ok'}">${esc(_lastMsg.text)}</div>` : ''}
      ${alertsHtml}
      ${renderFormHtml(_lastData)}
      <div class="ops-hero">
        <div>
          <div class="ops-hero-lbl">待报销总花费</div>
          <div class="ops-hero-val">${fUsd(hero.pending_reimbursement_usd ?? 0)}</div>
          <div class="ops-hero-meta">
            <span>${esc(hero.since_label || '从 开始记录 起')}，共 ${Number(hero.record_count || 0)} 笔</span>
            <button class="ops-btn ops-btn-sm" type="button" data-ops-act="toggle-reimb">${_showReimbLog ? '收起明细' : '查看明细'}</button>
          </div>
        </div>
        <button class="ops-btn" type="button" data-ops-act="reset-reimb" ${(_busy || Number(hero.record_count || 0) === 0) ? 'disabled' : ''}>已报销，重置</button>
      </div>
      ${reimbLogHtml}
      <div class="ops-kpis">
        <div class="ops-kpi">
          <div class="ops-kpi-lbl">每月订阅合计</div>
          <div class="ops-kpi-val">${fUsd(kpis.monthly_subscription_usd ?? 0)}</div>
          <div class="ops-kpi-sub">${Number(kpis.priced_subscriptions || 0)} / ${Number(kpis.fixed_subscriptions ?? kpis.total_subscriptions ?? 0)} 项固定订阅</div>
        </div>
        <div class="ops-kpi">
          <div class="ops-kpi-lbl">充值类近 24 小时花费</div>
          <div class="ops-kpi-val">${fUsd(kpis.prepaid_24h_spend_usd ?? 0)}</div>
          <div class="ops-kpi-sub">${Number(kpis.prepaid_account_count || 0)} 个充值/按量账户</div>
        </div>
        <div class="ops-kpi">
          <div class="ops-kpi-lbl">最近要续费</div>
          ${nrHtml}
        </div>
      </div>
      <div class="ops-sec-hd"><div><span class="ops-sec-t">充值类</span><span class="ops-sec-s">按用量扣余额 / 按需云资源</span></div></div>
      <div class="ops-pre-grid">${preHtml}</div>
      <div class="ops-sec-hd"><div><span class="ops-sec-t">订阅类</span><span class="ops-sec-s">按月付费 · 实时运行状态监控</span></div></div>
      <div class="ops-sub-list">${subsHtml}</div>
    </div>`;

    bindEvents(host);
  }

  function redraw() {
    if (_lastHost && _lastData) render(_lastHost, _lastData, _lastOpts);
  }

  function bindEvents(host) {
    host.querySelectorAll('[data-ops-act]').forEach(btn => {
      btn.addEventListener('click', () => {
        const act = btn.getAttribute('data-ops-act');
        const id = btn.getAttribute('data-id') || '';
        if (act === 'open-topup') { _openForm = { mode: 'topup', id }; _editing = true; setMsg('', false); redraw(); }
        else if (act === 'open-sub-add') { _openForm = { mode: 'sub_add' }; _editing = true; setMsg('', false); redraw(); }
        else if (act === 'open-sub-edit') { _openForm = { mode: 'sub_edit', id }; _editing = true; setMsg('', false); redraw(); }
        else if (act === 'cancel-form') { _openForm = null; _editing = false; redraw(); }
        else if (act === 'toggle-trend') { _openTrends.has(id) ? _openTrends.delete(id) : _openTrends.add(id); redraw(); }
        else if (act === 'toggle-reimb') { _showReimbLog = !_showReimbLog; redraw(); }
        else if (act === 'reset-reimb') {
          if (typeof confirm !== 'function' || confirm('确认已报销并清零当前待报销花费？（历史记录会自动归档）')) {
            runAction({ action: 'reset_reimbursement' }, '已归档并重置待报销总花费');
          }
        } else if (act === 'del-sub') {
          if (typeof confirm !== 'function' || confirm('确认删除该订阅项？')) {
            runAction({ action: 'delete_subscription', id }, '已删除订阅项');
          }
        } else if (act === 'del-reimb') {
          runAction({ action: 'delete_reimbursement', id }, '已删除该笔记录');
        } else if (act === 'refresh-probes') {
          runAction({ action: 'refresh_probes' }, '已完成实时探活与余额刷新');
        }
      });
    });

    const form = host.querySelector('#ops-inline-form');
    if (form) {
      form.addEventListener('submit', ev => {
        ev.preventDefault();
        const fd = new FormData(form);
        if (_openForm?.mode === 'topup') {
          const amt = Number(fd.get('amount_usd'));
          if (!Number.isFinite(amt) || amt <= 0) { setMsg('请输入大于 0 的金额', true); redraw(); return; }
          const acc = (_lastData?.prepaid_accounts || []).find(x => x.id === _openForm.id);
          runAction({
            action: 'record_topup',
            service_id: _openForm.id || '',
            service_name: acc?.name || String(fd.get('note') || '充值支出').slice(0, 40),
            amount_usd: amt,
            date_str: String(fd.get('date_str') || ''),
            note: String(fd.get('note') || ''),
          }, `已记录 $${amt.toFixed(2)} 至待报销账本`);
        } else {
          const isAdd = _openForm?.mode === 'sub_add';
          const prevRaw = isAdd ? {} : ((_lastData?.raw_config?.subscriptions || _lastData?.subscriptions || []).find(x => x.id === _openForm?.id) || {});
          const rawPrice = String(fd.get('monthly_price_usd') || '').trim();
          const rawDay = String(fd.get('billing_day') || '').trim();
          const persistedItem = _pickPersistedSub({
            ...prevRaw,
            id: isAdd ? '' : prevRaw.id,
            name: String(fd.get('name') || '').trim(),
            plan_tag: String(fd.get('plan_tag') || '').trim(),
            monthly_price_usd: rawPrice === '' ? null : _clampMoney(rawPrice),
            next_renewal_date: String(fd.get('next_renewal_date') || '').trim(),
            billing_day: rawDay === '' ? null : _clampBillingDay(rawDay),
            note: String(fd.get('note') || '').trim(),
            deleted: false,
          }, isAdd ? '' : prevRaw.id, new Date().toISOString());
          runAction({
            action: 'upsert_subscription',
            item: persistedItem,
          }, isAdd ? '已新增订阅服务' : '已更新订阅服务');
        }
      });
    }
  }

  function ensureDom(swTabFn) {
    if (typeof document === 'undefined') return null;
    const tl = document.querySelector('[role="tablist"]');
    if (tl && !tl.querySelector('[data-tab="ops"]')) {
      const sibBtn = tl.querySelector('[data-tab][aria-selected="false"]') || tl.querySelector('[data-tab]');
      const sibCnt = tl.querySelector('span[id^="tab-cnt-"]');
      const btn = document.createElement('button');
      const btnCls = sibBtn
        ? [...sibBtn.classList].filter(c => c !== 'active').join(' ')
        : 'tab-btn';
      btn.className = btnCls;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', 'false');
      btn.setAttribute('data-tab', 'ops');
      btn.type = 'button';
      const cnt = document.createElement('span');
      cnt.id = 'tab-cnt-ops';
      if (sibCnt && sibCnt.className) cnt.className = sibCnt.className;
      btn.appendChild(document.createTextNode('成本管理 '));
      btn.appendChild(cnt);
      btn.addEventListener('click', () => { if (typeof swTabFn === 'function') swTabFn('ops'); });
      tl.appendChild(btn);
    }
    let body = document.getElementById('ops-body');
    if (!body) {
      const panels = [...document.querySelectorAll('[data-panel]')];
      const main = (panels[0] && panels[0].parentElement) || document.querySelector('main');
      if (main) {
        const sec = document.createElement('section');
        let secCls = 'section-card';
        if (panels.length >= 2) {
          const c1 = new Set(panels[1].classList);
          const common = [...panels[0].classList].filter(c => c1.has(c));
          if (common.length) secCls = common.join(' ');
        } else if (panels.length === 1) {
          secCls = panels[0].classList[0] || 'section-card';
        }
        sec.className = secCls;
        sec.id = 'sec-ops';
        sec.setAttribute('data-panel', 'ops');
        body = document.createElement('div');
        body.id = 'ops-body';
        const sibBody = document.getElementById('todos-body') || document.getElementById('preset-body');
        body.className = (sibBody && sibBody.className) ? sibBody.className : '';
        sec.appendChild(body);
        main.appendChild(sec);
      }
    }
    return body;
  }

  function mount(data, opts, swTabFn, onUpdated, wantActive) {
    if (_activating) return;
    const created = typeof document !== 'undefined' && !document.getElementById('sec-ops');
    const body = ensureDom(swTabFn);
    if (!body) return;
    const mergedOpts = { ...(opts || {}), onOpsUpdated: onUpdated };
    render(body, data, mergedOpts);
    if (wantActive && typeof swTabFn === 'function' && typeof document !== 'undefined') {
      const btn = document.querySelector('[role="tablist"] [data-tab="ops"]');
      if (created || (btn && btn.getAttribute('aria-selected') !== 'true')) {
        _activating = true;
        try {
          swTabFn('ops', { persist: false });
        } finally {
          _activating = false;
        }
      }
    }
  }

  function reset() {
    _editing = false;
    _busy = false;
    _activating = false;
    _syncing = false;
    _openForm = null;
    _openTrends.clear();
    _showReimbLog = false;
    _lastMsg = { text: '', err: false };
    _lastData = null;
    _lastOpts = null;
    _lastHost = null;
  }

  function ensureRulesCss() {
    if (typeof document === 'undefined' || document.getElementById('ew-rules-css')) return;
    const st = document.createElement('style');
    st.id = 'ew-rules-css';
    st.textContent = `
.sp-sec,.sp-card,.sp-lock,.r-wb{display:flex;flex-direction:column}
.sp-sec,.sp-card,.sp-lock,.r-why{border:1px solid var(--b,var(--border,#233046))}
.sp-card,.sp-lock{background:var(--s,var(--surface,#111827));border-radius:8px}
.sp-sec,.r-why{background:var(--s2,var(--surface-2,#161f31))}
.sp-toc,.sp-nav{display:flex;align-items:center;flex-wrap:wrap}
.sp-toc{position:sticky;top:-14px;z-index:8;margin:-14px -16px 2px;padding:9px 16px;background:var(--s,var(--surface,#111827));border-bottom:1px solid var(--b,var(--border,#233046));justify-content:space-between;gap:10px}
.sp-nav{gap:4px}
.sp-link{display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:6px;border:1px solid transparent;background:0 0;color:var(--t2,var(--text-2,#94a3b8));font-size:12.5px;font-weight:600;cursor:pointer}
.sp-link:hover{color:var(--t,var(--text,#f1f5f9));background:var(--sh,var(--surface-hover,#1b263b));border-color:var(--b,var(--border,#233046))}
.sp-link.on{color:var(--t,var(--text,#f1f5f9));background:var(--s2,var(--surface-2,#161f31));border-color:var(--bs,var(--border-strong,#32435f))}
.sp-link b,.sp-idx,.sp-n{font-family:var(--fm,var(--font-mono,monospace))}
.sp-link b{font-size:11px;color:var(--a,var(--accent,#38bdf8));font-weight:700}
.sp-stat{font-size:12px;color:var(--t2,var(--text-2,#94a3b8))}
.sp-sec{border-radius:9px;padding:14px 16px;gap:12px;scroll-margin-top:58px}
.sp-head{display:flex;align-items:baseline;flex-wrap:wrap;gap:10px;padding-bottom:9px;border-bottom:1px solid var(--b,var(--border,#233046))}
.sp-idx{font-size:11.5px;font-weight:700;padding:2px 7px;border-radius:4px;background:var(--s,var(--surface,#111827));border:1px solid var(--bs,var(--border-strong,#32435f));color:var(--a,var(--accent,#38bdf8))}
.sp-title{margin:0;font-size:15px;font-weight:700;color:var(--t,var(--text,#f1f5f9))}
.sp-sub{font-size:12.5px;color:var(--t2,var(--text-2,#94a3b8))}
.sp-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.sp-card{overflow:hidden}
.sp-ctitle{padding:8px 12px;font-size:12.5px;font-weight:700;color:var(--t,var(--text,#f1f5f9));border-bottom:1px solid var(--b,var(--border,#233046));background:var(--s2,var(--surface-2,#161f31))}
.sp-tbl{width:100%;border-collapse:collapse;font-size:12.5px;line-height:1.55;color:var(--t,var(--text,#f1f5f9))}
.sp-tbl th{text-align:left;padding:7px 11px;font-size:11.5px;font-weight:600;color:var(--t2,var(--text-2,#94a3b8));background:var(--s2,var(--surface-2,#161f31));border-bottom:1px solid var(--bs,var(--border-strong,#32435f));white-space:nowrap}
.sp-tbl td{padding:8px 11px;border-bottom:1px solid var(--cb,rgba(35,48,70,.65));vertical-align:top;white-space:normal}
.sp-tbl tbody tr:last-child td{border-bottom:0}
.sp-tbl tbody tr:nth-child(even){background:var(--s2,var(--surface-2,#161f31))}
.sp-tbl tbody tr.sp-cur{background:var(--as,var(--accent-soft,rgba(56,189,248,.14)))}
.sp-tbl tbody tr.sp-cap td{background:var(--rs,var(--red-soft,rgba(244,63,94,.15)));border-top:1px solid var(--r,var(--red,#f43f5e));font-weight:600}
.sp-k{font-weight:700;color:var(--t,var(--text,#f1f5f9));white-space:nowrap!important}
.sp-dim{width:136px;font-weight:700;color:var(--t,var(--text,#f1f5f9));white-space:nowrap!important}
.sp-n{font-variant-numeric:tabular-nums;text-align:right!important;white-space:nowrap!important}
.sp-note{flex:1;padding:9px 12px;font-size:12px;line-height:1.58;color:var(--t2,var(--text-2,#94a3b8));border-top:1px solid var(--b,var(--border,#233046));background:var(--s2,var(--surface-2,#161f31))}
.sp-note b,.sp-faq-q{color:var(--t,var(--text,#f1f5f9))}
.sp-red{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border-top:0}
.sp-ri{display:grid;grid-template-columns:92px minmax(0,1fr);gap:10px;padding:8px 12px;font-size:12.5px;line-height:1.5;border-bottom:1px solid var(--cb,rgba(35,48,70,.65))}
.sp-ri:nth-child(odd){border-right:1px solid var(--cb,rgba(35,48,70,.65))}
.sp-ri:nth-last-child(-n+2){border-bottom:0}
.sp-ri b{color:var(--t,var(--text,#f1f5f9));font-weight:700}
.sp-ri span{color:var(--t2,var(--text-2,#94a3b8))}
.sp-lock{padding:11px 13px;gap:7px;border-left:2px solid var(--bs,var(--border-strong,#32435f))}
.sp-lock.r{border-left-color:var(--r,var(--red,#f43f5e))}.sp-lock.g{border-left-color:var(--g,var(--green,#10b981))}
.sp-lhead{font-size:12.5px;font-weight:700;color:var(--t,var(--text,#f1f5f9))}
.sp-lhead.r{color:var(--r,var(--red,#f43f5e))}.sp-lhead.g{color:var(--g,var(--green,#10b981))}
.sp-ul{margin:0;padding:0 0 0 16px;display:flex;flex-direction:column;gap:4px;font-size:12.5px;line-height:1.52;color:var(--t2,var(--text-2,#94a3b8))}
.r-why{overflow:hidden;border-radius:8px}
.r-why>summary{list-style:none;padding:9px 12px;font-size:12.5px;font-weight:600;color:var(--t,var(--text,#f1f5f9));user-select:none;cursor:pointer}
.r-why>summary::-webkit-details-marker{display:none}
.r-why>summary::before{content:'▸ ';margin-right:4px;color:var(--a,var(--accent,#38bdf8))}
.r-why[open]>summary::before{content:'▾ '}
.r-wb{padding:10px 13px 12px;border-top:1px solid var(--b,var(--border,#233046));gap:9px;background:var(--s,var(--surface,#111827))}
.sp-faq-q{font-size:12.5px;font-weight:700;margin-bottom:2px}
.sp-faq-a{font-size:12.5px;line-height:1.56;color:var(--t2,var(--text-2,#94a3b8))}
@media(max-width:1280px){.sp-g2{grid-template-columns:1fr}}
@media(max-width:1080px){.sp-red{grid-template-columns:1fr}.sp-ri:nth-child(odd){border-right:0}.sp-ri:nth-last-child(2){border-bottom:1px solid var(--cb,rgba(35,48,70,.65))}}
@media(max-width:860px){.sp-toc{position:static;margin:0;padding:8px 10px;border:1px solid var(--b,var(--border,#233046));border-radius:8px}}
`;
    document.head.appendChild(st);
  }

  function renderRules(h, data, st) {
    if (!h) return;
    ensureRulesCss();
    const tr = data && data.trading_rules;
    if (!tr || tr.schema_v !== 4 || !tr.s1) {
      h.innerHTML = '<div style="padding:26px 18px;text-align:center;color:var(--t2,var(--text-2,#94a3b8));font-size:13px">正在同步实盘规则…</div>';
      return;
    }
    const pN = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
    const cOcc = v => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(3, Math.round(n))) : 0; };
    const f1 = v => Number(v || 0).toFixed(1);
    const f2 = v => Number(v || 0).toFixed(2);
    const fUsd = v => { const n = Number(v || 0); return n >= 1000 ? `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : `$${f2(n)}`; };
    const fNum = v => { const n = Number(v || 0); return n >= 1000 ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : f2(n); };
    const cLev = v => { const n = Math.round(Number(v)); return (!Number.isFinite(n) || n < 1) ? 3 : Math.min(3, n); };
    const df = (st && st.default) || {}, vn = df.venues || {}, bn = vn.binance || {}, hl = vn.hyperliquid || {}, ts = df.tp_sl || {}, ac = (st && st.accounts) || {};
    const bnOn = bn.enabled !== false, hlOn = hl.enabled !== false;
    const ba = pN(ac.binance?.available_usd ?? 57.51), ha = pN(ac.hyperliquid?.available_usd ?? 52.68), ta = ba + ha;
    const hwmR = (st && st.hwm_slots && st.hwm_slots.venues) || {};
    const bhRaw = pN(hwmR.binance?.hwm_equity_usd), hhRaw = pN(hwmR.hyperliquid?.hwm_equity_usd);
    const bh = bhRaw > 0 ? bhRaw : ba, hh = hhRaw > 0 ? hhRaw : ha;
    const bnOcc = cOcc(hwmR.binance?.occupied_slots);
    const hlOcc = cOcc(hwmR.hyperliquid?.occupied_slots);
    const bEff = bnOn ? bh : 0, hEff = hlOn ? hh : 0;
    const bSlotM = bEff * 0.85 / 3, hSlotM = hEff * 0.85 / 3;
    const bSlotN = bEff * 0.85, hSlotN = hEff * 0.85, totSlotN = bSlotN + hSlotN, totSlotM = bSlotM + hSlotM;
    const bl = cLev(bn.leverage), hlv = cLev(hl.leverage), ml = st?.max_leverage || 3, bm = Number(bn.margin_usd ?? 51), hm = Number(hl.margin_usd ?? 50), bs = Number(bn.max_slippage_bps ?? 180), hs = Number(hl.max_slippage_bps ?? 180), hp = Number(hl.priority_fee_bps ?? 18);
    const sp = Math.abs(Number(ts.stop_loss_pct ?? 2)), tp = Number(ts.take_profit_pct ?? 0), bt = Number(ts.breakeven_trigger_pct ?? 0), bk = Number(ts.breakeven_lock_pct ?? 0), t1 = Number(ts.trailing_activate_pct ?? 0), t2o = Number(ts.trailing_offset_pct ?? 0), hm1 = Number(ts.max_hold_minutes ?? 60), hm2 = Number(ts.non_earnings_max_hold_minutes ?? 60), imp = Number(ts.adverse_impulse_guard_pct ?? 0.5);
    const cf = Math.abs(Math.min(-4.5, -5, Math.max(-sp * 2.5, -sp - 4.5))), nf = Math.min(20, Math.max(5, cf, sp + 2)), so = df.solo_full_position_enabled !== false;
    const bU = 85, hU = 85, fP2 = b => `${Number((Number(b) / 100).toFixed(2))}%`;
    const V = { bnL: bl, hlL: hlv, maxL: ml, bU, hU, bnM: bm, hlM: hm, bnSl: bs, hlSl: hs, bnSlP: fP2(bs), hlSlP: fP2(hs), hlPr: hp, hlPrP: fP2(hp), slP: sp, sl2x: f1(sp * 2), slBn: f1(sp * bl), slHl: f1(sp * hlv), catS: cf % 1 ? f1(cf) : cf, natS: nf % 1 ? f1(nf) : nf, tpS: tp > 0 ? `+${tp}%` : '关', beS: bt > 0 ? `+${bt}%→+${bk}%` : '关', trS: t1 > 0 ? `+${t1}%/-${t2o}%` : '关', hdS: hm1 > 0 ? `${hm1}m` : '不限时', neHdS: hm2 > 0 ? `${hm2}m` : '不限时', impP: imp, lockS: ts.single_shot_company_lock !== false ? '已开启' : '已关闭', allocS: so ? '统一 85% 3 槽' : `固定 $${bm}/$${hm}`, modeS: so ? '统一 85% 3 槽' : `固定 $${bm}/$${hm}`, bnAv: fNum(ba), hlAv: fNum(ha), totAv: fNum(ta), bnHwm: fNum(bh), hlHwm: fNum(hh), bnOcc, hlOcc, totSlotN: fNum(totSlotN) };
    const T = s => esc(String(s || '').replace(/\{(\w+)\}/g, (_, k) => V[k] ?? '')).replace(/\n/g, '<br>');
    const mp = (a, f) => (a || []).map(f).join('');
    const sec = (id, s, b) => `<section class="sp-sec" id="${id}"><div class="sp-head"><span class="sp-idx">${esc(s.num)}</span><h3 class="sp-title">${T(s.title)}</h3><span class="sp-sub">${T(s.sub)}</span></div>${b}</section>`;
    const tbl = (cols, rows, cls = [], rCls = []) => `<div class="table-scroll"><table class="sp-tbl"><thead><tr>${mp(cols, (c, i) => `<th class="${cls[i] || ''}">${T(c)}</th>`)}</tr></thead><tbody>${mp(rows, (r, ri) => `<tr${rCls[ri] ? ` class="${rCls[ri]}"` : ''}>${mp(r, (v, ci) => `<td class="${cls[ci] || ''}">${T(v)}</td>`)}</tr>`)}</tbody></table></div>`;
    const card = (title, body, note = '') => `<div class="sp-card">${title ? `<div class="sp-ctitle">${T(title)}</div>` : ''}${body}${note ? `<div class="sp-note">${T(note)}</div>` : ''}</div>`;

    const s1 = tr.s1, s2 = tr.s2, s3 = tr.s3, s4 = tr.s4;
    const sec1 = sec('sp-01', s1, `<div class="sp-g2">${card(s1.left_title, tbl(s1.left_cols, s1.left_rows, ['sp-k', 'sp-n', '']), s1.left_note)}${card(s1.right_title, tbl(s1.right_cols, s1.right_rows, ['sp-k mono', 'sp-n', 'sp-k mono', '']), s1.right_note)}</div>`);
    const sec2 = sec('sp-02', s2, card('', tbl(s2.cols, s2.rows, ['sp-dim', '', ''])));

    const algCard = s3.algo_rows ? card(s3.algo_title, tbl(s3.algo_cols, s3.algo_rows, ['sp-k', '', ''])) : '';
    const liveScRows = [
      ['并发 1 笔（单槽）', `BN ${fUsd(bSlotM)}×3x=${fUsd(bSlotN)} · HL ${fUsd(hSlotM)}×3x=${fUsd(hSlotN)}`, fUsd(totSlotN), `占 1/3 槽（保证金 ${fUsd(totSlotM)}）`, '盘前 O(1) 查表 0 ms 下单；单槽名义 = 85%×HWM（两所各自独立）'],
      ['并发 2 笔（双槽）', `每笔 BN ${fUsd(bSlotN)} · HL ${fUsd(hSlotN)}`, fUsd(totSlotN), `占 2/3 槽（总名义 ${fUsd(totSlotN * 2)}）`, '财报与突发新闻平等先到先得，两所独立占槽互不跳过'],
      ['并发 3 笔（满载）', `每笔 BN ${fUsd(bSlotN)} · HL ${fUsd(hSlotN)}`, fUsd(totSlotN), `占 3/3 槽（总保证金 85%×HWM=${fUsd(totSlotM * 3)}）`, '稳留 15% 安全垫防 -2019 与穿仓；任一笔平仓/拒单毫秒释放槽位'],
      ['并发第 4 笔（满槽）', '本所直接 PASS（不拆碎单、不挤占）', '$0.00（实盘）', '自动记入「模拟测试」按实盘规则算账', '前 3 笔任一平仓或释放后即刻恢复接单'],
    ];
    const scMap = s3.scenarios_by_lev || {};
    const scRows = st ? liveScRows : (scMap['3_3'] || liveScRows);
    const scCls = ['sp-cur', '', '', 'sp-cap'];
    const sec3 = sec('sp-03', s3, algCard + card(s3.e_title, tbl(s3.e_cols, scRows, ['sp-k', 'sp-k mono', 'sp-n mono', 'sp-n mono', ''], scCls), s3.e_note));

    const redHtml = `<div class="sp-red">${mp(s4.redlines, ([k, v]) => `<div class="sp-ri"><b>${T(k)}</b><span>${T(v)}</span></div>`)}</div>`;
    const lkBox = (cls, hd, arr) => `<div class="sp-lock ${cls}"><div class="sp-lhead ${cls}">${T(hd)}</div><ul class="sp-ul">${mp(arr, x => `<li>${T(x)}</li>`)}</ul></div>`;
    const fnBox = s4.ne_funnel ? `<div class="sp-card"><div class="sp-note" style="border-top:0">${T(s4.ne_funnel)}</div></div>` : '';
    const scopeCard = s4.scope_rows ? card(s4.scope_title || '', tbl(s4.scope_cols, s4.scope_rows, ['sp-k', '', '', 'mono'])) : '';
    const latCard = s4.lat_rows ? card(s4.lat_title || '', tbl(s4.lat_cols, s4.lat_rows, ['sp-k', 'mono', 'mono', '']), s4.lat_note || '') : '';
    const faqSrc = s4.faq || (tr.s5 && tr.s5.faq) || [];
    const faqSum = s4.faq_summary || (tr.s5 && tr.s5.faq_summary) || '展开：高频问答';
    const faqD = faqSrc.length ? `<details class="r-why"><summary>${T(faqSum)}</summary><div class="r-wb">${mp(faqSrc, ([q, a]) => `<div><div class="sp-faq-q">${T(q)}</div><div class="sp-faq-a">${T(a)}</div></div>`)}</div></details>` : '';
    const sec4 = sec('sp-04', s4, `<div class="sp-g2">${card(s4.sl_title, tbl(s4.sl_cols, s4.sl_rows, ['sp-k', '', '']))}${card(s4.tl_title, tbl(s4.tl_cols, s4.tl_rows, ['sp-k mono', '', '']))}</div>${card(s4.red_title, redHtml)}${fnBox}<div class="sp-g2">${lkBox('r', s4.bearish_head, s4.bearish_locks)}${lkBox('g', s4.bullish_head, s4.bullish_locks)}</div>${scopeCard}${latCard}${faqD}`);

    const toc = `<div class="sp-toc" id="rules-toc"><div class="sp-nav">${mp(tr.toc, ([id, n, lb], i) => `<button type="button" class="sp-link${i === 0 ? ' on' : ''}" data-sp="${esc(id)}"><b>${esc(n)}</b>${esc(lb)}</button>`)}</div><div class="sp-stat mono">${T(tr.status_strip)}</div></div>`;
    h.innerHTML = `${toc}${sec1}${sec2}${sec3}${sec4}`;
    const links = [...h.querySelectorAll('#rules-toc .sp-link')];
    links.forEach(b => b.addEventListener('click', () => {
      links.forEach(x => x.classList.toggle('on', x === b));
      const el = typeof document !== 'undefined' ? document.getElementById(b.dataset.sp) : null;
      if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
  }

  global.EWRules = { render: renderRules };

  global.EWOpsHealth = {
    mount,
    render,
    syncRemote,
    recomputeOpsSummary,
    mergeOpsCostStates,
    applyLocalFallbackMutation,
    safeAccent,
    fUsd,
    fUsdOrDash,
    isEditing: () => _editing,
    reset,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
