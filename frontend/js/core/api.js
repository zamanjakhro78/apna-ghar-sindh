const API_BASE = (function () {
  if (window.APNA_API_BASE) return window.APNA_API_BASE;
  const origin = window.location.origin;
  if (origin && origin.startsWith('http') && !/:(5500|3000|8000|8080)$/.test(origin)) {
    return origin + '/api';
  }
  return 'http://localhost:5000/api';
})();

const UPLOADS_BASE = API_BASE.replace(/\/api$/, '');

const TOKEN_KEY = 'ags_token';
const USER_KEY = 'ags_user';

async function apiRequest(endpoint, options = {}) {
  const token = localStorage.getItem(TOKEN_KEY);

  const headers = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  let res;
  try {
    res = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
  } catch (err) {
    throw new Error('Could not connect to the server. Is the backend running? (npm start)');
  }

  let data;
  try {
    data = await res.json();
  } catch (err) {
    throw new Error('The server returned an unexpected response.');
  }

  if (res.status === 401 && token) {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  if (!res.ok) throw new Error(data.message || 'Something went wrong. Please try again.');
  return data;
}

const api = {
  get: (url) => apiRequest(url),
  post: (url, body) =>
    apiRequest(url, {
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),
  put: (url, body) =>
    apiRequest(url, {
      method: 'PUT',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),
  del: (url) => apiRequest(url, { method: 'DELETE' }),
};

function getCurrentUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY));
  } catch (e) {
    return null;
  }
}
function canListProperty(user) {
  const u = user || getCurrentUser();
  return !!u && ['owner', 'agent', 'admin'].includes(u.role);
}
function isLoggedIn() {
  return !!localStorage.getItem(TOKEN_KEY);
}
function saveSession(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}
function logout() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  window.location.href = 'index.html';
}

function requireLogin(roles) {
  if (!isLoggedIn()) {
    const back = encodeURIComponent(
      window.location.pathname.split('/').pop() + window.location.search
    );
    window.location.href = `login.html?next=${back}`;
    return false;
  }
  if (roles && roles.length) {
    const user = getCurrentUser();
    if (!user || !roles.includes(user.role)) {
      document.body.innerHTML =
        '<div style="max-width:420px;margin:18vh auto;padding:2rem;text-align:center;font-family:Manrope,sans-serif;">' +
        '<h1 style="font-size:1.3rem;font-weight:800;margin-bottom:.5rem;">Access denied</h1>' +
        '<p style="color:#6B7280;font-size:.9rem;margin-bottom:1.25rem;">This page is only for ' +
        roles.join(' / ') +
        ' accounts.</p>' +
        '<a href="index.html" style="background:#B7791F;color:#fff;padding:.65rem 1.4rem;border-radius:5px;font-weight:700;">Back to Home</a></div>';
      return false;
    }
  }
  return true;
}

function formatPKR(price, purpose) {
  const n = Number(price);
  if (!isFinite(n)) return '-';
  let out;
  if (n >= 10000000) out = `${(n / 10000000).toFixed(2).replace(/\.00$/, '')} Crore`;
  else if (n >= 100000) out = `${(n / 100000).toFixed(2).replace(/\.00$/, '')} Lac`;
  else out = n.toLocaleString('en-PK');
  return purpose === 'rent' ? `PKR ${out}/mo` : `PKR ${out}`;
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString('en-PK');
}

