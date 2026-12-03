const db = require('../config/db');
const upload = require('../middleware/upload');
const v = require('../utils/validate');
const plans = require('../utils/plans');
const fs = require('fs');
const path = require('path');

// Mobile app: photos are uploaded first via /api/uploads/property-image and the
// returned paths are sent as `image_urls`. Only files that really exist in our
// own uploads/properties folder are accepted.
const OWN_PROPERTY_IMAGE = /^\/uploads\/properties\/property-[\w-]+\.(jpe?g|png|webp)$/i;
function parseImageUrls(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      list = raw.split(',');
    }
  }
  if (!Array.isArray(list)) return null;
  const clean = [];
  for (const item of list) {
    let u = String(item || '').trim();
    const i = u.indexOf('/uploads/properties/');
    if (i > 0) u = u.slice(i); // accept absolute URLs pointing at our own uploads
    if (!OWN_PROPERTY_IMAGE.test(u)) continue;
    if (!fs.existsSync(path.join(__dirname, '..', u))) continue;
    if (!clean.includes(u)) clean.push(u);
  }
  return clean.slice(0, 10);
}

const PROPERTY_SELECT = `
  p.id, p.title, p.description, p.amenities, p.contact_phone, p.contact_whatsapp, p.purpose, p.property_type, p.price, p.price_unit,
  p.beds, p.baths, p.area_value, p.area_unit, p.address, p.status, p.is_featured, p.featured_until,
  p.rejection_reason, p.views, p.owner_id, p.agent_id, p.created_at, p.updated_at,
  c.id AS city_id, c.name AS city_name,
  (SELECT ROUND(AVG(pr.rating), 1) FROM property_reviews pr WHERE pr.property_id = p.id AND pr.status = 'visible') AS rating,
  (SELECT COUNT(*) FROM property_reviews pr WHERE pr.property_id = p.id AND pr.status = 'visible') AS review_count,
  (SELECT image_url FROM property_images pi WHERE pi.property_id = p.id
     ORDER BY pi.is_cover DESC, pi.sort_order ASC, pi.id ASC LIMIT 1) AS cover_image
`;

