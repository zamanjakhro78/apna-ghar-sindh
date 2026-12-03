function initTabs(onChange) {
  const menu = document.getElementById('sideMenu');
  if (!menu) return;

  function activate(key, push) {
    menu.querySelectorAll('.side-menu-item').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.tab === key);
    });
    document.querySelectorAll('.tab-pane').forEach((p) => {
      p.classList.toggle('is-active', p.id === `pane_${key}`);
    });
    if (push) history.replaceState(null, '', `${location.pathname}#${key}`);
    if (onChange) onChange(key);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  menu.querySelectorAll('.side-menu-item').forEach((b) => {
    b.addEventListener('click', () => activate(b.dataset.tab, true));
  });

  const hash = (location.hash || '').replace('#', '');
  const first = menu.querySelector('.side-menu-item').dataset.tab;
  activate(menu.querySelector(`[data-tab="${hash}"]`) ? hash : first, false);

  // Navbar menu links like "agent-panel.html#leads" while already on that page
  window.addEventListener('hashchange', () => {
    const k = (location.hash || '').replace('#', '');
    if (menu.querySelector(`[data-tab="${k}"]`)) activate(k, false);
  });
}

function setCount(key, value) {
  const el = document.getElementById(`count_${key}`);
  if (el) el.textContent = value;
}

function pane(key) {
  return document.getElementById(`pane_${key}`);
}

function paneLoading(key) {
  pane(key).innerHTML = window.Charts
    ? Charts.skeleton('rows')
    : '<div class="skeleton" style="height:120px;margin-bottom:.75rem;"></div><div class="skeleton" style="height:120px;"></div>';
}

function paneError(key, message) {
  pane(key).innerHTML =
    `<div class="empty-state"><h3>Couldn't load</h3><p>${escapeHtml(message)}</p></div>`;
}

function emptyState(title, text, actionHtml) {
  const t = String(title).toLowerCase();
  const ic = /favou?rite|saved/.test(t)
    ? 'heart'
    : /notif/.test(t)
      ? 'bell'
      : /lead|inquir|message/.test(t)
        ? 'mail'
        : /review/.test(t)
          ? 'star'
          : /visit|booking/.test(t)
            ? 'clock'
            : /search/.test(t)
              ? 'search'
              : /propert|listing/.test(t)
                ? 'home'
                : /payment|transaction/.test(t)
                  ? 'receipt'
                  : 'inbox';
  const icon = window.Charts ? `<span class="empty-icon">${Charts.icon(ic, 26)}</span>` : '';
  return `<div class="empty-state">${icon}<h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p>${actionHtml || ''}</div>`;
}

function paneHeader(title, subtitle, actionHtml) {
  return `<div class="flex items-center justify-between gap-3 flex-wrap" style="margin-bottom:1rem;">
    <div>
      <h2 style="font-weight:800;font-size:1.1rem;color:#1A1A1A;">${escapeHtml(title)}</h2>
      ${subtitle ? `<p style="color:#6B7280;font-size:.83rem;margin-top:2px;">${escapeHtml(subtitle)}</p>` : ''}
    </div>
    ${actionHtml || ''}
  </div>`;
}

