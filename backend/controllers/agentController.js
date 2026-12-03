const db = require('../config/db');
const upload = require('../middleware/upload');
const v = require('../utils/validate');

const AGENT_SELECT = `
  a.id, a.agency_name, a.bio, a.experience_years, a.is_verified, a.verification_status, a.verification_note, a.rating, a.profile_views, a.created_at,
  a.plan_id, a.plan_expires_at, sp.code AS plan_code, sp.name AS plan_name, sp.listing_limit,
  u.id AS user_id, u.full_name, u.email, u.phone, u.whatsapp, u.avatar_url, u.status,
  c.id AS city_id, c.name AS city_name,
  (SELECT COUNT(*) FROM properties p WHERE p.agent_id = a.id AND p.status = 'approved') AS active_listings,
  (SELECT COUNT(*) FROM properties p WHERE p.agent_id = a.id) AS total_listings,
  (SELECT COUNT(*) FROM properties p WHERE p.agent_id = a.id AND p.status IN ('sold','rented')) AS properties_sold,
  (SELECT COUNT(*) FROM inquiries i JOIN properties p ON p.id = i.property_id WHERE p.agent_id = a.id) AS total_inquiries,
  (SELECT COUNT(*) FROM reviews r WHERE r.agent_id = a.id AND r.status = 'visible') AS review_count,
  (SELECT COALESCE(SUM(p.views), 0) FROM properties p WHERE p.agent_id = a.id) AS property_views
`;