async function getProperties(req, res, next) {
  try {
    const {
      purpose,
      type,
      city,
      min_price,
      max_price,
      beds,
      baths,
      q,
      featured,
      status,
      sort = 'newest',
      page = 1,
      limit = 12,
    } = req.query;

    const where = [];
    const params = [];

    if (status === 'all' && req.user && req.user.role === 'admin') {
    } else if (status && req.user && ['admin', 'agent'].includes(req.user.role)) {
      where.push('p.status = ?');
      params.push(status);
    } else {
      where.push(`p.status = 'approved'`);
    }

    if (purpose) {
      where.push('p.purpose = ?');
      params.push(purpose);
    }
    if (type) {
      where.push('p.property_type = ?');
      params.push(type);
    }
    if (city) {
      where.push('(c.slug = ? OR c.id = ?)');
      params.push(city, city);
    }
    if (min_price) {
      where.push('p.price >= ?');
      params.push(min_price);
    }
    if (max_price) {
      where.push('p.price <= ?');
      params.push(max_price);
    }
    if (beds) {
      where.push('p.beds >= ?');
      params.push(beds);
    }
    if (baths) {
      where.push('p.baths >= ?');
      params.push(baths);
    }
    if (featured === 'true') {
      where.push('p.is_featured = TRUE');
    }
    if (q) {
      where.push('(p.title LIKE ? OR p.address LIKE ?)');
      params.push(`%${q}%`, `%${q}%`);
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    // Default order: live featured (boosted) listings first, then newest.
    let orderBy =
      '(p.is_featured = TRUE AND (p.featured_until IS NULL OR p.featured_until > NOW())) DESC, p.created_at DESC';
    if (sort === 'oldest') orderBy = 'p.created_at ASC';
    if (sort === 'price_asc') orderBy = 'p.price ASC';
    if (sort === 'price_desc') orderBy = 'p.price DESC';

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 12));
    const offset = (pageNum - 1) * limitNum;

    const countResult = await db.query(
      `SELECT COUNT(*) AS total FROM properties p LEFT JOIN cities c ON c.id = p.city_id ${whereClause}`,
      params
    );
    const total = Number(countResult.rows[0].total);

    const { rows } = await db.query(
      `SELECT ${PROPERTY_SELECT}
       FROM properties p
       LEFT JOIN cities c ON c.id = p.city_id
       ${whereClause}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.json({
      success: true,
      data: rows,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getPropertyById(req, res, next) {
  try {
    const { id } = req.params;

    const { rows } = await db.query(
      `SELECT ${PROPERTY_SELECT} FROM properties p LEFT JOIN cities c ON c.id = p.city_id WHERE p.id = ?`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Property not found' });
    }

    const property = rows[0];

    const isOwnerOrStaff =
      req.user && (req.user.role === 'admin' || req.user.id === property.owner_id);
    if (property.status !== 'approved' && !isOwnerOrStaff) {
      return res.status(404).json({ success: false, message: 'Property not found' });
    }

    const images = await db.query(
      'SELECT id, image_url, is_cover FROM property_images WHERE property_id = ? ORDER BY is_cover DESC, sort_order ASC, id ASC',
      [id]
    );
    property.images = images.rows;

    const contactResult = property.agent_id
      ? await db.query(
          `SELECT u.full_name AS name, u.phone, u.whatsapp, a.id AS agent_id, a.is_verified
           FROM agents a JOIN users u ON u.id = a.user_id WHERE a.id = ?`,
          [property.agent_id]
        )
      : await db.query(
          `SELECT full_name AS name, phone, whatsapp, NULL AS agent_id, NULL AS is_verified FROM users WHERE id = ?`,
          [property.owner_id]
        );
    property.contact = contactResult.rows[0] || null;
    if (property.contact) {
      if (property.contact_phone) property.contact.phone = property.contact_phone;
      if (property.contact_whatsapp) property.contact.whatsapp = property.contact_whatsapp;
    }

    property.is_featured = !!(
      property.is_featured &&
      (!property.featured_until || new Date(property.featured_until) > new Date())
    );

    db.query('UPDATE properties SET views = views + 1 WHERE id = ?', [id]).catch(() => {});

    res.json({ success: true, data: property });
  } catch (err) {
    next(err);
  }
}

async function createProperty(req, res, next) {
  const connection = await db.pool.getConnection();
  const files = req.files || [];
  const dropFiles = () =>
    files.forEach((f) => upload.removeUploadedFile(`/uploads/properties/${f.filename}`));
  try {
    const b = req.body;
    let data;
    try {
      data = {
        title: v.str(b.title, 'Title', { max: 200, required: true }),
        description: v.str(b.description, 'Description', { max: 5000 }),
        amenities: v.str(b.amenities, 'Amenities', { max: 1000 }),
        purpose: v.oneOf(b.purpose, v.PURPOSES, 'Purpose'),
        property_type: v.oneOf(b.property_type, v.PROPERTY_TYPES, 'Property type'),
        price: v.num(b.price, 'Price', { min: 1, max: 1e12, required: true }),
        price_unit: v.str(b.price_unit, 'Price unit', { max: 10 }) || 'PKR',
        beds: v.num(b.beds, 'Bedrooms', { min: 0, max: 100, integer: true }) || 0,
        baths: v.num(b.baths, 'Bathrooms', { min: 0, max: 100, integer: true }) || 0,
        area_value: v.num(b.area_value, 'Area', { min: 0, max: 1e9 }),
        area_unit: v.str(b.area_unit, 'Area unit', { max: 20 }) || 'Sqyd',
        address: v.str(b.address, 'Address', { max: 255 }),
        city_id: b.city_id ? v.num(b.city_id, 'City', { min: 1, integer: true }) : null,
        latitude: v.num(b.latitude, 'Latitude', { min: -90, max: 90 }),
        longitude: v.num(b.longitude, 'Longitude', { min: -180, max: 180 }),
        contact_phone: v.phone(b.contact_phone, 'Contact phone'),
        contact_whatsapp: v.phone(b.contact_whatsapp, 'Contact WhatsApp'),
      };
    } catch (e) {
      dropFiles();
      connection.release();
      return res.status(e.statusCode || 400).json({ success: false, message: e.message });
    }

    let agentId = null;
    if (req.user.role === 'agent') {
      const mine = await db.query('SELECT id FROM agents WHERE user_id = ?', [req.user.id]);
      agentId = mine.rows.length ? mine.rows[0].id : null;
    } else if (req.user.role === 'admin' && b.agent_id) {
      const a = await db.query('SELECT id FROM agents WHERE id = ?', [Number(b.agent_id) || 0]);
      agentId = a.rows.length ? a.rows[0].id : null;
    }

    if (req.user.role === 'agent') {
      // Uses the plan the agent really has now (an expired paid plan counts as Free).
      const effective = await plans.getEffectivePlan(req.user.id);
      if (effective && effective.listing_limit !== null && effective.listing_limit !== undefined) {
        const { listing_limit } = effective;
        const plan_name = effective.expired ? `${effective.name} (your paid plan expired)` : effective.name;
        const countRows = await db.query(
          `SELECT COUNT(*) AS count FROM properties WHERE owner_id = ? AND status IN ('pending','approved')`,
          [req.user.id]
        );
        if (Number(countRows.rows[0].count) >= listing_limit) {
          dropFiles();
          connection.release();
          return res.status(403).json({
            success: false,
            message: `Your ${plan_name || 'current'} plan allows up to ${listing_limit} active listings. Upgrade your subscription to add more properties.`,
          });
        }
      }
    }

    const status = req.user.role === 'admin' ? 'approved' : 'pending';

    await connection.beginTransaction();

    const cols = [...Object.keys(data), 'status', 'owner_id', 'agent_id'];
    const vals = [...Object.values(data), status, req.user.id, agentId];
    const [insertResult] = await connection.query(
      `INSERT INTO properties (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
      vals
    );

    const propertyId = insertResult.insertId;

    const imagePaths = files.length
      ? files.map((f) => `/uploads/properties/${f.filename}`)
      : parseImageUrls(b.image_urls) || [];
    for (let idx = 0; idx < imagePaths.length; idx++) {
      await connection.query(
        'INSERT INTO property_images (property_id, image_url, is_cover, sort_order) VALUES (?, ?, ?, ?)',
        [propertyId, imagePaths[idx], idx === 0, idx]
      );
    }

    const [rows] = await connection.query('SELECT * FROM properties WHERE id = ?', [propertyId]);

    await connection.commit();

    res.status(201).json({
      success: true,
      message:
        status === 'pending'
          ? 'Property submitted and is pending admin approval'
          : 'Property created and published',
      data: rows[0],
    });
  } catch (err) {
    await connection.rollback();
    dropFiles();
    next(err);
  } finally {
    connection.release();
  }
}

