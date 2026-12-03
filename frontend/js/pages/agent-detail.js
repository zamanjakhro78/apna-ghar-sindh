(function () {
  'use strict';

  const root = document.getElementById('agentRoot');
  const id = qs('id');

  function render(a) {
    document.title = `${a.full_name} — APNA GHAR`;
    const waUrl = buildWhatsAppUrl(
      a.whatsapp || a.phone,
      `Hi ${a.full_name}, I saw your profile on Apna Ghar and wanted to get in touch.`
    );
    const telUrl = a.phone ? `tel:${String(a.phone).replace(/[^\d+]/g, '')}` : null;
    const reviews = Number(a.review_count || 0);

    root.innerHTML = `
      <div class="panel" style="padding:1.5rem;margin-bottom:1.25rem;">
        <div class="flex gap-4" style="flex-wrap:wrap;align-items:flex-start;">
          ${avatarHtml(a, 96)}
          <div style="flex:1;min-width:200px;">
            <div class="flex items-center gap-2" style="flex-wrap:wrap;">
              <h1 style="font-weight:800;font-size:1.35rem;color:#1A1A1A;">${escapeHtml(a.full_name)}</h1>
              ${a.is_verified ? verifiedBadge() : ''}
            </div>
            <p style="color:#B7791F;font-size:.84rem;font-weight:700;margin:.2rem 0 .4rem;">
              ${escapeHtml(a.agency_name || 'Independent Agent')}${a.city_name ? ' · ' + escapeHtml(a.city_name) : ''}
            </p>
            <p style="font-size:.84rem;margin-bottom:.6rem;">
              ${
                reviews
                  ? `${starsHtml(a.rating)} <strong>${Number(a.rating).toFixed(1)}</strong> <span style="color:#6B7280;">· ${formatNumber(reviews)} ${reviews === 1 ? 'review' : 'reviews'}</span>`
                  : '<span style="color:#6B7280;">No reviews yet</span>'
              }
            </p>
            <p style="color:#4A5568;font-size:.86rem;line-height:1.8;">${escapeHtml(a.bio || 'Local property agent in District Thatta.')}</p>
          </div>
        </div>

        <div class="stat-grid" style="margin-top:1.25rem;">
          <div class="stat-card"><div class="value">${formatNumber(a.active_listings || 0)}</div><div class="label">ACTIVE LISTINGS</div></div>
          <div class="stat-card"><div class="value">${formatNumber(a.properties_sold || 0)}</div><div class="label">SOLD / RENTED</div></div>
          <div class="stat-card"><div class="value">${a.experience_years || 0}</div><div class="label">YEARS EXP</div></div>
          <div class="stat-card"><div class="value">${formatNumber(a.property_views || 0)}</div><div class="label">LISTING VIEWS</div></div>
        </div>

        <div class="flex gap-2 flex-wrap" style="margin-top:1.25rem;">
          ${telUrl ? `<a href="${telUrl}" class="btn btn-primary">Contact Agent</a>` : ''}
          ${waUrl ? `<a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="whatsapp-agent-btn" style="padding:.6rem 1rem;">WhatsApp Agent</a>` : ''}
        </div>
      </div>

      <section style="margin-bottom:1.75rem;">
        <p class="eyebrow">LISTINGS</p>
        <h2 class="section-title" style="font-size:1.25rem;margin-bottom:1rem;">Properties by ${escapeHtml(a.full_name.split(' ')[0])}</h2>
        <div class="card-grid" id="agentListings"></div>
      </section>

      <section>
        <p class="eyebrow">FEEDBACK</p>
        <h2 class="section-title" style="font-size:1.25rem;margin-bottom:1rem;">Ratings &amp; Reviews</h2>
        <div id="reviewList" class="flex flex-col gap-3" style="margin-bottom:1.25rem;"></div>
        <div class="panel" style="padding:1.25rem;" id="reviewFormWrap"></div>
      </section>`;

    const grid = document.getElementById('agentListings');
    const mine = a.properties || [];
    if (!mine.length) {
      grid.innerHTML =
        '<div class="empty-state" style="grid-column:1/-1;"><h3>No listings yet</h3><p>This agent has no live listings at the moment.</p></div>';
    } else {
      grid.innerHTML = mine
        .slice(0, 6)
        .map((p) => propertyCardHtml(p))
        .join('');
      wireFavoriteHearts(grid);
    }
    loadReviews(a);
  }

  async function loadReviews(a) {
    const list = document.getElementById('reviewList');
    const formWrap = document.getElementById('reviewFormWrap');
    let mineReview = null;

    try {
      const res = await api.get(`/agents/${a.id}/reviews`);
      const reviews = res.data || [];
      mineReview = reviews.find((r) => r.mine) || null;
      list.innerHTML = reviews.length
        ? reviews
            .map(
              (r) => `
        <div class="panel" style="padding:1rem;${r.hidden ? 'opacity:.7;' : ''}">
          <div class="flex items-center justify-between" style="margin-bottom:.4rem;">
            <span style="font-weight:700;font-size:.88rem;color:#1A1A1A;">${escapeHtml(r.reviewer_name || 'User')}${r.mine ? ' <span class="pill pill-pending" style="margin-left:4px;">Your review</span>' : ''}</span>
            ${starsHtml(r.rating)}
          </div>
          ${r.hidden ? '<p class="form-hint" style="color:#B45309;">This review was hidden by a moderator and is only visible to you.</p>' : ''}
          <p style="color:#4A5568;font-size:.84rem;line-height:1.7;">${escapeHtml(r.comment || '')}</p>
          <p class="form-hint">${formatDate(r.created_at)}${r.updated_at && r.updated_at !== r.created_at ? ' · edited' : ''}</p>
        </div>`
            )
            .join('')
        : '<p style="color:#9A9690;font-size:.85rem;">No reviews yet — you could be the first to write one.</p>';
    } catch (e) {
      list.innerHTML = '';
    }

    if (!isLoggedIn()) {
      formWrap.innerHTML = `<p style="font-size:.85rem;color:#6B7280;">
        <a href="login.html" class="link-accent">Log in</a> to rate and review this agent.</p>`;
      return;
    }
    const me = getCurrentUser();
    if (me && me.id === a.user_id) {
      formWrap.innerHTML =
        '<p style="font-size:.85rem;color:#6B7280;">You cannot review your own profile.</p>';
      return;
    }

    const cur = mineReview ? mineReview.rating : 0;
    formWrap.innerHTML = `
      <h3 style="font-weight:700;font-size:.92rem;color:#1A1A1A;margin-bottom:.9rem;">${mineReview ? 'Edit Your Review' : 'Leave a Review'}</h3>
      <form class="flex flex-col gap-3" id="reviewForm">
        <div>
          <span class="form-label" id="rLabel">YOUR RATING</span>
          <div class="rating-input" role="radiogroup" aria-labelledby="rLabel">
            ${[5, 4, 3, 2, 1].map((n) => `<input type="radio" name="rRating" id="rate${n}" value="${n}" ${n === cur ? 'checked' : ''}><label for="rate${n}" title="${n} star${n > 1 ? 's' : ''}">★</label>`).join('')}
          </div>
        </div>
        <div>
          <label class="form-label" for="rComment">REVIEW</label>
          <textarea class="form-textarea" id="rComment" rows="3" maxlength="1500" placeholder="Share your experience with this agent...">${escapeHtml(mineReview ? mineReview.comment || '' : '')}</textarea>
        </div>
        <div class="flex gap-2">
          <button type="submit" class="btn btn-gold">${mineReview ? 'Update Review' : 'Submit Review'}</button>
          ${mineReview ? '<button type="button" class="btn btn-outline" id="rDelete">Delete My Review</button>' : ''}
        </div>
      </form>`;

    document.getElementById('reviewForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const picked = document.querySelector('input[name="rRating"]:checked');
      if (!picked) {
        showToast('Select a star rating first.', true);
        return;
      }
      try {
        const r = await api.post(`/agents/${a.id}/reviews`, {
          rating: Number(picked.value),
          comment: document.getElementById('rComment').value.trim(),
        });
        showToast(r.message || 'Review saved');
        refresh(a.id);
      } catch (err) {
        showToast(err.message, true);
      }
    });
    const del = document.getElementById('rDelete');
    if (del)
      del.addEventListener('click', async () => {
        if (
          !(await confirmDialog(
            'Delete your review?',
            'Your rating will be removed from this agent’s profile.'
          ))
        )
          return;
        try {
          await api.del(`/agents/${a.id}/reviews/mine`);
          showToast('Your review was deleted');
          refresh(a.id);
        } catch (err) {
          showToast(err.message, true);
        }
      });
  }

  async function refresh(agentId) {
    const res = await api.get(`/agents/${encodeURIComponent(agentId)}`);
    render(res.data);
  }

  document.addEventListener('DOMContentLoaded', async function () {
    if (!id) {
      root.innerHTML =
        '<div class="empty-state"><h3>Agent not found</h3><a href="agents.html" class="btn btn-gold">All Agents</a></div>';
      return;
    }
    try {
      await refresh(id);
    } catch (err) {
      root.innerHTML = `<div class="empty-state"><h3>Agent not found</h3><p>${escapeHtml(err.message)}</p>
        <a href="agents.html" class="btn btn-gold">All Agents</a></div>`;
    }
  });
})();
