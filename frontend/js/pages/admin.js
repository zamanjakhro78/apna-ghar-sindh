(function () {
  'use strict';
  if (!requireLogin(['admin'])) return;

  const TITLES = {
    overview: ['Dashboard', 'Live statistics from the database'],
    pending: ['Approvals', 'Listings waiting for review'],
    properties: ['All Properties', 'Search, edit, publish and feature every listing'],
    users: ['Users', 'Accounts, roles and status'],
    agents: ['Agents', 'Profiles, pictures and verification'],
    reviews: ['Reviews', 'Moderate agent ratings and reviews'],
    payments: ['Payment Requests', 'Check plan payment receipts and approve or reject them'],
    plans: ['Subscription Plans', 'Create and edit the plans agents can buy'],
    subscriptions: ['Subscriptions', 'Purchases, payment status and expiry dates'],
    revenue: ['Revenue', 'Recorded subscription and featured-listing payments'],
    cities: ['Cities', 'Locations, descriptions and cover images'],
    inquiries: ['Inquiries', 'Property inquiries and contact requests'],
    announcements: ['Announcements', 'Send an update to all users, all agents or everyone'],
  };
  const PROPERTY_STATUSES = [
    'pending',
    'approved',
    'rejected',
    'inactive',
    'sold',
    'rented',
    'expired',
  ];
  const PROPERTY_TYPES = ['house', 'apartment', 'plot', 'commercial', 'farmhouse'];
  const INQUIRY_STATUS_LABELS = {
    new: 'New',
    contacted: 'In progress — contacted',
    visit_scheduled: 'In progress — visit scheduled',
    negotiation: 'In progress — negotiation',
    deal_closed: 'Resolved — deal closed',
    closed: 'Resolved — closed',
    cancelled: 'Resolved — cancelled',
  };

  const S = {};
  let cityCache = [];
  let currentTab = 'overview';
  const $ = (id) => document.getElementById(id);
  const h = escapeHtml;
  const money = (n) => 'Rs. ' + formatNumber(n || 0);
  const pill = (s) =>
    `<span class="pill pill-${String(s || '').toLowerCase()}">${h(titleCase(String(s || '').replace(/_/g, ' ')))}</span>`;
  const debounce = (fn, ms = 350) => {
    let t;
    return (...a) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...a), ms);
    };
  };
  const qsOf = (o) =>
    Object.entries(o)
      .filter(([, v]) => v !== '' && v !== null && v !== undefined && v !== false)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('&');
  const pane = (k) => $(`pane_${k}`);
  const loading = (k) => {
    pane(k).innerHTML = Charts.skeleton('rows');
  };
  const fail = (k, msg) => {
    pane(k).innerHTML =
      `<div class="ad-err">${h(msg)} <button class="btn btn-outline btn-sm" data-retry>Retry</button></div>`;
    const b = pane(k).querySelector('[data-retry]');
    if (b) b.onclick = () => load(k);
  };
  const badge = (key, n, alert) => {
    const el = $(`count_${key}`);
    if (!el) return;
    el.hidden = !n;
    el.textContent = n > 99 ? '99+' : n;
  };

  function table(headers, rows) {
    if (!rows.length)
      return `<div class="ad-card" style="margin:0">${Charts.emptyState('inbox', 'Nothing here yet', 'Try another filter, or check back later.')}</div>`;
    return `<div class="ad-table-wrap"><table class="ad-table"><thead><tr>${headers.map((x) => `<th>${h(x)}</th>`).join('')}</tr></thead><tbody>
      ${rows.map((r) => `<tr>${r.map((c, i) => `<td data-label="${h(headers[i] || '')}" class="${headers[i] ? '' : 'nolabel'}">${c}</td>`).join('')}</tr>`).join('')}
    </tbody></table></div>`;
  }
  function pager(p, key) {
    if (!p || p.total === 0) return '';
    const from = (p.page - 1) * p.limit + 1,
      to = Math.min(p.total, p.page * p.limit);
    return `<div class="ad-pager"><span>Showing ${from}–${to} of ${formatNumber(p.total)}</span>
      <span class="flex gap-2"><button class="btn btn-outline" data-page="${p.page - 1}" ${p.page <= 1 ? 'disabled' : ''}>← Previous</button>
      <span style="align-self:center;">Page ${p.page} / ${p.totalPages || 1}</span>
      <button class="btn btn-outline" data-page="${p.page + 1}" ${p.page >= p.totalPages ? 'disabled' : ''}>Next →</button></span></div>`;
  }
  function wirePager(root, key) {
    root.querySelectorAll('[data-page]').forEach((b) =>
      b.addEventListener('click', () => {
        S[key].page = Number(b.dataset.page);
        load(key);
      })
    );
  }
  function modal(title, body, foot, size) {
    const bg = document.createElement('div');
    bg.className = 'ad-modal-bg';
    bg.innerHTML = `<div class="ad-modal ${size || ''}" role="dialog" aria-modal="true" aria-label="${h(title)}">
      <div class="ad-modal-head"><h3>${h(title)}</h3><button class="modal-close" data-x aria-label="Close">&times;</button></div>
      <div data-body>${body}</div>${foot ? `<div class="ad-modal-foot">${foot}</div>` : ''}</div>`;
    document.body.appendChild(bg);
    const close = () => {
      bg.remove();
      document.removeEventListener('keydown', esc);
    };
    const esc = (e) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', esc);
    bg.addEventListener('mousedown', (e) => {
      if (e.target === bg) close();
    });
    bg.querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', close));
    return {
      el: bg,
      close,
      err: (m) => {
        let e = bg.querySelector('.ad-err');
        if (!e) {
          e = document.createElement('div');
          e.className = 'ad-err';
          bg.querySelector('[data-body]').appendChild(e);
        }
        e.textContent = m;
        e.scrollIntoView({ block: 'nearest' });
      },
      clearErr: () => {
        const e = bg.querySelector('.ad-err');
        if (e) e.remove();
      },
    };
  }
  async function act(btn, fn, okMsg) {
    if (btn) btn.disabled = true;
    try {
      const r = await fn();
      showToast(okMsg || (r && r.message) || 'Saved');
      return true;
    } catch (e) {
      showToast(e.message, true);
      return false;
    } finally {
      if (btn) btn.disabled = false;
    }
  }
  async function cities() {
    if (!cityCache.length) cityCache = (await api.get('/cities')).data || [];
    return cityCache;
  }
  const field = (label, inner, cls) =>
    `<div class="${cls || ''}"><label class="form-label">${label}</label>${inner}</div>`;
  const opts = (list, sel, blank) =>
    (blank ? `<option value="">${blank}</option>` : '') +
    list
      .map((o) => {
        const [v, l] = Array.isArray(o) ? o : [o, titleCase(o)];
        return `<option value="${h(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${h(l)}</option>`;
      })
      .join('');

  async function loadOverview() {
    const el = pane('overview');
    el.innerHTML = Charts.skeleton('dashboard');
    const d = (await api.get('/admin/dashboard')).data;
    const t = d.totals;
    refreshBadges(t);
    const C = Charts;
    const me = getCurrentUser() || {};
    const months = (d.monthlyListings || []).slice(-6);
    const users12 = d.userRegistrations || [];
    const rev = (d.monthlyRevenue || []).slice(-6);
    const spark = (s) => (s || []).slice(-6).map((m) => Number(m.count || 0));
    const todo =
      (t.pendingPayments || 0) + (t.pendingProperties || 0) + (t.pendingVerifications || 0) + (t.hiddenReviews || 0);
    const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

    const qa = (n, ic, label, goto, cls) =>
      n
        ? `<button type="button" class="qa ${cls || ''}" data-goto="${goto}"><span class="qa-ic">${C.icon(ic, 18)}</span>
            <span><b>${formatNumber(n)}</b><small>${h(label)}</small></span><span class="go">${C.icon('arrow', 16)}</span></button>`
        : '';
    const quick = [
      qa(t.pendingPayments, 'receipt', 'Plan payments to verify', 'payments', 'red'),
      qa(t.pendingProperties, 'home', 'Listings to approve', 'pending'),
      qa(t.pendingVerifications, 'shield', 'Agent verification requests', 'agents', 'teal'),
      qa(t.hiddenReviews, 'star', 'Hidden reviews to check', 'reviews'),
      qa(t.newInquiries, 'mail', 'New inquiries', 'inquiries', 'teal'),
    ].join('');

    const mini = (ic, n, label, warn) =>
      `<span class="mini-stat ${warn && n ? 'warn' : ''}"><span class="mi">${C.icon(ic, 13)}</span><b>${formatNumber(n || 0)}</b> ${h(label)}</span>`;

    const FEED = {
      listing: ['home', '', (a) => `<b>${h(a.actor)}</b> added <b>${h(a.subject)}</b>`],
      signup: ['users', 'teal', (a) => `<b>${h(a.actor)}</b> joined as ${h(a.subject === 'agent' ? 'an agent' : a.subject === 'admin' ? 'an admin' : 'a user')}`],
      inquiry: ['mail', 'slate', (a) => `<b>${h(a.actor)}</b> sent an inquiry on <b>${h(a.subject)}</b>`],
      payment_pending: ['receipt', 'red', (a) => `<b>${h(a.actor)}</b> sent payment for <b>${h(a.subject || 'a plan')}</b>`],
      payment_success: ['check', 'green', (a) => `<b>${h(a.actor)}</b>'s <b>${h(a.subject || 'plan')}</b> payment was approved`],
      payment_failed: ['flag', 'red', (a) => `<b>${h(a.actor)}</b>'s <b>${h(a.subject || 'plan')}</b> payment was rejected`],
    };
    const feed = (d.recentActivity || [])
      .map((a) => {
        const f = FEED[a.kind] || FEED.listing;
        return `<li><span class="feed-ic ${f[1]}">${C.icon(f[0], 15)}</span><span class="feed-text">${f[2](a)}<span class="feed-time">${C.timeAgo(a.at)}</span></span></li>`;
      })
      .join('');

    const agents = (d.topAgents || [])
      .map((a, i) => {
        const av = a.avatar_url
          ? `<img class="rank-av" src="${h(resolveImage(a.avatar_url))}" alt="" data-hide-on-error>`
          : `<span class="rank-av">${h(initials(a.full_name))}</span>`;
        return `<li><span class="rank-no">#${i + 1}</span>${av}<div style="min-width:0"><div class="rank-name">${h(a.full_name)}${a.is_verified ? verifiedBadge() : ''}</div>
          <div class="rank-sub">${h(a.agency_name || a.city_name || 'Agent')}</div></div>
          <div class="rank-val">${formatNumber(a.listings)}<small>${formatNumber(a.views)} views</small></div></li>`;
      })
      .join('');

    const TYPE_COLORS = { house: '#b7791f', apartment: '#2c7a7b', plot: '#4a5568', commercial: '#c05621', farmhouse: '#2f855a' };
    const PLAN_COLORS = ['#9a968e', '#2c7a7b', '#b7791f', '#6b46c1', '#c05621'];

    el.innerHTML = `
      <div class="welcome">
        <div><div class="date">${h(today)}</div>
          <h2>${C.greeting()}, ${h((me.full_name || 'Admin').split(' ')[0])} 👋</h2>
          <p>${todo ? `You have <b style="color:#e0b46a">${todo} item${todo > 1 ? 's' : ''}</b> waiting for review today.` : 'Everything is up to date — nothing is waiting for review.'}</p></div>
        <div class="welcome-actions">
          <button type="button" class="primary" data-goto="properties">${C.icon('plus', 15)} Add property</button>
          <button type="button" data-goto="payments">${C.icon('receipt', 15)} Payments</button>
          <a href="index.html" target="_blank">${C.icon('globe', 15)} View site</a>
        </div>
      </div>

      <div class="kpi-grid">
        ${C.kpi({ icon: 'users', label: 'Total users', value: formatNumber(t.allUsers), color: 'teal', trend: C.trend(users12), spark: spark(users12), goto: 'users' })}
        ${C.kpi({ icon: 'home', label: 'Total properties', value: formatNumber(t.properties), color: 'bronze', trend: C.trend(d.monthlyListings), spark: spark(d.monthlyListings), goto: 'properties' })}
        ${C.kpi({ icon: 'check', label: 'Active listings', value: formatNumber(t.activeListings), color: 'green', sub: `${formatNumber(t.featuredListings)} featured`, goto: 'properties' })}
        ${C.kpi({ icon: 'wallet', label: 'Plan revenue', value: money(t.subscriptionRevenue), color: 'purple', trend: C.trend(d.monthlyRevenue), spark: spark(d.monthlyRevenue), goto: 'revenue' })}
      </div>

      <div class="mini-stats">
        ${mini('agent', t.agents, 'agents')}${mini('bolt', t.activeSubscriptions, 'paid plans active')}
        ${mini('mail', t.inquiries, 'inquiries')}${mini('clock', t.pendingProperties, 'pending listings', true)}
        ${mini('receipt', t.pendingPayments, 'payments to verify', true)}${mini('shield', t.pendingVerifications, 'verification requests', true)}
      </div>

      <div class="ad-card"><div class="card-head"><h2>Needs attention</h2><small>Click to open</small></div>
        ${quick ? `<div class="qa-grid">${quick}</div>` : `<div class="all-clear">${C.icon('check', 20)} All clear — nothing is waiting for you.</div>`}
      </div>

      <div class="dash-grid g-21">
        <div class="ad-card"><div class="card-head"><h2>New listings</h2><small>Last 6 months</small></div>
          ${C.areaChart(months, { label: 'listings', title: 'New listings per month' })}</div>
        <div class="ad-card"><div class="card-head"><h2>Sale vs Rent</h2><small>Live listings</small></div>
          ${C.donut([{ label: 'For Sale', value: d.saleVsRent.sale, color: '#b7791f' }, { label: 'For Rent', value: d.saleVsRent.rent, color: '#2c7a7b' }], { caption: 'Listings' })}</div>
      </div>

      <div class="dash-grid g-111">
        <div class="ad-card"><div class="card-head"><h2>Property types</h2></div>
          ${C.donut((d.propertiesByType || []).map((x) => ({ label: titleCase(x.property_type), value: x.count, color: TYPE_COLORS[x.property_type] })), { caption: 'Live' })}</div>
        <div class="ad-card"><div class="card-head"><h2>Listings by city</h2></div>
          ${C.hbars((d.propertiesByCity || []).map((c) => ({ label: c.name, value: c.count })))}</div>
        <div class="ad-card"><div class="card-head"><h2>Agents by plan</h2></div>
          ${C.donut((d.planDistribution || []).map((p, i) => ({ label: p.name, value: p.count, color: PLAN_COLORS[i % PLAN_COLORS.length] })), { caption: 'Agents' })}</div>
      </div>

      <div class="dash-grid g-21">
        <div class="ad-card"><div class="card-head"><h2>Plan revenue</h2><small>Approved payments · last 6 months</small></div>
          ${C.areaChart(rev, { money: true, color: '#6b46c1', title: 'Revenue per month' })}</div>
        <div class="ad-card"><div class="card-head"><h2>Top agents</h2><small>By live listings</small></div>
          ${agents ? `<ul class="rank-list">${agents}</ul>` : C.emptyState('agent', 'No agents yet', 'Agents will be ranked here.')}</div>
      </div>

      <div class="dash-grid g-21">
        <div class="ad-card"><div class="card-head"><h2>Recently added listings</h2><button type="button" class="btn btn-outline btn-sm" data-goto="properties">View all</button></div>
          ${
            d.recentProperties.length
              ? table(
                  ['Property', 'Price', 'Status', 'Added'],
                  d.recentProperties.map((p) => [
                    `<a href="property-detail.html?id=${p.id}" target="_blank" class="thumb-row"><img src="${h(resolveImage(p.cover_image))}" alt="" data-fallback="assets/images/properties/property-1.jpg"><span style="min-width:0"><span class="t">${h(p.title)}</span><small>${h(p.city_name || '')} · ${h(p.owner_name)}</small></span></a>`,
                    `<b>${h(formatPKR(p.price, p.purpose))}</b>`,
                    pill(p.status),
                    C.timeAgo(p.created_at),
                  ])
                )
              : C.emptyState('home', 'No listings yet', 'New properties will show up here.')
          }
        </div>
        <div class="ad-card"><div class="card-head"><h2>Recent activity</h2></div>
          ${feed ? `<ul class="feed">${feed}</ul>` : C.emptyState('clock', 'No activity yet', '')}</div>
      </div>`;
    el.querySelectorAll('[data-goto]').forEach((b) =>
      b.addEventListener('click', () => {
        go(b.dataset.goto);
        if (b.dataset.goto === 'properties' && b.classList.contains('primary'))
          setTimeout(() => {
            const add = $('properties_add');
            if (add) add.click();
          }, 400);
      })
    );
  }
  function refreshBadges(t) {
    badge('pending', t.pendingProperties);
    badge('reviews', t.hiddenReviews);
    badge('agents', t.pendingVerifications);
    badge('inquiries', t.newInquiries);
    badge('payments', t.pendingPayments);
  }

  async function loadProperties(key) {
    const el = pane(key);
    S[key] = S[key] || {
      page: 1,
      q: '',
      status: key === 'pending' ? 'pending' : '',
      city: '',
      type: '',
      purpose: '',
      sort: 'newest',
      featured: false,
      min_price: '',
      max_price: '',
    };
    const s = S[key];
    const cs = await cities();
    if (!el.dataset.ready) {
      el.dataset.ready = '1';
      el.innerHTML = `
        <div class="ad-bar">
          <input class="form-input grow" id="${key}_q" placeholder="Search title, address, property ID or owner…" />
          ${key === 'properties' ? `<select class="form-select" id="${key}_status"></select>` : ''}
          <select class="form-select" id="${key}_city"></select>
          <select class="form-select" id="${key}_type"></select>
          <select class="form-select" id="${key}_purpose">${opts(['sale', 'rent'], '', 'Sale & rent')}</select>
          <select class="form-select" id="${key}_sort">${opts(
            [
              ['newest', 'Newest first'],
              ['oldest', 'Oldest first'],
              ['price_asc', 'Price: low to high'],
              ['price_desc', 'Price: high to low'],
              ['views', 'Most viewed'],
            ],
            'newest'
          )}</select>
          <button class="btn btn-gold spacer" id="${key}_add">+ Add property</button>
        </div>
        <div class="ad-bar"><input class="form-input" type="number" min="0" id="${key}_min" placeholder="Min price" style="width:130px" />
          <input class="form-input" type="number" min="0" id="${key}_max" placeholder="Max price" style="width:130px" />
          <label class="ad-check"><input type="checkbox" id="${key}_feat" /> Featured only</label></div>
        <div id="${key}_chips"></div><div id="${key}_list"></div>`;
      $(`${key}_city`).innerHTML = opts(
        cs.map((c) => [c.slug, c.name]),
        '',
        'All cities'
      );
      $(`${key}_type`).innerHTML = opts(PROPERTY_TYPES, '', 'All types');
      const refetch = () => {
        s.page = 1;
        loadPropertyList(key);
      };
      $(`${key}_q`).addEventListener(
        'input',
        debounce((e) => {
          s.q = e.target.value;
          refetch();
        })
      );
      ['city', 'type', 'purpose', 'sort', 'status'].forEach((f) => {
        const n = $(`${key}_${f}`);
        if (n)
          n.addEventListener('change', (e) => {
            s[f] = e.target.value;
            refetch();
          });
      });
      $(`${key}_min`).addEventListener('change', (e) => {
        s.min_price = e.target.value;
        refetch();
      });
      $(`${key}_max`).addEventListener('change', (e) => {
        s.max_price = e.target.value;
        refetch();
      });
      $(`${key}_feat`).addEventListener('change', (e) => {
        s.featured = e.target.checked;
        refetch();
      });
      $(`${key}_add`).addEventListener('click', () =>
        propertyEditor(null, () => loadProperties(key))
      );
    }
    await loadPropertyList(key);
  }
  async function loadPropertyList(key) {
    const s = S[key],
      box = $(`${key}_list`);
    box.innerHTML = Charts.skeleton('rows');
    try {
      const r = await api.get(
        '/admin/properties?' + qsOf({ ...s, featured: s.featured ? 'true' : '', limit: 12 })
      );
      const c = r.statusCounts || {};
      if (key === 'properties') {
        $(`${key}_chips`).innerHTML = `<div class="ad-chips">${[
          [
            '',
            'All',
            Object.entries(c)
              .filter(([k]) => k !== 'featured')
              .reduce((a, [, v]) => a + v, 0),
          ],
          ...PROPERTY_STATUSES.map((x) => [x, titleCase(x), c[x] || 0]),
        ]
          .map(
            ([v, l, n]) =>
              `<button class="ad-chip ${s.status === v ? 'is-on' : ''}" data-st="${v}">${l}<b>${n}</b></button>`
          )
          .join('')}</div>`;
        $(`${key}_chips`)
          .querySelectorAll('[data-st]')
          .forEach((b) =>
            b.addEventListener('click', () => {
              s.status = b.dataset.st;
              s.page = 1;
              $(`${key}_status`).value = s.status;
              loadPropertyList(key);
            })
          );
        $(`${key}_status`).innerHTML = opts(PROPERTY_STATUSES, s.status, 'All statuses');
      }
      badge('pending', c.pending || 0);
      box.innerHTML =
        (r.data.length
          ? table(
              ['Property', 'Owner', 'Price', 'Status', 'Views', 'Added', 'Actions'],
              r.data.map((p) => [
                `<div class="ad-cell"><img class="thumb" src="${h(p.cover_image ? resolveImage(p.cover_image) : 'assets/images/properties/property-1.jpg')}" alt="" loading="lazy" data-hide-on-error>
          <div><a class="t" href="property-detail.html?id=${p.id}" target="_blank">${h(p.title)}</a><div class="s">#${p.id} · ${h(titleCase(p.property_type))} · ${h(p.city_name || 'No city')}</div></div></div>`,
                `<div class="t">${h(p.owner_name)}</div><div class="s">${h(titleCase(p.owner_role))}</div>`,
                `${h(formatPKR(p.price, p.purpose))}`,
                `${pill(p.status)}${p.is_featured ? ' <span class="pill pill-featured">Featured</span>' : ''}`,
                formatNumber(p.views),
                formatDate(p.created_at),
                propertyActions(p),
              ])
            )
          : Charts.emptyState('search', 'No properties match these filters', 'Clear a filter or try a different search.')) +
        pager(r.pagination, key);
      wirePager(box, key);
      wirePropertyActions(box, key);
    } catch (e) {
      box.innerHTML = `<div class="ad-err">${h(e.message)}</div>`;
    }
  }
  function propertyActions(p) {
    const b = (a, label, cls) =>
      `<button class="btn ${cls || 'btn-outline'}" data-pa="${a}" data-id="${p.id}">${label}</button>`;
    let out = b('edit', 'Edit');
    if (p.status === 'pending')
      out += b('approve', 'Approve', 'btn-gold') + b('reject', 'Reject', 'btn-danger');
    if (p.status === 'approved')
      out +=
        b('unpublish', 'Unpublish') +
        b(p.is_featured ? 'unfeature' : 'feature', p.is_featured ? 'Unfeature' : 'Feature') +
        b('close', p.purpose === 'rent' ? 'Mark rented' : 'Mark sold');
    if (['rejected', 'inactive', 'expired', 'sold', 'rented'].includes(p.status))
      out += b('publish', 'Publish', 'btn-gold');
    out += b('delete', 'Delete', 'btn-danger');
    return `<div class="ad-act">${out}</div>`;
  }
  function wirePropertyActions(root, key) {
    const reload = () => loadPropertyList(key);
    root.querySelectorAll('[data-pa]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id,
          a = btn.dataset.pa;
        const status = (st, msg, extra) =>
          act(
            btn,
            () => api.put(`/admin/properties/${id}/status`, { status: st, ...(extra || {}) }),
            msg
          ).then((ok) => ok && reload());
        if (a === 'edit') return propertyEditor(id, reload);
        if (a === 'approve' || a === 'publish') return status('approved', 'Property published');
        if (a === 'unpublish') return status('inactive', 'Property unpublished');
        if (a === 'reject') {
          const m = modal(
            'Reject listing',
            `${field('Reason shown to the owner (optional)', '<textarea class="form-textarea" id="rjReason" rows="3" maxlength="500"></textarea>')}`,
            '<button class="btn btn-outline" data-x>Cancel</button><button class="btn btn-danger" id="rjGo">Reject listing</button>',
            'sm'
          );
          m.el.querySelector('#rjGo').onclick = async () => {
            if (
              await act(
                null,
                () =>
                  api.put(`/admin/properties/${id}/status`, {
                    status: 'rejected',
                    reason: $('rjReason').value.trim(),
                  }),
                'Listing rejected'
              )
            ) {
              m.close();
              reload();
            }
          };
          return;
        }
        if (a === 'close') {
          const row = btn.closest('tr');
          const rent = /rented/i.test(btn.textContent);
          return status(rent ? 'rented' : 'sold', rent ? 'Marked as rented' : 'Marked as sold');
        }
        if (a === 'feature') {
          const m = modal(
            'Feature this listing',
            field(
              'Feature for how many days?',
              '<input class="form-input" type="number" id="ftDays" min="1" max="365" value="30">'
            ),
            '<button class="btn btn-outline" data-x>Cancel</button><button class="btn btn-gold" id="ftGo">Feature</button>',
            'sm'
          );
          m.el.querySelector('#ftGo').onclick = async () => {
            if (
              await act(
                null,
                () =>
                  api.put(`/admin/properties/${id}/featured`, {
                    featured: true,
                    days: Number($('ftDays').value),
                  }),
                'Listing featured'
              )
            ) {
              m.close();
              reload();
            }
          };
          return;
        }
        if (a === 'unfeature') {
          if (
            await act(
              btn,
              () => api.put(`/admin/properties/${id}/featured`, { featured: false }),
              'Removed from featured'
            )
          )
            reload();
          return;
        }
        if (a === 'delete') {
          if (
            !(await confirmDialog(
              'Delete this listing?',
              'The listing, its photos and its favourites will be permanently deleted. This cannot be undone. Consider “Unpublish” if you only want to hide it.',
              'Delete listing'
            ))
          )
            return;
          if (await act(btn, () => api.del(`/properties/${id}`), 'Listing deleted')) reload();
        }
      })
    );
  }

  async function propertyEditor(id, done) {
    const cs = await cities();
    let p = {
      status: 'approved',
      purpose: 'sale',
      property_type: 'house',
      price_unit: 'PKR',
      area_unit: 'Sqyd',
      beds: 0,
      baths: 0,
      images: [],
    };
    let agents = [];
    try {
      agents = (await api.get('/admin/agents?limit=100')).data || [];
      if (id) p = (await api.get(`/admin/properties/${id}`)).data;
    } catch (e) {
      return showToast(e.message, true);
    }
    const me = getCurrentUser();
    const ownerOpts = [
      [me.id, `${me.full_name} (me — admin)`],
      ...agents.map((a) => [a.user_id, `${a.full_name} — agent`]),
    ];
    if (id && !ownerOpts.some(([v]) => String(v) === String(p.owner_id)))
      ownerOpts.unshift([p.owner_id, `${p.owner_name} (current owner)`]);

    const m = modal(
      id ? `Edit property #${id}` : 'Add property',
      `
      <form id="pf" class="ad-form two" novalidate>
        ${field('Title *', `<input class="form-input" name="title" maxlength="200" value="${h(p.title || '')}" required>`, 'full')}
        ${field('Purpose *', `<select class="form-select" name="purpose">${opts(['sale', 'rent'], p.purpose)}</select>`)}
        ${field('Property type *', `<select class="form-select" name="property_type">${opts(PROPERTY_TYPES, p.property_type)}</select>`)}
        ${field('Price (PKR) *', `<input class="form-input" type="number" min="1" name="price" value="${h(p.price || '')}" required>`)}
        ${field(
          'City',
          `<select class="form-select" name="city_id">${opts(
            cs.map((c) => [c.id, c.name]),
            p.city_id,
            'No city'
          )}</select>`
        )}
        ${field('Area', `<input class="form-input" type="number" min="0" step="any" name="area_value" value="${h(p.area_value ?? '')}">`)}
        ${field('Area unit', `<select class="form-select" name="area_unit">${opts(['Sqyd', 'Sqft', 'Marla', 'Kanal', 'Acre'], p.area_unit)}</select>`)}
        ${field('Bedrooms', `<input class="form-input" type="number" min="0" name="beds" value="${h(p.beds ?? 0)}">`)}
        ${field('Bathrooms', `<input class="form-input" type="number" min="0" name="baths" value="${h(p.baths ?? 0)}">`)}
        ${field('Address', `<input class="form-input" name="address" maxlength="255" value="${h(p.address || '')}">`, 'full')}
        ${field('Description', `<textarea class="form-textarea" name="description" rows="4" maxlength="5000">${h(p.description || '')}</textarea>`, 'full')}
        ${field('Amenities (comma separated)', `<input class="form-input" name="amenities" maxlength="1000" placeholder="Parking, Garden, Gas, Electricity" value="${h(p.amenities || '')}">`, 'full')}
        ${field('Contact phone (this listing)', `<input class="form-input" name="contact_phone" value="${h(p.contact_phone || '')}" placeholder="Leave empty to use the agent / owner number">`)}
        ${field('Contact WhatsApp (this listing)', `<input class="form-input" name="contact_whatsapp" value="${h(p.contact_whatsapp || '')}">`)}
        ${field('Owner / listing agent', `<select class="form-select" name="owner_id">${opts(ownerOpts, p.owner_id || me.id)}</select>`)}
        ${field('Status', `<select class="form-select" name="status">${opts(PROPERTY_STATUSES, p.status)}</select>`)}
        ${id ? '' : field('Photos (up to 10, JPG/PNG/WebP, max 5 MB each)', '<input class="form-input" type="file" id="pfImgs" accept="image/jpeg,image/png,image/webp" multiple>', 'full')}
      </form>
      ${
        id
          ? `<div style="margin-top:1.1rem;"><label class="form-label">Photos — the first photo is the cover</label><div id="pfImages"></div>
        <div style="margin-top:.6rem;"><input type="file" id="pfAdd" accept="image/jpeg,image/png,image/webp" multiple style="display:none">
        <button type="button" class="btn btn-outline btn-sm" id="pfAddBtn">+ Upload photos</button></div></div>`
          : ''
      }`,
      '<button class="btn btn-outline" data-x>Cancel</button><button class="btn btn-gold" id="pfSave">' +
        (id ? 'Save changes' : 'Create property') +
        '</button>'
    );

    if (id) {
      const renderImgs = () => {
        const box = m.el.querySelector('#pfImages');
        box.innerHTML = p.images.length
          ? `<div class="ad-imgs">${p.images
              .map(
                (im, i) => `
          <div class="ad-img ${i === 0 ? 'cover' : ''}"><img src="${h(resolveImage(im.image_url))}" alt="Photo ${i + 1}">${i === 0 ? '<span class="tag">COVER</span>' : ''}
            <div class="bar"><span><button type="button" data-mv="${i}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move earlier">←</button><button type="button" data-mv="${i}" data-d="1" ${i === p.images.length - 1 ? 'disabled' : ''} aria-label="Move later">→</button></span>
            <button type="button" class="del" data-del="${im.id}" aria-label="Delete photo">✕</button></div></div>`
              )
              .join('')}</div>`
          : '<p class="ad-sub-note">No photos yet.</p>';
        box.querySelectorAll('[data-mv]').forEach(
          (b) =>
            (b.onclick = async () => {
              const i = Number(b.dataset.mv),
                j = i + Number(b.dataset.d);
              const arr = p.images.slice();
              [arr[i], arr[j]] = [arr[j], arr[i]];
              if (
                await act(
                  b,
                  () =>
                    api.put(`/admin/properties/${id}/images/order`, {
                      order: arr.map((x) => x.id),
                    }),
                  'Photo order saved'
                )
              ) {
                p.images = arr.map((x, k) => ({ ...x, is_cover: k === 0 }));
                renderImgs();
              }
            })
        );
        box.querySelectorAll('[data-del]').forEach(
          (b) =>
            (b.onclick = async () => {
              if (
                !(await confirmDialog(
                  'Delete this photo?',
                  'The image file will be permanently removed.',
                  'Delete photo'
                ))
              )
                return;
              if (
                await act(
                  b,
                  () => api.del(`/properties/${id}/images/${b.dataset.del}`),
                  'Photo deleted'
                )
              ) {
                p = (await api.get(`/admin/properties/${id}`)).data;
                renderImgs();
              }
            })
        );
      };
      renderImgs();
      const addBtn = m.el.querySelector('#pfAddBtn'),
        addIn = m.el.querySelector('#pfAdd');
      addBtn.onclick = () => addIn.click();
      addIn.onchange = async () => {
        const fd = new FormData();
        [...addIn.files].forEach((f) => fd.append('images', f));
        if (!addIn.files.length) return;
        if (await act(addBtn, () => api.post(`/properties/${id}/images`, fd), 'Photos uploaded')) {
          p = (await api.get(`/admin/properties/${id}`)).data;
          renderImgs();
        }
        addIn.value = '';
      };
    }

    m.el.querySelector('#pfSave').onclick = async (ev) => {
      m.clearErr();
      const f = m.el.querySelector('#pf');
      const get = (n) => f.elements[n].value.trim();
      if (!get('title')) return m.err('Enter a title.');
      if (!(Number(get('price')) > 0)) return m.err('Enter a valid price.');
      const body = {};
      [
        'title',
        'purpose',
        'property_type',
        'price',
        'city_id',
        'area_value',
        'area_unit',
        'beds',
        'baths',
        'address',
        'description',
        'amenities',
        'contact_phone',
        'contact_whatsapp',
        'owner_id',
        'status',
      ].forEach((n) => {
        body[n] = get(n);
      });
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        if (id) await api.put(`/admin/properties/${id}`, body);
        else {
          const fd = new FormData();
          Object.entries(body).forEach(([k, v]) => fd.append(k, v));
          [...(m.el.querySelector('#pfImgs').files || [])].forEach((file) =>
            fd.append('images', file)
          );
          await api.post('/admin/properties', fd);
        }
        showToast(id ? 'Property updated' : 'Property created');
        m.close();
        done && done();
      } catch (e) {
        m.err(e.message);
        btn.disabled = false;
      }
    };
  }

  async function loadUsers(key) {
    const el = pane(key);
    S[key] = S[key] || { page: 1, q: '', role: '', status: '', sort: 'newest' };
    const s = S[key];
    if (!el.dataset.ready) {
      el.dataset.ready = '1';
      el.innerHTML = `<div class="ad-bar"><input class="form-input grow" id="u_q" placeholder="Search name, email or phone…">
        <select class="form-select" id="u_role">${opts(['user', 'agent', 'admin'], '', 'All roles')}</select>
        <select class="form-select" id="u_status">${opts(['active', 'suspended'], '', 'All statuses')}</select>
        <select class="form-select" id="u_sort">${opts(
          [
            ['newest', 'Newest first'],
            ['oldest', 'Oldest first'],
            ['name', 'Name A–Z'],
          ],
          'newest'
        )}</select></div><div id="u_list"></div>`;
      const refetch = () => {
        s.page = 1;
        loadUsers(key);
      };
      $('u_q').addEventListener(
        'input',
        debounce((e) => {
          s.q = e.target.value;
          refetch();
        })
      );
      ['role', 'status', 'sort'].forEach((f) =>
        $(`u_${f}`).addEventListener('change', (e) => {
          s[f] = e.target.value;
          refetch();
        })
      );
    }
    const box = $('u_list');
    box.innerHTML = Charts.skeleton('rows');
    try {
      const r = await api.get('/admin/users?' + qsOf({ ...s, limit: 15 }));
      const me = getCurrentUser();
      box.innerHTML =
        table(
          ['User', 'Role', 'Status', 'Listings', 'Joined', 'Actions'],
          r.data.map((u) => [
            `<div class="ad-cell">${avatarHtml(u, 38)}<div><div class="t">${h(u.full_name)}</div><div class="s">${h(u.email)}${u.phone ? ' · ' + h(u.phone) : ''}</div></div></div>`,
            pill(u.role),
            pill(u.status),
            formatNumber(u.property_count),
            formatDate(u.created_at),
            `<div class="ad-act"><button class="btn btn-outline" data-ua="view" data-id="${u.id}">View</button><button class="btn btn-outline" data-ua="edit" data-id="${u.id}">Edit</button>
          ${u.id === me.id ? '' : `<button class="btn btn-outline" data-ua="toggle" data-id="${u.id}" data-st="${u.status}">${u.status === 'active' ? 'Suspend' : 'Activate'}</button><button class="btn btn-danger" data-ua="del" data-id="${u.id}" data-name="${h(u.full_name)}">Delete</button>`}</div>`,
          ])
        ) + pager(r.pagination, key);
      wirePager(box, key);
      const byId = Object.fromEntries(r.data.map((u) => [u.id, u]));
      box.querySelectorAll('[data-ua]').forEach((b) =>
        b.addEventListener('click', async () => {
          const id = b.dataset.id,
            u = byId[id];
          if (b.dataset.ua === 'view') return userProfile(id);
          if (b.dataset.ua === 'edit') return userEditor(u, () => loadUsers(key));
          if (b.dataset.ua === 'toggle') {
            const next = u.status === 'active' ? 'suspended' : 'active';
            if (
              next === 'suspended' &&
              !(await confirmDialog(
                'Suspend this account?',
                `${u.full_name} will not be able to sign in until the account is activated again.`,
                'Suspend'
              ))
            )
              return;
            if (
              await act(
                b,
                () => api.put(`/admin/users/${id}/status`, { status: next }),
                next === 'active' ? 'Account activated' : 'Account suspended'
              )
            )
              loadUsers(key);
          }
          if (b.dataset.ua === 'del') {
            if (
              !(await confirmDialog(
                `Delete ${u.full_name}?`,
                `This permanently deletes the account and its ${u.property_count} listing(s), favourites, inquiries and reviews. This cannot be undone — suspend the account instead if you only want to block access.`,
                'Delete account'
              ))
            )
              return;
            if (await act(b, () => api.del(`/admin/users/${id}`), 'Account deleted'))
              loadUsers(key);
          }
        })
      );
    } catch (e) {
      box.innerHTML = `<div class="ad-err">${h(e.message)}</div>`;
    }
  }
  async function userProfile(id) {
    try {
      const u = (await api.get(`/admin/users/${id}`)).data;
      modal(
        'User profile',
        `<div class="ad-cell" style="margin-bottom:1rem;">${avatarHtml(u, 56)}<div><div class="t" style="font-size:1.05rem;">${h(u.full_name)}</div><div class="s">${h(u.email)} · ${pill(u.role)} ${pill(u.status)}</div></div></div>
        <div class="ad-stats" style="grid-template-columns:repeat(3,1fr);"><div class="ad-stat"><div class="v">${u.properties.length}</div><div class="l">LISTINGS</div></div><div class="ad-stat slate"><div class="v">${u.stats.inquiries}</div><div class="l">INQUIRIES</div></div><div class="ad-stat slate"><div class="v">${u.stats.favourites}</div><div class="l">FAVOURITES</div></div></div>
        <p class="ad-sub-note">Phone: ${h(u.phone || '—')} · WhatsApp: ${h(u.whatsapp || '—')} · Joined ${formatDate(u.created_at)}</p>
        <h2 style="margin:1rem 0 .5rem;font-weight:800;font-size:.9rem;">Listings</h2>${
          u.properties.length
            ? table(
                ['Title', 'Status', 'Price'],
                u.properties.map((p) => [
                  `<a href="property-detail.html?id=${p.id}" target="_blank">${h(p.title)}</a>`,
                  pill(p.status),
                  h(formatPKR(p.price, p.purpose)),
                ])
              )
            : '<p class="ad-sub-note">No listings.</p>'
        }`,
        '<button class="btn btn-outline" data-x>Close</button>'
      );
    } catch (e) {
      showToast(e.message, true);
    }
  }
  function userEditor(u, done) {
    const me = getCurrentUser();
    const m = modal(
      'Edit user',
      `<form id="uf" class="ad-form two">${field('Full name', `<input class="form-input" name="full_name" value="${h(u.full_name)}">`)}${field('Email', `<input class="form-input" name="email" type="email" value="${h(u.email)}">`)}
      ${field('Phone', `<input class="form-input" name="phone" value="${h(u.phone || '')}">`)}${field('WhatsApp', `<input class="form-input" name="whatsapp" value="${h(u.whatsapp || '')}">`)}
      ${field('Role', `<select class="form-select" name="role" ${u.id === me.id ? 'disabled' : ''}>${opts(['user', 'agent', 'admin'], u.role)}</select>`)}</form>
      <p class="ad-sub-note" style="margin-top:.6rem;">Changing a role takes effect immediately. The last administrator cannot be demoted.</p>`,
      '<button class="btn btn-outline" data-x>Cancel</button><button class="btn btn-gold" id="ufSave">Save</button>',
      'sm'
    );
    m.el.querySelector('#ufSave').onclick = async (ev) => {
      const f = m.el.querySelector('#uf').elements;
      ev.currentTarget.disabled = true;
      try {
        await api.put(`/admin/users/${u.id}`, {
          full_name: f.full_name.value.trim(),
          email: f.email.value.trim(),
          phone: f.phone.value.trim(),
          whatsapp: f.whatsapp.value.trim(),
        });
        if (u.id !== me.id && f.role.value !== u.role)
          await api.put(`/admin/users/${u.id}/role`, { role: f.role.value });
        showToast('User updated');
        m.close();
        done();
      } catch (e) {
        m.err(e.message);
        ev.currentTarget.disabled = false;
      }
    };
  }

  async function loadAgents(key) {
    const el = pane(key);
    S[key] = S[key] || { page: 1, q: '', status: '', verification: '', city: '' };
    const s = S[key];
    if (!el.dataset.ready) {
      el.dataset.ready = '1';
      const cs = await cities();
      el.innerHTML = `<div class="ad-bar"><input class="form-input grow" id="a_q" placeholder="Search name, email or agency…">
        <select class="form-select" id="a_ver">${opts(
          [
            ['pending', 'Verification pending'],
            ['verified', 'Verified'],
            ['unverified', 'Unverified'],
            ['rejected', 'Rejected'],
          ],
          '',
          'All verification'
        )}</select>
        <select class="form-select" id="a_status">${opts(['active', 'suspended'], '', 'All statuses')}</select>
        <select class="form-select" id="a_city">${opts(
          cs.map((c) => [c.id, c.name]),
          '',
          'All cities'
        )}</select>
        <button class="btn btn-gold spacer" id="a_add">+ Add agent</button></div><div id="a_list"></div>`;
      const refetch = () => {
        s.page = 1;
        loadAgents(key);
      };
      $('a_q').addEventListener(
        'input',
        debounce((e) => {
          s.q = e.target.value;
          refetch();
        })
      );
      [
        ['ver', 'verification'],
        ['status', 'status'],
        ['city', 'city'],
      ].forEach(([id, f]) =>
        $(`a_${id}`).addEventListener('change', (e) => {
          s[f] = e.target.value;
          refetch();
        })
      );
      $('a_add').addEventListener('click', () => agentCreator(() => loadAgents(key)));
    }
    const box = $('a_list');
    box.innerHTML = Charts.skeleton('rows');
    try {
      const r = await api.get('/admin/agents?' + qsOf({ ...s, limit: 12 }));
      badge('agents', r.pendingVerifications);
      box.innerHTML =
        table(
          ['Agent', 'Plan', 'Verification', 'Listings', 'Rating', 'Status', 'Actions'],
          r.data.map((a) => [
            `<div class="ad-cell">${avatarHtml(a, 42)}<div><div class="t"><a href="agent-detail.html?id=${a.id}" target="_blank">${h(a.full_name)}</a></div><div class="s">${h(a.agency_name || 'Independent')} · ${h(a.city_name || 'No city')}</div></div></div>`,
            `<div class="t">${h(a.plan_name || 'Free')}</div><div class="s">${Number(a.plan_price) > 0 && a.plan_expires_at ? (new Date(String(a.plan_expires_at).replace(' ', 'T')) > new Date() ? 'until ' + formatDate(a.plan_expires_at) : 'expired') : 'no expiry'}</div>`,
            `${pill(a.verification_status)}${a.verification_status === 'pending' ? `<div class="s">since ${formatDate(a.verification_requested_at)}</div>` : ''}`,
            `${a.active_listings} active<div class="s">${a.closed_listings} sold/rented</div>`,
            a.review_count
              ? `${starsHtml(a.rating)} ${Number(a.rating).toFixed(1)}<div class="s">${a.review_count} review(s)</div>`
              : '<span class="s">No reviews</span>',
            pill(a.status),
            `<div class="ad-act"><button class="btn btn-outline" data-aa="edit" data-id="${a.id}">Edit</button><button class="btn btn-outline" data-aa="plan" data-id="${a.id}">Change plan</button>
          ${
            a.verification_status === 'pending'
              ? `<button class="btn btn-gold" data-aa="approve" data-id="${a.id}">Approve</button><button class="btn btn-danger" data-aa="reject" data-id="${a.id}">Reject</button>`
              : a.verification_status === 'verified'
                ? `<button class="btn btn-outline" data-aa="revoke" data-id="${a.id}">Remove badge</button>`
                : `<button class="btn btn-outline" data-aa="approve" data-id="${a.id}">Verify</button>`
          }
          <button class="btn btn-outline" data-aa="toggle" data-id="${a.id}" data-st="${a.status}">${a.status === 'active' ? 'Suspend' : 'Activate'}</button></div>`,
          ])
        ) + pager(r.pagination, key);
      wirePager(box, key);
      const byId = Object.fromEntries(r.data.map((a) => [a.id, a]));
      box.querySelectorAll('[data-aa]').forEach((b) =>
        b.addEventListener('click', async () => {
          const id = b.dataset.id,
            a = byId[id],
            op = b.dataset.aa;
          const reload = () => loadAgents(key);
          if (op === 'edit') return agentEditor(a, reload);
          if (op === 'plan') return planAssigner(a, reload);
          if (op === 'approve' || op === 'revoke') {
            if (
              await act(
                b,
                () => api.put(`/admin/agents/${id}/verification`, { action: op }),
                op === 'approve' ? 'Agent verified' : 'Verification removed'
              )
            )
              reload();
            return;
          }
          if (op === 'reject') {
            const m = modal(
              'Reject verification',
              field(
                'Reason shown to the agent (optional)',
                '<input class="form-input" id="vrNote" maxlength="255">'
              ),
              '<button class="btn btn-outline" data-x>Cancel</button><button class="btn btn-danger" id="vrGo">Reject request</button>',
              'sm'
            );
            m.el.querySelector('#vrGo').onclick = async () => {
              if (
                await act(
                  null,
                  () =>
                    api.put(`/admin/agents/${id}/verification`, {
                      action: 'reject',
                      note: $('vrNote').value.trim(),
                    }),
                  'Request rejected'
                )
              ) {
                m.close();
                reload();
              }
            };
            return;
          }
          if (op === 'toggle') {
            const next = a.status === 'active' ? 'suspended' : 'active';
            if (
              next === 'suspended' &&
              !(await confirmDialog(
                'Suspend this agent?',
                'Their public profile is hidden and they cannot sign in until reactivated.',
                'Suspend'
              ))
            )
              return;
            if (
              await act(
                b,
                () => api.put(`/admin/agents/${id}`, { status: next }),
                next === 'active' ? 'Agent activated' : 'Agent suspended'
              )
            )
              reload();
          }
        })
      );
    } catch (e) {
      box.innerHTML = `<div class="ad-err">${h(e.message)}</div>`;
    }
  }
  async function agentEditor(a, done) {
    const cs = await cities();
    const m = modal(
      'Edit agent',
      `
      <div class="ad-cell" style="margin-bottom:1rem;"><div id="agAv">${avatarHtml(a, 72)}</div><div>
        <input type="file" id="agFile" accept="image/jpeg,image/png,image/webp" style="display:none">
        <button class="btn btn-outline btn-sm" id="agUp">Upload / replace picture</button>
        ${a.avatar_url ? '<button class="btn btn-danger btn-sm" id="agRm" style="margin-left:.3rem;">Remove</button>' : ''}
        <div class="s" style="margin-top:.3rem;">JPG, PNG or WebP, up to 2 MB. Saved immediately.</div></div></div>
      <form id="af" class="ad-form two">
        ${field('Full name', `<input class="form-input" name="full_name" value="${h(a.full_name)}">`)}${field('Agency name', `<input class="form-input" name="agency_name" value="${h(a.agency_name || '')}">`)}
        ${field('Email', `<input class="form-input" type="email" name="email" value="${h(a.email)}">`)}${field(
          'City / service location',
          `<select class="form-select" name="city_id">${opts(
            cs.map((c) => [c.id, c.name]),
            a.city_id,
            'No city'
          )}</select>`
        )}
        ${field('Phone', `<input class="form-input" name="phone" value="${h(a.phone || '')}">`)}${field('WhatsApp', `<input class="form-input" name="whatsapp" value="${h(a.whatsapp || '')}">`)}
        ${field('Years of experience', `<input class="form-input" type="number" min="0" max="80" name="experience_years" value="${h(a.experience_years || 0)}">`)}
        ${field('Biography', `<textarea class="form-textarea" name="bio" rows="4" maxlength="2000">${h(a.bio || '')}</textarea>`, 'full')}</form>`,
      '<button class="btn btn-outline" data-x>Cancel</button><button class="btn btn-gold" id="afSave">Save changes</button>'
    );
    const fileIn = m.el.querySelector('#agFile');
    m.el.querySelector('#agUp').onclick = () => fileIn.click();
    fileIn.onchange = async () => {
      const f = fileIn.files[0];
      if (!f) return;
      if (f.size > 2 * 1024 * 1024) {
        fileIn.value = '';
        return m.err('The image must be 2 MB or smaller.');
      }
      const fd = new FormData();
      fd.append('avatar', f);
      if (await act(null, () => api.post(`/admin/agents/${a.id}/avatar`, fd), 'Picture updated')) {
        m.close();
        done();
      }
    };
    const rm = m.el.querySelector('#agRm');
    if (rm)
      rm.onclick = async () => {
        if (await act(rm, () => api.del(`/admin/agents/${a.id}/avatar`), 'Picture removed')) {
          m.close();
          done();
        }
      };
    m.el.querySelector('#afSave').onclick = async (ev) => {
      const f = m.el.querySelector('#af').elements;
      const btn = ev.currentTarget;
      btn.disabled = true;
      m.clearErr();
      try {
        await api.put(
          `/admin/agents/${a.id}`,
          Object.fromEntries(
            [
              'full_name',
              'agency_name',
              'email',
              'city_id',
              'phone',
              'whatsapp',
              'experience_years',
              'bio',
            ].map((n) => [n, f[n].value.trim()])
          )
        );
        showToast('Agent updated');
        m.close();
        done();
      } catch (e) {
        m.err(e.message);
        btn.disabled = false;
      }
    };
  }
  async function agentCreator(done) {
    const cs = await cities();
    const m = modal(
      'Add agent',
      `<form id="nf" class="ad-form two">
      ${field('Full name *', '<input class="form-input" name="full_name">')}${field('Email *', '<input class="form-input" type="email" name="email">')}
      ${field('Temporary password * (min. 8 characters)', '<input class="form-input" type="password" name="password" autocomplete="new-password">')}${field('Agency name', '<input class="form-input" name="agency_name">')}
      ${field('Phone', '<input class="form-input" name="phone">')}${field('WhatsApp', '<input class="form-input" name="whatsapp">')}
      ${field(
        'City',
        `<select class="form-select" name="city_id">${opts(
          cs.map((c) => [c.id, c.name]),
          '',
          'No city'
        )}</select>`
      )}${field('Years of experience', '<input class="form-input" type="number" min="0" name="experience_years" value="0">')}
      ${field('Biography', '<textarea class="form-textarea" name="bio" rows="3"></textarea>', 'full')}
      <label class="ad-check full"><input type="checkbox" name="is_verified" checked> Mark as verified</label></form>
      <p class="ad-sub-note">Share the temporary password securely and ask the agent to change it after signing in. A profile picture can be added after creation.</p>`,
      '<button class="btn btn-outline" data-x>Cancel</button><button class="btn btn-gold" id="nfSave">Create agent</button>'
    );
    m.el.querySelector('#nfSave').onclick = async (ev) => {
      const f = m.el.querySelector('#nf').elements;
      const btn = ev.currentTarget;
      m.clearErr();
      if (!f.full_name.value.trim() || !f.email.value.trim() || f.password.value.length < 8)
        return m.err('Full name, email and a password of at least 8 characters are required.');
      btn.disabled = true;
      try {
        await api.post('/admin/agents', {
          ...Object.fromEntries(
            [
              'full_name',
              'email',
              'password',
              'agency_name',
              'phone',
              'whatsapp',
              'city_id',
              'experience_years',
              'bio',
            ].map((n) => [n, f[n].value.trim()])
          ),
          is_verified: f.is_verified.checked,
        });
        showToast('Agent created');
        m.close();
        done();
      } catch (e) {
        m.err(e.message);
        btn.disabled = false;
      }
    };
  }

  async function loadReviews(key) {
    const el = pane(key);
    S[key] = S[key] || { page: 1, q: '', status: '', rating: '' };
    const s = S[key];
    if (!el.dataset.ready) {
      el.dataset.ready = '1';
      el.innerHTML = `<div class="ad-bar"><input class="form-input grow" id="r_q" placeholder="Search review text, reviewer or agent…">
        <select class="form-select" id="r_status">${opts(
          [
            ['visible', 'Visible'],
            ['hidden', 'Hidden'],
          ],
          '',
          'All reviews'
        )}</select>
        <select class="form-select" id="r_rating">${opts(
          [5, 4, 3, 2, 1].map((n) => [n, n + ' star' + (n > 1 ? 's' : '')]),
          '',
          'Any rating'
        )}</select></div><div id="r_list"></div>`;
      const refetch = () => {
        s.page = 1;
        loadReviews(key);
      };
      $('r_q').addEventListener(
        'input',
        debounce((e) => {
          s.q = e.target.value;
          refetch();
        })
      );
      ['status', 'rating'].forEach((f) =>
        $(`r_${f}`).addEventListener('change', (e) => {
          s[f] = e.target.value;
          refetch();
        })
      );
    }
    const box = $('r_list');
    box.innerHTML = Charts.skeleton('rows');
    try {
      const r = await api.get('/admin/reviews?' + qsOf({ ...s, limit: 12 }));
      box.innerHTML =
        table(
          ['Review', 'Agent', 'Reviewer', 'Status', 'Date', 'Actions'],
          r.data.map((v) => [
            `${starsHtml(v.rating)}<div style="max-width:340px;white-space:normal;">${h(v.comment || '(no written review)')}</div>${v.moderation_note ? `<div class="s">Moderator note: ${h(v.moderation_note)}${v.moderated_by_name ? ' — ' + h(v.moderated_by_name) : ''}</div>` : ''}`,
            `<a href="agent-detail.html?id=${v.agent_id}" target="_blank">${h(v.agent_name)}</a>`,
            `${h(v.reviewer_name)}<div class="s">${h(v.reviewer_email)}</div>`,
            pill(v.status),
            formatDate(v.created_at),
            v.status === 'visible'
              ? `<button class="btn btn-danger" data-rv="hide" data-id="${v.id}">Hide</button>`
              : `<button class="btn btn-outline" data-rv="show" data-id="${v.id}">Restore</button>`,
          ])
        ) + pager(r.pagination, key);
      wirePager(box, key);
      box.querySelectorAll('[data-rv]').forEach((b) =>
        b.addEventListener('click', () => {
          const id = b.dataset.id;
          if (b.dataset.rv === 'show')
            return act(
              b,
              () => api.put(`/admin/reviews/${id}/status`, { status: 'visible' }),
              'Review restored'
            ).then((ok) => ok && loadReviews(key));
          const m = modal(
            'Hide review',
            `<p class="ad-sub-note" style="margin-bottom:.7rem;">The review is removed from the public site and the agent’s rating is recalculated. It stays here as a record and can be restored.</p>${field('Reason (internal note)', '<input class="form-input" id="rvNote" maxlength="255" placeholder="e.g. Abusive language">')}`,
            '<button class="btn btn-outline" data-x>Cancel</button><button class="btn btn-danger" id="rvGo">Hide review</button>',
            'sm'
          );
          m.el.querySelector('#rvGo').onclick = async () => {
            if (
              await act(
                null,
                () =>
                  api.put(`/admin/reviews/${id}/status`, {
                    status: 'hidden',
                    note: $('rvNote').value.trim(),
                  }),
                'Review hidden'
              )
            ) {
              m.close();
              loadReviews(key);
            }
          };
        })
      );
    } catch (e) {
      box.innerHTML = `<div class="ad-err">${h(e.message)}</div>`;
    }
  }

  async function loadPlans(key) {
    const el = pane(key);
    loading(key);
    const plans = (await api.get('/admin/plans')).data;
    el.innerHTML = `<div class="ad-bar"><p class="ad-sub-note grow">Plans are loaded from the database everywhere on the site. Deactivating a plan hides it from new purchases but keeps existing subscribers.</p><button class="btn btn-gold spacer" id="pl_add">+ New plan</button></div>
      ${table(
        ['Plan', 'Price', 'Duration', 'Listings', 'Featured', 'Subscribers', 'Status', 'Actions'],
        plans.map((p) => [
          `<div class="t">${h(p.name)}</div><div class="s">code: ${h(p.code)}</div>`,
          Number(p.price_pkr) ? money(p.price_pkr) : 'Free',
          `${p.billing_cycle_days} days`,
          p.listing_limit === null ? 'Unlimited' : p.listing_limit,
          `${p.featured_credits} credit(s)`,
          `${p.active_subscribers} active<div class="s">${p.assigned_agents} assigned</div>`,
          `<span class="pill pill-${p.is_active ? 'on' : 'off'}">${p.is_active ? 'Active' : 'Inactive'}</span>`,
          `<div class="ad-act"><button class="btn btn-outline" data-pl="edit" data-id="${p.id}">Edit</button><button class="btn btn-outline" data-pl="toggle" data-id="${p.id}">${p.is_active ? 'Deactivate' : 'Activate'}</button><button class="btn btn-danger" data-pl="del" data-id="${p.id}">Delete</button></div>`,
        ])
      )}`;
    const byId = Object.fromEntries(plans.map((p) => [p.id, p]));
    $('pl_add').onclick = () => planEditor(null, () => loadPlans(key));
    el.querySelectorAll('[data-pl]').forEach((b) =>
      b.addEventListener('click', async () => {
        const p = byId[b.dataset.id],
          op = b.dataset.pl,
          reload = () => loadPlans(key);
        if (op === 'edit') return planEditor(p, reload);
        if (op === 'toggle') {
          if (
            p.is_active &&
            p.active_subscribers &&
            !(await confirmDialog(
              'Deactivate this plan?',
              `${p.active_subscribers} agent(s) are subscribed. They keep the plan until it expires, but no one new can buy it.`,
              'Deactivate'
            ))
          )
            return;
          if (
            await act(
              b,
              () => api.put(`/admin/plans/${p.id}`, { is_active: !p.is_active }),
              p.is_active ? 'Plan deactivated' : 'Plan activated'
            )
          )
            reload();
          return;
        }
        if (op === 'del') {
          if (p.assigned_agents || p.purchase_count)
            return showToast(
              `This plan is used by ${p.assigned_agents} agent(s) and has ${p.purchase_count} purchase record(s). Deactivate it instead of deleting it.`,
              true
            );
          if (
            !(await confirmDialog(
              'Delete this plan?',
              'No agent or purchase uses it, so it can be removed safely.',
              'Delete plan'
            ))
          )
            return;
          if (await act(b, () => api.del(`/admin/plans/${p.id}`), 'Plan deleted')) reload();
        }
      })
    );
  }
  function planEditor(p, done) {
    const m = modal(
      p ? `Edit plan — ${p.name}` : 'New plan',
      `<form id="plf" class="ad-form two">
      ${field('Plan name *', `<input class="form-input" name="name" maxlength="50" value="${h(p ? p.name : '')}">`)}${field('Price (PKR) *', `<input class="form-input" type="number" min="0" name="price_pkr" value="${h(p ? p.price_pkr : 0)}">`)}
      ${field('Duration (days) *', `<input class="form-input" type="number" min="1" name="billing_cycle_days" value="${h(p ? p.billing_cycle_days : 30)}">`)}${field('Active listing limit (empty = unlimited)', `<input class="form-input" type="number" min="0" name="listing_limit" value="${p && p.listing_limit !== null ? h(p.listing_limit) : ''}">`)}
      ${field('Featured listing credits', `<input class="form-input" type="number" min="0" name="featured_credits" value="${h(p ? p.featured_credits : 0)}">`)}${field('Display order', `<input class="form-input" type="number" min="0" name="sort_order" value="${h(p ? p.sort_order : '')}">`)}
      ${field('Short description', `<input class="form-input" name="description" maxlength="1000" value="${h((p && p.description) || '')}">`, 'full')}
      ${field('Included features (one per line)', `<textarea class="form-textarea" name="features" rows="4" placeholder="Priority support&#10;Homepage placement">${h((p && p.features) || '')}</textarea>`, 'full')}
      <label class="ad-check"><input type="checkbox" name="can_view_analytics" ${p && p.can_view_analytics ? 'checked' : ''}> Includes analytics</label>
      <label class="ad-check"><input type="checkbox" name="is_active" ${!p || p.is_active ? 'checked' : ''}> Active (available to buy)</label></form>`,
      '<button class="btn btn-outline" data-x>Cancel</button><button class="btn btn-gold" id="plSave">' +
        (p ? 'Save plan' : 'Create plan') +
        '</button>'
    );
    m.el.querySelector('#plSave').onclick = async (ev) => {
      const f = m.el.querySelector('#plf').elements;
      const btn = ev.currentTarget;
      m.clearErr();
      const body = {
        name: f.name.value.trim(),
        price_pkr: f.price_pkr.value,
        billing_cycle_days: f.billing_cycle_days.value,
        listing_limit: f.listing_limit.value,
        featured_credits: f.featured_credits.value || 0,
        description: f.description.value.trim(),
        features: f.features.value,
        can_view_analytics: f.can_view_analytics.checked,
        is_active: f.is_active.checked,
      };
      if (f.sort_order.value !== '') body.sort_order = f.sort_order.value;
      if (!body.name) return m.err('Enter a plan name.');
      btn.disabled = true;
      try {
        p ? await api.put(`/admin/plans/${p.id}`, body) : await api.post('/admin/plans', body);
        showToast(p ? 'Plan updated' : 'Plan created');
        m.close();
        done();
      } catch (e) {
        m.err(e.message);
        btn.disabled = false;
      }
    };
  }
  const PAY_LABELS = { easypaisa: 'EasyPaisa', jazzcash: 'JazzCash', bank: 'Bank transfer', admin: 'Given by admin', plan: 'Plan boost' };
  const payPill = (st) => {
    const m = { pending: ['pending', 'Under review'], success: ['approved', 'Approved'], failed: ['rejected', 'Rejected'] };
    const [c, l] = m[st] || [st, titleCase(String(st || ''))];
    return `<span class="pill pill-${h(c)}">${h(l)}</span>`;
  };

  // Receipts are private, so they are fetched with the admin's token and shown as a data: URL.
  async function receiptDataUrl(id) {
    const res = await fetch(`${API_BASE}/admin/payment-requests/${id}/receipt`, {
      headers: { Authorization: `Bearer ${localStorage.getItem(TOKEN_KEY)}` },
    });
    if (!res.ok) {
      let msg = 'Could not load the receipt.';
      try {
        msg = (await res.json()).message || msg;
      } catch (e) {}
      throw new Error(msg);
    }
    const blob = await res.blob();
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error('Could not read the receipt image.'));
      r.readAsDataURL(blob);
    });
  }

  async function loadPayments(key) {
    const el = pane(key);
    S[key] = S[key] || { page: 1, q: '', status: 'pending' };
    const s = S[key];
    if (!el.dataset.ready) {
      el.dataset.ready = '1';
      el.innerHTML = `<div class="ad-bar"><input class="form-input grow" id="py_q" placeholder="Search agent, email or TID…">
        <select class="form-select" id="py_status">${opts(
          [
            ['pending', 'Waiting for review'],
            ['success', 'Approved'],
            ['failed', 'Rejected / cancelled'],
          ],
          'pending'
        )}</select></div><div id="py_list"></div>`;
      $('py_q').addEventListener(
        'input',
        debounce((e) => {
          s.q = e.target.value;
          s.page = 1;
          loadPayments(key);
        })
      );
      $('py_status').addEventListener('change', (e) => {
        s.status = e.target.value;
        s.page = 1;
        loadPayments(key);
      });
    }
    const box = $('py_list');
    box.innerHTML = Charts.skeleton('rows');
    try {
      const r = await api.get('/admin/payment-requests?' + qsOf({ ...s, limit: 15 }));
      badge('payments', r.pendingCount);
      const intro =
        s.status === 'pending'
          ? `<p class="ad-sub-note" style="margin-bottom:.7rem;">Open each receipt and check the amount, date and TID in your EasyPaisa / JazzCash / bank account before approving. Approving activates the plan immediately.</p>`
          : '';
      box.innerHTML =
        intro +
        table(
          ['Agent', 'Plan', 'Amount', 'Paid with', 'Receipt', 'Status', s.status === 'pending' ? 'Sent' : 'Handled', ''],
          r.data.map((x) => [
            `<div class="t">${h(x.full_name)}</div><div class="s">${h(x.email)}${x.phone ? ' · ' + h(x.phone) : ''}</div>`,
            `<div class="t">${h(x.plan_name || '—')}</div><div class="s">now: ${h(x.current_plan_name || 'Free')}</div>`,
            money(x.amount),
            `${h(PAY_LABELS[x.payment_method] || x.payment_method || '—')}<div class="s">TID ${h(x.payment_reference || '—')}</div>`,
            x.has_receipt
              ? `<button class="btn btn-outline" data-py="view" data-id="${x.id}">View receipt</button>`
              : '<span class="s">No file</span>',
            `${payPill(x.status)}${x.status === 'failed' && x.note ? `<div class="s">${h(x.note)}</div>` : ''}${x.status === 'success' && x.expires_at ? `<div class="s">until ${formatDate(x.expires_at)}</div>` : ''}`,
            s.status === 'pending'
              ? formatDate(x.created_at)
              : `${formatDate(x.confirmed_at || x.created_at)}${x.confirmed_by_name ? `<div class="s">by ${h(x.confirmed_by_name)}</div>` : ''}`,
            x.status === 'pending'
              ? `<div class="ad-act"><button class="btn btn-gold" data-py="approve" data-id="${x.id}">Approve</button><button class="btn btn-danger" data-py="reject" data-id="${x.id}">Reject</button></div>`
              : '',
          ])
        ) +
        pager(r.pagination, key);
      wirePager(box, key);
      const byId = Object.fromEntries(r.data.map((x) => [x.id, x]));
      box.querySelectorAll('[data-py]').forEach((b) =>
        b.addEventListener('click', () => paymentAction(b, byId[b.dataset.id], b.dataset.py, () => loadPayments(key)))
      );
    } catch (e) {
      box.innerHTML = `<div class="ad-err">${h(e.message)}</div>`;
    }
  }

  async function paymentAction(btn, x, op, reload) {
    const refreshTotals = () =>
      api
        .get('/admin/dashboard')
        .then((r) => refreshBadges(r.data.totals))
        .catch(() => {});
    if (op === 'view') {
      const pending = x.status === 'pending';
      const m = modal(
        `Receipt — ${x.full_name}`,
        `<div class="ad-sub-note" style="margin-bottom:.6rem;">${h(x.plan_name || '')} plan · <strong>${money(x.amount)}</strong> · ${h(PAY_LABELS[x.payment_method] || x.payment_method || '')} · TID <strong>${h(x.payment_reference || '—')}</strong> · sent ${formatDate(x.created_at)}</div>
         <div id="rcBox" style="text-align:center;"><div class="ad-loading"><span class="ad-spin"></span>Loading receipt…</div></div>`,
        pending
          ? '<button class="btn btn-outline" data-x>Close</button><button class="btn btn-danger" id="rcReject">Reject</button><button class="btn btn-gold" id="rcApprove">Approve</button>'
          : '<button class="btn btn-outline" data-x>Close</button>',
        'lg'
      );
      try {
        const url = await receiptDataUrl(x.id);
        m.el.querySelector('#rcBox').innerHTML =
          `<img src="${url}" alt="Payment receipt" style="max-width:100%;max-height:70vh;border-radius:8px;border:1px solid #E8E5DF;">`;
      } catch (e) {
        m.el.querySelector('#rcBox').innerHTML = `<div class="ad-err">${h(e.message)}</div>`;
      }
      if (pending) {
        m.el.querySelector('#rcApprove').onclick = () => {
          m.close();
          paymentAction(null, x, 'approve', reload);
        };
        m.el.querySelector('#rcReject').onclick = () => {
          m.close();
          paymentAction(null, x, 'reject', reload);
        };
      }
      return;
    }
    if (op === 'approve') {
      const ok = await confirmDialog(
        'Approve this payment?',
        `${x.full_name} will get the ${x.plan_name} plan right away. Only approve after you have seen ${money(x.amount)} (TID ${x.payment_reference}) in your account.`,
        'Approve & activate'
      );
      if (!ok) return;
      if (await act(btn, () => api.put(`/admin/payment-requests/${x.id}/approve`, {}))) {
        reload();
        refreshTotals();
      }
      return;
    }
    if (op === 'reject') {
      const m = modal(
        'Reject payment',
        field(
          'Reason shown to the agent *',
          `<select class="form-select" id="rjPick" style="margin-bottom:.5rem;">${opts(
            [
              'Payment not received in our account',
              'Amount does not match the plan price',
              'Transaction ID (TID) does not match',
              'Receipt is not clear — please upload a clearer screenshot',
              'Other',
            ],
            'Payment not received in our account'
          )}</select><input class="form-input" id="rjNote" maxlength="250" placeholder="Add details (optional)">`
        ),
        '<button class="btn btn-outline" data-x>Cancel</button><button class="btn btn-danger" id="rjGo">Reject payment</button>',
        'sm'
      );
      m.el.querySelector('#rjGo').onclick = async () => {
        const pick = $('rjPick').value;
        const extra = $('rjNote').value.trim();
        const reason = pick === 'Other' ? extra : extra ? `${pick} — ${extra}` : pick;
        if (!reason) return m.err('Please write the reason.');
        if (
          await act(null, () => api.put(`/admin/payment-requests/${x.id}/reject`, { reason }), 'Payment rejected')
        ) {
          m.close();
          reload();
          refreshTotals();
        }
      };
    }
  }

  async function planAssigner(a, done) {
    const plans = (await api.get('/admin/plans')).data || [];
    const m = modal(
      `Change plan — ${a.full_name}`,
      `<p class="ad-sub-note" style="margin-bottom:.8rem;">Current plan: <strong>${h(a.plan_name || 'Free')}</strong>. Use this for offline/cash payments or to give a plan as a gift. It is recorded with Rs. 0 so it does not change revenue.</p>
       <div class="ad-form">${field(
         'Plan',
         `<select class="form-select" id="paPlan">${opts(
           plans.map((p) => [p.id, `${p.name} — ${Number(p.price_pkr) ? money(p.price_pkr) : 'Free'}`]),
           a.plan_id
         )}</select>`
       )}${field('Days (paid plans only)', '<input class="form-input" id="paDays" type="number" min="1" max="3650" value="30">')}</div>`,
      '<button class="btn btn-outline" data-x>Cancel</button><button class="btn btn-gold" id="paGo">Save plan</button>',
      'sm'
    );
    m.el.querySelector('#paGo').onclick = async (ev) => {
      if (
        await act(ev.currentTarget, () =>
          api.put(`/admin/agents/${a.id}/plan`, {
            plan_id: Number($('paPlan').value),
            days: Number($('paDays').value),
          })
        )
      ) {
        m.close();
        done();
      }
    };
  }

  async function loadSubscriptions(key) {
    const el = pane(key);
    S[key] = S[key] || { page: 1, q: '', status: '' };
    const s = S[key];
    if (!el.dataset.ready) {
      el.dataset.ready = '1';
      el.innerHTML = `<div class="ad-bar"><input class="form-input grow" id="s_q" placeholder="Search agent name or email…"><select class="form-select" id="s_status">${opts(
        [
          ['success', 'Paid'],
          ['pending', 'Pending'],
          ['failed', 'Failed'],
        ],
        '',
        'All payment statuses'
      )}</select></div><div id="s_list"></div>`;
      $('s_q').addEventListener(
        'input',
        debounce((e) => {
          s.q = e.target.value;
          s.page = 1;
          loadSubscriptions(key);
        })
      );
      $('s_status').addEventListener('change', (e) => {
        s.status = e.target.value;
        s.page = 1;
        loadSubscriptions(key);
      });
    }
    const box = $('s_list');
    box.innerHTML = Charts.skeleton('rows');
    try {
      const r = await api.get('/admin/subscriptions?' + qsOf({ ...s, limit: 15 }));
      box.innerHTML =
        `<p class="ad-sub-note" style="margin-bottom:.7rem;"><strong>${r.activeSubscriptions}</strong> paid subscription(s) currently active.</p>` +
        table(
          ['Agent', 'Plan', 'Amount', 'Payment', 'Purchased', 'Expires'],
          r.data.map((x) => [
            `<div class="t">${h(x.full_name)}</div><div class="s">${h(x.email)}</div>`,
            h(x.plan_name || '—'),
            `${money(x.amount)}${x.payment_method ? `<div class="s">${h(PAY_LABELS[x.payment_method] || x.payment_method)}${x.payment_reference ? ' · ' + h(x.payment_reference) : ''}</div>` : ''}`,
            payPill(x.status),
            formatDate(x.created_at),
            x.is_current
              ? `${formatDate(x.plan_expires_at)} <span class="pill pill-on">Current</span>`
              : '<span class="s">—</span>',
          ])
        ) +
        pager(r.pagination, key);
      wirePager(box, key);
    } catch (e) {
      box.innerHTML = `<div class="ad-err">${h(e.message)}</div>`;
    }
  }
  async function loadRevenue(key) {
    const el = pane(key);
    loading(key);
    const d = (await api.get('/admin/revenue')).data;
    const mo = d.monthlyRevenue || [];
    const max = Math.max(1, ...mo.map((m) => Number(m.total || 0)));
    el.innerHTML = `<div class="ad-bar"><p class="ad-sub-note grow">All approved plan payments and featured boosts.</p><button class="btn btn-gold spacer" id="rv_csv">Export CSV</button></div><div class="ad-stats"><div class="ad-stat"><div class="v">${money(d.totalRevenue)}</div><div class="l">TOTAL RECORDED</div></div><div class="ad-stat slate"><div class="v">${money(d.subscriptionRevenue)}</div><div class="l">SUBSCRIPTIONS</div></div><div class="ad-stat slate"><div class="v">${money(d.featuredRevenue)}</div><div class="l">FEATURED BOOSTS</div></div></div>
      <div class="ad-card"><h2>Monthly revenue</h2><div class="ad-bars">${mo.map((m) => `<div class="col"><span class="n">${Number(m.total) ? formatNumber(m.total) : ''}</span><div class="bar" style="height:${Math.max(3, (Number(m.total) / max) * 100)}%"></div><span class="x">${h(m.month)}</span></div>`).join('')}</div>
      <p class="ad-sub-note" style="margin-top:.7rem;">Only payments approved from <strong>Payment Requests</strong> (or plans given by an admin) are counted here.</p></div>
      <div class="ad-card"><h2>Recent payments</h2>${table(
        ['Agent', 'Type', 'Amount', 'Status', 'Date'],
        (d.recentTransactions || []).map((t) => [
          h(t.agent_name || t.full_name || 'Agent #' + t.agent_id),
          h(titleCase(t.type)),
          money(t.amount),
          pill(t.status),
          formatDate(t.created_at),
        ])
      )}</div>`;
    $('rv_csv').addEventListener('click', (e) => exportRevenueCsv(e.currentTarget));
  }
  async function exportRevenueCsv(btn) {
    btn.disabled = true;
    try {
      const rows = (await api.get('/admin/revenue/export')).data || [];
      const cols = [
        ['id', 'ID'],
        ['created_at', 'Date'],
        ['agent_name', 'Agent'],
        ['agent_email', 'Email'],
        ['type', 'Type'],
        ['item', 'Plan / Property'],
        ['amount', 'Amount (PKR)'],
        ['payment_method', 'Method'],
        ['payment_reference', 'TID'],
        ['confirmed_at', 'Approved on'],
        ['note', 'Note'],
      ];
      const cell = (v) => {
        let t = v === null || v === undefined ? '' : String(v);
        if (/^[=+\-@]/.test(t)) t = "'" + t; // stop spreadsheet formula injection
        return '"' + t.replace(/"/g, '""') + '"';
      };
      const csv = [cols.map((c) => cell(c[1])).join(',')]
        .concat(rows.map((r) => cols.map((c) => cell(r[c[0]])).join(',')))
        .join('\r\n');
      const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `apna-ghar-revenue-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        URL.revokeObjectURL(a.href);
        a.remove();
      }, 500);
      showToast(`Exported ${rows.length} payment(s)`);
    } catch (e) {
      showToast(e.message, true);
    } finally {
      btn.disabled = false;
    }
  }

  async function loadCities(key) {
    const el = pane(key);
    loading(key);
    cityCache = [];
    const list = await cities();
    el.innerHTML = `<div class="ad-bar"><p class="ad-sub-note grow">City cards on the homepage and Cities page are built from this list. Upload a landscape photo (about 4:3, at least 800 px wide) for the best result.</p><button class="btn btn-gold spacer" id="ct_add">+ Add city</button></div>
      ${table(
        ['City', 'Description', 'Listings', 'Agents', 'Actions'],
        list.map((c) => [
          `<div class="ad-cell"><img class="ad-city-thumb" src="${h(cityImage(c))}" alt="" data-fallback="${h(cityDefaultImage(c))}"><div><div class="t">${h(c.name)}</div><div class="s">/${h(c.slug)}</div></div></div>`,
          `<div style="max-width:320px;white-space:normal;">${h(c.description || '—')}</div>`,
          `${c.property_count} live<div class="s">${c.total_properties} total</div>`,
          c.agent_count,
          `<div class="ad-act"><button class="btn btn-outline" data-ct="edit" data-id="${c.id}">Edit</button><button class="btn btn-danger" data-ct="del" data-id="${c.id}">Delete</button></div>`,
        ])
      )}`;
    const byId = Object.fromEntries(list.map((c) => [c.id, c]));
    const reload = () => loadCities(key);
    $('ct_add').onclick = () => cityEditor(null, reload);
    el.querySelectorAll('[data-ct]').forEach((b) =>
      b.addEventListener('click', async () => {
        const c = byId[b.dataset.id];
        if (b.dataset.ct === 'edit') return cityEditor(c, reload);
        const used = Number(c.total_properties) + Number(c.agent_count);
        if (
          !(await confirmDialog(
            `Delete ${c.name}?`,
            used
              ? `${c.total_properties} listing(s) and ${c.agent_count} agent(s) use this city. They will be kept but will no longer have a city assigned.`
              : 'This city is not used by any listing or agent.',
            'Delete city'
          ))
        )
          return;
        if (
          await act(b, () => api.del(`/cities/${c.id}${used ? '?force=true' : ''}`), 'City deleted')
        )
          reload();
      })
    );
  }
  function cityEditor(c, done) {
    let preview = c ? cityImage(c) : CITY_FALLBACK_IMAGE;
    const previewFallback = c ? cityDefaultImage(c) : CITY_FALLBACK_IMAGE;
    const m = modal(
      c ? `Edit city — ${c.name}` : 'Add city',
      `<form id="cf" class="ad-form">
      ${field('City name *', `<input class="form-input" name="name" maxlength="100" value="${h(c ? c.name : '')}">`)}
      ${field('Description', `<textarea class="form-textarea" name="description" rows="3" maxlength="1000">${h((c && c.description) || '')}</textarea>`)}
      <div><label class="form-label">Cover image</label><div class="city-card" style="max-width:340px;aspect-ratio:4/3;"><img id="cfPrev" src="${h(preview)}" alt="" data-fallback="${h(previewFallback)}"><span class="city-body"><h3>${h(c ? c.name : 'City name')}</h3></span></div>
        <input type="file" id="cfFile" accept="image/jpeg,image/png,image/webp" style="margin-top:.6rem;display:block;"><p class="form-hint">JPG, PNG or WebP, up to 5 MB. Leave empty to keep the current image.</p>
        ${c && c.image_url ? '<label class="ad-check" style="margin-top:.4rem;"><input type="checkbox" id="cfRemove"> Remove current image (use the default artwork)</label>' : ''}</div></form>`,
      '<button class="btn btn-outline" data-x>Cancel</button><button class="btn btn-gold" id="cfSave">' +
        (c ? 'Save city' : 'Add city') +
        '</button>'
    );
    m.el.querySelector('#cfFile').onchange = (e) => {
      const f = e.target.files[0];
      if (f) m.el.querySelector('#cfPrev').src = URL.createObjectURL(f);
    };
    m.el.querySelector('#cfSave').onclick = async (ev) => {
      const f = m.el.querySelector('#cf').elements;
      const btn = ev.currentTarget;
      m.clearErr();
      if (!f.name.value.trim()) return m.err('Enter a city name.');
      const fd = new FormData();
      fd.append('name', f.name.value.trim());
      fd.append('description', f.description.value.trim());
      const file = m.el.querySelector('#cfFile').files[0];
      if (file) fd.append('image', file);
      const rm = m.el.querySelector('#cfRemove');
      if (rm && rm.checked && !file) fd.append('remove_image', 'true');
      btn.disabled = true;
      try {
        c ? await api.put(`/cities/${c.id}`, fd) : await api.post('/cities', fd);
        showToast(c ? 'City updated' : 'City added');
        m.close();
        cityCache = [];
        done();
      } catch (e) {
        m.err(e.message);
        btn.disabled = false;
      }
    };
  }

  async function loadInquiries(key) {
    const el = pane(key);
    S[key] = S[key] || { page: 1, q: '', group: '' };
    const s = S[key];
    if (!el.dataset.ready) {
      el.dataset.ready = '1';
      el.innerHTML = `<div class="ad-bar"><input class="form-input grow" id="i_q" placeholder="Search name, email, message or property…"></div><div id="i_chips"></div><div id="i_list"></div>`;
      $('i_q').addEventListener(
        'input',
        debounce((e) => {
          s.q = e.target.value;
          s.page = 1;
          loadInquiries(key);
        })
      );
    }
    const box = $('i_list');
    box.innerHTML = Charts.skeleton('rows');
    try {
      const r = await api.get('/admin/inquiries?' + qsOf({ ...s, limit: 12 }));
      const g = r.groupCounts;
      badge('inquiries', g.new);
      $('i_chips').innerHTML = `<div class="ad-chips">${[
        ['', 'All', g.new + g.in_progress + g.resolved],
        ['new', 'New', g.new],
        ['in_progress', 'In progress', g.in_progress],
        ['resolved', 'Resolved', g.resolved],
      ]
        .map(
          ([v, l, n]) =>
            `<button class="ad-chip ${s.group === v ? 'is-on' : ''}" data-g="${v}">${l}<b>${n}</b></button>`
        )
        .join('')}</div>`;
      $('i_chips')
        .querySelectorAll('[data-g]')
        .forEach(
          (b) =>
            (b.onclick = () => {
              s.group = b.dataset.g;
              s.page = 1;
              loadInquiries(key);
            })
        );
      box.innerHTML =
        table(
          ['From', 'Message', 'Property', 'Status', 'Received', ''],
          r.data.map((i) => [
            `<div class="t">${h(i.name)}</div><div class="s">${h(i.email || '')}${i.phone ? '<br>' + h(i.phone) : ''}</div>`,
            `<div style="max-width:300px;white-space:normal;">${h(i.message || '')}</div>`,
            i.property_id
              ? `<a href="property-detail.html?id=${i.property_id}" target="_blank">${h(i.property_title || '#' + i.property_id)}</a>${i.agent_name ? `<div class="s">Agent: ${h(i.agent_name)}</div>` : ''}`
              : '—',
            `<select class="form-select" data-inq="${i.id}" style="min-height:34px;font-size:.76rem;">${Object.entries(
              INQUIRY_STATUS_LABELS
            )
              .map(
                ([v, l]) => `<option value="${v}" ${i.status === v ? 'selected' : ''}>${l}</option>`
              )
              .join('')}</select>`,
            formatDate(i.created_at),
            `<button class="btn btn-danger" data-idel="${i.id}">Delete</button>`,
          ])
        ) + pager(r.pagination, key);
      wirePager(box, key);
      box.querySelectorAll('[data-inq]').forEach((sel) =>
        sel.addEventListener('change', async () => {
          if (
            await act(
              sel,
              () => api.put(`/inquiries/${sel.dataset.inq}`, { status: sel.value }),
              'Inquiry status updated'
            )
          )
            loadInquiries(key);
        })
      );
      box.querySelectorAll('[data-idel]').forEach((b) =>
        b.addEventListener('click', async () => {
          if (
            !(await confirmDialog(
              'Delete this inquiry?',
              'The inquiry record will be permanently removed.',
              'Delete'
            ))
          )
            return;
          if (await act(b, () => api.del(`/admin/inquiries/${b.dataset.idel}`), 'Inquiry deleted'))
            loadInquiries(key);
        })
      );
    } catch (e) {
      box.innerHTML = `<div class="ad-err">${h(e.message)}</div>`;
    }
  }


  // ---------- Announcements ----------
  const AUDIENCE_LABELS = { all: 'Everyone', agents: 'Agents only', users: 'Users only' };
  async function loadAnnouncements() {
    const el = pane('announcements');
    loading('announcements');
    const r = await api.get('/admin/announcements');
    const list = r.data || [];
    const cnt = r.audienceCounts || {};
    el.innerHTML = `
      <div class="dash-grid g-21" style="align-items:start">
        <div class="ad-card">
          <div class="card-head"><h2>New announcement</h2><small>Shows in everyone's 🔔 notifications</small></div>
          <form id="annForm" class="grid gap-3">
            ${field('Send to', `<div class="ad-chips" id="annAud" style="margin:0">${Object.entries(AUDIENCE_LABELS)
              .map(([k, l], i) => `<button type="button" class="ad-chip ${i === 0 ? 'is-on' : ''}" data-aud="${k}">${l} <b>${formatNumber(cnt[k] || 0)}</b></button>`)
              .join('')}</div>`)}
            ${field('Title', '<input class="form-input" name="title" maxlength="150" required placeholder="e.g. New plots listed in Makli this week" />')}
            ${field('Message', '<textarea class="form-textarea" name="message" rows="4" maxlength="1000" required placeholder="Write the update people should see…"></textarea>')}
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <small style="color:#9a968e" id="annCount">0 / 1000</small>
              <button class="btn btn-gold" type="submit" id="annSend">${Charts.icon('arrow', 15)} Send announcement</button>
            </div>
          </form>
        </div>
        <div class="ad-card">
          <div class="card-head"><h2>Preview</h2></div>
          <div class="nd-item" style="align-items:flex-start;background:#fbf6ec;border-radius:10px;cursor:default">
            <span style="margin-top:2px;color:#b7791f">${Charts.icon('bell', 15)}</span>
            <span style="min-width:0"><b style="display:block;font-size:.85rem" id="annPT">Your title</b>
            <span style="display:block;font-size:.78rem;color:#6b7280;line-height:1.4" id="annPM">Your message will look like this in the notification menu.</span>
            <span style="font-size:.68rem;color:#9a968e">just now</span></span>
          </div>
          <p class="ad-sub-note" style="margin-top:.8rem">Tip: keep it short. Good uses: new listings in an area, plan discounts, holidays and office hours, website updates.</p>
        </div>
      </div>
      <div class="ad-card"><div class="card-head"><h2>Sent announcements</h2><small>${list.length} sent</small></div>
        ${
          list.length
            ? table(
                ['Announcement', 'Sent to', 'Read', 'Sent', ''],
                list.map((a) => [
                  `<b>${h(a.title)}</b><div style="font-size:.76rem;color:#6b7280;max-width:460px;white-space:normal">${h(a.message)}</div>`,
                  `${h(AUDIENCE_LABELS[a.audience] || a.audience)}<div style="font-size:.72rem;color:#9a968e">${formatNumber(a.recipients)} people</div>`,
                  `${formatNumber(a.read_count || 0)} / ${formatNumber(a.recipients)}`,
                  `${Charts.timeAgo(a.created_at)}<div style="font-size:.72rem;color:#9a968e">${h(a.sent_by || '')}</div>`,
                  `<button class="btn btn-danger btn-sm" data-del-ann="${a.id}">Remove</button>`,
                ])
              )
            : Charts.emptyState('bell', 'No announcements yet', 'Write your first update on the left.')
        }
      </div>`;
    let audience = 'all';
    const f = $('annForm');
    el.querySelectorAll('[data-aud]').forEach((b) =>
      b.addEventListener('click', () => {
        audience = b.dataset.aud;
        el.querySelectorAll('[data-aud]').forEach((x) => x.classList.toggle('is-on', x === b));
      })
    );
    f.elements.title.addEventListener('input', () => ($('annPT').textContent = f.elements.title.value || 'Your title'));
    f.elements.message.addEventListener('input', () => {
      $('annPM').textContent = f.elements.message.value || 'Your message will look like this in the notification menu.';
      $('annCount').textContent = `${f.elements.message.value.length} / 1000`;
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const n = cnt[audience] || 0;
      const ok = await confirmDialog(
        'Send announcement?',
        `This will be sent to ${formatNumber(n)} ${AUDIENCE_LABELS[audience].toLowerCase()} and cannot be edited afterwards.`,
        'Send'
      );
      if (!ok) return;
      const done = await act($('annSend'), () =>
        api.post('/admin/announcements', { title: f.elements.title.value, message: f.elements.message.value, audience })
      );
      if (done) loadAnnouncements();
    });
    el.querySelectorAll('[data-del-ann]').forEach((b) =>
      b.addEventListener('click', async () => {
        const ok = await confirmDialog('Remove announcement?', 'It will also disappear from everyone’s notifications.', 'Remove');
        if (!ok) return;
        if (await act(b, () => api.del(`/admin/announcements/${b.dataset.delAnn}`))) loadAnnouncements();
      })
    );
  }

  const LOADERS = {
    overview: loadOverview,
    pending: loadProperties,
    properties: loadProperties,
    users: loadUsers,
    agents: loadAgents,
    reviews: loadReviews,
    payments: loadPayments,
    plans: loadPlans,
    subscriptions: loadSubscriptions,
    revenue: loadRevenue,
    cities: loadCities,
    inquiries: loadInquiries,
    announcements: loadAnnouncements,
  };
  async function load(key) {
    try {
      await LOADERS[key](key);
    } catch (e) {
      fail(key, e.message);
    }
  }
  function go(key, push = true) {
    if (!LOADERS[key]) key = 'overview';
    currentTab = key;
    document
      .querySelectorAll('.ad-item')
      .forEach((b) => b.classList.toggle('is-active', b.dataset.tab === key));
    document.querySelectorAll('.tab-pane').forEach((p) => {
      const on = p.id === `pane_${key}`;
      p.hidden = !on;
      p.classList.toggle('is-active', on);
    });
    $('adTitle').textContent = TITLES[key][0];
    $('adSub').textContent = TITLES[key][1];
    document.title = `${TITLES[key][0]} — Admin — APNA GHAR`;
    if (push) history.replaceState(null, '', `#${key}`);
    document.body.classList.remove('ad-open');
    const grp = document.querySelector(`.ad-item[data-tab="${key}"]`).closest('.ad-group');
    if (grp) grp.classList.remove('is-collapsed');
    window.scrollTo({ top: 0 });
    load(key);
  }

  // Top-bar notification bell with a dropdown of the latest notifications
  function initAdminBell() {
    const wrap = $('adBellWrap'),
      bell = $('adBell'),
      list = $('adBellList');
    let items = [];
    const render = () => {
      const unread = items.filter((n) => !n.is_read).length;
      let c = bell.querySelector('.count');
      if (unread) {
        if (!c) {
          c = document.createElement('span');
          c.className = 'count';
          bell.appendChild(c);
        }
        c.textContent = unread > 9 ? '9+' : unread;
      } else if (c) c.remove();
      list.innerHTML = items.length
        ? items
            .slice(0, 7)
            .map(
              (n) => `<${notificationLink(n) ? `a href="${notificationLink(n)}" data-nid="${n.id}"` : 'div'} class="nd-item" style="align-items:flex-start;${notificationLink(n) ? '' : 'cursor:default;'}${n.is_read ? '' : 'background:#fbf6ec;'}">
                <span style="margin-top:2px;color:#b7791f">${Charts.icon(n.type === 'payment' ? 'receipt' : 'bell', 15)}</span>
                <span style="min-width:0"><b style="display:block;font-size:.8rem;">${h(n.title || 'Notification')}</b>
                <span style="display:block;font-size:.74rem;color:#6b7280;font-weight:500;line-height:1.35;">${h(n.message || '')}</span>
                <span style="font-size:.68rem;color:#9a968e;">${Charts.timeAgo(n.created_at)}</span></span></${notificationLink(n) ? 'a' : 'div'}>`
            )
            .join('')
        : Charts.emptyState('bell', 'You’re all caught up', '');
      list.querySelectorAll('[data-nid]').forEach((a) =>
        a.addEventListener('click', () => {
          markNotificationRead(a.dataset.nid);
          wrap.classList.remove('open');
        })
      );
    };
    api
      .get('/notifications')
      .then((r) => {
        items = r.data || [];
        render();
      })
      .catch(() => {});
    bell.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = !wrap.classList.contains('open');
      wrap.classList.toggle('open', open);
      bell.setAttribute('aria-expanded', String(open));
    });
    wrap.querySelector('.nav-dropdown').addEventListener('click', (e) => e.stopPropagation());
    document.addEventListener('click', () => wrap.classList.remove('open'));
    $('adMarkRead').addEventListener('click', () =>
      api
        .put('/notifications/read-all', {})
        .then(() => {
          items = items.map((n) => ({ ...n, is_read: 1 }));
          render();
        })
        .catch(() => {})
    );
  }

  document.addEventListener('DOMContentLoaded', () => {
    const me = getCurrentUser();
    $('adWho').textContent = me.full_name;
    $('adTopName').textContent = me.full_name;
    $('adAvatar').innerHTML = me.avatar_url
      ? `<img src="${h(resolveImage(me.avatar_url))}" alt="" data-hide-on-error style="width:100%;height:100%;object-fit:cover;">`
      : h(initials(me.full_name));
    initAdminBell();
    document
      .querySelectorAll('.ad-item')
      .forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
    document.querySelectorAll('.ad-group-head').forEach((b) =>
      b.addEventListener('click', () => {
        const g = b.closest('.ad-group');
        g.classList.toggle('is-collapsed');
        b.setAttribute('aria-expanded', String(!g.classList.contains('is-collapsed')));
      })
    );
    $('adMenuBtn').onclick = () => document.body.classList.toggle('ad-open');
    $('adScrim').onclick = () => document.body.classList.remove('ad-open');
    $('adLogout').onclick = (e) => {
      e.preventDefault();
      logout();
    };
    window.addEventListener('hashchange', () => go(location.hash.replace('#', ''), false));
    go((location.hash || '#overview').replace('#', ''), false);
    api
      .get('/admin/dashboard')
      .then((r) => refreshBadges(r.data.totals))
      .catch(() => {});
  });
})();