async function updateProperty(req, res, next) {
  try {
    const { id } = req.params;

    const existing = await db.query('SELECT * FROM properties WHERE id = ?', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Property not found' });
    }

    const property = existing.rows[0];
    const isOwner = property.owner_id === req.user.id;
    const isAdmin = req.user.role === 'admin';
    if (!isOwner && !isAdmin) {
      return res
        .status(403)
        .json({ success: false, message: 'Not authorized to edit this property' });
    }

    const fields = [
      'title',
      'description',
      'purpose',
      'property_type',
      'price',
      'price_unit',
      'beds',
      'baths',
      'area_value',
      'area_unit',
      'address',
      'city_id',
      'latitude',
      'longitude',
      'is_featured',
      'amenities',
      'contact_phone',
      'contact_whatsapp',
    ];

    if (req.body.purpose !== undefined && !v.PURPOSES.includes(req.body.purpose)) {
      return res.status(400).json({ success: false, message: 'Purpose must be sale or rent.' });
    }
    if (
      req.body.property_type !== undefined &&
      !v.PROPERTY_TYPES.includes(req.body.property_type)
    ) {
      return res.status(400).json({ success: false, message: 'Select a valid property type.' });
    }
    if (req.body.price !== undefined && !(Number(req.body.price) > 0)) {
      return res.status(400).json({ success: false, message: 'Enter a valid price.' });
    }

    const updates = [];
    const params = [];

    fields.forEach((f) => {
      if (req.body[f] !== undefined) {
        if (f === 'is_featured' && !isAdmin) return;
        updates.push(`${f} = ?`);
        params.push(req.body[f]);
      }
    });

    if (!isAdmin) {
      updates.push(`status = 'pending'`);
    } else if (req.body.status) {
      if (!v.PROPERTY_STATUSES.includes(req.body.status)) {
        return res.status(400).json({
          success: false,
          message: `Status must be one of: ${v.PROPERTY_STATUSES.join(', ')}.`,
        });
      }
      updates.push('status = ?');
      params.push(req.body.status);
    }

    const newImages = parseImageUrls(req.body.image_urls);

    if (updates.length === 0 && !newImages) {
      return res
        .status(400)
        .json({ success: false, message: 'No valid fields provided to update' });
    }

    updates.push('updated_at = NOW()');
    params.push(id);

    await db.query(`UPDATE properties SET ${updates.join(', ')} WHERE id = ?`, params);

    // Mobile app sends the full, ordered photo list: sync property_images to it.
    if (newImages && newImages.length) {
      const current = await db.query(
        'SELECT id, image_url FROM property_images WHERE property_id = ?',
        [id]
      );
      for (const img of current.rows) {
        if (!newImages.includes(img.image_url)) {
          await db.query('DELETE FROM property_images WHERE id = ?', [img.id]);
          upload.removeUploadedFile(img.image_url);
        }
      }
      const kept = current.rows.map((r) => r.image_url);
      for (let idx = 0; idx < newImages.length; idx++) {
        if (kept.includes(newImages[idx])) {
          await db.query(
            'UPDATE property_images SET sort_order = ?, is_cover = ? WHERE property_id = ? AND image_url = ?',
            [idx, idx === 0, id, newImages[idx]]
          );
        } else {
          await db.query(
            'INSERT INTO property_images (property_id, image_url, is_cover, sort_order) VALUES (?, ?, ?, ?)',
            [id, newImages[idx], idx === 0, idx]
          );
        }
      }
    }

    const { rows } = await db.query('SELECT * FROM properties WHERE id = ?', [id]);

    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function deleteProperty(req, res, next) {
  try {
    const { id } = req.params;

    const existing = await db.query('SELECT owner_id FROM properties WHERE id = ?', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Property not found' });
    }

    const isOwner = existing.rows[0].owner_id === req.user.id;
    if (!isOwner && req.user.role !== 'admin') {
      return res
        .status(403)
        .json({ success: false, message: 'Not authorized to delete this property' });
    }

    const images = await db.query('SELECT image_url FROM property_images WHERE property_id = ?', [
      id,
    ]);
    images.rows.forEach((img) => upload.removeUploadedFile(img.image_url));

    await db.query('DELETE FROM properties WHERE id = ?', [id]);

    res.json({ success: true, message: 'Property deleted successfully' });
  } catch (err) {
    next(err);
  }
}

async function addPropertyImages(req, res, next) {
  try {
    const { id } = req.params;

    const dropUploads = () =>
      (req.files || []).forEach((f) =>
        upload.removeUploadedFile(`/uploads/properties/${f.filename}`)
      );
    const existing = await db.query('SELECT owner_id FROM properties WHERE id = ?', [id]);
    if (existing.rows.length === 0) {
      dropUploads();
      return res.status(404).json({ success: false, message: 'Property not found' });
    }
    if (existing.rows[0].owner_id !== req.user.id && req.user.role !== 'admin') {
      dropUploads();
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ success: false, message: 'No images uploaded' });
    }

    const inserted = [];
    const maxRow = await db.query(
      'SELECT COUNT(*) AS n, COALESCE(MAX(sort_order), -1) AS m FROM property_images WHERE property_id = ?',
      [id]
    );
    if (Number(maxRow.rows[0].n) + req.files.length > 10) {
      req.files.forEach((f) => upload.removeUploadedFile(`/uploads/properties/${f.filename}`));
      return res
        .status(400)
        .json({ success: false, message: 'A listing can have up to 10 photos.' });
    }
    let order = Number(maxRow.rows[0].m) + 1;
    const hadImages = Number(maxRow.rows[0].n) > 0;
    for (const file of req.files) {
      const imageUrl = `/uploads/properties/${file.filename}`;
      const insertResult = await db.query(
        'INSERT INTO property_images (property_id, image_url, sort_order, is_cover) VALUES (?, ?, ?, ?)',
        [id, imageUrl, order, !hadImages && order === Number(maxRow.rows[0].m) + 1]
      );
      order += 1;
      const { rows } = await db.query(
        'SELECT id, image_url, is_cover FROM property_images WHERE id = ?',
        [insertResult.insertId]
      );
      inserted.push(rows[0]);
    }

    res.status(201).json({ success: true, data: inserted });
  } catch (err) {
    next(err);
  }
}

