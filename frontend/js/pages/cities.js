(function () {
  'use strict';

  function cityCard(c) {
    const count = Number(c.property_count || 0);
    return `
    <a class="city-card" href="properties.html?city=${encodeURIComponent(c.slug)}" aria-label="Explore properties in ${escapeHtml(c.name)}">
      <img src="${escapeHtml(cityImage(c))}" alt="${escapeHtml(c.name)}" loading="lazy"
           data-fallback="${escapeHtml(cityDefaultImage(c))}" />
      <span class="city-body">
        <span class="city-count">${formatNumber(count)} ${count === 1 ? 'PROPERTY' : 'PROPERTIES'}</span>
        <h3>${escapeHtml(c.name)}</h3>
        <p>${escapeHtml(c.description || `Browse property listings in ${c.name}, District Thatta.`)}</p>
        <span class="city-cta">Explore ${escapeHtml(c.name)}
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
        </span>
      </span>
    </a>`;
  }

  document.addEventListener('DOMContentLoaded', async function () {
    const list = document.getElementById('cityList');
    list.className = 'city-grid';
    list.innerHTML = '<div class="skeleton" style="aspect-ratio:4/3;"></div>'.repeat(3);
    try {
      const res = await api.get('/cities');
      const cities = res.data || [];
      if (!cities.length) {
        list.className = '';
        list.innerHTML =
          '<div class="empty-state"><h3>No cities added yet</h3><p>Cities can be added from the admin panel.</p></div>';
        return;
      }
      list.innerHTML = cities.map(cityCard).join('');
    } catch (err) {
      list.className = '';
      list.innerHTML = `<div class="empty-state"><h3>Couldn't load cities</h3><p>${escapeHtml(err.message)}</p></div>`;
    }
  });
})();
