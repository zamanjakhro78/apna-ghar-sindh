const db = require('../config/db');
const upload = require('../middleware/upload');
const { createNotification } = require('./notificationController');
const v = require('../utils/validate');

const LIST_SELECT = `
  p.id, p.title, p.purpose, p.property_type, p.price, p.price_unit, p.status, p.is_featured,
  p.featured_until, p.views, p.owner_id, p.agent_id, p.created_at, p.address,
  c.id AS city_id, c.name AS city_name,
  u.full_name AS owner_name, u.email AS owner_email, u.role AS owner_role,
  (SELECT image_url FROM property_images pi WHERE pi.property_id = p.id
     ORDER BY pi.is_cover DESC, pi.sort_order ASC, pi.id ASC LIMIT 1) AS cover_image
`;

const SORTS = {
  newest: 'p.created_at DESC',
  oldest: 'p.created_at ASC',
  price_asc: 'p.price ASC',
  price_desc: 'p.price DESC',
  views: 'p.views DESC',
};

async function listProperties(req, res, next) {
  try {
    const { q, status, city, type, purpose, featured, min_price, max_price, sort } = req.query;
    const where = [];
    const params = [];

    if (q) {
      const term = String(q).trim().replace(/^#/, '');
      if (/^\d+$/.test(term)) {
        where.push('(p.id = ? OR p.title LIKE ? OR u.full_name LIKE ?)');
        params.push(Number(term), v.like(term), v.like(term));
      } else {
        where.push('(p.title LIKE ? OR p.address LIKE ? OR u.full_name LIKE ? OR u.email LIKE ?)');
        params.push(v.like(term), v.like(term), v.like(term), v.like(term));
      }
    }
    if (status && v.PROPERTY_STATUSES.includes(status)) {
      where.push('p.status = ?');
      params.push(status);
    }
    if (city) {
      where.push('(c.slug = ? OR c.id = ?)');
      params.push(city, city);
    }
    if (type && v.PROPERTY_TYPES.includes(type)) {
      where.push('p.property_type = ?');
      params.push(type);
    }
    if (purpose && v.PURPOSES.includes(purpose)) {
      where.push('p.purpose = ?');
      params.push(purpose);
    }
    if (featured === 'true') where.push('p.is_featured = TRUE');
    if (min_price && Number.isFinite(Number(min_price))) {
      where.push('p.price >= ?');
      params.push(Number(min_price));
    }
    if (max_price && Number.isFinite(Number(max_price))) {
      where.push('p.price <= ?');
      params.push(Number(max_price));
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const { page, limit, offset } = v.paging(req.query, 15);
    const from = `FROM properties p JOIN users u ON u.id = p.owner_id LEFT JOIN cities c ON c.id = p.city_id ${whereSql}`;

    const total = Number((await db.query(`SELECT COUNT(*) AS n ${from}`, params)).rows[0].n);
    const { rows } = await db.query(
      `SELECT ${LIST_SELECT} ${from} ORDER BY ${SORTS[sort] || SORTS.newest} LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const counts = (await db.query(`SELECT status, COUNT(*) AS n FROM properties GROUP BY status`))
      .rows;
    const statusCounts = {};
    counts.forEach((r) => {
      statusCounts[r.status] = Number(r.n);
    });
    statusCounts.featured = Number(
      (await db.query('SELECT COUNT(*) AS n FROM properties WHERE is_featured = TRUE')).rows[0].n
    );

    res.json({
      success: true,
      data: rows,
      statusCounts,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
}

async function getProperty(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT p.*, c.name AS city_name, u.full_name AS owner_name, u.email AS owner_email
       FROM properties p JOIN users u ON u.id = p.owner_id LEFT JOIN cities c ON c.id = p.city_id WHERE p.id = ?`,
      [req.params.id]
    );
    if (!rows.length) return v.badRequest(res, 'Property not found.', 404);
    const images = await db.query(
      'SELECT id, image_url, is_cover, sort_order FROM property_images WHERE property_id = ? ORDER BY is_cover DESC, sort_order ASC, id ASC',
      [req.params.id]
    );
    res.json({ success: true, data: { ...rows[0], images: images.rows } });
  } catch (err) {
    next(err);
  }
}

async function parsePropertyBody(body, { partial }) {
  const out = {};
  const has = (k) => body[k] !== undefined;

  if (!partial || has('title'))
    out.title = v.str(body.title, 'Title', { max: 200, required: true });
  if (has('description')) out.description = v.str(body.description, 'Description', { max: 5000 });
  if (has('amenities')) out.amenities = v.str(body.amenities, 'Amenities', { max: 1000 });
  if (!partial || has('purpose')) out.purpose = v.oneOf(body.purpose, v.PURPOSES, 'Purpose');
  if (!partial || has('property_type'))
    out.property_type = v.oneOf(body.property_type, v.PROPERTY_TYPES, 'Property type');
  if (!partial || has('price'))
    out.price = v.num(body.price, 'Price', { min: 1, max: 1e12, required: true });
  if (has('price_unit'))
    out.price_unit = v.str(body.price_unit, 'Price unit', { max: 10 }) || 'PKR';
  if (has('beds'))
    out.beds = v.num(body.beds, 'Bedrooms', { min: 0, max: 100, integer: true }) || 0;
  if (has('baths'))
    out.baths = v.num(body.baths, 'Bathrooms', { min: 0, max: 100, integer: true }) || 0;
  if (has('area_value')) out.area_value = v.num(body.area_value, 'Area', { min: 0, max: 1e9 });
  if (has('area_unit')) out.area_unit = v.str(body.area_unit, 'Area unit', { max: 20 }) || 'Sqyd';
  if (has('address')) out.address = v.str(body.address, 'Address', { max: 255 });
  if (has('latitude')) out.latitude = v.num(body.latitude, 'Latitude', { min: -90, max: 90 });
  if (has('longitude')) out.longitude = v.num(body.longitude, 'Longitude', { min: -180, max: 180 });
  if (has('contact_phone')) out.contact_phone = v.phone(body.contact_phone, 'Contact phone');
  if (has('contact_whatsapp'))
    out.contact_whatsapp = v.phone(body.contact_whatsapp, 'Contact WhatsApp');
  if (has('status')) out.status = v.oneOf(body.status, v.PROPERTY_STATUSES, 'Status');

  if (has('city_id')) {
    if (body.city_id === '' || body.city_id === null) out.city_id = null;
    else {
      const id = v.num(body.city_id, 'City', { min: 1, integer: true });
      const c = await db.query('SELECT id FROM cities WHERE id = ?', [id]);
      if (!c.rows.length) throw v.httpError('The selected city does not exist.');
      out.city_id = id;
    }
  }
  if (has('owner_id') && body.owner_id !== '') {
    const id = v.num(body.owner_id, 'Owner', { min: 1, integer: true });
    const u = await db.query('SELECT id FROM users WHERE id = ?', [id]);
    if (!u.rows.length) throw v.httpError('The selected owner does not exist.');
    out.owner_id = id;
  }
  if (has('agent_id')) {
    if (body.agent_id === '' || body.agent_id === null) out.agent_id = null;
    else {
      const id = v.num(body.agent_id, 'Agent', { min: 1, integer: true });
      const a = await db.query('SELECT id FROM agents WHERE id = ?', [id]);
      if (!a.rows.length) throw v.httpError('The selected agent does not exist.');
      out.agent_id = id;
    }
  }
  return out;
}

async function createProperty(req, res, next) {
  const files = req.files || [];
  const cleanup = () =>
    files.forEach((f) => upload.removeUploadedFile(`/uploads/properties/${f.filename}`));
  const conn = await db.pool.getConnection();
  try {
    const data = await parsePropertyBody(req.body, { partial: false });
    data.owner_id = data.owner_id || req.user.id;
    data.status = data.status || 'approved';
    if (!data.agent_id) {
      const a = await db.query('SELECT id FROM agents WHERE user_id = ?', [data.owner_id]);
      if (a.rows.length) data.agent_id = a.rows[0].id;
    }

    await conn.beginTransaction();
    const cols = Object.keys(data);
    const [ins] = await conn.query(
      `INSERT INTO properties (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
      cols.map((c) => data[c])
    );
    for (let i = 0; i < files.length; i++) {
      await conn.query(
        'INSERT INTO property_images (property_id, image_url, is_cover, sort_order) VALUES (?, ?, ?, ?)',
        [ins.insertId, `/uploads/properties/${files[i].filename}`, i === 0, i]
      );
    }
    await conn.commit();
    res
      .status(201)
      .json({ success: true, message: 'Property created.', data: { id: ins.insertId } });
  } catch (err) {
    await conn.rollback();
    cleanup();
    next(err);
  } finally {
    conn.release();
  }
}

async function updateProperty(req, res, next) {
  try {
    const exists = await db.query('SELECT id FROM properties WHERE id = ?', [req.params.id]);
    if (!exists.rows.length) return v.badRequest(res, 'Property not found.', 404);

    const data = await parsePropertyBody(req.body, { partial: true });
    if (req.body.is_featured !== undefined) {
      data.is_featured =
        req.body.is_featured === true ||
        req.body.is_featured === 'true' ||
        req.body.is_featured === 1;
      if (!data.is_featured) data.featured_until = null;
    }
    const cols = Object.keys(data);
    if (!cols.length) return v.badRequest(res, 'No valid fields provided to update.');

    await db.query(
      `UPDATE properties SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = NOW() WHERE id = ?`,
      [...cols.map((c) => data[c]), req.params.id]
    );
    res.json({ success: true, message: 'Property updated.' });
  } catch (err) {
    next(err);
  }
}

async function setStatus(req, res, next) {
  try {
    const status = v.oneOf(req.body.status, v.PROPERTY_STATUSES, 'Status');
    const reason = v.str(req.body.reason, 'Reason', { max: 500 });

    const found = await db.query(
      'SELECT id, owner_id, title, purpose FROM properties WHERE id = ?',
      [req.params.id]
    );
    if (!found.rows.length) return v.badRequest(res, 'Property not found.', 404);
    const p = found.rows[0];
    if (status === 'sold' && p.purpose === 'rent')
      return v.badRequest(res, 'A rental listing should be marked as rented, not sold.');
    if (status === 'rented' && p.purpose === 'sale')
      return v.badRequest(res, 'A sale listing should be marked as sold, not rented.');

    await db.query(
      `UPDATE properties SET status = ?, rejection_reason = ?, updated_at = NOW() WHERE id = ?`,
      [status, status === 'rejected' ? reason : null, p.id]
    );
    if (status === 'approved' || status === 'rejected') {
      createNotification({
        userId: p.owner_id,
        type: status === 'approved' ? 'property_approved' : 'property_rejected',
        title: status === 'approved' ? 'Property approved' : 'Property rejected',
        message:
          status === 'approved'
            ? `Your listing "${p.title}" has been approved and is now live.`
            : `Your listing "${p.title}" was rejected${reason ? ': ' + reason : '.'}`,
        propertyId: p.id,
      });
    }
    res.json({ success: true, message: `Status changed to ${status}.` });
  } catch (err) {
    next(err);
  }
}

async function setFeatured(req, res, next) {
  try {
    const featured = req.body.featured === true || req.body.featured === 'true';
    const days = featured
      ? v.num(req.body.days || 30, 'Days', { min: 1, max: 365, integer: true })
      : null;
    const r = featured
      ? await db.query(
          `UPDATE properties SET is_featured = TRUE, featured_until = DATE_ADD(NOW(), INTERVAL ? DAY) WHERE id = ?`,
          [days, req.params.id]
        )
      : await db.query(
          `UPDATE properties SET is_featured = FALSE, featured_until = NULL WHERE id = ?`,
          [req.params.id]
        );
    if (!r.rowCount) return v.badRequest(res, 'Property not found.', 404);
    res.json({
      success: true,
      message: featured ? `Featured for ${days} days.` : 'Removed from featured.',
    });
  } catch (err) {
    next(err);
  }
}

async function reorderImages(req, res, next) {
  const conn = await db.pool.getConnection();
  try {
    const order = Array.isArray(req.body.order) ? req.body.order.map(Number) : [];
    if (!order.length || order.some((n) => !Number.isInteger(n)))
      return v.badRequest(res, 'order must be a list of image IDs.');
    const own = await db.query('SELECT id FROM property_images WHERE property_id = ?', [
      req.params.id,
    ]);
    const ownIds = own.rows.map((r) => r.id);
    if (order.length !== ownIds.length || order.some((id) => !ownIds.includes(id))) {
      return v.badRequest(res, 'order must list every image of this property exactly once.');
    }
    await conn.beginTransaction();
    for (let i = 0; i < order.length; i++) {
      await conn.query('UPDATE property_images SET sort_order = ?, is_cover = ? WHERE id = ?', [
        i,
        i === 0,
        order[i],
      ]);
    }
    await conn.commit();
    res.json({ success: true, message: 'Image order saved.' });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}

module.exports = {
  listProperties,
  getProperty,
  createProperty,
  updateProperty,
  setStatus,
  setFeatured,
  reorderImages,
};
