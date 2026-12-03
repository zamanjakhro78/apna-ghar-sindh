// Small hand-drawn SVG charts + icons for the admin, agent and user dashboards.
// No external library (the CSP only allows our own scripts).
(function () {
  'use strict';

  const PALETTE = ['#b7791f', '#2c7a7b', '#4a5568', '#c05621', '#2f855a', '#805ad5', '#e0b46a'];
  const esc = (s) =>
    String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const num = (n) => Number(n || 0).toLocaleString('en-PK');
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthLabel = (ym) => {
    const m = Number(String(ym).slice(5, 7));
    return MONTHS[m - 1] || String(ym);
  };

  // ---------- icons (stroke icons, 24x24) ----------
  const ICONS = {
    users: '<path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8"/>',
    agent: '<circle cx="12" cy="8" r="5"/><path d="M8.2 12.5L7 22l5-3 5 3-1.2-9.5"/>',
    home: '<path d="M3 10l9-7 9 7v10a1 1 0 01-1 1H4a1 1 0 01-1-1z"/><path d="M9 21v-7h6v7"/>',
    check: '<path d="M22 11.1V12a10 10 0 11-5.9-9.1"/><path d="M22 4L12 14l-3-3"/>',
    wallet: '<rect x="2" y="6" width="20" height="14" rx="2"/><path d="M2 10h20M16 15h2"/>',
    star: '<path d="M12 2l3 6.9 7.4.7-5.6 5 1.7 7.4L12 18l-6.5 4 1.7-7.4-5.6-5 7.4-.7z"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 6l-10 7L2 6"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    receipt: '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M9 15l2 2 4-4"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>',
    bolt: '<path d="M13 2L3 14h9l-1 8 10-12h-9z"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 00-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 000-7.8z"/>',
    bell: '<path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 14l4-4 4 4 5-6"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.3-4.3"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1L2 12v6a2 2 0 002 2h16a2 2 0 002-2v-6l-3.5-6.9A2 2 0 0016.8 4H7.2a2 2 0 00-1.7 1.1z"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
    logout: '<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 010 20M12 2a15 15 0 000 20"/>',
  };
  function icon(name, size) {
    const s = size || 18;
    return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.grid}</svg>`;
  }

  // ---------- trend vs previous month ----------
  // series: [{month,count}], returns {pct, dir, text}
  function trend(series) {
    const s = series || [];
    if (s.length < 2) return null;
    const cur = Number(s[s.length - 1].count || 0);
    const prev = Number(s[s.length - 2].count || 0);
    if (!cur) return { dir: 'flat', text: prev ? 'None yet this month' : 'No change this month' };
    if (!prev) return { dir: 'up', text: `+${num(cur)} this month` };
    const pct = Math.round(((cur - prev) / prev) * 100);
    return {
      dir: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat',
      text: `${pct > 0 ? '+' : ''}${pct}% vs last month`,
    };
  }
  function trendHtml(t) {
    if (!t) return '';
    const arrow = t.dir === 'up' ? '↑' : t.dir === 'down' ? '↓' : '→';
    return `<span class="kpi-trend ${t.dir}">${arrow} ${esc(t.text)}</span>`;
  }

  // ---------- KPI card ----------
  // {icon, label, value, color, trend, spark:[numbers], href|goto, sub}
  function kpi(o) {
    const tag = o.goto ? 'button' : 'div';
    const attrs = o.goto ? ` type="button" data-goto="${esc(o.goto)}"` : '';
    return `<${tag} class="kpi kpi--${o.color || 'bronze'}"${attrs}>
      <div class="kpi-top"><span class="kpi-icon">${icon(o.icon, 20)}</span>${o.spark ? sparkline(o.spark) : ''}</div>
      <div class="kpi-value">${esc(o.value)}</div>
      <div class="kpi-label">${esc(o.label)}</div>
      ${o.trend ? trendHtml(o.trend) : o.sub ? `<span class="kpi-trend flat">${esc(o.sub)}</span>` : ''}
    </${tag}>`;
  }

  function sparkline(values) {
    const v = (values || []).map(Number);
    if (v.length < 2) return '';
    const w = 84,
      hgt = 30,
      max = Math.max(1, ...v);
    const pts = v.map((y, i) => [(i / (v.length - 1)) * w, hgt - 3 - (y / max) * (hgt - 6)]);
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    return `<svg class="kpi-spark" width="${w}" height="${hgt}" viewBox="0 0 ${w} ${hgt}" aria-hidden="true">
      <path d="${d} L${w} ${hgt} L0 ${hgt} Z" class="fill"/><path d="${d}" class="line"/></svg>`;
  }

  // ---------- area / line chart ----------
  // series: [{month,count}], opts: {money:bool, label:'listings'}
  let gradId = 0;
  function areaChart(series, opts) {
    const o = opts || {};
    const data = (series || []).map((d) => ({ x: monthLabel(d.month), y: Number(d.count || 0) }));
    if (!data.length) return emptyState('chart', 'No data yet', 'Numbers will show here as activity grows.');
    const W = 640,
      H = 230,
      L = 40,
      R = 14,
      T = 16,
      B = 30;
    const max = Math.max(1, ...data.map((d) => d.y));
    const niceMax = niceCeil(max);
    const step = data.length > 1 ? (W - L - R) / (data.length - 1) : 0;
    const px = (i) => L + i * step;
    const py = (y) => T + (H - T - B) * (1 - y / niceMax);
    const pts = data.map((d, i) => [px(i), py(d.y)]);
    const line = smoothPath(pts);
    const id = 'ag' + ++gradId;
    const fmt = (y) => (o.money ? 'Rs. ' + num(y) : num(y) + (o.label ? ' ' + o.label : ''));
    const ticks = [0, 0.5, 1].map((f) => Math.round(niceMax * f));
    const short = (y) => (o.money && y >= 1000 ? Math.round(y / 1000) + 'k' : num(y));
    return `<div class="chart-wrap"><svg class="area-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(o.title || 'Chart')}">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${o.color || '#b7791f'}" stop-opacity=".35"/><stop offset="100%" stop-color="${o.color || '#b7791f'}" stop-opacity="0"/></linearGradient></defs>
      ${ticks
        .map(
          (t) =>
            `<line x1="${L}" x2="${W - R}" y1="${py(t)}" y2="${py(t)}" class="grid"/><text x="${L - 8}" y="${py(t) + 4}" class="axis" text-anchor="end">${short(t)}</text>`
        )
        .join('')}
      <path d="${line} L${pts[pts.length - 1][0]} ${H - B} L${pts[0][0]} ${H - B} Z" fill="url(#${id})"/>
      <path d="${line}" class="stroke" style="stroke:${o.color || '#b7791f'}"/>
      ${pts
        .map(
          (p, i) => `<g class="pt" data-tip="${esc(data[i].x)}: ${esc(fmt(data[i].y))}">
            <rect x="${p[0] - step / 2}" y="${T}" width="${Math.max(step, 10)}" height="${H - T - B}" fill="transparent"/>
            <circle cx="${p[0]}" cy="${p[1]}" r="4" style="stroke:${o.color || '#b7791f'}"/></g>
            <text x="${p[0]}" y="${H - 9}" class="axis" text-anchor="middle">${esc(data[i].x)}</text>`
        )
        .join('')}
    </svg></div>`;
  }
  function niceCeil(n) {
    if (n <= 4) return 4;
    const p = Math.pow(10, Math.floor(Math.log10(n)));
    const m = n / p;
    return (m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  }
  function smoothPath(pts) {
    if (pts.length < 2) return `M${pts[0][0]} ${pts[0][1]}`;
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i],
        [x1, y1] = pts[i + 1];
      const cx = (x0 + x1) / 2;
      d += ` C${cx.toFixed(1)} ${y0.toFixed(1)} ${cx.toFixed(1)} ${y1.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
    }
    return d;
  }

  // ---------- donut ----------
  // items: [{label, value}]
  function donut(items, opts) {
    const o = opts || {};
    const list = (items || []).map((d, i) => ({
      label: d.label,
      value: Number(d.value || 0),
      color: d.color || PALETTE[i % PALETTE.length],
    }));
    const total = list.reduce((s, d) => s + d.value, 0);
    if (!total) return emptyState('chart', 'No data yet', '');
    const r = 52,
      c = 2 * Math.PI * r;
    let off = 0;
    const arcs = list
      .filter((d) => d.value > 0)
      .map((d) => {
        const len = (d.value / total) * c;
        const seg = `<circle r="${r}" cx="70" cy="70" fill="none" stroke="${d.color}" stroke-width="20"
          stroke-dasharray="${len.toFixed(2)} ${(c - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"
          class="donut-seg" data-tip="${esc(d.label)}: ${num(d.value)} (${Math.round((d.value / total) * 100)}%)"/>`;
        off += len;
        return seg;
      })
      .join('');
    return `<div class="donut">
      <svg viewBox="0 0 140 140" class="donut-svg" role="img" aria-label="${esc(o.title || 'Breakdown')}">
        <g transform="rotate(-90 70 70)"><circle r="${r}" cx="70" cy="70" fill="none" stroke="#f1eee8" stroke-width="20"/>${arcs}</g>
        <text x="70" y="68" text-anchor="middle" class="donut-total">${num(total)}</text>
        <text x="70" y="86" text-anchor="middle" class="donut-cap">${esc(o.caption || 'Total')}</text>
      </svg>
      <ul class="donut-legend">${list
        .map(
          (d) =>
            `<li><span class="dot" style="background:${d.color}"></span><span class="lbl">${esc(d.label)}</span><b>${num(d.value)}</b><span class="pct">${total ? Math.round((d.value / total) * 100) : 0}%</span></li>`
        )
        .join('')}</ul></div>`;
  }

  // ---------- horizontal bars ----------
  function hbars(items) {
    const list = (items || []).map((d, i) => ({ ...d, value: Number(d.value || 0), color: d.color || PALETTE[i % PALETTE.length] }));
    const max = Math.max(1, ...list.map((d) => d.value));
    if (!list.length) return emptyState('chart', 'No data yet', '');
    return `<div class="hbars">${list
      .map(
        (d) => `<div class="hbar-row"><span class="hbar-name">${esc(d.label)}</span>
          <span class="hbar-track"><span class="hbar-fill" style="width:${Math.max(2, (d.value / max) * 100)}%;background:${d.color}"></span></span>
          <b class="hbar-num">${num(d.value)}</b></div>`
      )
      .join('')}</div>`;
  }

  // ---------- progress meter ----------
  function meter(label, used, total, opts) {
    const o = opts || {};
    const unlimited = total === null || total === undefined || Number(total) < 0;
    const pct = unlimited ? 8 : Math.min(100, Math.round((Number(used) / Math.max(1, Number(total))) * 100));
    const cls = !unlimited && pct >= 100 ? 'full' : !unlimited && pct >= 80 ? 'high' : '';
    return `<div class="meter ${cls}"><div class="meter-head"><span>${esc(label)}</span>
      <b>${num(used)} / ${unlimited ? '∞' : num(total)}${o.suffix ? ' ' + esc(o.suffix) : ''}</b></div>
      <div class="meter-track"><span style="width:${pct}%"></span></div></div>`;
  }

  // ---------- empty state ----------
  function emptyState(ic, title, text, action) {
    return `<div class="empty-state"><span class="empty-icon">${icon(ic || 'inbox', 26)}</span>
      <strong>${esc(title)}</strong>${text ? `<p>${esc(text)}</p>` : ''}
      ${action ? `<a class="btn btn-gold btn-sm" href="${esc(action.href)}">${esc(action.label)}</a>` : ''}</div>`;
  }

  // ---------- skeleton ----------
  function skeleton(kind) {
    if (kind === 'dashboard')
      return `<div class="skel-wrap"><div class="skel skel-hero"></div>
        <div class="skel-grid">${'<div class="skel skel-kpi"></div>'.repeat(4)}</div>
        <div class="skel-grid2"><div class="skel skel-chart"></div><div class="skel skel-chart"></div></div></div>`;
    return `<div class="skel-wrap">${'<div class="skel skel-row"></div>'.repeat(6)}</div>`;
  }

  // ---------- relative time ----------
  function timeAgo(when) {
    if (!when) return '';
    const d = new Date(String(when).replace(' ', 'T'));
    const s = Math.max(0, (Date.now() - d.getTime()) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    if (s < 86400 * 7) return Math.floor(s / 86400) + ' d ago';
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  }

  function greeting() {
    const hr = new Date().getHours();
    return hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  }

  // ---------- hover tooltip (one for the whole page) ----------
  let tip;
  document.addEventListener('mouseover', function (e) {
    const t = e.target.closest && e.target.closest('[data-tip]');
    if (!t) {
      if (tip) tip.style.opacity = '0';
      return;
    }
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'chart-tip';
      document.body.appendChild(tip);
    }
    tip.textContent = t.getAttribute('data-tip');
    tip.style.opacity = '1';
  });
  document.addEventListener('mousemove', function (e) {
    if (tip && tip.style.opacity === '1') {
      tip.style.left = e.clientX + 14 + 'px';
      tip.style.top = e.clientY - 34 + 'px';
    }
  });

  window.Charts = {
    PALETTE,
    icon,
    trend,
    trendHtml,
    kpi,
    sparkline,
    areaChart,
    donut,
    hbars,
    meter,
    emptyState,
    skeleton,
    timeAgo,
    greeting,
    monthLabel,
  };
})();
