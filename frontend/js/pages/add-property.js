(function () {
  'use strict';

  const editId = qs('edit');
  let selectedFiles = [];

  const $ = (id) => document.getElementById(id);

  function renderPreviews() {
    const box = $('imagePreviews');
    box.innerHTML = selectedFiles
      .map(
        (f, i) => `
      <div class="file-preview">
        <img src="${URL.createObjectURL(f)}" alt="" />
        <button type="button" data-remove="${i}" aria-label="Remove">&times;</button>
      </div>`
      )
      .join('');

    box.querySelectorAll('[data-remove]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedFiles.splice(Number(b.dataset.remove), 1);
        renderPreviews();
      });
    });
  }

  function initImagePicker() {
    const input = $('images');
    input.addEventListener('change', () => {
      const incoming = Array.from(input.files || []);
      selectedFiles = selectedFiles.concat(incoming).slice(0, 10);
      if (incoming.length && selectedFiles.length === 10) {
        showToast('You can add up to 10 photos');
      }
      input.value = '';
      renderPreviews();
    });
  }

  function initPriceHint() {
    const price = $('price');
    const hint = $('priceHint');
    const purpose = $('purpose');
    const paint = () => {
      const v = Number(price.value);
      hint.textContent = v > 0 ? `Will appear on the site as: ${formatPKR(v, purpose.value)}` : '';
    };
    price.addEventListener('input', paint);
    purpose.addEventListener('change', paint);
  }

  async function loadCities(selectedId) {
    try {
      const res = await api.get('/cities');
      $('city_id').innerHTML =
        '<option value="">Select city</option>' +
        (res.data || [])
          .map(
            (c) =>
              `<option value="${c.id}" ${String(c.id) === String(selectedId) ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
          )
          .join('');
    } catch (e) {}
  }

  async function loadForEdit() {
    try {
      const res = await api.get(`/properties/${editId}`);
      const p = res.data;

      $('formHeading').textContent = 'Edit Property';
      document.title = 'Edit Property — APNA GHAR';
      $('propertySubmit').textContent = 'Save Changes';

      $('title').value = p.title || '';
      $('description').value = p.description || '';
      $('amenities').value = p.amenities || '';
      $('purpose').value = p.purpose || 'sale';
      $('property_type').value = p.property_type || 'house';
      $('price').value = p.price || '';
      $('area_value').value = p.area_value || '';
      $('area_unit').value = p.area_unit || 'Marla';
      $('beds').value = p.beds || 0;
      $('baths').value = p.baths || 0;
      $('address').value = p.address || '';
      await loadCities(p.city_id);

      const box = $('imagePreviews');
      box.innerHTML = (p.images || [])
        .map(
          (img) => `
        <div class="file-preview" data-image-id="${img.id}">
          <img src="${resolveImage(img.image_url)}" alt="" />
          <button type="button" data-delete-image="${img.id}" aria-label="Delete">&times;</button>
        </div>`
        )
        .join('');

      box.querySelectorAll('[data-delete-image]').forEach((b) => {
        b.addEventListener('click', async () => {
          const ok = await confirmDialog(
            'Delete photo?',
            'This photo will be permanently removed from the listing.'
          );
          if (!ok) return;
          try {
            await api.del(`/properties/${p.id}/images/${b.dataset.deleteImage}`);
            b.closest('.file-preview').remove();
            showToast('Photo removed');
          } catch (err) {
            showToast(err.message, true);
          }
        });
      });

      const user = getCurrentUser();
      if (user && user.role !== 'admin') {
        $('approvalNote').textContent =
          'After editing, this listing will go back to admin approval.';
      }
    } catch (err) {
      showToast(err.message, true);
      setTimeout(() => {
        window.location.href = 'dashboard.html';
      }, 1200);
    }
  }

  function collect() {
    return {
      title: $('title').value.trim(),
      description: $('description').value.trim(),
      amenities: $('amenities').value.trim(),
      purpose: $('purpose').value,
      property_type: $('property_type').value,
      price: $('price').value,
      beds: Number($('beds').value) || 0,
      baths: Number($('baths').value) || 0,
      area_value: $('area_value').value || null,
      area_unit: $('area_unit').value,
      address: $('address').value.trim(),
      city_id: $('city_id').value || null,
    };
  }

  async function submit(e) {
    e.preventDefault();
    const errBox = $('propertyError');
    const btn = $('propertySubmit');
    errBox.style.display = 'none';

    const data = collect();
    if (!data.title || !data.price) {
      errBox.textContent = 'Title and price are required.';
      errBox.style.display = 'block';
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Saving…';

    try {
      if (editId) {
        await api.put(`/properties/${editId}`, data);
        if (selectedFiles.length) {
          const fd = new FormData();
          selectedFiles.forEach((f) => fd.append('images', f));
          await api.post(`/properties/${editId}/images`, fd);
        }
        showToast('Listing updated');
        setTimeout(() => {
          window.location.href = `property-detail.html?id=${editId}`;
        }, 900);
      } else {
        const fd = new FormData();
        Object.keys(data).forEach((k) => {
          if (data[k] !== null && data[k] !== '') fd.append(k, data[k]);
        });
        selectedFiles.forEach((f) => fd.append('images', f));

        const res = await api.post('/properties', fd);
        showToast(res.message || 'Property submitted');
        const user = getCurrentUser();
        setTimeout(() => {
          window.location.href =
            user && user.role === 'agent' ? 'agent-panel.html' : 'dashboard.html';
        }, 1000);
      }
    } catch (err) {
      errBox.textContent = err.message;
      errBox.style.display = 'block';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      btn.disabled = false;
      btn.textContent = editId ? 'Save Changes' : 'Submit Property';
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!requireLogin()) return;

    const user = getCurrentUser();
    if (!canListProperty(user) && !editId) {
      const wrap = document.querySelector('main') || document.body;
      wrap.innerHTML =
        '<div style="max-width:460px;margin:14vh auto;padding:2rem;text-align:center;font-family:Manrope,sans-serif;">' +
        '<h1 style="font-size:1.3rem;font-weight:800;margin-bottom:.6rem;">Only owners and agents can add properties</h1>' +
        '<p style="color:#6B7280;font-size:.9rem;line-height:1.7;margin-bottom:1.25rem;">Your account is a buyer account — you can browse listings, save favourites and send inquiries. To list a property, create a Property Owner or Agent account.</p>' +
        '<a href="properties.html" style="background:#B7791F;color:#fff;padding:.65rem 1.4rem;border-radius:5px;font-weight:700;display:inline-block;">Browse Properties</a></div>';
      return;
    }
    if (user && user.role === 'admin') {
      $('approvalNote').textContent = 'Listings added by an admin go live immediately.';
    }

    initImagePicker();
    initPriceHint();
    if (editId) loadForEdit();
    else loadCities();
    $('propertyForm').addEventListener('submit', submit);
  });
})();