function formatDate(iso) {
  if (!iso) return '-';
  const d = new Date(iso.replace(' ', 'T'));
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function titleCase(s) {
  if (!s) return '';
  return String(s)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function areaLabel(p) {
  if (!p.area_value) return '-';
  const v = Number(p.area_value);
  return `${v % 1 === 0 ? v : v.toFixed(2)} ${p.area_unit || ''}`.trim();
}

function resolveImage(path, fallback) {
  const fb = fallback || 'assets/images/properties/property-1.jpg';
  if (!path) return fb;
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  // Server uploads start with "/" (e.g. /uploads/...). Anything else is a file
  // shipped with the website itself (e.g. assets/images/...).
  if (path.charAt(0) !== '/') return path;
  return `${UPLOADS_BASE}${path}`;
}

// The server's Content-Security-Policy blocks inline onerror="..." handlers,
// so broken images are handled here instead. Give an <img> a
// data-fallback="url" to swap in a replacement, or data-hide-on-error to hide it.
document.addEventListener(
  'error',
  function (e) {
    const img = e.target;
    if (!img || img.tagName !== 'IMG') return;
    const fb = img.getAttribute('data-fallback');
    if (fb && img.getAttribute('src') !== fb) {
      img.setAttribute('src', fb);
    } else if (img.hasAttribute('data-hide-on-error')) {
      img.style.display = 'none';
    }
  },
  true
);

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function initials(name) {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

function qs(key) {
  return new URLSearchParams(window.location.search).get(key);
}

function formatPakistaniWhatsAppNumber(raw) {
  if (!raw) return null;
  let digits = String(raw).replace(/[^\d+]/g, '');
  if (digits.startsWith('+92')) digits = digits.slice(1);
  else if (digits.startsWith('92')) {
  } else if (digits.startsWith('0')) digits = `92${digits.slice(1)}`;
  else if (digits.length === 10) digits = `92${digits}`;
  else return null;
  return /^92\d{10}$/.test(digits) ? digits : null;
}

function buildWhatsAppUrl(rawNumber, message) {
  const number = formatPakistaniWhatsAppNumber(rawNumber);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

function showToast(message, isError = false) {
  let container = document.getElementById('agsToastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'agsToastContainer';
    document.body.appendChild(container);
  }
  const toast = document.createElement('div');
  toast.className = `ags-toast${isError ? ' ags-toast-error' : ''}`;
  toast.textContent = message;
  container.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add('show'));
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}

function confirmDialog(title, message, confirmLabel = 'Delete') {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop is-open';
    wrap.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <div class="modal-head">
          <span class="modal-title">${escapeHtml(title)}</span>
          <button type="button" class="modal-close" data-no aria-label="Cancel">&times;</button>
        </div>
        <p style="color:#4A5568;font-size:.88rem;line-height:1.7;">${escapeHtml(message)}</p>
        <div class="modal-foot">
          <button type="button" class="btn btn-outline" data-no>Cancel</button>
          <button type="button" class="btn btn-danger" data-yes>${escapeHtml(confirmLabel)}</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    const done = (val) => {
      wrap.remove();
      resolve(val);
    };
    wrap
      .querySelectorAll('[data-no]')
      .forEach((b) => b.addEventListener('click', () => done(false)));
    wrap.querySelector('[data-yes]').addEventListener('click', () => done(true));
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) done(false);
    });
  });
}