async function deletePropertyImage(req, res, next) {
  try {
    const { id, imageId } = req.params;

    const existing = await db.query('SELECT owner_id FROM properties WHERE id = ?', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Property not found' });
    }
    if (existing.rows[0].owner_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    const img = await db.query(
      'SELECT image_url, is_cover FROM property_images WHERE id = ? AND property_id = ?',
      [imageId, id]
    );
    if (img.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Image not found' });
    }

    upload.removeUploadedFile(img.rows[0].image_url);
    await db.query('DELETE FROM property_images WHERE id = ?', [imageId]);

    if (img.rows[0].is_cover) {
      await db.query(
        `UPDATE property_images SET is_cover = TRUE WHERE property_id = ? ORDER BY sort_order ASC, id ASC LIMIT 1`,
        [id]
      );
    }

    res.json({ success: true, message: 'Image removed' });
  } catch (err) {
    next(err);
  }
}

async function markSold(req, res, next) {
  try {
    const { id } = req.params;
    const allowed = ['sold', 'rented', 'expired'];
    const status = allowed.includes(req.body.status) ? req.body.status : 'sold';

    const existing = await db.query('SELECT owner_id, purpose FROM properties WHERE id = ?', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Property not found' });
    }
    if (existing.rows[0].owner_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    await db.query('UPDATE properties SET status = ?, updated_at = NOW() WHERE id = ?', [
      status,
      id,
    ]);
    const { rows } = await db.query('SELECT * FROM properties WHERE id = ?', [id]);
    res.json({ success: true, message: `Property marked as ${status}`, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function featureProperty(req, res, next) {
  const FEATURE_DAYS = 7;
  try {
    const { id } = req.params;
    const existing = await db.query('SELECT * FROM properties WHERE id = ?', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Property not found' });
    }
    const property = existing.rows[0];

    const agentRow = await db.query('SELECT id FROM agents WHERE user_id = ?', [req.user.id]);
    const isOwner = property.owner_id === req.user.id;
    const isAssignedAgent = agentRow.rows.length > 0 && agentRow.rows[0].id === property.agent_id;
    const isAdmin = req.user.role === 'admin';

    if (!isOwner && !isAssignedAgent && !isAdmin) {
      return res
        .status(403)
        .json({ success: false, message: 'Not authorized to feature this property' });
    }

    if (property.status !== 'approved') {
      return res
        .status(400)
        .json({ success: false, message: 'Only approved (live) listings can be featured.' });
    }
    if (property.is_featured && property.featured_until && new Date(String(property.featured_until).replace(' ', 'T')) > new Date()) {
      return res.status(400).json({
        success: false,
        message: `This listing is already featured until ${String(property.featured_until).slice(0, 10)}.`,
      });
    }

    // Agents spend one featured boost from their plan; admins feature for free.
    let boostsLeft = null;
    if (!isAdmin && agentRow.rows.length > 0) {
      const plan = await plans.getEffectivePlan(req.user.id);
      const usage = await plans.boostUsage(
        agentRow.rows[0].id,
        plan && plan.plan_started_at,
        plan ? plan.featured_credits : 0
      );
      if (usage.left <= 0) {
        return res.status(403).json({
          success: false,
          message: usage.total
            ? `You have used all ${usage.total} featured boost(s) of your ${plan.name} plan for this month. Upgrade your plan to feature more listings.`
            : `Your ${plan ? plan.name : 'current'} plan has no featured boosts. Upgrade to Basic, Pro or Premium to feature listings.`,
        });
      }
      boostsLeft = usage.left - 1;
    }

    await db.query(
      `UPDATE properties SET is_featured = TRUE, featured_until = DATE_ADD(NOW(), INTERVAL ? DAY) WHERE id = ?`,
      [FEATURE_DAYS, id]
    );

    if (agentRow.rows.length > 0 && !isAdmin) {
      await db.query(
        `INSERT INTO transactions (agent_id, type, reference_id, amount, status, payment_method, note)
         VALUES (?, 'featured', ?, 0, 'success', 'plan', 'Plan featured boost')`,
        [agentRow.rows[0].id, id]
      );
    }

    const { rows } = await db.query('SELECT * FROM properties WHERE id = ?', [id]);
    res.json({
      success: true,
      message:
        boostsLeft === null
          ? `Property featured for ${FEATURE_DAYS} days`
          : `Property featured for ${FEATURE_DAYS} days. ${boostsLeft} boost(s) left this month.`,
      data: rows[0],
    });
  } catch (err) {
    next(err);
  }
}

async function getMyProperties(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT ${PROPERTY_SELECT} FROM properties p LEFT JOIN cities c ON c.id = p.city_id
       WHERE p.owner_id = ? ORDER BY p.created_at DESC`,
      [req.user.id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getProperties,
  getPropertyById,
  createProperty,
  updateProperty,
  deleteProperty,
  addPropertyImages,
  deletePropertyImage,
  markSold,
  featureProperty,
  getMyProperties,
};
