(function () {
  'use strict';

  let allAgents = [];

  function agentCard(a) {
    const waUrl = buildWhatsAppUrl(
      a.whatsapp || a.phone,
      `Hi ${a.full_name}, I saw your profile on Apna Ghar and wanted to get in touch.`
    );
    const phone = String(a.phone || '').replace(/[^\d+]/g, '');
    const tel = phone ? (phone.startsWith('0') ? '+92' + phone.slice(1) : phone.startsWith('+') ? phone : '+' + phone) : '';
    const reviews = Number(a.review_count || 0);
    const listings = Number(a.active_listings || 0);

    return `
    <div class="agent-tile">
      <div class="agent-tile-band"></div>
      <a href="agent-detail.html?id=${a.id}" class="agent-tile-av">${avatarHtml(a, 84)}</a>
      <div class="agent-tile-body">
        <a href="agent-detail.html?id=${a.id}" class="agent-tile-name">${escapeHtml(a.full_name)}${a.is_verified ? verifiedBadge() : ''}</a>
        <p class="agent-tile-agency">${escapeHtml(a.agency_name || 'Independent Agent')}</p>
        ${a.city_name ? `<span class="agent-tile-city"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>${escapeHtml(a.city_name)}</span>` : ''}
        <p class="agent-tile-bio">${escapeHtml(a.bio ? (a.bio.length > 120 ? a.bio.slice(0, 117) + '…' : a.bio) : 'Local property agent in District Thatta.')}</p>
        <div class="agent-tile-stats">
          <div><b>${formatNumber(listings)}</b><span>${listings === 1 ? 'Listing' : 'Listings'}</span></div>
          <div><b>${reviews ? '★ ' + Number(a.rating).toFixed(1) : '–'}</b><span>${reviews ? `${formatNumber(reviews)} ${reviews === 1 ? 'review' : 'reviews'}` : 'No reviews'}</span></div>
          <div><b>${a.experience_years ? a.experience_years + ' yrs' : '–'}</b><span>Experience</span></div>
        </div>
        <div class="agent-tile-btns">
          <a href="agent-detail.html?id=${a.id}" class="btn btn-outline btn-sm">Profile</a>
          ${tel ? `<a href="tel:${escapeHtml(tel)}" class="btn btn-gold btn-sm">Call</a>` : ''}
          ${waUrl ? `<a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-sm whatsapp-agent-btn">WhatsApp</a>` : ''}
        </div>
      </div>
    </div>`;
  }

  function render() {
    const grid = document.getElementById('agentGrid');
    const city = document.getElementById('agentCity').value;
    const verifiedOnly = document.getElementById('agentVerified').checked;
    const q = document.getElementById('agentSearch').value.trim().toLowerCase();

    const list = allAgents.filter((a) => {
      if (q && !`${a.full_name} ${a.agency_name || ''} ${a.city_name || ''}`.toLowerCase().includes(q)) return false;
      if (city && String(a.city_id) !== String(city)) return false;
      if (verifiedOnly && !a.is_verified) return false;
      return true;
    });

    if (!list.length) {
      document.getElementById('agentCount').textContent = '';
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">
        <h3>No agents found</h3>
        <p>Try adjusting your filters, or register as an agent yourself.</p>
        <a href="register.html" class="btn btn-gold">Become an Agent</a></div>`;
      return;
    }
    grid.innerHTML = list.map(agentCard).join('');
    document.getElementById('agentCount').textContent = `${list.length} ${list.length === 1 ? 'agent' : 'agents'}`;
  }

  document.addEventListener('DOMContentLoaded', async function () {
    const grid = document.getElementById('agentGrid');
    grid.innerHTML =
      '<div class="skeleton" style="height:340px;"></div>'.repeat(3);

    try {
      const [agentsRes, citiesRes] = await Promise.all([
        api.get('/agents?limit=50'),
        api.get('/cities'),
      ]);
      allAgents = agentsRes.data || [];

      const sel = document.getElementById('agentCity');
      sel.innerHTML =
        '<option value="">All Cities</option>' +
        (citiesRes.data || [])
          .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
          .join('');

      sel.addEventListener('change', render);
      document.getElementById('agentVerified').addEventListener('change', render);
      document.getElementById('agentSearch').addEventListener('input', render);
      render();
    } catch (err) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><h3>Couldn't load</h3><p>${escapeHtml(err.message)}</p></div>`;
    }
  });
})();
