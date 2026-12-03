// Bookings, visit requests and messages for the user dashboard and agent panel.
// Same data the mobile app uses (/api/bookings, /api/tours, /api/messages).
// Depends on api.js and panel-common.js.
const AppFeatures = (function () {
  'use strict';

  const pk = (n) => `PKR ${Number(n || 0).toLocaleString('en-PK')}`;
  const isLister = () => canListProperty(getCurrentUser());

  function sectionTitle(text, sub) {
    return `<h3 style="font-weight:800;font-size:.95rem;color:#1A1A1A;margin:1.4rem 0 .2rem;">${escapeHtml(text)}</h3>
      ${sub ? `<p style="color:#6B7280;font-size:.8rem;margin-bottom:.75rem;">${escapeHtml(sub)}</p>` : ''}`;
  }

  function propertyCell(r) {
    return `<div class="flex items-center gap-3" style="text-align:left;">
      ${r.image ? `<img src="${escapeHtml(resolveImage(r.image))}" alt="" loading="lazy" style="width:54px;height:40px;object-fit:cover;border-radius:4px;flex-shrink:0;" />` : ''}
      <div style="min-width:0;">
        <a href="property-detail.html?id=${Number(r.propertyId)}" style="font-weight:700;font-size:.85rem;color:#1A1A1A;">${escapeHtml(r.title || r.propertyTitle || 'Property')}</a>
        ${r.location ? `<div style="font-size:.73rem;color:#9A9690;">${escapeHtml(r.location)}</div>` : ''}
      </div>
    </div>`;
  }

  function contactCell(name, phone) {
    const wa = phone ? buildWhatsAppUrl(phone, `Assalam o Alaikum ${name}, this is about your Apna Ghar request.`) : '';
    return `<div style="text-align:left;">
      <div style="font-weight:700;font-size:.83rem;">${escapeHtml(name || '-')}</div>
      ${phone ? `<div style="font-size:.76rem;"><a href="tel:${escapeHtml(phone)}" style="color:#2D4A8A;">${escapeHtml(phone)}</a>
        ${wa ? ` · <a href="${escapeHtml(wa)}" target="_blank" rel="noopener" style="color:#067647;">WhatsApp</a>` : ''}</div>` : ''}
    </div>`;
  }

  async function run(fn, okMsg, reload) {
    try {
      await fn();
      if (okMsg) showToast(okMsg);
      reload();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  /* ------------------------------------------------------------- bookings */

  async function loadBookings(key) {
    const el = pane(key);
    paneLoading(key);
    try {
      const lister = isLister();
      const [received, mine] = await Promise.all([
        lister ? api.get('/bookings/received') : Promise.resolve({ data: [] }),
        api.get('/bookings/mine'),
      ]);
      const inbox = received.data || [];
      const own = mine.data || [];
      setCount(key, inbox.filter((b) => b.status === 'upcoming').length + own.filter((b) => b.status === 'upcoming').length);

      const amount = (b) => `<span style="font-weight:700;color:#B7791F;">${pk(b.totalAmount)}</span>
        <div style="font-size:.72rem;color:#9A9690;">${escapeHtml(b.paymentPlanLabel || '')}</div>`;
      const dates = (b) => (b.checkIn ? `${escapeHtml(b.checkIn)} → ${escapeHtml(b.checkOut || '')}` : '-');
      const status = (b) => `${pill(b.status)} ${pill(b.paymentStatus === 'paid' ? 'paid' : `payment_${b.paymentStatus}`)}`;

      let html = paneHeader(
        'Bookings',
        lister ? 'Rent and purchase bookings for your listings, and bookings you made.' : 'Bookings you made from the Apna Ghar app.'
      );

      if (lister) {
        html += sectionTitle(
          'Received',
          'Payment is settled directly with the buyer/tenant. Mark it paid once you receive it.'
        );
        html += inbox.length
          ? dataTable(
              ['Booking', 'Property', 'Customer', 'Amount', 'Dates', 'Status', 'Actions'],
              inbox.map((b) => {
                const acts = [];
                if (b.status === 'upcoming' && b.paymentStatus !== 'paid')
                  acts.push(`<button type="button" class="btn btn-success btn-sm" data-bpaid="${b.id}">Mark paid</button>`);
                if (b.status === 'upcoming')
                  acts.push(`<button type="button" class="btn btn-outline btn-sm" data-bdone="${b.id}">Complete</button>`,
                    `<button type="button" class="btn btn-danger btn-sm" data-bcancel="${b.id}">Cancel</button>`);
                return [
                  { label: 'Booking', html: `<strong style="font-size:.8rem;">${escapeHtml(b.bookingCode)}</strong><div style="font-size:.72rem;color:#9A9690;">${formatDate(b.createdAt)}</div>` },
                  { label: 'Property', html: propertyCell(b) },
                  { label: 'Customer', html: contactCell(b.guestName, b.guestPhone) },
                  { label: 'Amount', html: amount(b) },
                  { label: 'Dates', html: dates(b) },
                  { label: 'Status', html: status(b) },
                  { label: 'Actions', html: `<div class="cell-actions">${acts.join('') || '-'}</div>` },
                ];
              })
            )
          : emptyState('No bookings yet', 'When someone books one of your listings from the app, it shows up here.');
      }

      html += sectionTitle('My bookings');
      html += own.length
        ? dataTable(
            ['Booking', 'Property', 'Amount', 'Dates', 'Status', 'Actions'],
            own.map((b) => [
              { label: 'Booking', html: `<strong style="font-size:.8rem;">${escapeHtml(b.bookingCode)}</strong><div style="font-size:.72rem;color:#9A9690;">${formatDate(b.createdAt)}</div>` },
              { label: 'Property', html: propertyCell(b) },
              { label: 'Amount', html: amount(b) },
              { label: 'Dates', html: dates(b) },
              { label: 'Status', html: status(b) + (b.cancelReason ? `<div style="font-size:.72rem;color:#9A9690;margin-top:3px;">${escapeHtml(b.cancelReason)}</div>` : '') },
              {
                label: 'Actions',
                html:
                  b.status === 'upcoming' && b.paymentStatus !== 'paid'
                    ? `<button type="button" class="btn btn-danger btn-sm" data-bcancel="${b.id}">Cancel</button>`
                    : '-',
              },
            ])
          )
        : emptyState('No bookings', 'Bookings you make in the Apna Ghar app appear here.');

      el.innerHTML = html;
      const reload = () => loadBookings(key);
      el.querySelectorAll('[data-bpaid]').forEach((b) =>
        b.addEventListener('click', async () => {
          if (!(await confirmDialog('Mark as paid?', 'Confirm you have received this payment from the customer.', 'Mark paid'))) return;
          run(() => api.put(`/bookings/${b.dataset.bpaid}`, { paymentStatus: 'paid' }), 'Payment recorded', reload);
        })
      );
      el.querySelectorAll('[data-bdone]').forEach((b) =>
        b.addEventListener('click', () =>
          run(() => api.put(`/bookings/${b.dataset.bdone}`, { status: 'completed' }), 'Booking completed', reload)
        )
      );
      el.querySelectorAll('[data-bcancel]').forEach((b) =>
        b.addEventListener('click', async () => {
          if (!(await confirmDialog('Cancel booking?', 'The other person will be notified.', 'Cancel booking'))) return;
          run(() => api.post(`/bookings/${b.dataset.bcancel}/cancel`, { reason: 'Cancelled on website' }), 'Booking cancelled', reload);
        })
      );
    } catch (err) {
      paneError(key, err.message);
    }
  }

  /* --------------------------------------------------------------- visits */

  async function loadVisits(key) {
    const el = pane(key);
    paneLoading(key);
    try {
      const lister = isLister();
      const [received, mine] = await Promise.all([
        lister ? api.get('/tours/received') : Promise.resolve({ data: [] }),
        api.get('/tours/mine'),
      ]);
      const inbox = received.data || [];
      const own = mine.data || [];
      setCount(key, inbox.filter((t) => t.status === 'pending').length);

      const when = (t) => `<strong style="font-size:.83rem;">${formatDate(t.date)}</strong><div style="font-size:.74rem;color:#6B7280;">${escapeHtml(t.timeSlot)}</div>`;
      let html = paneHeader(
        'Visit Requests',
        lister ? 'People who want to see your properties, and visits you requested.' : 'Property visits you requested from the app.'
      );

      if (lister) {
        html += sectionTitle('Received', 'Confirm a time with the visitor, then mark the visit completed afterwards.');
        html += inbox.length
          ? dataTable(
              ['When', 'Property', 'Visitor', 'Status', 'Actions'],
              inbox.map((t) => {
                const acts = [];
                if (t.status === 'pending')
                  acts.push(`<button type="button" class="btn btn-success btn-sm" data-tstatus="confirmed" data-id="${t.id}">Confirm</button>`);
                if (t.status === 'confirmed')
                  acts.push(`<button type="button" class="btn btn-outline btn-sm" data-tstatus="completed" data-id="${t.id}">Completed</button>`);
                if (['pending', 'confirmed'].includes(t.status))
                  acts.push(`<button type="button" class="btn btn-danger btn-sm" data-tstatus="cancelled" data-id="${t.id}">Decline</button>`);
                return [
                  { label: 'When', html: when(t) },
                  { label: 'Property', html: propertyCell(t) },
                  { label: 'Visitor', html: contactCell(t.visitorName, t.visitorPhone) },
                  { label: 'Status', html: pill(t.status) },
                  { label: 'Actions', html: `<div class="cell-actions">${acts.join('') || '-'}</div>` },
                ];
              })
            )
          : emptyState('No visit requests yet', 'Visit requests from the Apna Ghar app appear here.');
      }

      html += sectionTitle('My visit requests');
      html += own.length
        ? dataTable(
            ['When', 'Property', 'Status', 'Actions'],
            own.map((t) => [
              { label: 'When', html: when(t) },
              { label: 'Property', html: propertyCell(t) },
              { label: 'Status', html: pill(t.status) },
              {
                label: 'Actions',
                html: ['pending', 'confirmed'].includes(t.status)
                  ? `<button type="button" class="btn btn-danger btn-sm" data-tstatus="cancelled" data-id="${t.id}">Cancel</button>`
                  : '-',
              },
            ])
          )
        : emptyState('No visit requests', 'Visits you request in the Apna Ghar app appear here.');

      el.innerHTML = html;
      const labels = { confirmed: 'Visit confirmed', completed: 'Marked completed', cancelled: 'Visit cancelled' };
      el.querySelectorAll('[data-tstatus]').forEach((b) =>
        b.addEventListener('click', async () => {
          const s = b.dataset.tstatus;
          if (s === 'cancelled' && !(await confirmDialog('Cancel this visit?', 'The other person will be notified.', 'Yes, cancel'))) return;
          run(() => api.put(`/tours/${b.dataset.id}/status`, { status: s }), labels[s], () => loadVisits(key));
        })
      );
    } catch (err) {
      paneError(key, err.message);
    }
  }

  /* ------------------------------------------------------------- messages */

  let pollTimer = null;
  let openThreadId = null;

  function stopPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
  }

  function timeLabel(iso) {
    if (!iso) return '';
    const d = new Date(String(iso).replace(' ', 'T'));
    if (isNaN(d.getTime())) return '';
    const today = new Date().toDateString() === d.toDateString();
    return today
      ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  }

  async function loadMessages(key) {
    const el = pane(key);
    stopPolling();
    paneLoading(key);
    try {
      const res = await api.get('/messages/threads');
      const threads = res.data || [];
      setCount(key, threads.reduce((s, t) => s + Number(t.unread || 0), 0));

      if (!threads.length) {
        el.innerHTML =
          paneHeader('Messages', 'Chats with buyers and tenants from the Apna Ghar app.') +
          emptyState('No messages yet', 'When someone messages you about a property from the app, the conversation appears here.');
        return;
      }

      el.innerHTML =
        paneHeader('Messages', 'Chats with buyers, tenants and owners.') +
        `<div class="panel ag-chat">
          <div class="ag-chat-list" id="agThreadList"></div>
          <div class="ag-chat-main" id="agChatMain">
            <div class="ag-chat-empty">Select a conversation</div>
          </div>
        </div>`;

      const list = document.getElementById('agThreadList');
      list.innerHTML = threads
        .map(
          (t) => `<button type="button" class="ag-thread${String(t.id) === String(openThreadId) ? ' is-active' : ''}" data-thread="${t.id}">
            ${avatarHtml({ name: t.agentName, avatar_url: t.agentAvatar }, 38)}
            <span class="ag-thread-text">
              <span class="ag-thread-top"><strong>${escapeHtml(t.agentName)}</strong><small>${timeLabel(t.lastMessageAt)}</small></span>
              <span class="ag-thread-prop">${escapeHtml(t.propertyTitle || '')}</span>
              <span class="ag-thread-last">${escapeHtml(t.lastMessage || 'No messages yet')}</span>
            </span>
            ${Number(t.unread) ? `<span class="ag-unread">${Number(t.unread)}</span>` : ''}
          </button>`
        )
        .join('');

      list.querySelectorAll('[data-thread]').forEach((b) =>
        b.addEventListener('click', () => {
          list.querySelectorAll('.ag-thread').forEach((x) => x.classList.toggle('is-active', x === b));
          const badge = b.querySelector('.ag-unread');
          if (badge) badge.remove();
          setCount(
            key,
            [...list.querySelectorAll('.ag-unread')].reduce((s, x) => s + Number(x.textContent || 0), 0)
          );
          openThread(threads.find((t) => String(t.id) === b.dataset.thread));
        })
      );

      const again = openThreadId && threads.find((t) => String(t.id) === String(openThreadId));
      if (again) openThread(again);
    } catch (err) {
      paneError(key, err.message);
    }
  }

  async function openThread(thread) {
    stopPolling();
    openThreadId = thread.id;
    const main = document.getElementById('agChatMain');
    const me = getCurrentUser() || {};
    main.innerHTML = `
      <div class="ag-chat-head">
        <button type="button" class="ag-chat-back" aria-label="Back to conversations">&larr;</button>
        <div style="min-width:0;">
          <strong>${escapeHtml(thread.agentName)}</strong>
          ${thread.propertyId ? `<a href="property-detail.html?id=${Number(thread.propertyId)}">${escapeHtml(thread.propertyTitle || 'View property')}</a>` : ''}
        </div>
      </div>
      <div class="ag-chat-body" id="agChatBody"><div class="skeleton" style="height:60px;"></div></div>
      <form class="ag-chat-form" id="agChatForm" autocomplete="off">
        <input class="form-input" id="agChatInput" maxlength="2000" placeholder="Type a message…" aria-label="Message" />
        <button type="submit" class="btn btn-gold">Send</button>
      </form>`;
    main.closest('.ag-chat').classList.add('is-open');
    main.querySelector('.ag-chat-back').addEventListener('click', () => {
      stopPolling();
      main.closest('.ag-chat').classList.remove('is-open');
    });

    const body = document.getElementById('agChatBody');
    let lastId = null;

    async function refresh() {
      try {
        const res = await api.get(`/messages/threads/${thread.id}`);
        const msgs = res.data || [];
        const newest = msgs.length ? msgs[msgs.length - 1].id : 0;
        if (newest === lastId) return;
        lastId = newest;
        const row = document.querySelector(`.ag-thread[data-thread="${thread.id}"]`);
        if (row && msgs.length) {
          const last = msgs[msgs.length - 1];
          row.querySelector('.ag-thread-last').textContent = last.text;
          row.querySelector('.ag-thread-top small').textContent = timeLabel(last.createdAt);
        }
        body.innerHTML = msgs.length
          ? msgs
              .map(
                (m) => `<div class="ag-msg${String(m.senderId) === String(me.id) ? ' is-mine' : ''}">
                  <div class="ag-bubble">${escapeHtml(m.text)}</div>
                  <small>${timeLabel(m.createdAt)}</small>
                </div>`
              )
              .join('')
          : '<div class="ag-chat-empty">Say hello 👋</div>';
        body.scrollTop = body.scrollHeight;
        api.put(`/messages/threads/${thread.id}/read`, {}).catch(() => {});
      } catch (err) {
        body.innerHTML = `<div class="ag-chat-empty">${escapeHtml(err.message)}</div>`;
      }
    }

    await refresh();
    body.scrollTop = body.scrollHeight;
    pollTimer = setInterval(() => {
      if (!document.hidden && document.getElementById('agChatBody') === body) refresh();
      else if (!document.getElementById('agChatBody')) stopPolling();
    }, 8000);

    document.getElementById('agChatForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('agChatInput');
      const text = input.value.trim();
      if (!text) return;
      input.disabled = true;
      try {
        await api.post(`/messages/threads/${thread.id}`, { text });
        input.value = '';
        lastId = null;
        await refresh();
        body.scrollTop = body.scrollHeight;
      } catch (err) {
        showToast(err.message, true);
      } finally {
        input.disabled = false;
        input.focus();
      }
    });
  }

  // Badge counts on page load, without opening the tabs.
  async function primeCounts(keys) {
    try {
      const lister = isLister();
      const [tr, threads, bm, br] = await Promise.all([
        lister ? api.get('/tours/received').catch(() => ({ data: [] })) : { data: [] },
        api.get('/messages/threads').catch(() => ({ data: [] })),
        api.get('/bookings/mine').catch(() => ({ data: [] })),
        lister ? api.get('/bookings/received').catch(() => ({ data: [] })) : { data: [] },
      ]);
      setCount(keys.visits, (tr.data || []).filter((t) => t.status === 'pending').length);
      setCount(keys.messages, (threads.data || []).reduce((s, t) => s + Number(t.unread || 0), 0));
      setCount(
        keys.bookings,
        [...(bm.data || []), ...(br.data || [])].filter((b) => b.status === 'upcoming').length
      );
    } catch {
      /* counts are optional */
    }
  }

  return { loadBookings, loadVisits, loadMessages, stopPolling, primeCounts };
})();