function propertyCardHtml(p, opts = {}) {
  const purposeLabel = p.purpose === 'rent' ? 'For Rent' : 'For Sale';
  const badgeClass = p.purpose === 'rent' ? 'badge-rent' : 'badge-sale';
  const cover = resolveImage(p.cover_image);
  const meta = [];
  if (p.beds > 0) meta.push(`${p.beds} ${Number(p.beds) === 1 ? 'Bed' : 'Beds'}`);
  if (p.baths > 0) meta.push(`${p.baths} ${Number(p.baths) === 1 ? 'Bath' : 'Baths'}`);
  if (p.area_value) meta.push(areaLabel(p));

  return `
  <div class="property-card group hover:shadow-lg transition-shadow${p.is_featured ? ' is-featured' : ''}" data-property-id="${p.id}">
    <a href="property-detail.html?id=${p.id}" class="relative overflow-hidden" style="display:block;height:190px;background:#d0cdc8;">
      <img src="${cover}" alt="${escapeHtml(p.title)}" loading="lazy"
           data-fallback="assets/images/properties/property-1.jpg"
           class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
      <span class="absolute top-3 left-3 flex gap-2">
        ${p.is_featured ? '<span class="badge-featured" style="font-size:.65rem;padding:2px 8px;">★ FEATURED</span>' : ''}
        <span class="${badgeClass}" style="font-size:.65rem;padding:2px 8px;">${purposeLabel}</span>
      </span>
    </a>
    ${
      opts.hideFavorite
        ? ''
        : `
    <button type="button" class="fav-btn favorite-heart-btn" data-property-id="${p.id}"
            style="position:absolute;" aria-label="Save property"></button>`
    }
    <div class="p-4">
      <div class="flex items-center justify-between mb-1.5">
        <span class="card-price" style="font-size:1.02rem;">${formatPKR(p.price, p.purpose)}</span>
        <span class="card-type" style="font-size:.7rem;padding:2px 8px;">${titleCase(p.property_type)}</span>
      </div>
      <h3 class="card-title" style="font-size:.92rem;margin-bottom:.3rem;">
        <a href="property-detail.html?id=${p.id}">${escapeHtml(p.title)}</a>
      </h3>
      <p class="card-location" style="font-size:.78rem;margin-bottom:.7rem;">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#B7791F" stroke-width="2.5"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/></svg>
        ${escapeHtml(p.city_name || p.address || 'Sindh')}
      </p>
      <div class="card-meta" style="padding-top:.7rem;gap:.9rem;font-size:.75rem;">
        ${meta.map((m) => `<span>${m}</span>`).join('')}
      </div>
      <a href="property-detail.html?id=${p.id}" class="btn-view"
         style="margin-top:.85rem;padding:.5rem;font-size:.82rem;display:block;text-align:center;">View Details</a>
    </div>
  </div>`;
}

function skeletonCards(container, count = 6) {
  container.innerHTML = Array.from({ length: count })
    .map(() => '<div class="skeleton skeleton-card"></div>')
    .join('');
}

const HEART_OUTLINE =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6B7280" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>';
const HEART_FILLED =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="#B7791F" stroke="#B7791F" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>';

function wireFavoriteHearts(container) {
  const buttons = container.querySelectorAll('.favorite-heart-btn');
  if (!buttons.length) return;

  buttons.forEach((btn) => {
    const card = btn.closest('.property-card');
    if (card) card.style.position = 'relative';
    btn.style.top = '12px';
    btn.style.right = '12px';
    btn.style.width = '32px';
    btn.style.height = '32px';
    btn.style.zIndex = '5';
    btn.innerHTML = HEART_OUTLINE;
    btn.dataset.saved = 'false';
  });

  if (isLoggedIn()) {
    api
      .get('/favorites')
      .then((res) => {
        const ids = new Set((res.data || []).map((f) => String(f.id)));
        buttons.forEach((btn) => {
          if (ids.has(String(btn.dataset.propertyId))) {
            btn.dataset.saved = 'true';
            btn.innerHTML = HEART_FILLED;
          }
        });
      })
      .catch(() => {});
  }

  buttons.forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!isLoggedIn()) {
        showToast('Please log in to save this property');
        setTimeout(() => {
          window.location.href = 'login.html';
        }, 900);
        return;
      }
      const id = btn.dataset.propertyId;
      const saved = btn.dataset.saved === 'true';
      try {
        if (saved) {
          await api.del(`/favorites/${id}`);
          btn.dataset.saved = 'false';
          btn.innerHTML = HEART_OUTLINE;
          showToast('Removed from favourites');
        } else {
          await api.post(`/favorites/${id}`, {});
          btn.dataset.saved = 'true';
          btn.innerHTML = HEART_FILLED;
          showToast('Saved to your favourites');
        }
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });
}

function trackRecentlyViewed(property) {
  const KEY = 'ags_recently_viewed';
  let list = [];
  try {
    list = JSON.parse(localStorage.getItem(KEY)) || [];
  } catch (e) {
    list = [];
  }
  list = list.filter((item) => item.id !== property.id);
  list.unshift({
    id: property.id,
    title: property.title,
    price: property.price,
    purpose: property.purpose,
    property_type: property.property_type,
    city_name: property.city_name,
    beds: property.beds,
    baths: property.baths,
    area_value: property.area_value,
    area_unit: property.area_unit,
    cover_image:
      property.images && property.images[0] ? property.images[0].image_url : property.cover_image,
  });
  localStorage.setItem(KEY, JSON.stringify(list.slice(0, 12)));
}

