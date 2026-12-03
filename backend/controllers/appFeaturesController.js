// Mobile app features: property reviews, tour requests, bookings, user-to-user chat.
// Responses use camelCase field names because the Flutter app reads them directly.
const crypto = require('crypto');
const db = require('../config/db');
const { createNotification } = require('./notificationController');

const bad = (res, message, status = 400) => res.status(status).json({ success: false, message });
const clean = (v, max) => String(v ?? '').trim().slice(0, max);
const PHONE_RE = /^[+0-9][0-9\s-]{6,19}$/;

// The person who answers for a listing: the assigned agent's user, else the owner.
async function loadListing(propertyId) {
  const { rows } = await db.query(
    `SELECT p.id, p.title, p.price, p.purpose, p.property_type, p.address, p.status, p.owner_id,
            COALESCE(a.user_id, p.owner_id) AS contact_user_id, c.name AS city_name,
            (SELECT image_url FROM property_images pi WHERE pi.property_id = p.id
               ORDER BY pi.is_cover DESC, pi.sort_order ASC, pi.id ASC LIMIT 1) AS cover_image
       FROM properties p
       LEFT JOIN agents a ON a.id = p.agent_id
       LEFT JOIN cities c ON c.id = p.city_id
      WHERE p.id = ?`,
    [Number(propertyId) || 0]
  );
  return rows[0] || null;
}

/* ------------------------------------------------------------------ reviews */

const REVIEW_SELECT = `r.id, r.property_id AS propertyId, r.user_id AS userId, u.full_name AS authorName,
  r.rating, r.comment, r.created_at AS createdAt`;

