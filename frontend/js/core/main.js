(function () {
  'use strict';

  function initMobileNav() {
    const toggle = document.getElementById('mobileToggle');
    const menu = document.getElementById('mobileMenu');
    const iconMenu = document.getElementById('iconMenu');
    const iconClose = document.getElementById('iconClose');
    if (!toggle || !menu) return;

    toggle.addEventListener('click', function () {
      const open = menu.style.display === 'block';
      menu.style.display = open ? 'none' : 'block';
      if (iconMenu) iconMenu.style.display = open ? 'block' : 'none';
      if (iconClose) iconClose.style.display = open ? 'none' : 'block';
      toggle.setAttribute('aria-expanded', open ? 'false' : 'true');
    });
  }

  const NAV_ICONS = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    home: '<path d="M3 10l9-7 9 7v10a1 1 0 01-1 1H4a1 1 0 01-1-1z"/>',
    receipt: '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M9 15l2 2 4-4"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 6l-10 7L2 6"/>',
    tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0L2 12V2h10l8.6 8.6a2 2 0 010 2.8z"/><circle cx="7" cy="7" r="1.5"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 00-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 000-7.8z"/>',
    bell: '<path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0112 0v1"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    logout: '<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/>',
    caret: '<path d="M6 9l6 6 6-6"/>',
  };
  const navIcon = (n, s) =>
    `<svg width="${s || 16}" height="${s || 16}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NAV_ICONS[n]}</svg>`;

  // Links in the avatar menu, by role
  function menuLinks(user) {
    if (user.role === 'admin')
      return [
        ['admin.html', 'grid', 'Admin Dashboard'],
        ['admin.html#payments', 'receipt', 'Payment Requests'],
        ['admin.html#pending', 'check', 'Listing Approvals'],
        ['admin.html#inquiries', 'mail', 'Inquiries'],
      ];
    if (user.role === 'agent')
      return [
        ['agent-panel.html', 'grid', 'Agent Dashboard'],
        ['agent-panel.html#listings', 'home', 'My Listings'],
        ['agent-panel.html#leads', 'mail', 'My Leads'],
        ['agent-panel.html#subscription', 'tag', 'My Plan'],
        ['agent-panel.html#profile', 'user', 'Profile Settings'],
      ];
    const list = [
      ['dashboard.html', 'grid', 'My Dashboard'],
      ['dashboard.html#favorites', 'heart', 'Saved Properties'],
      ['dashboard.html#notifications', 'bell', 'Notifications'],
      ['dashboard.html#profile', 'user', 'Profile Settings'],
    ];
    if (user.role === 'owner') list.splice(1, 0, ['dashboard.html#properties', 'home', 'My Properties']);
    return list;
  }

  function avatarInner(user) {
    return user.avatar_url
      ? `<img src="${escapeHtml(resolveImage(user.avatar_url))}" alt="" data-hide-on-error>`
      : escapeHtml(initials(user.full_name));
  }

  function renderAuthArea() {
    const desktop = document.getElementById('navAuth');
    const mobile = document.getElementById('mobileAuth');
    const user = getCurrentUser();

    if (!isLoggedIn() || !user) {
      if (desktop)
        desktop.innerHTML = `
        <a href="login.html" class="nav-action nav-action--outline px-4 py-1.5 hover:text-white transition-colors">Login</a>
        <a href="register.html" class="nav-action--solid px-4 py-1.5 hover:opacity-90 transition-opacity">Sign Up</a>`;
      if (mobile)
        mobile.innerHTML = `
        <a href="login.html" class="mobile-btn-outline py-2" style="text-align:center;display:block;">Login</a>
        <a href="register.html" class="mobile-btn-solid py-2" style="text-align:center;display:block;">Sign Up</a>`;
      return;
    }

    const links = menuLinks(user);
    const firstName = String(user.full_name || 'Account').split(' ')[0];
    const roleLabel = { admin: 'ADMIN', agent: 'AGENT', owner: 'OWNER' }[user.role] || 'MEMBER';

    if (desktop)
      desktop.innerHTML = `
      ${
        canListProperty(user)
          ? `<a href="add-property.html" class="nav-action--solid px-4 py-1.5 hover:opacity-90 transition-opacity flex items-center gap-1.5">
        ${navIcon('plus', 14)}<span>Add Property</span></a>`
          : ''
      }
      <div class="nav-menu" id="navBellWrap">
        <button type="button" class="nav-bell" id="navBell" aria-label="Notifications" aria-haspopup="true" aria-expanded="false">${navIcon('bell', 17)}</button>
        <div class="nav-dropdown" id="navBellMenu" style="width:320px;">
          <div class="nd-head" style="justify-content:space-between;"><b>Notifications</b>
            <button type="button" class="nd-item" id="navMarkRead" style="width:auto;padding:.2rem .5rem;font-size:.72rem;">Mark all read</button></div>
          <div id="navBellList"><div class="nd-item" style="color:#9a968e;">Loading…</div></div>
        </div>
      </div>
      <div class="nav-menu" id="navUserMenu">
        <button type="button" class="nav-menu-btn" id="navUserBtn" aria-haspopup="true" aria-expanded="false" title="${escapeHtml(user.email || '')}">
          <span class="nav-avatar">${avatarInner(user)}</span>
          <span class="nm-name">${escapeHtml(firstName)}</span>
          ${user.role !== 'user' ? `<span class="nav-role-chip">${roleLabel}</span>` : ''}
          <span class="caret">${navIcon('caret', 14)}</span>
        </button>
        <div class="nav-dropdown" role="menu">
          <div class="nd-head"><span class="nav-avatar">${avatarInner(user)}</span>
            <div style="min-width:0"><b>${escapeHtml(user.full_name || '')}</b><small>${escapeHtml(user.email || '')}</small><span class="nd-role">${roleLabel}</span></div></div>
          ${links.map(([href, ic, label]) => `<a href="${href}" role="menuitem">${navIcon(ic)}<span>${label}</span></a>`).join('')}
          ${canListProperty(user) ? `<a href="add-property.html" role="menuitem">${navIcon('plus')}<span>Add Property</span></a>` : ''}
          <div class="nd-sep"></div>
          <button type="button" class="nd-item nd-logout" id="navLogout" role="menuitem">${navIcon('logout')}<span>Logout</span></button>
        </div>
      </div>`;

    if (mobile)
      mobile.innerHTML = `
      <div class="mobile-user"><span class="nav-avatar" style="width:34px;height:34px;overflow:hidden;">${avatarInner(user)}</span>
        <span>${escapeHtml(user.full_name || '')}<small>${roleLabel}</small></span></div>
      <a href="${links[0][0]}" class="mobile-btn-outline py-2" style="text-align:center;">${links[0][2]}</a>
      ${canListProperty(user) ? '<a href="add-property.html" class="mobile-btn-solid py-2" style="text-align:center;">+ Add Property</a>' : ''}
      <button type="button" class="mobile-btn-outline py-2" id="mobileLogout">Logout</button>`;

    const d = document.getElementById('navLogout');
    if (d) d.addEventListener('click', logout);
    const m = document.getElementById('mobileLogout');
    if (m) m.addEventListener('click', logout);
    wireMenus();
  }

  function wireMenus() {
    const menus = document.querySelectorAll('#navAuth .nav-menu');
    const closeAll = (except) =>
      menus.forEach((mn) => {
        if (mn === except) return;
        mn.classList.remove('open');
        const b = mn.querySelector('button[aria-expanded]');
        if (b) b.setAttribute('aria-expanded', 'false');
      });
    menus.forEach((mn) => {
      const btn = mn.querySelector('button[aria-expanded]');
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = !mn.classList.contains('open');
        closeAll(mn);
        mn.classList.toggle('open', open);
        btn.setAttribute('aria-expanded', String(open));
      });
      mn.querySelector('.nav-dropdown').addEventListener('click', (e) => e.stopPropagation());
    });
    document.addEventListener('click', () => closeAll());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAll();
    });
    // Links to a tab on the page we're already on: switch tab instead of doing nothing.
    document.querySelectorAll('#navAuth .nav-dropdown a').forEach((a) => {
      a.addEventListener('click', () => closeAll());
    });
  }

  function ago(when) {
    const s = Math.max(0, (Date.now() - new Date(String(when).replace(' ', 'T')).getTime()) / 1000);
    if (s < 3600) return Math.max(1, Math.floor(s / 60)) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    return Math.floor(s / 86400) + ' d ago';
  }

  function initNotificationBell() {
    if (!isLoggedIn()) return;
    const bell = document.getElementById('navBell');
    const list = document.getElementById('navBellList');
    const user = getCurrentUser() || {};
    if (!bell || !list) return;
    const render = (items) => {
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
            .slice(0, 6)
            .map(
              (n) => `<${notificationLink(n) ? `a href="${notificationLink(n)}" data-nid="${n.id}"` : 'div'} class="nd-item" style="align-items:flex-start;${notificationLink(n) ? '' : 'cursor:default;'}${n.is_read ? '' : 'background:#fbf6ec;'}">
                <span style="margin-top:2px;color:#b7791f">${navIcon('bell', 15)}</span>
                <span style="min-width:0"><b style="display:block;font-size:.8rem;">${escapeHtml(n.title || 'Notification')}</b>
                <span style="display:block;font-size:.74rem;color:#6b7280;font-weight:500;line-height:1.35;">${escapeHtml(n.message || '')}</span>
                <span style="font-size:.68rem;color:#9a968e;">${ago(n.created_at)}</span></span></${notificationLink(n) ? 'a' : 'div'}>`
            )
            .join('') +
          (user.role === 'user' || user.role === 'owner'
            ? `<div class="nd-sep"></div><a href="dashboard.html#notifications">${navIcon('bell')}<span>See all notifications</span></a>`
            : '')
        : '<div style="padding:1.2rem;text-align:center;color:#9a968e;font-size:.82rem;">You’re all caught up 🎉</div>';
      list.querySelectorAll('[data-nid]').forEach((a) =>
        a.addEventListener('click', () => markNotificationRead(a.dataset.nid))
      );
    };
    let cache = [];
    api
      .get('/notifications')
      .then((res) => {
        cache = res.data || [];
        render(cache);
      })
      .catch(() => {
        list.innerHTML = '<div style="padding:1rem;color:#9a968e;font-size:.8rem;">Could not load notifications.</div>';
      });
    const mark = document.getElementById('navMarkRead');
    if (mark)
      mark.addEventListener('click', () => {
        api
          .put('/notifications/read-all', {})
          .then(() => {
            cache = cache.map((n) => ({ ...n, is_read: 1 }));
            render(cache);
          })
          .catch(() => {});
      });
  }

  function hideAddPropertyForBuyers() {
    const user = getCurrentUser();
    if (user && isLoggedIn() && canListProperty(user)) return;
    document.querySelectorAll('a[href^="add-property.html"]').forEach(function (a) {
      if (a.closest('#navAuth, #mobileAuth')) return;
      const li = a.closest('li');
      (li || a).remove();
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initMobileNav();
    renderAuthArea();
    hideAddPropertyForBuyers();
    initNotificationBell();
  });
})();
