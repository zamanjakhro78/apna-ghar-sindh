(function () {
  'use strict';

  const root = document.getElementById('detailRoot');
  const id = qs('id');

  const AMENITY_HINTS = [
    ['Electricity', '⚡'],
    ['Water Supply', '💧'],
    ['Parking', '🅿️'],
    ['Kitchen', '🍳'],
    ['Boundary Wall', '🧱'],
    ['Nearby Road', '🛣️'],
  ];

  function notFound(message) {
    root.innerHTML = `<div class="empty-state">
      <h3>Property not found</h3>
      <p>${escapeHtml(message || 'This listing has been removed or is not yet approved.')}</p>
      <a href="properties.html" class="btn btn-gold">Browse Properties</a>
    </div>`;
  }

  function contactBlock(p) {
    const c = p.contact;
    if (!c) return '';

    const propertyUrl = `${window.location.origin}${window.location.pathname}?id=${p.id}`;
    const waMessage =
      `Hello, I'm interested in this property:\n\n` +
      `Property: ${p.title}\n` +
      `Location: ${p.city_name || p.address || 'Sindh'}\n` +
      `Price: ${formatPKR(p.price, p.purpose)}\n` +
      `Property ID: ${p.id}\n${propertyUrl}\n\nPlease share more details.`;

    const waUrl = buildWhatsAppUrl(c.whatsapp || c.phone, waMessage);
    const telUrl = c.phone ? `tel:${String(c.phone).replace(/[^\d+]/g, '')}` : null;

    return `
    <div class="panel" style="padding:1.35rem;">
      <div class="flex items-center gap-3 mb-4">
        <div class="agent-avatar">${initials(c.name)}</div>
        <div>
          <div class="flex items-center gap-1.5">
            <p style="font-weight:700;font-size:.9rem;color:#1A1A1A;">${escapeHtml(c.name || 'Owner')}</p>
            ${c.is_verified ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="#B7791F"><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>' : ''}
          </div>
          <p style="font-size:.74rem;color:#6B7280;">
            ${c.agent_id ? 'Property Agent' : 'Owner'} &middot; ${escapeHtml(p.city_name || 'Sindh')}
          </p>
        </div>
      </div>
      <div class="flex flex-col gap-2">
        ${
          telUrl
            ? `<a href="${telUrl}" class="btn btn-primary btn-block">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 10.81 19.79 19.79 0 01.12 2.18 2 2 0 012.11 0h3a2 2 0 012 1.72 12.84 12.84 0 00.7 2.81 2 2 0 01-.45 2.11L6.91 7.09a16 16 0 006 6l.45-.45a2 2 0 012.11-.45 12.84 12.84 0 002.81.7A2 2 0 0122 14.92z"/></svg>
          Call ${c.agent_id ? 'Agent' : 'Owner'}</a>`
            : ''
        }
        ${
          waUrl
            ? `<a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="whatsapp-agent-btn">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z"/></svg>
          WhatsApp</a>`
            : ''
        }
        ${c.agent_id ? `<a href="agent-detail.html?id=${c.agent_id}" class="btn btn-outline btn-block">View Agent Profile</a>` : ''}
      </div>
      ${!telUrl && !waUrl ? '<p class="form-hint">No phone number was provided for this listing — send an inquiry below instead.</p>' : ''}
    </div>`;
  }

  function render(p) {
    document.title = `${p.title} — APNA GHAR`;
    document.getElementById('crumbTitle').textContent = p.title;

    const images =
      p.images && p.images.length
        ? p.images.map((i) => resolveImage(i.image_url))
        : [resolveImage(p.cover_image)];

    const details = [
      ['Bedrooms', p.beds || '0'],
      ['Bathrooms', p.baths || '0'],
      ['Area', areaLabel(p)],
      ['Type', titleCase(p.property_type)],
      ['Purpose', p.purpose === 'rent' ? 'For Rent' : 'For Sale'],
      ['Listed', formatDate(p.created_at)],
    ];

    root.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-3 mb-6">
        <div class="lg:col-span-2 relative overflow-hidden rounded-lg" style="height:300px;background:#d0cdc8;">
          <img src="${images[0]}" alt="${escapeHtml(p.title)}" class="w-full h-full object-cover" id="mainImage" />
          <div class="absolute top-3 right-3 flex gap-2">
            <button type="button" id="saveBtn"
                    style="background:rgba(255,255,255,.92);border-radius:5px;padding:.45rem .8rem;font-size:.78rem;font-weight:600;color:#1A1A1A;display:flex;align-items:center;gap:5px;min-height:38px;">
              <span id="saveIcon"></span><span id="saveLabel">Save</span>
            </button>
            <button type="button" id="shareBtn"
                    style="background:rgba(255,255,255,.92);border-radius:5px;padding:.45rem .8rem;font-size:.78rem;font-weight:600;color:#1A1A1A;display:flex;align-items:center;gap:5px;min-height:38px;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
              Share
            </button>
          </div>
          <div class="absolute bottom-3 right-3">
            <span style="background:rgba(26,26,26,.75);color:#C4C0B8;font-size:.74rem;padding:3px 10px;border-radius:4px;">
              <span id="imgCounter">1</span> / ${images.length}
            </span>
          </div>
        </div>
        <div class="flex lg:flex-col gap-2 overflow-x-auto lg:overflow-visible">
          ${images
            .map(
              (src, i) => `
            <div class="thumb lg:w-full" data-index="${i}"
                 style="flex-shrink:0;height:78px;width:110px;border-radius:5px;overflow:hidden;cursor:pointer;border:2px solid ${i === 0 ? '#B7791F' : 'transparent'};background:#d0cdc8;">
              <img src="${src}" alt="" loading="lazy" class="w-full h-full object-cover" />
            </div>`
            )
            .join('')}
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div class="lg:col-span-2 flex flex-col gap-5">

          <div class="panel" style="padding:1.35rem;">
            <div class="flex items-center gap-2 mb-2 flex-wrap">
              <span class="badge-featured" style="font-size:.66rem;padding:2px 8px;">${p.purpose === 'rent' ? 'FOR RENT' : 'FOR SALE'}</span>
              <span style="background:#F4F3F0;color:#6B7280;font-size:.66rem;font-weight:700;padding:2px 8px;border-radius:3px;">${titleCase(p.property_type).toUpperCase()}</span>
              ${p.is_featured ? '<span class="pill pill-featured">Featured</span>' : ''}
              ${p.status !== 'approved' ? `<span class="pill pill-${p.status}">${titleCase(p.status)}</span>` : ''}
            </div>
            <h1 style="font-weight:800;font-size:clamp(1.15rem,4vw,1.6rem);color:#1A1A1A;margin-bottom:.5rem;">${escapeHtml(p.title)}</h1>
            <div class="flex items-center gap-2 mb-4" style="color:#6B7280;font-size:.84rem;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#B7791F" stroke-width="2.5"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/><circle cx="12" cy="9" r="2.5"/></svg>
              ${escapeHtml(p.address || p.city_name || 'Sindh')}
            </div>
            <div class="flex items-center justify-between flex-wrap gap-2" style="border-top:1px solid #F0EEE9;padding-top:1rem;">
              <span style="color:#B7791F;font-weight:800;font-size:1.6rem;">${formatPKR(p.price, p.purpose)}</span>
              <span style="color:#9A9690;font-size:.76rem;">${formatNumber(p.views)} views</span>
            </div>
          </div>

          <div class="panel" style="padding:1.35rem;">
            <h2 class="panel-title">Property Details</h2>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-4">
              ${details
                .map(
                  ([l, v]) => `
                <div style="border-left:2px solid #B7791F;padding-left:.75rem;">
                  <p style="font-size:.7rem;color:#9A9690;font-weight:600;letter-spacing:.04em;margin-bottom:2px;">${l.toUpperCase()}</p>
                  <p style="font-weight:700;font-size:.88rem;color:#1A1A1A;">${escapeHtml(String(v))}</p>
                </div>`
                )
                .join('')}
            </div>
          </div>

          ${
            p.amenities
              ? `<div class="panel" style="padding:1.35rem;">
            <h2 class="panel-title" style="margin-bottom:.75rem;">Amenities</h2>
            <div class="flex gap-2 flex-wrap">${String(p.amenities)
              .split(',')
              .map((a) => a.trim())
              .filter(Boolean)
              .map(
                (a) =>
                  `<span class="pill pill-sold" style="font-size:.78rem;padding:.3rem .7rem;">${escapeHtml(a)}</span>`
              )
              .join('')}</div>
          </div>`
              : ''
          }

          <div class="panel" style="padding:1.35rem;">
            <h2 class="panel-title" style="margin-bottom:.75rem;">Description</h2>
            <p style="color:#4A5568;font-size:.87rem;line-height:1.8;white-space:pre-wrap;">${escapeHtml(p.description || 'No description was provided for this listing. Contact the owner or agent for more details.')}</p>
          </div>

          <div class="panel" style="padding:1.35rem;">
            <h2 class="panel-title">Amenities</h2>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
              ${AMENITY_HINTS.map(
                ([label, icon]) => `
                <div class="flex items-center gap-2.5">
                  <div style="width:32px;height:32px;background:#FEF3E2;border-radius:5px;display:flex;align-items:center;justify-content:center;font-size:.9rem;">${icon}</div>
                  <span style="font-size:.82rem;color:#1A1A1A;font-weight:500;">${label}</span>
                </div>`
              ).join('')}
            </div>
            <p class="form-hint" style="margin-top:.75rem;">Confirm these details with the owner before visiting.</p>
          </div>

          <div class="panel" style="padding:1.35rem;">
            <h2 class="panel-title">Location</h2>
            <div style="height:190px;background:#F4F3F0;border-radius:5px;display:flex;align-items:center;justify-content:center;border:1px dashed #D4D0CA;">
              <div class="text-center">
                <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#B7791F" stroke-width="1.5" style="margin:0 auto .5rem;"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/><circle cx="12" cy="9" r="2.5"/></svg>
                <p style="color:#6B7280;font-size:.84rem;font-weight:600;">${escapeHtml(p.address || p.city_name || 'Thatta, Sindh')}</p>
              </div>
            </div>
          </div>

        </div>

        <div class="flex flex-col gap-4">
          ${contactBlock(p)}

          <div class="panel" style="padding:1.35rem;">
            <h3 style="font-weight:700;font-size:.95rem;color:#1A1A1A;margin-bottom:1rem;">Send Inquiry</h3>
            <form class="flex flex-col gap-3" id="inquiryForm" novalidate>
              <input type="text" class="form-input" id="iName" placeholder="Your Name" required />
              <input type="email" class="form-input" id="iEmail" placeholder="Email" required />
              <input type="tel" class="form-input" id="iPhone" placeholder="Phone Number" />
              <textarea class="form-textarea" id="iMessage" rows="4" required>I'm interested in this property. Please get in touch.</textarea>
              <div class="form-error" id="inquiryError" style="display:none;"></div>
              <button type="submit" class="btn btn-gold btn-block" id="inquirySubmit">Send Inquiry</button>
            </form>
            <div class="form-success" id="inquirySent" style="display:none;margin-top:.75rem;">
              Inquiry sent — the owner will be in touch soon.
            </div>
          </div>
        </div>
      </div>

      <section class="py-10">
        <p class="eyebrow">YOU MAY ALSO LIKE</p>
        <h2 class="section-title" style="margin-bottom:1.25rem;">Similar Properties</h2>
        <div class="card-grid card-grid-4" id="similarGrid"></div>
      </section>`;

    wireGallery(images);
    wireSave(p);
    wireShare(p);
    wireInquiry(p);
    loadSimilar(p);
  }

  function wireGallery(images) {
    const main = document.getElementById('mainImage');
    const counter = document.getElementById('imgCounter');
    document.querySelectorAll('.thumb').forEach((t) => {
      t.addEventListener('click', () => {
        const i = Number(t.dataset.index);
        main.src = images[i];
        counter.textContent = i + 1;
        document.querySelectorAll('.thumb').forEach((x) => {
          x.style.border = '2px solid transparent';
        });
        t.style.border = '2px solid #B7791F';
      });
    });
  }

  const HEART_O =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>';
  const HEART_F =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="#B7791F" stroke="#B7791F" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>';

  function wireSave(p) {
    const btn = document.getElementById('saveBtn');
    const icon = document.getElementById('saveIcon');
    const label = document.getElementById('saveLabel');
    let saved = false;

    const paint = () => {
      icon.innerHTML = saved ? HEART_F : HEART_O;
      label.textContent = saved ? 'Saved' : 'Save';
      btn.style.color = saved ? '#B7791F' : '#1A1A1A';
    };
    paint();

    if (isLoggedIn()) {
      api
        .get(`/favorites/${p.id}/status`)
        .then((res) => {
          saved = !!res.data.saved;
          paint();
        })
        .catch(() => {});
    }

    btn.addEventListener('click', async () => {
      if (!isLoggedIn()) {
        showToast('Please log in to save this property');
        setTimeout(() => {
          window.location.href = `login.html?next=property-detail.html?id=${p.id}`;
        }, 900);
        return;
      }
      try {
        if (saved) {
          await api.del(`/favorites/${p.id}`);
          saved = false;
          showToast('Removed from favourites');
        } else {
          await api.post(`/favorites/${p.id}`, {});
          saved = true;
          showToast('Saved to your favourites');
        }
        paint();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  function wireShare(p) {
    document.getElementById('shareBtn').addEventListener('click', async () => {
      const url = window.location.href;
      if (navigator.share) {
        try {
          await navigator.share({ title: p.title, url });
          return;
        } catch (e) {}
      }
      try {
        await navigator.clipboard.writeText(url);
        showToast('Link copied');
      } catch (e) {
        showToast(url);
      }
    });
  }

  function wireInquiry(p) {
    const form = document.getElementById('inquiryForm');
    const errBox = document.getElementById('inquiryError');
    const sent = document.getElementById('inquirySent');
    const btn = document.getElementById('inquirySubmit');

    const user = getCurrentUser();
    if (user) {
      document.getElementById('iName').value = user.full_name || '';
      document.getElementById('iEmail').value = user.email || '';
      document.getElementById('iPhone').value = user.phone || '';
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errBox.style.display = 'none';

      const payload = {
        property_id: p.id,
        name: document.getElementById('iName').value.trim(),
        email: document.getElementById('iEmail').value.trim(),
        phone: document.getElementById('iPhone').value.trim(),
        message: document.getElementById('iMessage').value.trim(),
      };

      if (!payload.name || !payload.email || !payload.message) {
        errBox.textContent = 'Name, email and message are required.';
        errBox.style.display = 'block';
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Sending…';
      try {
        await api.post('/inquiries', payload);
        form.style.display = 'none';
        sent.style.display = 'block';
        showToast('Your inquiry has been sent');
      } catch (err) {
        errBox.textContent = err.message;
        errBox.style.display = 'block';
      } finally {
        btn.disabled = false;
        btn.textContent = 'Send Inquiry';
      }
    });
  }

  async function loadSimilar(p) {
    const grid = document.getElementById('similarGrid');
    skeletonCards(grid, 4);
    try {
      // Best matches first: same city + type, then same type anywhere, then same city.
      const type = encodeURIComponent(p.property_type || '');
      const city = p.city_id ? encodeURIComponent(p.city_id) : '';
      const queries = [
        city ? `/properties?type=${type}&city=${city}&limit=6` : null,
        `/properties?type=${type}&limit=8`,
        city ? `/properties?city=${city}&limit=8` : null,
      ].filter(Boolean);
      const results = await Promise.all(queries.map((q) => api.get(q).catch(() => ({ data: [] }))));
      const seen = new Set([String(p.id)]);
      const list = [];
      results.forEach((r) =>
        (r.data || []).forEach((x) => {
          if (list.length < 4 && !seen.has(String(x.id))) {
            seen.add(String(x.id));
            list.push(x);
          }
        })
      );
      if (!list.length) {
        grid.closest('section').style.display = 'none';
        return;
      }
      grid.innerHTML = list.map((x) => propertyCardHtml(x)).join('');
      wireFavoriteHearts(grid);
    } catch (e) {
      grid.closest('section').style.display = 'none';
    }
  }

  document.addEventListener('DOMContentLoaded', async function () {
    if (!id) {
      notFound('No property id was given.');
      return;
    }
    try {
      const res = await api.get(`/properties/${encodeURIComponent(id)}`);
      render(res.data);
      trackRecentlyViewed(res.data);
    } catch (err) {
      notFound(err.message);
    }
  });
})();
