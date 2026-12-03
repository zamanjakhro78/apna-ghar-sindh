const db = require('../config/db');
const { createNotification } = require('./notificationController');

async function createInquiry(req, res, next) {
  try {
    const { property_id, phone, message } = req.body;
    // Signed-in users (e.g. the mobile app) may omit name/email: use their account.
    const name = req.body.name || (req.user && req.user.full_name);
    const email = req.body.email || (req.user && req.user.email);

    if (!name || !email || !message) {
      return res
        .status(400)
        .json({ success: false, message: 'name, email and message are required' });
    }

    let property = null;
    if (property_id) {
      const propertyCheck = await db.query(
        'SELECT id, title, owner_id FROM properties WHERE id = ?',
        [property_id]
      );
      if (propertyCheck.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Property not found' });
      }
      property = propertyCheck.rows[0];
    }

    const insertResult = await db.query(
      `INSERT INTO inquiries (property_id, user_id, name, email, phone, message)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [property_id || null, req.user ? req.user.id : null, name, email, phone || null, message]
    );

    const { rows } = await db.query('SELECT * FROM inquiries WHERE id = ?', [
      insertResult.insertId,
    ]);

    if (property && property.owner_id) {
      createNotification({
        userId: property.owner_id,
        type: 'new_inquiry',
        title: 'New inquiry received',
        message: `${name} is interested in "${property.title}".`,
        propertyId: property.id,
      });
    }

    res
      .status(201)
      .json({ success: true, message: 'Your message has been sent successfully', data: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function getInquiries(req, res, next) {
  try {
    const { status, property_id, page = 1, limit = 20 } = req.query;
    const where = [];
    const params = [];

    if (req.user.role === 'agent') {
      where.push('(p.owner_id = ? OR a.user_id = ?)');
      params.push(req.user.id, req.user.id);
    } else if (req.user.role !== 'admin') {
      where.push('p.owner_id = ?');
      params.push(req.user.id);
    }
    if (status) {
      where.push('i.status = ?');
      params.push(status);
    }
    if (property_id) {
      where.push('i.property_id = ?');
      params.push(property_id);
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (pageNum - 1) * limitNum;

    const countResult = await db.query(
      `SELECT COUNT(*) AS total FROM inquiries i
       LEFT JOIN properties p ON p.id = i.property_id
       LEFT JOIN agents a ON a.id = p.agent_id
       ${whereClause}`,
      params
    );

    const { rows } = await db.query(
      `SELECT i.*, p.title AS property_title
       FROM inquiries i
       LEFT JOIN properties p ON p.id = i.property_id
       LEFT JOIN agents a ON a.id = p.agent_id
       ${whereClause}
       ORDER BY i.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.json({
      success: true,
      data: rows,
      pagination: { total: Number(countResult.rows[0].total), page: pageNum, limit: limitNum },
    });
  } catch (err) {
    next(err);
  }
}

async function getMyInquiries(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT i.*, p.title AS property_title,
              (SELECT image_url FROM property_images pi WHERE pi.property_id = p.id
                 ORDER BY pi.is_cover DESC LIMIT 1) AS property_image
       FROM inquiries i
       LEFT JOIN properties p ON p.id = i.property_id
       WHERE i.user_id = ?
       ORDER BY i.created_at DESC`,
      [req.user.id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

const INQUIRY_STATUSES = [
  'new',
  'contacted',
  'visit_scheduled',
  'negotiation',
  'deal_closed',
  'cancelled',
  'closed',
];

async function updateInquiryStatus(req, res, next) {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!INQUIRY_STATUSES.includes(status)) {
      return res
        .status(400)
        .json({ success: false, message: `status must be one of: ${INQUIRY_STATUSES.join(', ')}` });
    }

    const check = await db.query(
      `SELECT i.id, p.owner_id, a.user_id AS agent_user_id
       FROM inquiries i
       LEFT JOIN properties p ON p.id = i.property_id
       LEFT JOIN agents a ON a.id = p.agent_id
       WHERE i.id = ?`,
      [id]
    );
    if (check.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Inquiry not found' });
    }
    const isOwner = check.rows[0].owner_id === req.user.id;
    const isAssignedAgent = check.rows[0].agent_user_id === req.user.id;
    if (req.user.role !== 'admin' && !isOwner && !isAssignedAgent) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    await db.query('UPDATE inquiries SET status = ? WHERE id = ?', [status, id]);
    const { rows } = await db.query('SELECT * FROM inquiries WHERE id = ?', [id]);
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

module.exports = { createInquiry, getInquiries, getMyInquiries, updateInquiryStatus };