async function getAgents(req, res, next) {
  try {
    const { city, q, page = 1, limit = 12 } = req.query;
    const where = [`u.status = 'active'`];
    const params = [];

    if (city) {
      where.push('(c.slug = ? OR c.id = ?)');
      params.push(city, city);
    }
    if (q) {
      where.push('(u.full_name LIKE ? OR a.agency_name LIKE ?)');
      params.push(`%${q}%`, `%${q}%`);
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 12));
    const offset = (pageNum - 1) * limitNum;

    const countResult = await db.query(
      `SELECT COUNT(*) AS total FROM agents a
       JOIN users u ON u.id = a.user_id LEFT JOIN cities c ON c.id = a.city_id LEFT JOIN subscription_plans sp ON sp.id = a.plan_id ${whereClause}`,
      params
    );

    const { rows } = await db.query(
      `SELECT ${AGENT_SELECT}
       FROM agents a
       JOIN users u ON u.id = a.user_id
       LEFT JOIN cities c ON c.id = a.city_id
       LEFT JOIN subscription_plans sp ON sp.id = a.plan_id
       ${whereClause}
       ORDER BY a.rating DESC, a.created_at DESC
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

async function getMyAgentProfile(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT ${AGENT_SELECT} FROM agents a JOIN users u ON u.id = a.user_id LEFT JOIN cities c ON c.id = a.city_id LEFT JOIN subscription_plans sp ON sp.id = a.plan_id WHERE a.user_id = ?`,
      [req.user.id]
    );
    if (rows.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: 'No agent profile found for this account' });
    }
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function getAgentById(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT ${AGENT_SELECT} FROM agents a
       JOIN users u ON u.id = a.user_id LEFT JOIN cities c ON c.id = a.city_id LEFT JOIN subscription_plans sp ON sp.id = a.plan_id
       WHERE a.id = ?`,
      [req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Agent not found' });
    }

    const properties = await db.query(
      `SELECT p.id, p.title, p.price, p.purpose, p.property_type, p.beds, p.baths, p.area_value, p.area_unit,
        p.address, p.is_featured, c2.name AS city_name,
        (SELECT image_url FROM property_images pi WHERE pi.property_id = p.id ORDER BY pi.is_cover DESC, pi.sort_order ASC, pi.id ASC LIMIT 1) AS cover_image
       FROM properties p LEFT JOIN cities c2 ON c2.id = p.city_id WHERE p.agent_id = ? AND p.status = 'approved' ORDER BY p.created_at DESC`,
      [req.params.id]
    );

    const agent = rows[0];
    const staff = req.user && (req.user.role === 'admin' || req.user.id === agent.user_id);
    if (agent.status === 'suspended' && !staff) {
      return res.status(404).json({ success: false, message: 'Agent not found' });
    }
    agent.properties = properties.rows;
    if (!staff) delete agent.verification_note;

    if (!req.user || req.user.id !== agent.user_id) {
      db.query('UPDATE agents SET profile_views = profile_views + 1 WHERE id = ?', [
        req.params.id,
      ]).catch(() => {});
    }

    res.json({ success: true, data: agent });
  } catch (err) {
    next(err);
  }
}

async function updateAgent(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await db.query('SELECT * FROM agents WHERE id = ?', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Agent not found' });
    }

    const isOwner = existing.rows[0].user_id === req.user.id;
    const isAdmin = req.user.role === 'admin';
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    const updates = [];
    const params = [];
    const b = req.body;

    try {
      if (b.agency_name !== undefined) {
        updates.push('agency_name = ?');
        params.push(v.str(b.agency_name, 'Agency name', { max: 150 }));
      }
      if (b.bio !== undefined) {
        updates.push('bio = ?');
        params.push(v.str(b.bio, 'Biography', { max: 2000 }));
      }
      if (b.experience_years !== undefined) {
        updates.push('experience_years = ?');
        params.push(
          v.num(b.experience_years, 'Experience', { min: 0, max: 80, integer: true }) || 0
        );
      }
      if (b.city_id !== undefined) {
        let cid = null;
        if (b.city_id !== '' && b.city_id !== null) {
          cid = v.num(b.city_id, 'City', { min: 1, integer: true });
          const c = await db.query('SELECT id FROM cities WHERE id = ?', [cid]);
          if (!c.rows.length) throw v.httpError('The selected city does not exist.');
        }
        updates.push('city_id = ?');
        params.push(cid);
      }
    } catch (e) {
      return res.status(e.statusCode || 400).json({ success: false, message: e.message });
    }

    if (isAdmin && b.is_verified !== undefined) {
      const on = b.is_verified === true || b.is_verified === 'true';
      updates.push('is_verified = ?');
      params.push(on);
      updates.push('verification_status = ?');
      params.push(on ? 'verified' : 'unverified');
    }

    if (updates.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid fields to update' });
    }

    params.push(id);
    await db.query(`UPDATE agents SET ${updates.join(', ')} WHERE id = ?`, params);

    const { rows } = await db.query('SELECT * FROM agents WHERE id = ?', [id]);

    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function uploadMyAvatar(req, res, next) {
  try {
    if (!req.file)
      return res.status(400).json({ success: false, message: 'Choose an image to upload.' });
    const url = `/uploads/avatars/${req.file.filename}`;
    const old = await db.query('SELECT avatar_url FROM users WHERE id = ?', [req.user.id]);
    await db.query('UPDATE users SET avatar_url = ?, updated_at = NOW() WHERE id = ?', [
      url,
      req.user.id,
    ]);
    upload.removeUploadedFile(old.rows[0] && old.rows[0].avatar_url);
    res.json({ success: true, message: 'Profile picture updated.', data: { avatar_url: url } });
  } catch (err) {
    next(err);
  }
}

async function removeMyAvatar(req, res, next) {
  try {
    const old = await db.query('SELECT avatar_url FROM users WHERE id = ?', [req.user.id]);
    await db.query('UPDATE users SET avatar_url = NULL WHERE id = ?', [req.user.id]);
    upload.removeUploadedFile(old.rows[0] && old.rows[0].avatar_url);
    res.json({ success: true, message: 'Profile picture removed.' });
  } catch (err) {
    next(err);
  }
}

async function requestVerification(req, res, next) {
  try {
    const { rows } = await db.query(
      'SELECT id, verification_status FROM agents WHERE user_id = ?',
      [req.user.id]
    );
    if (!rows.length)
      return res
        .status(404)
        .json({ success: false, message: 'No agent profile found for this account.' });
    if (rows[0].verification_status === 'verified')
      return res.status(400).json({ success: false, message: 'Your profile is already verified.' });
    if (rows[0].verification_status === 'pending')
      return res
        .status(400)
        .json({ success: false, message: 'Your verification request is already pending review.' });
    await db.query(
      `UPDATE agents SET verification_status = 'pending', verification_requested_at = NOW(), verification_note = NULL WHERE id = ?`,
      [rows[0].id]
    );
    res.json({
      success: true,
      message: 'Verification request sent. An administrator will review it.',
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getAgents,
  getMyAgentProfile,
  getAgentById,
  updateAgent,
  uploadMyAvatar,
  removeMyAvatar,
  requestVerification,
};
