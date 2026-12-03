(function () {
  'use strict';

  let me = null;
  const cache = {};

  async function loadOverview() {
    const el = pane('overview');
    el.innerHTML = Charts.skeleton('dashboard');
    try {
      const [props, favs, inq, notifs] = await Promise.all([
        (canListProperty(me || getCurrentUser())
          ? api.get('/properties/mine')
          : Promise.resolve({ data: [] })
        ).catch(() => ({ data: [] })),
        api.get('/favorites').catch(() => ({ data: [] })),
        api.get('/inquiries/mine').catch(() => ({ data: [] })),
        api.get('/notifications').catch(() => ({ data: [] })),
      ]);

      cache.properties = props.data || [];
      cache.favorites = favs.data || [];
      cache.inquiries = inq.data || [];
      cache.notifications = notifs.data || [];

      if (document.getElementById('count_properties'))
        setCount('properties', cache.properties.length);
      setCount('favorites', cache.favorites.length);
      setCount('inquiries', cache.inquiries.length);
      setCount('notifications', cache.notifications.filter((n) => !n.is_read).length);

      const buyer = !canListProperty(me || getCurrentUser());
      const live = cache.properties.filter((p) => p.status === 'approved').length;
      const pending = cache.properties.filter((p) => p.status === 'pending').length;
      const views = cache.properties.reduce((s, p) => s + Number(p.views || 0), 0);
      const unread = cache.notifications.filter((n) => !n.is_read).length;

      const C = Charts;
      const user = me || getCurrentUser() || {};
      const savedPreview = cache.favorites.slice(0, 4);
      const kpis = buyer
        ? [
            C.kpi({ icon: 'heart', label: 'Saved properties', value: formatNumber(cache.favorites.length), color: 'rust', goto: 'favorites' }),
            C.kpi({ icon: 'mail', label: 'Inquiries sent', value: formatNumber(cache.inquiries.length), color: 'teal', goto: 'inquiries' }),
            C.kpi({ icon: 'bell', label: 'Unread notifications', value: formatNumber(unread), color: 'bronze', goto: 'notifications' }),
          ]
        : [
            C.kpi({ icon: 'home', label: 'My listings', value: formatNumber(cache.properties.length), color: 'bronze', goto: 'properties' }),
            C.kpi({ icon: 'check', label: 'Live', value: formatNumber(live), color: 'green', goto: 'properties' }),
            C.kpi({ icon: 'clock', label: 'Awaiting approval', value: formatNumber(pending), color: 'slate', goto: 'properties' }),
            C.kpi({ icon: 'eye', label: 'Total views', value: formatNumber(views), color: 'purple' }),
          ];

      el.innerHTML =
        `<div class="welcome">
          <div><div class="date">${escapeHtml(new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
            <h2>${C.greeting()}, ${escapeHtml(String(user.full_name || 'there').split(' ')[0])} 👋</h2>
            <p>${buyer ? 'Find your next home in Thatta, Makli and Gharo.' : 'Manage your properties and see how they are doing.'}</p></div>
          <div class="welcome-actions">
            ${canListProperty(user) ? `<a href="add-property.html" class="primary">${C.icon('plus', 15)} Add Property</a>` : ''}
            <a href="properties.html" class="${canListProperty(user) ? '' : 'primary'}">${C.icon('search', 15)} Browse Properties</a>
            <button type="button" data-goto="profile">${C.icon('cog', 15)} Edit Profile</button>
          </div>
        </div>` +
        `<div class="kpi-grid" ${buyer ? 'style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))"' : ''}>${kpis.join('')}</div>` +
        (!buyer && pending
          ? `<div class="form-success" style="margin-bottom:1.25rem;background:#FEF3E2;border-color:#F5D9A8;color:#8f5f18;">
            ${pending} ${pending > 1 ? 'listings are' : 'listing is'} awaiting admin approval.
          </div>`
          : '') +
        `<div class="panel" style="padding:1.35rem;margin-bottom:1.25rem;">
          <div class="card-head"><h2 class="panel-title" style="margin:0">Saved properties</h2>
            ${cache.favorites.length > 4 ? '<button type="button" class="btn btn-outline btn-sm" data-goto="favorites">View all</button>' : ''}</div>
          ${
            savedPreview.length
              ? `<div class="card-grid card-grid-4">${savedPreview.map((p) => propertyCardHtml(p)).join('')}</div>`
              : C.emptyState('heart', 'No saved properties yet', 'Tap the heart on any listing to save it here.', { href: 'properties.html', label: 'Browse Properties' })
          }
        </div>` +
        `<div class="panel" style="padding:1.35rem;">
          <div class="card-head"><h2 class="panel-title" style="margin:0">Recent activity</h2></div>
          ${
            cache.notifications.length
              ? cache.notifications.slice(0, 5).map(notifRow).join('')
              : C.emptyState('bell', 'No activity yet', 'Updates about your inquiries and saved properties will appear here.')
          }
        </div>`;
      wireFavoriteHearts(el);

      el.querySelectorAll('[data-goto]').forEach((b) => {
        b.addEventListener('click', () => {
          document.querySelector(`.side-menu-item[data-tab="${b.dataset.goto}"]`).click();
        });
      });
    } catch (err) {
      paneError('overview', err.message);
    }
  }

  async function loadProperties() {
    const el = pane('properties');
    paneLoading('properties');
    try {
      const res = await api.get('/properties/mine');
      const list = res.data || [];
      cache.properties = list;
      setCount('properties', list.length);

      el.innerHTML =
        paneHeader(
          'My Properties',
          `${list.length} listing${list.length === 1 ? '' : 's'}`,
          canListProperty(getCurrentUser())
            ? '<a href="add-property.html" class="btn btn-gold btn-sm">+ Add Property</a>'
            : ''
        ) +
        (list.length
          ? dataTable(
              PROPERTY_HEADERS,
              list.map((p) => propertyRow(p, { edit: true, remove: true, markSold: true }))
            )
          : emptyState(
              'No listings yet',
              canListProperty(getCurrentUser())
                ? 'List your first property — it only takes a couple of minutes.'
                : 'Buyer accounts can browse, save and send inquiries.',
              canListProperty(getCurrentUser())
                ? '<a href="add-property.html" class="btn btn-gold">Add Property</a>'
                : '<a href="properties.html" class="btn btn-gold">Browse Properties</a>'
            ));

      const rejected = list.filter((p) => p.status === 'rejected' && p.rejection_reason);
      if (rejected.length) {
        el.insertAdjacentHTML(
          'beforeend',
          `<div class="panel" style="padding:1.1rem;margin-top:1rem;border-left:3px solid #B42318;">
            <h3 style="font-weight:700;font-size:.9rem;margin-bottom:.6rem;">Why some listings were rejected</h3>
            ${rejected
              .map(
                (
                  p
                ) => `<p style="font-size:.83rem;color:#4A5568;line-height:1.7;margin-bottom:.4rem;">
              <strong>${escapeHtml(p.title)}:</strong> ${escapeHtml(p.rejection_reason)}</p>`
              )
              .join('')}
          </div>`
        );
      }

      wirePropertyActions(el, loadProperties);
    } catch (err) {
      paneError('properties', err.message);
    }
  }

  async function loadFavorites() {
    const el = pane('favorites');
    paneLoading('favorites');
    try {
      const res = await api.get('/favorites');
      const list = res.data || [];
      cache.favorites = list;
      setCount('favorites', list.length);

      el.innerHTML =
        paneHeader('Favourites', 'Listings you have saved.') +
        (list.length
          ? `<div class="card-grid">${list.map((p) => propertyCardHtml(p)).join('')}</div>`
          : emptyState(
              'No favourites yet',
              'Tap the heart icon on any listing to save it here.',
              '<a href="properties.html" class="btn btn-gold">Browse Properties</a>'
            ));

      wireFavoriteHearts(el);
    } catch (err) {
      paneError('favorites', err.message);
    }
  }

  async function loadInquiries() {
    const el = pane('inquiries');
    paneLoading('inquiries');
    try {
      const res = await api.get('/inquiries/mine');
      const list = res.data || [];
      cache.inquiries = list;
      setCount('inquiries', list.length);

      el.innerHTML =
        paneHeader('My Inquiries', 'Messages you have sent to owners and agents.') +
        (list.length
          ? dataTable(
              ['Property', 'Message', 'Status', 'Sent'],
              list.map((i) => [
                {
                  label: 'Property',
                  html: i.property_id
                    ? `<a href="property-detail.html?id=${i.property_id}" class="link-accent">${escapeHtml(i.property_title || 'Property')}</a>`
                    : '<span style="color:#9A9690;">General message</span>',
                },
                {
                  label: 'Message',
                  html: `<span style="color:#4A5568;">${escapeHtml((i.message || '').slice(0, 70))}${(i.message || '').length > 70 ? '…' : ''}</span>`,
                },
                { label: 'Status', html: pill(i.status) },
                { label: 'Sent', html: formatDate(i.created_at) },
              ])
            )
          : emptyState(
              'No inquiries yet',
              'Send a message from any property\'s "Send Inquiry" form.',
              '<a href="properties.html" class="btn btn-gold">Browse Properties</a>'
            ));
    } catch (err) {
      paneError('inquiries', err.message);
    }
  }

  async function loadSearches() {
    const el = pane('searches');
    paneLoading('searches');
    try {
      const res = await api.get('/saved-searches');
      const list = res.data || [];
      setCount('searches', list.length);

      el.innerHTML =
        paneHeader('Saved Searches', 'Re-run the same filters with one tap.') +
        (list.length
          ? dataTable(
              ['Search', 'Filters', 'Saved', 'Actions'],
              list.map((s) => {
                const params = new URLSearchParams();
                if (s.purpose) params.set('purpose', s.purpose);
                if (s.property_type) params.set('type', s.property_type);
                if (s.city_slug) params.set('city', s.city_slug);
                if (s.min_price) params.set('min_price', s.min_price);
                if (s.max_price) params.set('max_price', s.max_price);
                if (s.beds) params.set('beds', s.beds);

                const bits = [
                  s.purpose ? titleCase(s.purpose) : null,
                  s.property_type ? titleCase(s.property_type) : null,
                  s.city_name || null,
                  s.min_price || s.max_price
                    ? `${formatPKR(s.min_price || 0)} – ${s.max_price ? formatPKR(s.max_price) : 'any'}`
                    : null,
                  s.beds ? `${s.beds}+ beds` : null,
                ].filter(Boolean);

                return [
                  { label: 'Search', html: `<strong>${escapeHtml(s.label)}</strong>` },
                  {
                    label: 'Filters',
                    html: `<span style="color:#6B7280;font-size:.8rem;">${escapeHtml(bits.join(' · ') || 'All properties')}</span>`,
                  },
                  { label: 'Saved', html: formatDate(s.created_at) },
                  {
                    label: 'Actions',
                    html: `<div class="cell-actions">
                    <a href="properties.html?${params.toString()}" class="btn btn-outline btn-sm">Run</a>
                    <button type="button" class="btn btn-danger btn-sm" data-del-search="${s.id}">Delete</button>
                  </div>`,
                  },
                ];
              })
            )
          : emptyState(
              'No saved searches yet',
              'Set filters on the Properties page and tap "Save this search".',
              '<a href="properties.html" class="btn btn-gold">Search Properties</a>'
            ));

      el.querySelectorAll('[data-del-search]').forEach((b) => {
        b.addEventListener('click', async () => {
          const ok = await confirmDialog(
            'Delete saved search?',
            'This search will be removed from your list.'
          );
          if (!ok) return;
          try {
            await api.del(`/saved-searches/${b.dataset.delSearch}`);
            showToast('Saved search deleted');
            loadSearches();
          } catch (err) {
            showToast(err.message, true);
          }
        });
      });
    } catch (err) {
      paneError('searches', err.message);
    }
  }

  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('.notif [data-nid]');
    if (a) markNotificationRead(a.dataset.nid);
  });

  function notifRow(n) {
    return `<div class="notif${n.is_read ? '' : ' unread'}" style="margin-bottom:.6rem;">
      ${n.is_read ? '' : '<span class="dot"></span>'}
      <div style="flex:1;min-width:0;">
        <div class="flex items-center justify-between gap-2">
          <strong style="font-size:.86rem;color:#1A1A1A;">${escapeHtml(n.title)}</strong>
          <span style="font-size:.72rem;color:#9A9690;white-space:nowrap;">${formatDate(n.created_at)}</span>
        </div>
        <p style="color:#4A5568;font-size:.82rem;line-height:1.6;margin-top:2px;">${escapeHtml(n.message)}</p>
        ${notificationLink(n) ? `<a href="${notificationLink(n)}" data-nid="${n.id}" class="link-accent" style="font-size:.78rem;">${n.related_property_id && !/#/.test(notificationLink(n)) ? 'View property' : 'Open'} →</a>` : ''}
      </div>
    </div>`;
  }

  async function loadNotifications() {
    const el = pane('notifications');
    paneLoading('notifications');
    try {
      const res = await api.get('/notifications');
      const list = res.data || [];
      const unread = list.filter((n) => !n.is_read).length;
      setCount('notifications', unread);

      el.innerHTML =
        paneHeader(
          'Notifications',
          `${unread} unread`,
          unread
            ? '<button type="button" class="btn btn-outline btn-sm" id="markAll">Mark all read</button>'
            : ''
        ) +
        (list.length
          ? list.map(notifRow).join('')
          : emptyState(
              'No notifications yet',
              "You'll see updates here when a listing is approved or a new inquiry arrives."
            ));

      const btn = document.getElementById('markAll');
      if (btn)
        btn.addEventListener('click', async () => {
          try {
            await api.put('/notifications/read-all', {});
            showToast('All notifications marked as read');
            loadNotifications();
          } catch (err) {
            showToast(err.message, true);
          }
        });
    } catch (err) {
      paneError('notifications', err.message);
    }
  }

  async function loadProfile() {
    const el = pane('profile');
    paneLoading('profile');
    try {
      const res = await api.get('/auth/me');
      me = res.data;
      localStorage.setItem('ags_user', JSON.stringify(me));

      el.innerHTML =
        paneHeader('Profile', 'Update your details and password here.') +
        `
        <div class="panel" style="padding:1.35rem;margin-bottom:1.25rem;">
          <div class="flex items-center gap-3" style="margin-bottom:1.25rem;">
            <div class="agent-avatar" style="width:56px;height:56px;font-size:1.1rem;">${initials(me.full_name)}</div>
            <div>
              <p style="font-weight:800;font-size:1rem;color:#1A1A1A;">${escapeHtml(me.full_name)}</p>
              <p style="font-size:.8rem;color:#6B7280;">${escapeHtml(me.email)} · ${pill(me.role)}</p>
              <p style="font-size:.74rem;color:#9A9690;margin-top:2px;">Member since ${formatDate(me.created_at)}</p>
            </div>
          </div>

          <form class="flex flex-col gap-4" id="profileForm">
            <div class="form-grid form-grid-2">
              <div>
                <label class="form-label" for="pName">FULL NAME</label>
                <input type="text" class="form-input" id="pName" value="${escapeHtml(me.full_name || '')}" />
              </div>
              <div>
                <label class="form-label" for="pEmail">EMAIL</label>
                <input type="email" class="form-input" id="pEmail" value="${escapeHtml(me.email || '')}" disabled />
                <p class="form-hint">Contact an admin to change your email.</p>
              </div>
            </div>
            <div class="form-grid form-grid-2">
              <div>
                <label class="form-label" for="pPhone">PHONE</label>
                <input type="tel" class="form-input" id="pPhone" value="${escapeHtml(me.phone || '')}" placeholder="+92 300 0000000" />
              </div>
              <div>
                <label class="form-label" for="pWhats">WHATSAPP</label>
                <input type="tel" class="form-input" id="pWhats" value="${escapeHtml(me.whatsapp || '')}" placeholder="+92 300 0000000" />
                <p class="form-hint">Buyers will use this number to contact you on WhatsApp.</p>
              </div>
            </div>
            <div id="profileMsg" style="display:none;"></div>
            <button type="submit" class="btn btn-gold" style="align-self:flex-start;">Save Changes</button>
          </form>
        </div>

        <div class="panel" style="padding:1.35rem;margin-bottom:1.25rem;">
          <h2 class="panel-title">Change Password</h2>
          <form class="flex flex-col gap-4" id="passwordForm">
            <div class="form-grid form-grid-2">
              <div>
                <label class="form-label" for="oldPass">CURRENT PASSWORD</label>
                <input type="password" class="form-input" id="oldPass" autocomplete="current-password" />
              </div>
              <div>
                <label class="form-label" for="newPass">NEW PASSWORD</label>
                <input type="password" class="form-input" id="newPass" autocomplete="new-password" />
                <p class="form-hint">At least 6 characters.</p>
              </div>
            </div>
            <div id="passwordMsg" style="display:none;"></div>
            <button type="submit" class="btn btn-primary" style="align-self:flex-start;">Update Password</button>
          </form>
        </div>

        <div class="panel" style="padding:1.35rem;">
          <h2 class="panel-title">Session</h2>
          <button type="button" class="btn btn-danger" id="logoutBtn">Logout</button>
        </div>`;

      document.getElementById('profileForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const msg = document.getElementById('profileMsg');
        try {
          const upd = await api.put('/auth/me', {
            full_name: document.getElementById('pName').value.trim(),
            phone: document.getElementById('pPhone').value.trim(),
            whatsapp: document.getElementById('pWhats').value.trim(),
          });
          localStorage.setItem('ags_user', JSON.stringify(upd.data));
          msg.className = 'form-success';
          msg.textContent = 'Profile saved.';
          msg.style.display = 'block';
          showToast('Profile updated');
        } catch (err) {
          msg.className = 'form-error';
          msg.textContent = err.message;
          msg.style.display = 'block';
        }
      });

      document.getElementById('passwordForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const msg = document.getElementById('passwordMsg');
        const current_password = document.getElementById('oldPass').value;
        const new_password = document.getElementById('newPass').value;

        if (new_password.length < 6) {
          msg.className = 'form-error';
          msg.textContent = 'Your new password must be at least 6 characters.';
          msg.style.display = 'block';
          return;
        }
        try {
          await api.put('/auth/change-password', { current_password, new_password });
          msg.className = 'form-success';
          msg.textContent = 'Password changed.';
          msg.style.display = 'block';
          e.target.reset();
          showToast('Password updated');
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
    properties: loadProperties,
    favorites: loadFavorites,
    inquiries: loadInquiries,
    searches: loadSearches,
    notifications: loadNotifications,
    profile: loadProfile,
    bookings: () => AppFeatures.loadBookings('bookings'),
    visits: () => AppFeatures.loadVisits('visits'),
    messages: () => AppFeatures.loadMessages('messages'),
  };

  document.addEventListener('DOMContentLoaded', function () {
    if (!requireLogin()) return;

    const user = getCurrentUser();
    if (user && user.role === 'admin') {
      window.location.href = 'admin.html';
      return;
    }
    if (user && user.role === 'agent') {
      window.location.href = 'agent-panel.html';
      return;
    }

    const buyer = !canListProperty(user);
    if (buyer) {
      const tab = document.querySelector('.side-menu-item[data-tab="properties"]');
      if (tab) tab.remove();
      const pane = document.getElementById('pane_properties');
      if (pane) pane.remove();
    }

    document.getElementById('panelSub').textContent = buyer
      ? `Hi ${(user.full_name || '').split(' ')[0]} — here are your favourites, bookings, messages and profile.`
      : `Hi ${(user.full_name || '').split(' ')[0]} — here are your listings, bookings, visit requests and messages.`;

    initTabs((key) => {
      if (key !== 'messages') AppFeatures.stopPolling();
      if (LOADERS[key]) LOADERS[key]();
    });
    AppFeatures.primeCounts({ bookings: 'bookings', visits: 'visits', messages: 'messages' });
  });
})();
