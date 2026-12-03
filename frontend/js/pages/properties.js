(function () {
  'use strict';

  const state = {
    purpose: '',
    type: '',
    city: '',
    min_price: '',
    max_price: '',
    beds: '',
    baths: '',
    q: '',
    sort: 'newest',
    page: 1,
    limit: 12,
  };

  const grid = document.getElementById('propertyGrid');
  const empty = document.getElementById('emptyState');
  const countEl = document.getElementById('resultCount');
  const pager = document.getElementById('pager');

  function fields(name) {
    return [document.getElementById(name), document.getElementById('d_' + name)].filter(Boolean);
  }

  function readUrlIntoState() {
    const p = new URLSearchParams(window.location.search);
    ['purpose', 'type', 'city', 'min_price', 'max_price', 'beds', 'baths', 'q', 'sort'].forEach(
      (k) => {
        if (p.get(k)) state[k] = p.get(k);
      }
    );
    if (p.get('page')) state.page = Number(p.get('page')) || 1;
  }

  function syncFormsFromState() {
    fields('fCity').forEach((el) => {
      el.value = state.city;
    });
    fields('fType').forEach((el) => {
      el.value = state.type;
    });
    fields('fBeds').forEach((el) => {
      el.value = state.beds;
    });
    fields('fBaths').forEach((el) => {
      el.value = state.baths;
    });
    fields('fQuery').forEach((el) => {
      el.value = state.q;
    });
    fields('fPrice').forEach((el) => {
      el.value = state.min_price || state.max_price ? `${state.min_price}-${state.max_price}` : '';
    });
    document.querySelectorAll('.purpose-btn').forEach((b) => {
      const on = b.dataset.purpose === state.purpose;
      b.style.background = on ? '#252525' : '#F4F3F0';
      b.style.color = on ? '#FAFAF8' : '#4A5568';
    });
    document.querySelectorAll('.sort-select').forEach((s) => {
      s.value = state.sort;
    });

    const dot = document.getElementById('filterDot');
    if (dot) dot.textContent = state.city || state.type || state.purpose || state.q ? ' •' : '';
  }

  function readStateFromForms() {
    state.city =
      (document.getElementById('fCity') || {}).value ||
      (document.getElementById('d_fCity') || {}).value ||
      '';
    state.type =
      (document.getElementById('fType') || {}).value ||
      (document.getElementById('d_fType') || {}).value ||
      '';
    state.beds =
      (document.getElementById('fBeds') || {}).value ||
      (document.getElementById('d_fBeds') || {}).value ||
      '';
    state.baths =
      (document.getElementById('fBaths') || {}).value ||
      (document.getElementById('d_fBaths') || {}).value ||
      '';
    state.q =
      (document.getElementById('fQuery') || {}).value ||
      (document.getElementById('d_fQuery') || {}).value ||
      '';
    const price =
      (document.getElementById('fPrice') || {}).value ||
      (document.getElementById('d_fPrice') || {}).value ||
      '';
    const [min, max] = price ? price.split('-') : ['', ''];
    state.min_price = min || '';
    state.max_price = max || '';
    state.page = 1;
  }

  function buildQuery() {
    const p = new URLSearchParams();
    Object.keys(state).forEach((k) => {
      if (state[k] !== '' && state[k] !== null && state[k] !== undefined) p.set(k, state[k]);
    });
    return p;
  }

  function pushUrl() {
    const p = buildQuery();
    p.delete('limit');
    history.replaceState(null, '', `properties.html?${p.toString()}`);
  }

  async function load() {
    skeletonCards(grid, 6);
    empty.style.display = 'none';
    pager.innerHTML = '';

    try {
      const res = await api.get(`/properties?${buildQuery().toString()}`);
      const list = res.data || [];
      countEl.textContent = formatNumber(res.pagination.total);

      if (!list.length) {
        grid.innerHTML = '';
        empty.style.display = 'block';
        return;
      }

      grid.innerHTML = list.map((p) => propertyCardHtml(p)).join('');
      wireFavoriteHearts(grid);
      renderPager(res.pagination);
    } catch (err) {
      grid.innerHTML = '';
      empty.style.display = 'block';
      empty.querySelector('h3').textContent = "Couldn't load listings";
      empty.querySelector('p').textContent = err.message;
    }
  }

  function renderPager({ page, totalPages }) {
    if (totalPages <= 1) return;
    let html = `<button type="button" data-page="${page - 1}" ${page === 1 ? 'disabled' : ''}>‹</button>`;
    const from = Math.max(1, page - 1);
    const to = Math.min(totalPages, from + 2);
    for (let i = from; i <= to; i++) {
      html += `<button type="button" data-page="${i}" class="${i === page ? 'is-active' : ''}">${i}</button>`;
    }
    html += `<button type="button" data-page="${page + 1}" ${page === totalPages ? 'disabled' : ''}>›</button>`;
    pager.innerHTML = html;

    pager.querySelectorAll('button[data-page]').forEach((b) => {
      b.addEventListener('click', () => {
        const target = Number(b.dataset.page);
        if (target < 1 || target > totalPages) return;
        state.page = target;
        pushUrl();
        load();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  async function loadCityOptions() {
    try {
      const res = await api.get('/cities');
      const opts =
        '<option value="">All Cities</option>' +
        (res.data || [])
          .map((c) => `<option value="${c.slug}">${escapeHtml(c.name)}</option>`)
          .join('');
      fields('fCity').forEach((el) => {
        el.innerHTML = opts;
      });
      syncFormsFromState();
    } catch (e) {}
  }

  function apply() {
    readStateFromForms();
    syncFormsFromState();
    pushUrl();
    load();
    const sheet = document.getElementById('mobileFilterPanel');
    if (sheet) sheet.style.display = 'none';
  }

  function wireControls() {
    document.querySelectorAll('.purpose-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.purpose = b.dataset.purpose;
        state.page = 1;
        syncFormsFromState();
        pushUrl();
        load();
      });
    });

    ['applyFilters', 'd_applyFilters'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', apply);
    });

    ['clearFilters', 'd_clearFilters'].forEach((id) => {
      const el = document.getElementById(id);
      if (el)
        el.addEventListener('click', () => {
          Object.assign(state, {
            purpose: '',
            type: '',
            city: '',
            min_price: '',
            max_price: '',
            beds: '',
            baths: '',
            q: '',
            page: 1,
          });
          syncFormsFromState();
          pushUrl();
          load();
        });
    });

    document.querySelectorAll('.sort-select').forEach((s) => {
      s.addEventListener('change', () => {
        state.sort = s.value;
        state.page = 1;
        syncFormsFromState();
        pushUrl();
        load();
      });
    });

    fields('fQuery').forEach((el) => {
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          apply();
        }
      });
    });

    const mToggle = document.getElementById('mobileFilterToggle');
    const mPanel = document.getElementById('mobileFilterPanel');
    if (mToggle && mPanel) {
      mToggle.addEventListener('click', () => {
        mPanel.style.display = mPanel.style.display === 'block' ? 'none' : 'block';
      });
    }

    ['saveSearchBtn', 'd_saveSearchBtn'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', saveSearch);
    });
  }

  async function saveSearch() {
    if (!isLoggedIn()) {
      showToast('Please log in to save this search');
      setTimeout(() => {
        window.location.href = 'login.html?next=properties.html';
      }, 900);
      return;
    }
    readStateFromForms();

    let cityId = null;
    if (state.city) {
      try {
        const c = await api.get(`/cities/${encodeURIComponent(state.city)}`);
        cityId = c.data.id;
      } catch (e) {
        cityId = null;
      }
    }

    const label = [
      state.purpose ? titleCase(state.purpose) : 'All',
      state.type ? titleCase(state.type) : 'properties',
      state.city ? `in ${titleCase(state.city)}` : '',
    ]
      .join(' ')
      .trim();

    try {
      await api.post('/saved-searches', {
        label,
        purpose: state.purpose || null,
        property_type: state.type || null,
        city_id: cityId,
        min_price: state.min_price || null,
        max_price: state.max_price || null,
        beds: state.beds || null,
        baths: state.baths || null,
      });
      showToast('Search saved — find it in your dashboard');
    } catch (err) {
      showToast(err.message, true);
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    readUrlIntoState();
    syncFormsFromState();
    wireControls();
    loadCityOptions();
    load();
  });
})();