function openModal(title, bodyHtml, footHtml) {
  const root = document.getElementById('modalRoot');
  root.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <div class="modal-head">
        <span class="modal-title">${escapeHtml(title)}</span>
        <button type="button" class="modal-close" data-close aria-label="Close">&times;</button>
      </div>
      <div id="modalBody">${bodyHtml}</div>
      ${footHtml ? `<div class="modal-foot">${footHtml}</div>` : ''}
    </div>`;
  root.classList.add('is-open');

  root.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeModal));
  root.addEventListener('click', function handler(e) {
    if (e.target === root) {
      closeModal();
      root.removeEventListener('click', handler);
    }
  });
  return root;
}

function closeModal() {
  const root = document.getElementById('modalRoot');
  if (!root) return;
  root.classList.remove('is-open');
  root.innerHTML = '';
}

function dataTable(headers, rows) {
  if (!rows.length) return '';
  return `<div class="table-wrap">
    <table class="data-table">
      <thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
      <tbody>
        ${rows
          .map(
            (cells) =>
              `<tr>${cells
                .map((c) => `<td data-label="${escapeHtml(c.label)}">${c.html}</td>`)
                .join('')}</tr>`
          )
          .join('')}
      </tbody>
    </table>
  </div>`;
}

function statCards(items) {
  return `<div class="stat-grid" style="margin-bottom:1.25rem;">
    ${items
      .map(
        (s) => `<div class="stat-card">
      <div class="value">${s.value}</div>
      <div class="label">${escapeHtml(s.label)}</div>
    </div>`
      )
      .join('')}
  </div>`;
}

function pill(status) {
  return `<span class="pill pill-${String(status || '').toLowerCase()}">${escapeHtml(titleCase(status))}</span>`;
}

function propertyRow(p, caps) {
  const actions = [];
  actions.push(`<a href="property-detail.html?id=${p.id}" class="btn btn-outline btn-sm">View</a>`);
  if (caps.edit)
    actions.push(
      `<a href="add-property.html?edit=${p.id}" class="btn btn-outline btn-sm">Edit</a>`
    );
  if (caps.approve && p.status === 'pending') {
    actions.push(
      `<button type="button" class="btn btn-success btn-sm" data-approve="${p.id}">Approve</button>`
    );
    actions.push(
      `<button type="button" class="btn btn-danger btn-sm" data-reject="${p.id}">Reject</button>`
    );
  }
  if (caps.markSold && ['approved', 'pending'].includes(p.status)) {
    actions.push(
      `<button type="button" class="btn btn-outline btn-sm" data-sold="${p.id}" data-purpose="${p.purpose}">Mark ${p.purpose === 'rent' ? 'Rented' : 'Sold'}</button>`
    );
  }
  if (caps.feature && p.status === 'approved' && !p.is_featured) {
    actions.push(
      `<button type="button" class="btn btn-outline btn-sm" data-feature="${p.id}">Feature</button>`
    );
  }
  if (caps.remove)
    actions.push(
      `<button type="button" class="btn btn-danger btn-sm" data-delete="${p.id}">Delete</button>`
    );

  return [
    {
      label: 'Property',
      html: `
      <div class="flex items-center gap-3" style="text-align:left;">
        <img src="${resolveImage(p.cover_image)}" alt="" loading="lazy"
             style="width:54px;height:40px;object-fit:cover;border-radius:4px;flex-shrink:0;" />
        <div style="min-width:0;">
          <div style="font-weight:700;font-size:.85rem;color:#1A1A1A;">${escapeHtml(p.title)}</div>
          <div style="font-size:.73rem;color:#9A9690;">${escapeHtml(p.city_name || p.address || '-')}</div>
        </div>
      </div>`,
    },
    {
      label: 'Price',
      html: `<span style="font-weight:700;color:#B7791F;">${formatPKR(p.price, p.purpose)}</span>`,
    },
    {
      label: 'Type',
      html: `${titleCase(p.property_type)} · ${p.purpose === 'rent' ? 'Rent' : 'Sale'}`,
    },
    {
      label: 'Status',
      html:
        pill(p.status) +
        (p.is_featured
          ? ` <span class="pill pill-featured">★ Featured</span>${
              p.featured_until
                ? `<div style="font-size:.7rem;color:#9A9690;margin-top:3px;">until ${formatDate(p.featured_until)}</div>`
                : ''
            }`
          : ''),
    },
    { label: 'Views', html: formatNumber(p.views) },
    { label: 'Added', html: formatDate(p.created_at) },
    { label: 'Actions', html: `<div class="cell-actions">${actions.join('')}</div>` },
  ];
}

const PROPERTY_HEADERS = ['Property', 'Price', 'Type', 'Status', 'Views', 'Added', 'Actions'];

function wirePropertyActions(container, reload) {
  container.querySelectorAll('[data-delete]').forEach((b) => {
    b.addEventListener('click', async () => {
      const ok = await confirmDialog(
        'Delete listing?',
        "This listing and all its photos will be permanently removed. This can't be undone."
      );
      if (!ok) return;
      try {
        await api.del(`/properties/${b.dataset.delete}`);
        showToast('Listing deleted');
        reload();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  container.querySelectorAll('[data-sold]').forEach((b) => {
    b.addEventListener('click', async () => {
      const rent = b.dataset.purpose === 'rent';
      const ok = await confirmDialog(
        rent ? 'Mark as rented?' : 'Mark as sold?',
        'The listing will be shown as "' + (rent ? 'Rented' : 'Sold') + '" on the website.',
        'Confirm'
      );
      if (!ok) return;
      try {
        await api.put(`/properties/${b.dataset.sold}/mark-sold`, {});
        showToast('Status updated');
        reload();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  container.querySelectorAll('[data-feature]').forEach((b) => {
    b.addEventListener('click', async () => {
      const ok = await confirmDialog(
        'Feature this listing?',
        'Featured listings show near the top of the homepage. It is shown for 7 days and uses one featured boost from your plan.',
        'Feature'
      );
      if (!ok) return;
      try {
        await api.put(`/properties/${b.dataset.feature}/feature`, { days: 7 });
        showToast('Listing featured');
        reload();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  container.querySelectorAll('[data-approve]').forEach((b) => {
    b.addEventListener('click', async () => {
      try {
        await api.put(`/admin/properties/${b.dataset.approve}/approve`, {});
        showToast('Listing approved');
        reload();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  container.querySelectorAll('[data-reject]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = b.dataset.reject;
      openModal(
        'Reject listing',
        `<label class="form-label" for="rejectReason">REASON (shown to the seller)</label>
         <textarea class="form-textarea" id="rejectReason" rows="3"
                   placeholder="e.g. Photos aren't clear, or the price looks incorrect"></textarea>`,
        `<button type="button" class="btn btn-outline" data-close>Cancel</button>
         <button type="button" class="btn btn-danger" id="confirmReject">Reject</button>`
      );

      document.getElementById('confirmReject').addEventListener('click', async () => {
        const reason = document.getElementById('rejectReason').value.trim();
        try {
          await api.put(`/admin/properties/${id}/reject`, { reason });
          closeModal();
          showToast('Listing rejected');
          reload();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  });
}