function getRecentlyViewed() {
  try {
    return JSON.parse(localStorage.getItem('ags_recently_viewed')) || [];
  } catch (e) {
    return [];
  }
}

const CITY_FALLBACK_IMAGE = 'assets/images/placeholders/city-placeholder.svg';

function avatarHtml(person, size) {
  const px = size || 54;
  const name = person.full_name || person.name || '';
  const src = person.avatar_url ? resolveImage(person.avatar_url) : '';
  return `<span class="avatar" style="width:${px}px;height:${px}px;font-size:${Math.round(px * 0.34)}px;" aria-hidden="true">
    <span>${escapeHtml(initials(name))}</span>
    ${src ? `<img src="${escapeHtml(src)}" alt="" loading="lazy" data-hide-on-error />` : ''}
  </span>`;
}

function starsHtml(rating) {
  const r = Math.round(Number(rating) || 0);
  return `<span class="stars" aria-label="${r} out of 5 stars">${'★'.repeat(r)}<span class="stars-off">${'★'.repeat(5 - r)}</span></span>`;
}

function verifiedBadge() {
  return '<span class="verified-badge" title="Verified by APNA GHAR"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>Verified</span>';
}

// Default artwork for each city: its best-known landmark. Used until an admin
// uploads a real photo for the city.
const CITY_LANDMARK_IMAGES = {
  thatta: 'assets/images/cities/thatta.svg',
  makli: 'assets/images/cities/makli.svg',
  gharo: 'assets/images/cities/gharo.svg',
};

function cityDefaultImage(city) {
  const slug = city && String(city.slug || '').toLowerCase();
  return (slug && CITY_LANDMARK_IMAGES[slug]) || CITY_FALLBACK_IMAGE;
}

function cityImage(city) {
  const fallback = cityDefaultImage(city);
  const url = city && city.image_url;
  // Only uploaded photos (/uploads/...) or full URLs count as a real photo;
  // old seed values like "assets/cities/x.svg" point to files that don't exist.
  if (url && (url.charAt(0) === '/' || /^https?:/i.test(url))) {
    return resolveImage(url, fallback);
  }
  return fallback;
}

// Where a notification should take the user when clicked (null = nowhere).
function notificationLink(n) {
  const role = (getCurrentUser() || {}).role;
  const panel = role === 'agent' ? 'agent-panel.html' : role === 'admin' ? 'admin.html' : 'dashboard.html';
  const t = String(n.title || '').toLowerCase();
  const type = n.type || '';
  if (type === 'payment') return 'admin.html#payments';
  if (type.startsWith('plan_')) return 'agent-panel.html#subscription';
  if (type === 'property_approved' || type === 'property_rejected')
    return role === 'agent' ? 'agent-panel.html#listings' : role === 'admin' ? 'admin.html#properties' : 'dashboard.html#properties';
  if (type === 'new_inquiry') return role === 'agent' ? 'agent-panel.html#leads' : role === 'admin' ? 'admin.html#inquiries' : n.related_property_id ? `property-detail.html?id=${n.related_property_id}` : null;
  if (/visit/.test(t) && role !== 'admin') return `${panel}#visits`;
  if (/booking/.test(t) && role !== 'admin') return `${panel}#bookings`;
  if (/review/.test(t) && role === 'agent') return 'agent-panel.html#reviews';
  if (n.related_property_id) return `property-detail.html?id=${n.related_property_id}`;
  return null;
}

// Marks one notification read (fire and forget).
function markNotificationRead(id) {
  if (!id) return;
  api.put(`/notifications/${id}/read`, {}).catch(function () {});
}
