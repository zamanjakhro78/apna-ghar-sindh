(function () {
  'use strict';

  function initHeroSearch() {
    const form = document.getElementById('heroSearch');
    if (!form) return;
    let purpose = 'sale';

    form.querySelectorAll('.purpose-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        purpose = tab.dataset.purpose;
        form.querySelectorAll('.purpose-tab').forEach((t) => {
          const on = t === tab;
          t.style.borderBottom = on ? '2px solid #B7791F' : '2px solid transparent';
          t.style.color = on ? '#B7791F' : '#6B7280';
        });
      });
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const params = new URLSearchParams();
      params.set('purpose', purpose);
      const type = document.getElementById('heroType').value;
      const city = document.getElementById('heroCity').value;
      const price = document.getElementById('heroPrice').value;
      if (type) params.set('type', type);
      if (city) params.set('city', city);
      if (price) {
        const [min, max] = price.split('-');
        if (min) params.set('min_price', min);
        if (max) params.set('max_price', max);
      }
      window.location.href = `properties.html?${params.toString()}`;
    });
  }

  async function loadCities() {
    const select = document.getElementById('heroCity');
    const grid = document.getElementById('areaGrid');
    try {
      const res = await api.get('/cities');
      const cities = res.data || [];

      if (select) {
        select.innerHTML =
          '<option value="">City / Area</option>' +
          cities.map((c) => `<option value="${c.slug}">${escapeHtml(c.name)}</option>`).join('');
      }

      document.getElementById('statCities').textContent = cities.length;

      if (grid) {
        grid.innerHTML = cities
          .slice(0, 3)
          .map(
            (c) => `
          <a class="city-card" href="properties.html?city=${encodeURIComponent(c.slug)}">
            <img src="${escapeHtml(cityImage(c))}" alt="${escapeHtml(c.name)}" loading="lazy"
                 data-fallback="${escapeHtml(cityDefaultImage(c))}" />
            <span class="city-body">
              <span class="city-count">${formatNumber(c.property_count || 0)} ${Number(c.property_count) === 1 ? 'PROPERTY' : 'PROPERTIES'}</span>
              <h3>${escapeHtml(c.name)}</h3>
              <p>${escapeHtml(c.description || '')}</p>
            </span>
          </a>`
          )
          .join('');
      }
    } catch (err) {
      if (grid)
        grid.innerHTML = `<p style="color:#9A9690;font-size:.85rem;">${escapeHtml(err.message)}</p>`;
    }
  }

  async function loadFeatured() {
    const grid = document.getElementById('featuredGrid');
    if (!grid) return;
    // 4 cards per row x 3 rows on desktop
    const COUNT = 12;
    skeletonCards(grid, COUNT);
    try {
      const featured = await api.get(`/properties?featured=true&limit=${COUNT}`);
      let list = featured.data || [];
      if (list.length < COUNT) {
        // Top up with the newest listings so the grid is always full
        const latest = await api.get(`/properties?limit=${COUNT * 2}`);
        const seen = new Set(list.map((p) => p.id));
        (latest.data || []).forEach((p) => {
          if (list.length < COUNT && !seen.has(p.id)) list.push(p);
        });
      }
      const res = { data: list };

      if (!res.data.length) {
        grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">
          <h3>No listings yet</h3>
          <p>Check back soon for new properties.</p>
          ${isLoggedIn() && canListProperty() ? '<a href="add-property.html" class="btn btn-gold">Add Property</a>' : ''}</div>`;
        return;
      }

      grid.innerHTML = res.data.map((p) => propertyCardHtml(p)).join('');
      wireFavoriteHearts(grid);
    } catch (err) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">
        <h3>Couldn't load listings</h3><p>${escapeHtml(err.message)}</p></div>`;
    }
  }

  async function loadStats() {
    try {
      const res = await api.get('/properties?limit=1');
      document.getElementById('statListings').textContent =
        formatNumber(res.pagination.total) + '+';
    } catch (e) {}

    try {
      const res = await api.get('/agents');
      document.getElementById('statAgents').textContent = (res.data || []).length;
    } catch (e) {}

    try {
      const res = await api.get('/properties?limit=50');
      const views = (res.data || []).reduce((sum, p) => sum + Number(p.views || 0), 0);
      document.getElementById('statViews').textContent = formatNumber(views) + '+';
    } catch (e) {}
  }

  async function loadCategoryCounts() {
    const types = ['house', 'apartment', 'plot', 'commercial', 'farmhouse'];
    await Promise.all(
      types.map(async (t) => {
        const el = document.querySelector(`[data-count="${t}"]`);
        if (!el) return;
        try {
          const res = await api.get(`/properties?type=${t}&limit=1`);
          el.textContent = res.pagination.total;
        } catch (e) {
          el.textContent = '0';
        }
      })
    );
  }

  function loadRecent() {
    const list = getRecentlyViewed();
    if (!list.length) return;
    const section = document.getElementById('recentSection');
    const grid = document.getElementById('recentGrid');
    section.style.display = 'block';
    grid.innerHTML = list
      .slice(0, 4)
      .map((p) => propertyCardHtml(p, { hideFavorite: true }))
      .join('');
  }

  document.addEventListener('DOMContentLoaded', function () {
    initHeroSearch();
    loadCities();
    loadFeatured();
    loadStats();
    loadCategoryCounts();
    loadRecent();
  });
})();