async function listPropertyReviews(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT ${REVIEW_SELECT} FROM property_reviews r JOIN users u ON u.id = r.user_id
        WHERE r.property_id = ? AND r.status = 'visible' ORDER BY r.created_at DESC LIMIT 100`,
      [Number(req.params.propertyId) || 0]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

// One review per user per property; posting again updates it.
async function createPropertyReview(req, res, next) {
  try {
    const propertyId = req.body.propertyId ?? req.body.property_id;
    const rating = Number(req.body.rating);
    const comment = clean(req.body.comment, 1000);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return bad(res, 'Rating must be a whole number from 1 to 5.');
    }
    const listing = await loadListing(propertyId);
    if (!listing || listing.status !== 'approved') return bad(res, 'Property not found', 404);
    if (listing.owner_id === req.user.id || listing.contact_user_id === req.user.id) {
      return bad(res, 'You cannot review your own listing.', 403);
    }
    await db.query(
      `INSERT INTO property_reviews (property_id, user_id, rating, comment) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE rating = VALUES(rating), comment = VALUES(comment), status = 'visible'`,
      [listing.id, req.user.id, rating, comment]
    );
    const { rows } = await db.query(
      `SELECT ${REVIEW_SELECT} FROM property_reviews r JOIN users u ON u.id = r.user_id
        WHERE r.property_id = ? AND r.user_id = ?`,
      [listing.id, req.user.id]
    );
    createNotification({
      userId: listing.contact_user_id,
      title: 'New review',
      message: `"${listing.title}" received a ${rating}-star review.`,
      propertyId: listing.id,
    });
    res.status(201).json({ success: true, message: 'Thanks for your review!', data: rows[0] });
  } catch (err) {
    next(err);
  }
}

/* -------------------------------------------------------------------- tours */

const TOUR_STATUSES = ['pending', 'confirmed', 'completed', 'cancelled'];
const TOUR_SELECT = `t.id, t.property_id AS propertyId, p.title AS propertyTitle,
  DATE_FORMAT(t.visit_date, '%Y-%m-%d') AS date, t.time_slot AS timeSlot,
  t.visitor_name AS visitorName, t.visitor_phone AS visitorPhone, t.status, t.created_at AS createdAt`;

async function createTour(req, res, next) {
  try {
    const listing = await loadListing(req.body.propertyId ?? req.body.property_id);
    if (!listing || listing.status !== 'approved') return bad(res, 'Property not found', 404);
    if (listing.contact_user_id === req.user.id) return bad(res, 'This is your own listing.', 403);

    const date = clean(req.body.date, 10);
    const timeSlot = clean(req.body.timeSlot ?? req.body.time_slot, 40);
    const visitorName = clean(req.body.visitorName ?? req.body.visitor_name, 120);
    const visitorPhone = clean(req.body.visitorPhone ?? req.body.visitor_phone, 20);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
      return bad(res, 'Choose a valid visit date.');
    }
    const today = new Date().toISOString().slice(0, 10);
    if (date < today) return bad(res, 'The visit date cannot be in the past.');
    if (!timeSlot) return bad(res, 'Choose a time slot.');
    if (!visitorName) return bad(res, 'Visitor name is required.');
    if (!PHONE_RE.test(visitorPhone)) return bad(res, 'Enter a valid phone number.');

    const ins = await db.query(
      `INSERT INTO tour_requests (property_id, user_id, owner_id, visit_date, time_slot, visitor_name, visitor_phone)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [listing.id, req.user.id, listing.contact_user_id, date, timeSlot, visitorName, visitorPhone]
    );
    const { rows } = await db.query(
      `SELECT ${TOUR_SELECT} FROM tour_requests t JOIN properties p ON p.id = t.property_id WHERE t.id = ?`,
      [ins.insertId]
    );
    createNotification({
      userId: listing.contact_user_id,
      title: 'New visit request',
      message: `${visitorName} wants to visit "${listing.title}" on ${date} (${timeSlot}).`,
      propertyId: listing.id,
    });
    res.status(201).json({ success: true, message: 'Visit request sent', data: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function myTours(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT ${TOUR_SELECT} FROM tour_requests t JOIN properties p ON p.id = t.property_id
        WHERE t.user_id = ? ORDER BY t.visit_date DESC, t.id DESC`,
      [req.user.id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

// Visit requests for my listings (owners / agents); admins see all.
async function receivedTours(req, res, next) {
  try {
    const isAdmin = req.user.role === 'admin';
    const { rows } = await db.query(
      `SELECT ${TOUR_SELECT} FROM tour_requests t JOIN properties p ON p.id = t.property_id
        ${isAdmin ? '' : 'WHERE t.owner_id = ?'} ORDER BY t.visit_date DESC, t.id DESC LIMIT 200`,
      isAdmin ? [] : [req.user.id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

// Owner/agent/admin can confirm, complete or cancel; the visitor can only cancel.
async function updateTourStatus(req, res, next) {
  try {
    const status = String(req.body.status || '');
    if (!TOUR_STATUSES.includes(status)) {
      return bad(res, `status must be one of: ${TOUR_STATUSES.join(', ')}`);
    }
    const { rows } = await db.query(
      `SELECT t.*, p.title FROM tour_requests t JOIN properties p ON p.id = t.property_id WHERE t.id = ?`,
      [Number(req.params.id) || 0]
    );
    const tour = rows[0];
    if (!tour) return bad(res, 'Visit request not found', 404);
    const isHost = tour.owner_id === req.user.id || req.user.role === 'admin';
    const isVisitor = tour.user_id === req.user.id;
    if (!isHost && !(isVisitor && status === 'cancelled')) return bad(res, 'Not authorized', 403);
    if (['completed', 'cancelled'].includes(tour.status)) {
      return bad(res, `This visit is already ${tour.status}.`, 409);
    }
    await db.query('UPDATE tour_requests SET status = ? WHERE id = ?', [status, tour.id]);
    const notifyId = isVisitor ? tour.owner_id : tour.user_id;
    createNotification({
      userId: notifyId,
      title: 'Visit request updated',
      message: `Your visit for "${tour.title}" on ${String(tour.visit_date).slice(0, 10)} is now ${status}.`,
      propertyId: tour.property_id,
    });
    res.json({ success: true, data: { id: tour.id, status } });
  } catch (err) {
    next(err);
  }
}

/* ----------------------------------------------------------------- bookings */

// No online payment gateway yet: amounts are calculated here and payment is
// settled directly with the owner/agent, so paymentStatus stays "pending"
// until an owner/admin updates it.
const TOKEN_PERCENT = Number(process.env.BOOKING_TOKEN_PERCENT || 10);

function quoteFor(listing, body) {
  const type = body.transactionType === 'buy' ? 'buy' : 'rent';
  const price = Number(listing.price) || 0;
  if (type === 'rent') {
    if (listing.purpose !== 'rent') throw Object.assign(new Error('This property is for sale, not rent.'), { statusCode: 400 });
    const months = Math.min(60, Math.max(1, parseInt(body.monthsCount, 10) || 1));
    return {
      type,
      months,
      mode: null,
      total: price * months,
      lines: [{ label: `Rent (${months} month${months > 1 ? 's' : ''} × Rs. ${price.toLocaleString('en-PK')})`, amount: price * months }],
      planLabel: `${months} month${months > 1 ? 's' : ''} rent`,
    };
  }
  if (listing.purpose !== 'sale') throw Object.assign(new Error('This property is for rent, not sale.'), { statusCode: 400 });
  const mode = body.buyPaymentMode === 'full' ? 'full' : 'token';
  const total = mode === 'full' ? price : Math.round(price * TOKEN_PERCENT) / 100;
  return {
    type,
    months: null,
    mode,
    total,
    lines: [
      mode === 'full'
        ? { label: 'Full property price', amount: price }
        : { label: `Token money (${TOKEN_PERCENT}% of price)`, amount: total },
    ],
    planLabel: mode === 'full' ? 'Full payment' : `Token money (${TOKEN_PERCENT}%)`,
  };
}

async function quoteBooking(req, res, next) {
  try {
    const listing = await loadListing(req.body.propertyId ?? req.body.property_id);
    if (!listing || listing.status !== 'approved') return bad(res, 'Property not found', 404);
    const q = quoteFor(listing, req.body);
    res.json({ success: true, data: { lines: q.lines, totalAmount: q.total } });
  } catch (err) {
    if (err.statusCode === 400) return bad(res, err.message);
    next(err);
  }
}

const BOOKING_SELECT = `b.id, b.booking_code AS bookingCode, b.property_id AS propertyId, p.title,
  p.property_type AS category, p.purpose, CONCAT_WS(', ', NULLIF(p.address, ''), c.name) AS location,
  (SELECT image_url FROM property_images pi WHERE pi.property_id = p.id
     ORDER BY pi.is_cover DESC, pi.sort_order ASC, pi.id ASC LIMIT 1) AS image,
  b.transaction_type AS transactionType, b.buy_payment_mode AS buyPaymentMode, b.months_count AS monthsCount,
  b.payment_method AS paymentMethod, b.payment_status AS paymentStatus, b.unit_price AS price,
  b.total_amount AS totalAmount, b.check_in AS checkIn, b.check_out AS checkOut,
  b.guest_name AS guestName, b.guest_phone AS guestPhone, b.status, b.cancel_reason AS cancelReason,
  b.created_at AS createdAt`;
const BOOKING_FROM = `FROM bookings b JOIN properties p ON p.id = b.property_id LEFT JOIN cities c ON c.id = p.city_id`;

function withPlanLabel(row) {
  if (!row) return row;
  row.paymentPlanLabel =
    row.transactionType === 'rent'
      ? `${row.monthsCount || 1} month${(row.monthsCount || 1) > 1 ? 's' : ''} rent`
      : row.buyPaymentMode === 'full'
        ? 'Full payment'
        : 'Token money';
  return row;
}

async function createBooking(req, res, next) {
  try {
    const b = req.body;
    const listing = await loadListing(b.propertyId ?? b.property_id);
    if (!listing || listing.status !== 'approved') return bad(res, 'Property not found', 404);
    if (listing.contact_user_id === req.user.id || listing.owner_id === req.user.id) {
      return bad(res, 'You cannot book your own listing.', 403);
    }
    const guestName = clean(b.guestName, 120);
    const guestPhone = clean(b.guestPhone, 20);
    if (!guestName) return bad(res, 'Name is required.');
    if (!PHONE_RE.test(guestPhone)) return bad(res, 'Enter a valid phone number.');

    const q = quoteFor(listing, b);
    let cnic = null;
    if (q.type === 'buy') {
      cnic = String(b.buyerCnic || '').replace(/\D/g, '');
      if (cnic.length !== 13) return bad(res, 'Enter a valid 13-digit CNIC.');
    }

    const open = await db.query(
      `SELECT id FROM bookings WHERE property_id = ? AND user_id = ? AND status = 'upcoming' LIMIT 1`,
      [listing.id, req.user.id]
    );
    if (open.rows.length) return bad(res, 'You already have an active booking for this property.', 409);

    const code = `AG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const ins = await db.query(
      `INSERT INTO bookings (booking_code, property_id, user_id, owner_id, transaction_type, guest_name, guest_phone,
         check_in, check_out, months_count, buy_payment_mode, buyer_cnic, payment_method, unit_price, total_amount)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        code,
        listing.id,
        req.user.id,
        listing.contact_user_id,
        q.type,
        guestName,
        guestPhone,
        clean(b.checkIn, 30) || null,
        clean(b.checkOut, 30) || null,
        q.months,
        q.mode,
        cnic,
        clean(b.paymentMethod, 30) || null,
        Number(listing.price) || 0,
        q.total,
      ]
    );
    const { rows } = await db.query(`SELECT ${BOOKING_SELECT} ${BOOKING_FROM} WHERE b.id = ?`, [ins.insertId]);
    createNotification({
      userId: listing.contact_user_id,
      title: 'New booking request',
      message: `${guestName} (${guestPhone}) booked "${listing.title}" – ${q.planLabel}. Booking ${code}.`,
      propertyId: listing.id,
    });
    res.status(201).json({ success: true, message: 'Booking created', data: withPlanLabel(rows[0]) });
  } catch (err) {
    if (err.statusCode === 400) return bad(res, err.message);
    next(err);
  }
}

async function myBookings(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT ${BOOKING_SELECT} ${BOOKING_FROM} WHERE b.user_id = ? ORDER BY b.id DESC`,
      [req.user.id]
    );
    res.json({ success: true, data: rows.map(withPlanLabel) });
  } catch (err) {
    next(err);
  }
}

async function receivedBookings(req, res, next) {
  try {
    const isAdmin = req.user.role === 'admin';
    const { rows } = await db.query(
      `SELECT ${BOOKING_SELECT} ${BOOKING_FROM} ${isAdmin ? '' : 'WHERE b.owner_id = ?'} ORDER BY b.id DESC LIMIT 200`,
      isAdmin ? [] : [req.user.id]
    );
    res.json({ success: true, data: rows.map(withPlanLabel) });
  } catch (err) {
    next(err);
  }
}

async function cancelBooking(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT b.*, p.title FROM bookings b JOIN properties p ON p.id = b.property_id WHERE b.id = ?`,
      [Number(req.params.id) || 0]
    );
    const booking = rows[0];
    if (!booking) return bad(res, 'Booking not found', 404);
    const isGuest = booking.user_id === req.user.id;
    const isHost = booking.owner_id === req.user.id || req.user.role === 'admin';
    if (!isGuest && !isHost) return bad(res, 'Not authorized', 403);
    if (booking.status !== 'upcoming') return bad(res, `This booking is already ${booking.status}.`, 409);
    if (booking.payment_status === 'paid' && !isHost) {
      return bad(res, 'This booking is paid. Please contact the owner or support to cancel.', 409);
    }
    const reason = clean(req.body.reason, 255) || 'Cancelled';
    await db.query(`UPDATE bookings SET status = 'cancelled', cancel_reason = ? WHERE id = ?`, [reason, booking.id]);
    createNotification({
      userId: isGuest ? booking.owner_id : booking.user_id,
      title: 'Booking cancelled',
      message: `Booking ${booking.booking_code} for "${booking.title}" was cancelled.`,
      propertyId: booking.property_id,
    });
    res.json({ success: true, message: 'Booking cancelled' });
  } catch (err) {
    next(err);
  }
}

// Owner/agent/admin: mark payment received or booking completed.
async function updateBooking(req, res, next) {
  try {
    const { rows } = await db.query('SELECT * FROM bookings WHERE id = ?', [Number(req.params.id) || 0]);
    const booking = rows[0];
    if (!booking) return bad(res, 'Booking not found', 404);
    if (booking.owner_id !== req.user.id && req.user.role !== 'admin') return bad(res, 'Not authorized', 403);
    const sets = [];
    const params = [];
    if (req.body.paymentStatus !== undefined) {
      if (!['pending', 'paid', 'failed', 'refunded'].includes(req.body.paymentStatus)) {
        return bad(res, 'paymentStatus must be pending, paid, failed or refunded.');
      }
      sets.push('payment_status = ?');
      params.push(req.body.paymentStatus);
    }
    if (req.body.status !== undefined) {
      if (!['upcoming', 'completed', 'cancelled'].includes(req.body.status)) {
        return bad(res, 'status must be upcoming, completed or cancelled.');
      }
      sets.push('status = ?');
      params.push(req.body.status);
    }
    if (!sets.length) return bad(res, 'Nothing to update.');
    await db.query(`UPDATE bookings SET ${sets.join(', ')} WHERE id = ?`, [...params, booking.id]);
    const out = await db.query(`SELECT ${BOOKING_SELECT} ${BOOKING_FROM} WHERE b.id = ?`, [booking.id]);
    res.json({ success: true, data: withPlanLabel(out.rows[0]) });
  } catch (err) {
    next(err);
  }
}

/* --------------------------------------------------------------------- chat */

// Thread rows are shaped for the viewer: agentName/agentAvatar are "the other person".
function threadSelect() {
  return `t.id, t.property_id AS propertyId, p.title AS propertyTitle, t.buyer_id AS userId, t.owner_id AS agentId,
    other.full_name AS agentName, other.avatar_url AS agentAvatar,
    COALESCE(ag.is_verified, FALSE) AS verified,
    (SELECT m.body FROM chat_messages m WHERE m.thread_id = t.id ORDER BY m.id DESC LIMIT 1) AS lastMessage,
    (SELECT m.created_at FROM chat_messages m WHERE m.thread_id = t.id ORDER BY m.id DESC LIMIT 1) AS lastMessageAt,
    (SELECT COUNT(*) FROM chat_messages m WHERE m.thread_id = t.id AND m.sender_id <> ? AND m.is_read = FALSE) AS unread,
    t.updated_at AS updatedAt`;
}
function threadFrom() {
  return `FROM chat_threads t
    LEFT JOIN properties p ON p.id = t.property_id
    JOIN users other ON other.id = IF(t.buyer_id = ?, t.owner_id, t.buyer_id)
    LEFT JOIN agents ag ON ag.user_id = other.id`;
}

async function loadThreadFor(threadId, userId) {
  const { rows } = await db.query(
    `SELECT ${threadSelect()} ${threadFrom()} WHERE t.id = ? AND (t.buyer_id = ? OR t.owner_id = ?)`,
    [userId, userId, Number(threadId) || 0, userId, userId]
  );
  return rows[0] || null;
}

async function listThreads(req, res, next) {
  try {
    const uid = req.user.id;
    const { rows } = await db.query(
      `SELECT ${threadSelect()} ${threadFrom()} WHERE t.buyer_id = ? OR t.owner_id = ? ORDER BY t.updated_at DESC`,
      [uid, uid, uid, uid]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

async function openThread(req, res, next) {
  try {
    const listing = await loadListing(req.body.propertyId ?? req.body.property_id);
    if (!listing) return bad(res, 'Property not found', 404);
    const ownerId = listing.contact_user_id;
    if (ownerId === req.user.id) return bad(res, 'This is your own listing.', 400);
    await db.query(
      `INSERT IGNORE INTO chat_threads (property_id, buyer_id, owner_id) VALUES (?, ?, ?)`,
      [listing.id, req.user.id, ownerId]
    );
    const found = await db.query(
      'SELECT id FROM chat_threads WHERE property_id = ? AND buyer_id = ? AND owner_id = ?',
      [listing.id, req.user.id, ownerId]
    );
    res.json({ success: true, data: await loadThreadFor(found.rows[0].id, req.user.id) });
  } catch (err) {
    next(err);
  }
}

async function listMessages(req, res, next) {
  try {
    const thread = await loadThreadFor(req.params.threadId, req.user.id);
    if (!thread) return bad(res, 'Conversation not found', 404);
    const { rows } = await db.query(
      `SELECT id, sender_id AS senderId, body AS text, is_read AS \`read\`, created_at AS createdAt
         FROM chat_messages WHERE thread_id = ? ORDER BY id ASC LIMIT 500`,
      [thread.id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

async function sendMessage(req, res, next) {
  try {
    const thread = await loadThreadFor(req.params.threadId, req.user.id);
    if (!thread) return bad(res, 'Conversation not found', 404);
    const text = clean(req.body.text, 2000);
    if (!text) return bad(res, 'Message cannot be empty.');
    const ins = await db.query(
      'INSERT INTO chat_messages (thread_id, sender_id, body) VALUES (?, ?, ?)',
      [thread.id, req.user.id, text]
    );
    await db.query('UPDATE chat_threads SET updated_at = NOW() WHERE id = ?', [thread.id]);
    const { rows } = await db.query(
      `SELECT id, sender_id AS senderId, body AS text, is_read AS \`read\`, created_at AS createdAt
         FROM chat_messages WHERE id = ?`,
      [ins.insertId]
    );
    const otherId = Number(thread.userId) === req.user.id ? thread.agentId : thread.userId;
    // One unread "new message" notification per conversation is enough.
    const pending = await db.query(
      `SELECT id FROM notifications WHERE user_id = ? AND is_read = FALSE AND title = 'New message'
         AND message LIKE ? LIMIT 1`,
      [otherId, `%${req.user.full_name}%`]
    );
    if (!pending.rows.length) {
      createNotification({
        userId: otherId,
        title: 'New message',
        message: `${req.user.full_name} sent you a message${thread.propertyTitle ? ` about "${thread.propertyTitle}"` : ''}.`,
        propertyId: thread.propertyId,
      });
    }
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function markThreadRead(req, res, next) {
  try {
    const thread = await loadThreadFor(req.params.threadId, req.user.id);
    if (!thread) return bad(res, 'Conversation not found', 404);
    await db.query(
      'UPDATE chat_messages SET is_read = TRUE WHERE thread_id = ? AND sender_id <> ? AND is_read = FALSE',
      [thread.id, req.user.id]
    );
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listPropertyReviews,
  createPropertyReview,
  createTour,
  myTours,
  receivedTours,
  updateTourStatus,
  quoteBooking,
  createBooking,
  myBookings,
  receivedBookings,
  cancelBooking,
  updateBooking,
  listThreads,
  openThread,
  listMessages,
  sendMessage,
  markThreadRead,
};
