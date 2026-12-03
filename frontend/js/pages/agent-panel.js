(function () {
  'use strict';

  let agent = null;

  function verificationBanner() {
    if (!agent || agent.verification_status === 'verified' || agent.is_verified) return '';
    const st = agent.verification_status || 'unverified';
    const base = 'margin-bottom:1.25rem;background:#FEF3E2;border-color:#F5D9A8;color:#8f5f18;';
    if (st === 'pending') {
      return `<div class="form-error" style="${base}">Your verification request is being reviewed by an administrator.</div>`;
    }
    const note =
      st === 'rejected' && agent.verification_note
        ? ` Reason given: ${escapeHtml(agent.verification_note)}`
        : '';
    return `<div class="form-error" style="${base}display:flex;gap:.75rem;align-items:center;justify-content:space-between;flex-wrap:wrap;">
      <span>${st === 'rejected' ? 'Your last verification request was not approved.' + note : 'Your agent profile is not verified yet. A Verified badge builds trust with buyers.'}</span>
      <button type="button" class="btn btn-gold btn-sm" id="requestVerifyBtn">Request verification</button>
    </div>`;
  }

  async function loadOverview() {
    pane('overview').innerHTML = Charts.skeleton('dashboard');
    try {
      const [profileRes, propsRes, leadsRes, subRes] = await Promise.all([
        api.get('/agents/me').catch(() => null),
        api.get('/properties/mine').catch(() => ({ data: [] })),
        api.get('/inquiries').catch(() => ({ data: [] })),
        api.get('/subscriptions/me').catch(() => null),
      ]);

      agent = profileRes ? profileRes.data : null;
      const sub = subRes ? subRes.data : null;
      const props = propsRes.data || [];
      const leads = leadsRes.data || [];
      const C = Charts;
      const me = getCurrentUser() || {};

      setCount('listings', props.length);
      setCount('leads', leads.length);

      const count = (st) => props.filter((p) => st.includes(p.status)).length;
      const live = count(['approved']);
      const pending = count(['pending']);
      const closed = count(['sold', 'rented']);
      const other = props.length - live - pending - closed;
      const views = props.reduce((s, p) => s + Number(p.views || 0), 0);
      const newLeads = leads.filter((l) => l.status === 'new').length;

      // Leads per month, last 6 months
      const months = [];
      const now = new Date();
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        months.push({ month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, count: 0 });
      }
      leads.forEach((l) => {
        const m = months.find((x) => String(l.created_at || '').startsWith(x.month));
        if (m) m.count++;
      });

      const topProps = props
        .filter((p) => p.status === 'approved')
        .sort((a, b) => Number(b.views || 0) - Number(a.views || 0))
        .slice(0, 5);

      const planCard = sub
        ? `<div class="panel" style="padding:1.35rem;">
            <div class="card-head"><h2 class="panel-title" style="margin:0">My Plan</h2>
              <span class="nd-role" style="font-size:.7rem;">${escapeHtml(String(sub.name || 'Free').toUpperCase())}</span></div>
            ${C.meter('Active listings', Number(sub.active_listings || 0), sub.listing_limit)}
            ${C.meter('Featured boosts used', sub.boosts ? sub.boosts.used : 0, sub.boosts ? sub.boosts.total : 0, { suffix: 'this month' })}
            <p style="font-size:.78rem;color:#6B7280;margin:.2rem 0 .9rem;">${
              sub.pending_request
                ? '⏳ Your payment is under review by the admin.'
                : sub.is_paid && sub.plan_expires_at
                  ? `Valid until <b>${formatDate(sub.plan_expires_at)}</b>`
                  : 'Upgrade to list more properties and feature them on the home page.'
            }</p>
            <button type="button" class="btn btn-gold btn-sm" data-goto="subscription">${sub.is_paid ? 'Manage plan' : 'Upgrade plan'}</button>
          </div>`
        : '';

      pane('overview').innerHTML =
        verificationBanner() +
        `<div class="welcome">
          <div><div class="date">${escapeHtml(new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
            <h2>${C.greeting()}, ${escapeHtml(String(me.full_name || 'Agent').split(' ')[0])} 👋</h2>
            <p>${newLeads ? `You have <b style="color:#e0b46a">${newLeads} new lead${newLeads > 1 ? 's' : ''}</b> waiting for a reply.` : 'Here is how your listings are doing.'}</p></div>
          <div class="welcome-actions">
            <a href="add-property.html" class="primary">${C.icon('plus', 15)} Add Listing</a>
            <button type="button" data-goto="leads">${C.icon('mail', 15)} Leads</button>
            ${agent ? `<a href="agent-detail.html?id=${agent.id}">${C.icon('eye', 15)} Public profile</a>` : ''}
          </div>
        </div>
        <div class="kpi-grid">
          ${C.kpi({ icon: 'home', label: 'Live listings', value: formatNumber(live), color: 'bronze', sub: `${formatNumber(props.length)} total`, goto: 'listings' })}
          ${C.kpi({ icon: 'clock', label: 'Pending review', value: formatNumber(pending), color: 'slate', sub: pending ? 'Waiting for admin' : 'Nothing pending', goto: 'listings' })}
          ${C.kpi({ icon: 'mail', label: 'New leads', value: formatNumber(newLeads), color: 'teal', trend: C.trend(months), spark: months.map((m) => m.count), goto: 'leads' })}
          ${C.kpi({ icon: 'eye', label: 'Listing views', value: formatNumber(views), color: 'purple', sub: `${formatNumber(agent ? agent.profile_views : 0)} profile views` })}
        </div>
        <div class="dash-grid g-21">
          <div class="panel" style="padding:1.35rem;"><div class="card-head"><h2 class="panel-title" style="margin:0">Leads received</h2><small>Last 6 months</small></div>
            ${C.areaChart(months, { label: 'leads', color: '#2c7a7b', title: 'Leads per month' })}</div>
          ${planCard || `<div class="panel" style="padding:1.35rem;">${C.emptyState('wallet', 'No plan info', '')}</div>`}
        </div>
        <div class="dash-grid g-111">
          <div class="panel" style="padding:1.35rem;"><div class="card-head"><h2 class="panel-title" style="margin:0">Listing status</h2></div>
            ${
              props.length
                ? C.donut(
                    [
                      { label: 'Live', value: live, color: '#2f855a' },
                      { label: 'Pending', value: pending, color: '#b7791f' },
                      { label: 'Sold / Rented', value: closed, color: '#2c7a7b' },
                      { label: 'Other', value: other, color: '#9a968e' },
                    ],
                    { caption: 'Listings' }
                  )
                : C.emptyState('home', 'No listings yet', 'Add your first property to start getting leads.', { href: 'add-property.html', label: '+ Add Listing' })
            }</div>
          <div class="panel" style="padding:1.35rem;"><div class="card-head"><h2 class="panel-title" style="margin:0">Most viewed</h2></div>
            ${
              topProps.length
                ? `<ul class="rank-list">${topProps
                    .map(
                      (p, i) => `<li><span class="rank-no">#${i + 1}</span>
                    <a href="property-detail.html?id=${p.id}" class="thumb-row" style="min-width:0;flex:1"><img src="${escapeHtml(resolveImage(p.cover_image))}" alt="" data-fallback="assets/images/properties/property-1.jpg">
                    <span style="min-width:0"><span class="t" style="max-width:150px">${escapeHtml(p.title)}</span><small>${escapeHtml(formatPKR(p.price, p.purpose))}</small></span></a>
                    <span class="rank-val">${formatNumber(p.views || 0)}<small>views</small></span></li>`
                    )
                    .join('')}</ul>`
                : C.emptyState('eye', 'No live listings yet', 'Views will show here once a listing is approved.')
            }</div>
          <div class="panel" style="padding:1.35rem;"><div class="card-head"><h2 class="panel-title" style="margin:0">Latest leads</h2><button type="button" class="btn btn-outline btn-sm" data-goto="leads">View all</button></div>
            ${
              leads.length
                ? `<ul class="feed">${leads
                    .slice(0, 5)
                    .map(
                      (l) => `<li><span class="feed-ic ${l.status === 'new' ? 'teal' : 'slate'}">${C.icon('mail', 15)}</span>
                    <span class="feed-text" style="flex:1"><b>${escapeHtml(l.name)}</b> · ${escapeHtml(l.property_title || 'General inquiry')}
                    <span class="feed-time">${C.timeAgo(l.created_at)}</span></span>${pill(l.status)}</li>`
                    )
                    .join('')}</ul>`
                : C.emptyState('inbox', 'No leads yet', 'Buyers who contact you will appear here.')
            }</div>
        </div>`;

      pane('overview')
        .querySelectorAll('[data-goto]')
        .forEach((b) => {
          b.addEventListener('click', () =>
            document.querySelector(`.side-menu-item[data-tab="${b.dataset.goto}"]`).click()
          );
        });
    } catch (err) {
      paneError('overview', err.message);
    }
  }

  async function loadListings() {
    const el = pane('listings');
    paneLoading('listings');
    try {
      const [res, subRes] = await Promise.all([
        api.get('/properties/mine'),
        api.get('/subscriptions/me').catch(() => null),
      ]);
      const list = res.data || [];
      const sub = subRes ? subRes.data : null;
      setCount('listings', list.length);
      const featuredNow = list.filter((p) => p.is_featured).length;

      el.innerHTML =
        paneHeader(
          'My Listings',
          `${list.length} total`,
          '<a href="add-property.html" class="btn btn-gold btn-sm">+ Add Listing</a>'
        ) +
        (sub && sub.boosts
          ? `<div class="mini-stats">
              <span class="mini-stat"><span class="mi">★</span>Boosts left this month: <b>${sub.boosts.left} / ${sub.boosts.total}</b></span>
              <span class="mini-stat"><span class="mi">↑</span>Featured now: <b>${featuredNow}</b></span>
              <span class="mini-stat"><span class="mi">#</span>Plan: <b>${escapeHtml(sub.name || 'Free')}</b></span>
              ${sub.boosts.total ? '' : '<button type="button" class="btn btn-gold btn-sm" data-goto-plan>Upgrade to feature listings</button>'}
            </div>`
          : '') +
        (list.length
          ? dataTable(
              PROPERTY_HEADERS,
              list.map((p) =>
                propertyRow(p, { edit: true, remove: true, markSold: true, feature: true })
              )
            )
          : emptyState(
              'No listings yet',
              'List your first property.',
              '<a href="add-property.html" class="btn btn-gold">Add Listing</a>'
            ));

      wirePropertyActions(el, loadListings);
      const up = el.querySelector('[data-goto-plan]');
      if (up)
        up.addEventListener('click', () =>
          document.querySelector('.side-menu-item[data-tab="subscription"]').click()
        );
    } catch (err) {
      paneError('listings', err.message);
    }
  }

  const PIPELINE = [
    'new',
    'contacted',
    'visit_scheduled',
    'negotiation',
    'deal_closed',
    'cancelled',
  ];

  async function loadLeads() {
    const el = pane('leads');
    paneLoading('leads');
    try {
      const res = await api.get('/inquiries?limit=100');
      const list = res.data || [];
      setCount('leads', list.length);

      el.innerHTML =
        paneHeader('Leads', 'Move each inquiry forward through your pipeline.') +
        (list.length
          ? dataTable(
              ['From', 'Property', 'Message', 'Stage', 'Received'],
              list.map((l) => [
                {
                  label: 'From',
                  html: `<div style="text-align:left;">
                  <strong style="font-size:.85rem;">${escapeHtml(l.name)}</strong>
                  <div style="font-size:.74rem;color:#9A9690;">${escapeHtml(l.email)}${l.phone ? ' · ' + escapeHtml(l.phone) : ''}</div>
                </div>`,
                },
                {
                  label: 'Property',
                  html: l.property_id
                    ? `<a href="property-detail.html?id=${l.property_id}" class="link-accent">${escapeHtml(l.property_title || 'Property')}</a>`
                    : '<span style="color:#9A9690;">General</span>',
                },
                {
                  label: 'Message',
                  html: `<span style="color:#4A5568;font-size:.8rem;">${escapeHtml((l.message || '').slice(0, 60))}${(l.message || '').length > 60 ? '…' : ''}</span>`,
                },
                {
                  label: 'Stage',
                  html: `<select class="form-select" data-lead="${l.id}" style="padding:.35rem .5rem;font-size:.78rem;width:auto;min-width:145px;">
                  ${PIPELINE.map((s) => `<option value="${s}" ${l.status === s ? 'selected' : ''}>${titleCase(s)}</option>`).join('')}
                </select>`,
                },
                { label: 'Received', html: formatDate(l.created_at) },
              ])
            )
          : emptyState(
              'No leads yet',
              'When someone sends an inquiry on your listing, it will show up here.'
            ));

      el.querySelectorAll('[data-lead]').forEach((sel) => {
        sel.addEventListener('change', async () => {
          try {
            await api.put(`/inquiries/${sel.dataset.lead}`, { status: sel.value });
            showToast('Lead stage updated');
          } catch (err) {
            showToast(err.message, true);
            loadLeads();
          }
        });
      });
    } catch (err) {
      paneError('leads', err.message);
    }
  }

  const PAY_LABELS = { easypaisa: 'EasyPaisa', jazzcash: 'JazzCash', bank: 'Bank transfer', admin: 'Given by admin', plan: 'Plan boost' };
  const PAY_STATUS = {
    pending: ['pending', 'Under review'],
    success: ['approved', 'Approved'],
    failed: ['rejected', 'Rejected'],
  };
  const payPill = (st) => {
    const [cls, label] = PAY_STATUS[st] || [st, titleCase(st)];
    return `<span class="pill pill-${cls}">${escapeHtml(label)}</span>`;
  };
  const rs = (n) => 'Rs. ' + formatNumber(Number(n || 0));
  const banner = (color, bg, html) =>
    `<div style="background:${bg};border:1px solid ${color};border-radius:8px;padding:.9rem 1rem;margin-bottom:1rem;font-size:.85rem;line-height:1.6;color:#1A1A1A;">${html}</div>`;

  async function loadSubscription() {
    const el = pane('subscription');
    paneLoading('subscription');
    try {
      const [plansRes, mineRes, payRes] = await Promise.all([
        api.get('/subscriptions/plans'),
        api.get('/subscriptions/me').catch(() => ({ data: null })),
        api.get('/subscriptions/payment-info').catch(() => ({ data: { accounts: [] } })),
      ]);
      const plans = plansRes.data || [];
      const mine = mineRes.data;
      const accounts = (payRes.data && payRes.data.accounts) || [];
      const pending = mine && mine.pending_request;

      const usage =
        mine && mine.listing_limit !== null
          ? `${mine.active_listings} / ${mine.listing_limit} active listings used`
          : `${mine ? mine.active_listings : 0} active listings (unlimited)`;
      const boosts =
        mine && mine.boosts && mine.boosts.total
          ? `${mine.boosts.left} of ${mine.boosts.total} featured boost(s) left this month`
          : 'No featured boosts on this plan';

      let alerts = '';
      if (pending) {
        alerts += banner(
          '#E0B46A',
          '#FEF7EA',
          `<strong>Payment under review.</strong> You sent ${rs(pending.amount)} for the <strong>${escapeHtml(pending.plan_name || 'selected')}</strong> plan via ${escapeHtml(PAY_LABELS[pending.payment_method] || pending.payment_method || '—')} (TID <strong>${escapeHtml(pending.payment_reference || '—')}</strong>) on ${formatDate(pending.created_at)}. Your plan will be activated as soon as the admin verifies the receipt.
           <div style="margin-top:.5rem;"><button type="button" class="btn btn-outline btn-sm" id="subCancel">Cancel request</button></div>`
        );
      }
      if (mine && mine.last_rejected) {
        alerts += banner(
          '#E5A3A3',
          '#FDF1F1',
          `<strong>Your last payment (${escapeHtml(mine.last_rejected.plan_name || 'plan')}, TID ${escapeHtml(mine.last_rejected.payment_reference || '—')}) was not approved.</strong><br>Reason: ${escapeHtml(mine.last_rejected.note || 'Not given')}. You can submit a new payment below.`
        );
      }
      if (mine && mine.expired_plan) {
        alerts += banner(
          '#E5A3A3',
          '#FDF1F1',
          `<strong>Your ${escapeHtml(mine.expired_plan)} plan has expired.</strong> You are now on the ${escapeHtml(mine.name)} plan. Renew below to get your limits back.`
        );
      }

      el.innerHTML =
        paneHeader(
          'My Plan',
          'Pay for a plan by EasyPaisa, JazzCash or bank transfer, upload the receipt, and it is activated after admin approval.'
        ) +
        alerts +
        (mine
          ? `<div class="panel" style="padding:1.35rem;margin-bottom:1.25rem;border-top:2px solid #B7791F;">
          <div class="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <p style="font-size:.72rem;font-weight:700;letter-spacing:.06em;color:#9A9690;">CURRENT PLAN</p>
              <p style="font-weight:800;font-size:1.3rem;color:#1A1A1A;">${escapeHtml(mine.name || 'Free')}</p>
              <p style="font-size:.82rem;color:#6B7280;margin-top:2px;">${escapeHtml(usage)}</p>
              <p style="font-size:.82rem;color:#6B7280;">${escapeHtml(boosts)}</p>
            </div>
            <div style="text-align:right;">
              <p style="font-size:.78rem;color:#6B7280;">${mine.is_paid ? 'Valid until' : 'Expiry'}</p>
              <p style="font-weight:700;font-size:.9rem;">${mine.is_paid && mine.plan_expires_at ? formatDate(mine.plan_expires_at) : 'Never (free plan)'}</p>
            </div>
          </div>
        </div>`
          : '') +
        `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" style="margin-bottom:1.25rem;">
          ${plans
            .map((p) => {
              const current = mine && mine.code === p.code;
              const paid = Number(p.price_pkr) > 0;
              const label = current ? (paid ? 'Renew ' + p.name : 'Current plan') : 'Choose ' + p.name;
              const disabled = (current && !paid) || (pending && paid);
              return `<div class="panel" style="padding:1.25rem;${current ? 'border:2px solid #B7791F;' : ''}">
              <p style="font-weight:800;font-size:1.05rem;color:#1A1A1A;">${escapeHtml(p.name)}</p>
              <p style="color:#B7791F;font-weight:800;font-size:1.4rem;margin:.3rem 0 .75rem;">
                ${paid ? rs(p.price_pkr) : 'Free'}
                ${paid ? `<span style="font-size:.72rem;color:#9A9690;font-weight:600;">/ ${p.billing_cycle_days === 30 ? 'month' : p.billing_cycle_days + ' days'}</span>` : ''}
              </p>
              ${p.description ? `<p style="font-size:.78rem;color:#6B7280;margin:-.4rem 0 .75rem;line-height:1.5;">${escapeHtml(p.description)}</p>` : ''}
              <ul style="font-size:.8rem;color:#4A5568;line-height:1.9;margin-bottom:1rem;">
                <li>${p.listing_limit === null ? 'Unlimited listings' : p.listing_limit + ' active listings'}</li>
                <li>${p.featured_credits ? p.featured_credits + ' featured boost' + (p.featured_credits === 1 ? '' : 's') + ' / month' : 'No featured boosts'}</li>
                ${(p.features || []).map((f) => `<li>${escapeHtml(f)}</li>`).join('')}
              </ul>
              <button type="button" class="btn ${current && !paid ? 'btn-outline' : 'btn-gold'} btn-block"
                      data-plan="${escapeHtml(p.code)}" ${disabled ? 'disabled' : ''}>
                ${escapeHtml(label)}
              </button>
            </div>`;
            })
            .join('')}
        </div>` +
        (mine && mine.transactions && mine.transactions.length
          ? `<div style="margin-top:1.25rem;">
              <h3 style="font-weight:700;font-size:.95rem;margin-bottom:.75rem;">Payment history</h3>
              ${dataTable(
                ['Item', 'Amount', 'Method', 'TID', 'Status', 'Date'],
                mine.transactions.map((t) => [
                  {
                    label: 'Item',
                    html:
                      t.type === 'subscription'
                        ? escapeHtml((t.plan_name || 'Plan') + ' plan')
                        : 'Featured boost',
                  },
                  { label: 'Amount', html: Number(t.amount) ? rs(t.amount) : '—' },
                  { label: 'Method', html: escapeHtml(PAY_LABELS[t.payment_method] || '—') },
                  { label: 'TID', html: escapeHtml(t.payment_reference || '—') },
                  {
                    label: 'Status',
                    html:
                      payPill(t.status) +
                      (t.status === 'failed' && t.note
                        ? `<div style="font-size:.72rem;color:#9A9690;margin-top:2px;">${escapeHtml(t.note)}</div>`
                        : ''),
                  },
                  { label: 'Date', html: formatDate(t.created_at) },
                ])
              )}
            </div>`
          : '');

      const cancel = document.getElementById('subCancel');
      if (cancel)
        cancel.addEventListener('click', async () => {
          const ok = await confirmDialog(
            'Cancel this payment request?',
            'Only do this if you made a mistake. If you already sent the money, keep the request so the admin can approve it.',
            'Cancel request'
          );
          if (!ok) return;
          try {
            const res = await api.del('/subscriptions/request');
            showToast(res.message || 'Request cancelled');
            loadSubscription();
          } catch (err) {
            showToast(err.message, true);
          }
        });

      el.querySelectorAll('[data-plan]').forEach((b) => {
        b.addEventListener('click', async () => {
          const plan = plans.find((p) => p.code === b.dataset.plan);
          if (!plan) return;
          if (Number(plan.price_pkr) === 0) {
            const ok = await confirmDialog(
              `Switch to the ${plan.name} plan?`,
              'Your current paid plan (if any) will end now and you will move to the free limits.',
              'Switch'
            );
            if (!ok) return;
            try {
              const res = await api.post('/subscriptions/subscribe', { plan_code: plan.code });
              showToast(res.message || 'Plan updated');
              loadSubscription();
            } catch (err) {
              showToast(err.message, true);
            }
            return;
          }
          openPaymentModal(plan, accounts);
        });
      });
    } catch (err) {
      paneError('subscription', err.message);
    }
  }

  function openPaymentModal(plan, accounts) {
    const acc = accounts.length
      ? accounts
          .map(
            (a) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:.75rem;border:1px solid #E8E5DF;border-radius:7px;padding:.6rem .8rem;">
              <div><div style="font-weight:700;font-size:.85rem;">${escapeHtml(a.method)}</div>
              <div style="font-size:.78rem;color:#6B7280;">${escapeHtml(a.title)}</div></div>
              <div style="font-weight:800;letter-spacing:.04em;">${escapeHtml(a.number)}</div></div>`
          )
          .join('')
      : '<p class="form-hint">Payment account details are not set up yet. Please contact the admin.</p>';

    const root = openModal(
      `Buy the ${plan.name} plan`,
      `<div style="font-size:.85rem;color:#4A5568;line-height:1.6;">
        <p style="margin-bottom:.6rem;"><strong>Step 1.</strong> Send <strong style="color:#B7791F;">${rs(plan.price_pkr)}</strong> to one of these accounts:</p>
        <div style="display:grid;gap:.5rem;margin-bottom:1rem;">${acc}</div>
        <p style="margin-bottom:.6rem;"><strong>Step 2.</strong> Fill in the details and upload the screenshot of your payment receipt.</p>
      </div>
      <form id="payForm" class="flex flex-col gap-3" novalidate>
        <div class="form-grid form-grid-2">
          <div><label class="form-label" for="payMethod">PAID WITH</label>
            <select class="form-select" id="payMethod" required>
              <option value="easypaisa">EasyPaisa</option>
              <option value="jazzcash">JazzCash</option>
              <option value="bank">Bank transfer</option>
            </select></div>
          <div><label class="form-label" for="payTid">TRANSACTION ID (TID)</label>
            <input class="form-input" id="payTid" maxlength="40" required placeholder="e.g. 41829375061" /></div>
        </div>
        <div><label class="form-label" for="payReceipt">PAYMENT RECEIPT (SCREENSHOT)</label>
          <input type="file" class="form-input" id="payReceipt" accept="image/jpeg,image/png,image/webp" required />
          <p class="form-hint">JPG, PNG or WebP, up to 5 MB. Make sure the amount, date and TID are visible.</p>
          <img id="payPreview" alt="Receipt preview" style="display:none;max-height:220px;margin-top:.5rem;border-radius:6px;border:1px solid #E8E5DF;" /></div>
        <div id="payErr" class="form-error" style="display:none;"></div>
      </form>`,
      `<button type="button" class="btn btn-outline" data-close>Cancel</button>
       <button type="button" class="btn btn-gold" id="paySubmit">Submit for approval</button>`
    );

    const fileInput = root.querySelector('#payReceipt');
    const preview = root.querySelector('#payPreview');
    fileInput.addEventListener('change', () => {
      const f = fileInput.files[0];
      if (!f) return (preview.style.display = 'none');
      const reader = new FileReader();
      reader.onload = () => {
        preview.src = reader.result;
        preview.style.display = 'block';
      };
      reader.readAsDataURL(f);
    });

    const err = root.querySelector('#payErr');
    const btn = root.querySelector('#paySubmit');
    btn.addEventListener('click', async () => {
      err.style.display = 'none';
      const tid = root.querySelector('#payTid').value.trim();
      const f = fileInput.files[0];
      const show = (m) => {
        err.textContent = m;
        err.style.display = 'block';
      };
      if (!/^[A-Za-z0-9\-]{4,40}$/.test(tid))
        return show('Enter the Transaction ID (TID) from your payment SMS or app.');
      if (!f) return show('Please choose the screenshot of your payment receipt.');
      if (f.size > 5 * 1024 * 1024) return show('The receipt image must be smaller than 5 MB.');

      const fd = new FormData();
      fd.append('plan_code', plan.code);
      fd.append('payment_method', root.querySelector('#payMethod').value);
      fd.append('payment_reference', tid);
      fd.append('receipt', f);
      btn.disabled = true;
      btn.textContent = 'Submitting…';
      try {
        const res = await api.post('/subscriptions/subscribe', fd);
        closeModal();
        showToast(res.message || 'Payment submitted for review');
        loadSubscription();
      } catch (e) {
        show(e.message);
        btn.disabled = false;
        btn.textContent = 'Submit for approval';
      }
    });
  }

  async function loadReviews() {
    const el = pane('reviews');
    paneLoading('reviews');
    try {
      if (!agent) {
        const res = await api.get('/agents/me');
        agent = res.data;
      }
      const res = await api.get(`/agents/${agent.id}/reviews`);
      const list = res.data || [];
      setCount('reviews', list.length);

      el.innerHTML =
        paneHeader('Reviews', `Average rating ${Number(agent.rating || 0).toFixed(1)} / 5`) +
        (list.length
          ? list
              .map(
                (r) => `<div class="panel" style="padding:1.1rem;margin-bottom:.75rem;">
              <div class="flex items-center justify-between">
                <strong style="font-size:.88rem;">${escapeHtml(r.reviewer_name || 'User')}</strong>
                <span style="color:#B7791F;">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span>
              </div>
              <p style="color:#4A5568;font-size:.84rem;line-height:1.7;margin-top:.4rem;">${escapeHtml(r.comment || '')}</p>
              <p class="form-hint">${formatDate(r.created_at)}</p>
            </div>`
              )
              .join('')
          : emptyState('No reviews yet', 'Client reviews will appear on your public profile.'));
    } catch (err) {
      paneError('reviews', err.message);
    }
  }

  async function loadProfile() {
    const el = pane('profile');
    paneLoading('profile');
    try {
      const [meRes, agentRes, citiesRes] = await Promise.all([
        api.get('/auth/me'),
        api.get('/agents/me'),
        api.get('/cities').catch(() => ({ data: [] })),
      ]);
      const me = meRes.data;
      agent = agentRes.data;
      localStorage.setItem('ags_user', JSON.stringify(me));

      el.innerHTML =
        paneHeader('Agent Profile', 'This information appears on your public profile.') +
        `
        <div class="panel" style="padding:1.35rem;margin-bottom:1.25rem;">
          <h2 class="panel-title">Profile Picture</h2>
          <div class="flex gap-4 items-center" style="flex-wrap:wrap;">
            <div id="avatarPreview">${avatarHtml(me, 84)}</div>
            <div>
              <input type="file" id="avatarFile" accept="image/jpeg,image/png,image/webp" style="display:none;" />
              <div class="flex gap-2 flex-wrap">
                <button type="button" class="btn btn-primary btn-sm" id="avatarPick">Upload photo</button>
                ${me.avatar_url ? '<button type="button" class="btn btn-outline btn-sm" id="avatarRemove">Remove</button>' : ''}
              </div>
              <p class="form-hint">JPG, PNG or WebP, up to 2 MB. A clear, front-facing photo works best.</p>
            </div>
          </div>
        </div>

        <div class="panel" style="padding:1.35rem;margin-bottom:1.25rem;">
          <form class="flex flex-col gap-4" id="agentForm">
            <div class="form-grid form-grid-2">
              <div>
                <label class="form-label" for="aAgency">AGENCY NAME</label>
                <input type="text" class="form-input" id="aAgency" value="${escapeHtml(agent.agency_name || '')}" placeholder="e.g. Thatta Estates" />
              </div>
              <div>
                <label class="form-label" for="aCity">CITY</label>
                <select class="form-select" id="aCity">
                  <option value="">Select city</option>
                  ${(citiesRes.data || [])
                    .map(
                      (c) =>
                        `<option value="${c.id}" ${String(c.id) === String(agent.city_id) ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
                    )
                    .join('')}
                </select>
              </div>
            </div>
            <div>
              <label class="form-label" for="aExp">EXPERIENCE (YEARS)</label>
              <input type="number" class="form-input" id="aExp" min="0" max="60" value="${agent.experience_years || 0}" />
            </div>
            <div>
              <label class="form-label" for="aBio">BIO</label>
              <textarea class="form-textarea" id="aBio" rows="4" placeholder="Write a little about yourself...">${escapeHtml(agent.bio || '')}</textarea>
            </div>
            <div id="agentMsg" style="display:none;"></div>
            <button type="submit" class="btn btn-gold" style="align-self:flex-start;">Save Agent Profile</button>
          </form>
        </div>

        <div class="panel" style="padding:1.35rem;margin-bottom:1.25rem;">
          <h2 class="panel-title">Contact Details</h2>
          <form class="flex flex-col gap-4" id="contactDetailsForm">
            <div class="form-grid form-grid-2">
              <div>
                <label class="form-label" for="uName">FULL NAME</label>
                <input type="text" class="form-input" id="uName" value="${escapeHtml(me.full_name || '')}" />
              </div>
              <div>
                <label class="form-label" for="uPhone">PHONE</label>
                <input type="tel" class="form-input" id="uPhone" value="${escapeHtml(me.phone || '')}" />
              </div>
            </div>
            <div>
              <label class="form-label" for="uWhats">WHATSAPP</label>
              <input type="tel" class="form-input" id="uWhats" value="${escapeHtml(me.whatsapp || '')}" />
              <p class="form-hint">Buyers who tap "WhatsApp Agent" will message this number.</p>
            </div>
            <div id="contactMsg" style="display:none;"></div>
            <button type="submit" class="btn btn-primary" style="align-self:flex-start;">Save Contact Details</button>
          </form>
        </div>

        <div class="panel" style="padding:1.35rem;">
          <h2 class="panel-title">Session</h2>
          <div class="flex gap-2 flex-wrap">
            <a href="agent-detail.html?id=${agent.id}" class="btn btn-outline">View Public Profile</a>
            <button type="button" class="btn btn-danger" id="logoutBtn">Logout</button>
          </div>
        </div>`;

      const fileInput = document.getElementById('avatarFile');
      document.getElementById('avatarPick').addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', async () => {
        const f = fileInput.files[0];
        if (!f) return;
        if (f.size > 2 * 1024 * 1024) {
          showToast('The image must be 2 MB or smaller.', true);
          fileInput.value = '';
          return;
        }
        const fd = new FormData();
        fd.append('avatar', f);
        try {
          const r = await api.post('/agents/me/avatar', fd);
          me.avatar_url = r.data.avatar_url;
          localStorage.setItem('ags_user', JSON.stringify(me));
          showToast('Profile picture updated');
          loadProfile();
        } catch (err) {
          showToast(err.message, true);
        }
      });
      const rm = document.getElementById('avatarRemove');
      if (rm)
        rm.addEventListener('click', async () => {
          try {
            await api.del('/agents/me/avatar');
            me.avatar_url = null;
            localStorage.setItem('ags_user', JSON.stringify(me));
            showToast('Profile picture removed');
            loadProfile();
          } catch (err) {
            showToast(err.message, true);
          }
        });

      document.getElementById('agentForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const msg = document.getElementById('agentMsg');
        try {
          await api.put(`/agents/${agent.id}`, {
            agency_name: document.getElementById('aAgency').value.trim(),
            bio: document.getElementById('aBio').value.trim(),
            experience_years: Number(document.getElementById('aExp').value) || 0,
            city_id: document.getElementById('aCity').value || null,
          });
          msg.className = 'form-success';
          msg.textContent = 'Agent profile saved.';
          msg.style.display = 'block';
          showToast('Profile updated');
        } catch (err) {
          msg.className = 'form-error';
          msg.textContent = err.message;
          msg.style.display = 'block';
        }
      });

      document.getElementById('contactDetailsForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const msg = document.getElementById('contactMsg');
        try {
          const upd = await api.put('/auth/me', {
            full_name: document.getElementById('uName').value.trim(),
            phone: document.getElementById('uPhone').value.trim(),
            whatsapp: document.getElementById('uWhats').value.trim(),
          });
          localStorage.setItem('ags_user', JSON.stringify(upd.data));
          msg.className = 'form-success';
          msg.textContent = 'Contact details saved.';
          msg.style.display = 'block';
          showToast('Contact details updated');
        } catch (err) {
          msg.className = 'form-error';
          msg.textContent = err.message;
          msg.style.display = 'block';
        }
      });

      document.getElementById('logoutBtn').addEventListener('click', logout);
    } catch (err) {
      paneError('profile', err.message);
    }
  }

  const LOADERS = {
    overview: loadOverview,
    listings: loadListings,
    leads: loadLeads,
    subscription: loadSubscription,
    reviews: loadReviews,
    profile: loadProfile,
    bookings: () => AppFeatures.loadBookings('bookings'),
    visits: () => AppFeatures.loadVisits('visits'),
    messages: () => AppFeatures.loadMessages('messages'),
  };

  document.addEventListener('DOMContentLoaded', function () {
    if (!requireLogin(['agent', 'admin'])) return;
    const user = getCurrentUser();
    document.getElementById('panelSub').textContent =
      `Hi ${(user.full_name || '').split(' ')[0]} — here are your listings, leads, bookings and messages.`;
    initTabs((key) => {
      if (key !== 'messages') AppFeatures.stopPolling();
      if (LOADERS[key]) LOADERS[key]();
    });
    AppFeatures.primeCounts({ bookings: 'bookings', visits: 'visits', messages: 'messages' });
  });

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('#requestVerifyBtn');
    if (!btn) return;
    btn.disabled = true;
    try {
      const r = await api.post('/agents/me/verification-request', {});
      showToast(r.message || 'Verification request sent');
      if (agent) agent.verification_status = 'pending';
      btn.closest('.form-error').innerHTML =
        'Your verification request is being reviewed by an administrator.';
    } catch (err) {
      showToast(err.message, true);
      btn.disabled = false;
    }
  });
})();
