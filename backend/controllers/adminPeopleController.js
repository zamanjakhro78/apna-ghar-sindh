const db = require('../config/db');
const upload = require('../middleware/upload');
const { createNotification } = require('./notificationController');
const v = require('../utils/validate');

async function getUserProfile(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT id, full_name, email, phone, whatsapp, role, status, avatar_url, email_verified, auth_provider, created_at, updated_at
       FROM users WHERE id = ?`,
      [req.params.id]
    );
    if (!rows.length) return v.badRequest(res, 'User not found.', 404);
    const props = await db.query(
      `SELECT id, title, status, price, purpose, created_at FROM properties WHERE owner_id = ? ORDER BY created_at DESC LIMIT 50`,
      [req.params.id]
    );
    const stats = (
      await db.query(
        `SELECT (SELECT COUNT(*) FROM favorites WHERE user_id = ?) AS favourites,
              (SELECT COUNT(*) FROM inquiries WHERE user_id = ?) AS inquiries,
              (SELECT COUNT(*) FROM reviews WHERE user_id = ?) AS reviews`,
        [req.params.id, req.params.id, req.params.id]
      )
    ).rows[0];
    res.json({ success: true, data: { ...rows[0], properties: props.rows, stats } });
  } catch (err) {
    next(err);
  }
}

const AGENT_ADMIN_SELECT = `
  a.id, a.user_id, a.agency_name, a.bio, a.experience_years, a.is_verified, a.verification_status,
  a.verification_requested_at, a.verification_note, a.rating, a.profile_views, a.city_id, a.plan_expires_at, a.plan_id, sp.price_pkr AS plan_price,
  u.full_name, u.email, u.phone, u.whatsapp, u.status, u.avatar_url, u.created_at AS joined_at,
  c.name AS city_name, sp.name AS plan_name,
  (SELECT COUNT(*) FROM properties p WHERE p.agent_id = a.id AND p.status = 'approved') AS active_listings,
  (SELECT COUNT(*) FROM properties p WHERE p.agent_id = a.id AND p.status IN ('sold','rented')) AS closed_listings,
  (SELECT COUNT(*) FROM properties p WHERE p.agent_id = a.id) AS listing_count,
  (SELECT COALESCE(SUM(p.views), 0) FROM properties p WHERE p.agent_id = a.id) AS property_views,
  (SELECT COUNT(*) FROM inquiries i JOIN properties p ON p.id = i.property_id WHERE p.agent_id = a.id) AS inquiry_count,
  (SELECT COUNT(*) FROM reviews r WHERE r.agent_id = a.id AND r.status = 'visible') AS review_count
`;

async function listAgents(req, res, next) {
  try {
    const { q, status, verification, city } = req.query;
    const where = [];
    const params = [];
    if (q) {
      where.push('(u.full_name LIKE ? OR u.email LIKE ? OR a.agency_name LIKE ?)');
      params.push(v.like(q), v.like(q), v.like(q));
    }
    if (['active', 'suspended'].includes(status)) {
      where.push('u.status = ?');
      params.push(status);
    }
    if (['unverified', 'pending', 'verified', 'rejected'].includes(verification)) {
      where.push('a.verification_status = ?');
      params.push(verification);
    }
    if (city) {
      where.push('a.city_id = ?');
      params.push(Number(city) || 0);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const { page, limit, offset } = v.paging(req.query, 15);
    const from = `FROM agents a JOIN users u ON u.id = a.user_id LEFT JOIN cities c ON c.id = a.city_id
                  LEFT JOIN subscription_plans sp ON sp.id = a.plan_id ${whereSql}`;
    const total = Number((await db.query(`SELECT COUNT(*) AS n ${from}`, params)).rows[0].n);
    const { rows } = await db.query(
      `SELECT ${AGENT_ADMIN_SELECT} ${from}
       ORDER BY (a.verification_status = 'pending') DESC, a.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const pending = Number(
      (await db.query(`SELECT COUNT(*) AS n FROM agents WHERE verification_status = 'pending'`))
        .rows[0].n
    );
    res.json({
      success: true,
      data: rows,
      pendingVerifications: pending,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
}

async function updateAgent(req, res, next) {
  const conn = await db.pool.getConnection();
  try {
    const found = await db.query('SELECT id, user_id FROM agents WHERE id = ?', [req.params.id]);
    if (!found.rows.length) return v.badRequest(res, 'Agent not found.', 404);
    const agent = found.rows[0];
    const b = req.body;

    const agentCols = {};
    if (b.agency_name !== undefined)
      agentCols.agency_name = v.str(b.agency_name, 'Agency name', { max: 150 });
    if (b.bio !== undefined) agentCols.bio = v.str(b.bio, 'Biography', { max: 2000 });
    if (b.experience_years !== undefined)
      agentCols.experience_years =
        v.num(b.experience_years, 'Experience', { min: 0, max: 80, integer: true }) || 0;
    if (b.city_id !== undefined) {
      if (b.city_id === '' || b.city_id === null) agentCols.city_id = null;
      else {
        const cid = v.num(b.city_id, 'City', { min: 1, integer: true });
        if (!(await db.query('SELECT id FROM cities WHERE id = ?', [cid])).rows.length)
          throw v.httpError('The selected city does not exist.');
        agentCols.city_id = cid;
      }
    }

    const userCols = {};
    if (b.full_name !== undefined)
      userCols.full_name = v.str(b.full_name, 'Full name', { max: 120, required: true });
    if (b.email !== undefined) {
      userCols.email = v.email(b.email);
      const dupe = await db.query('SELECT id FROM users WHERE email = ? AND id <> ?', [
        userCols.email,
        agent.user_id,
      ]);
      if (dupe.rows.length)
        return v.badRequest(res, 'Another account already uses that email.', 409);
    }
    if (b.phone !== undefined) userCols.phone = v.phone(b.phone, 'Phone');
    if (b.whatsapp !== undefined) userCols.whatsapp = v.phone(b.whatsapp, 'WhatsApp number');
    if (b.status !== undefined) {
      userCols.status = v.oneOf(b.status, ['active', 'suspended'], 'Status');
      if (agent.user_id === req.user.id) throw v.httpError('You cannot change your own status.');
    }

    if (!Object.keys(agentCols).length && !Object.keys(userCols).length)
      return v.badRequest(res, 'No valid fields provided to update.');

    await conn.beginTransaction();
    if (Object.keys(agentCols).length) {
      await conn.query(
        `UPDATE agents SET ${Object.keys(agentCols)
          .map((c) => `${c} = ?`)
          .join(', ')} WHERE id = ?`,
        [...Object.values(agentCols), agent.id]
      );
    }
    if (Object.keys(userCols).length) {
      await conn.query(
        `UPDATE users SET ${Object.keys(userCols)
          .map((c) => `${c} = ?`)
          .join(', ')}, updated_at = NOW() WHERE id = ?`,
        [...Object.values(userCols), agent.user_id]
      );
    }
    await conn.commit();
    res.json({ success: true, message: 'Agent updated.' });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}

async function setAgentAvatar(req, res, next) {
  try {
    if (!req.file) return v.badRequest(res, 'Choose an image to upload.');
    const url = `/uploads/avatars/${req.file.filename}`;
    const found = await db.query(
      'SELECT a.user_id, u.avatar_url FROM agents a JOIN users u ON u.id = a.user_id WHERE a.id = ?',
      [req.params.id]
    );
    if (!found.rows.length) {
      upload.removeUploadedFile(url);
      return v.badRequest(res, 'Agent not found.', 404);
    }
    await db.query('UPDATE users SET avatar_url = ?, updated_at = NOW() WHERE id = ?', [
      url,
      found.rows[0].user_id,
    ]);
    upload.removeUploadedFile(found.rows[0].avatar_url);
    res.json({ success: true, message: 'Profile picture updated.', data: { avatar_url: url } });
  } catch (err) {
    next(err);
  }
}

async function removeAgentAvatar(req, res, next) {
  try {
    const found = await db.query(
      'SELECT a.user_id, u.avatar_url FROM agents a JOIN users u ON u.id = a.user_id WHERE a.id = ?',
      [req.params.id]
    );
    if (!found.rows.length) return v.badRequest(res, 'Agent not found.', 404);
    await db.query('UPDATE users SET avatar_url = NULL WHERE id = ?', [found.rows[0].user_id]);
    upload.removeUploadedFile(found.rows[0].avatar_url);
    res.json({ success: true, message: 'Profile picture removed.' });
  } catch (err) {
    next(err);
  }
}

async function setVerification(req, res, next) {
  try {
    const action = v.oneOf(req.body.action, ['approve', 'reject', 'revoke'], 'Action');
    const note = v.str(req.body.note, 'Note', { max: 255 });
    const found = await db.query('SELECT id, user_id FROM agents WHERE id = ?', [req.params.id]);
    if (!found.rows.length) return v.badRequest(res, 'Agent not found.', 404);

    const next_ = {
      approve: ['verified', true],
      reject: ['rejected', false],
      revoke: ['unverified', false],
    }[action];
    await db.query(
      'UPDATE agents SET verification_status = ?, is_verified = ?, verification_note = ? WHERE id = ?',
      [next_[0], next_[1], action === 'approve' ? null : note, req.params.id]
    );

    createNotification({
      userId: found.rows[0].user_id,
      type: 'general',
      title:
        action === 'approve'
          ? 'Verification approved'
          : action === 'reject'
            ? 'Verification not approved'
            : 'Verification removed',
      message:
        action === 'approve'
          ? 'Your agent profile is now verified and shows the Verified badge.'
          : `Your verification request was not approved${note ? ': ' + note : '.'}`,
    });
    res.json({
      success: true,
      message:
        action === 'approve'
          ? 'Agent verified.'
          : action === 'reject'
            ? 'Request rejected.'
            : 'Verification removed.',
    });
  } catch (err) {
    next(err);
  }
}

async function listReviews(req, res, next) {
  try {
    const { status, rating, agent, q } = req.query;
    const where = [];
    const params = [];
    if (['visible', 'hidden'].includes(status)) {
      where.push('r.status = ?');
      params.push(status);
    }
    if (rating && Number(rating) >= 1 && Number(rating) <= 5) {
      where.push('r.rating = ?');
      params.push(Number(rating));
    }
    if (agent) {
      where.push('r.agent_id = ?');
      params.push(Number(agent) || 0);
    }
    if (q) {
      where.push('(r.comment LIKE ? OR ru.full_name LIKE ? OR au.full_name LIKE ?)');
      params.push(v.like(q), v.like(q), v.like(q));
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const { page, limit, offset } = v.paging(req.query, 15);
    const from = `FROM reviews r JOIN users ru ON ru.id = r.user_id JOIN agents a ON a.id = r.agent_id
                  JOIN users au ON au.id = a.user_id LEFT JOIN users mu ON mu.id = r.moderated_by ${whereSql}`;
    const total = Number((await db.query(`SELECT COUNT(*) AS n ${from}`, params)).rows[0].n);
    const { rows } = await db.query(
      `SELECT r.id, r.rating, r.comment, r.status, r.created_at, r.updated_at, r.moderation_note, r.moderated_at,
              r.agent_id, au.full_name AS agent_name, r.user_id, ru.full_name AS reviewer_name, ru.email AS reviewer_email,
              mu.full_name AS moderated_by_name
       ${from} ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const hidden = Number(
      (await db.query(`SELECT COUNT(*) AS n FROM reviews WHERE status = 'hidden'`)).rows[0].n
    );
    res.json({
      success: true,
      data: rows,
      hiddenCount: hidden,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
}

async function moderateReview(req, res, next) {
  try {
    const status = v.oneOf(req.body.status, ['visible', 'hidden'], 'Status');
    const note = v.str(req.body.note, 'Note', { max: 255 });
    const found = await db.query('SELECT id, agent_id FROM reviews WHERE id = ?', [req.params.id]);
    if (!found.rows.length) return v.badRequest(res, 'Review not found.', 404);
    await db.query(
      'UPDATE reviews SET status = ?, moderation_note = ?, moderated_by = ?, moderated_at = NOW() WHERE id = ?',
      [status, note, req.user.id, req.params.id]
    );
    const avg = await db.query(
      `SELECT ROUND(AVG(rating), 1) AS a FROM reviews WHERE agent_id = ? AND status = 'visible'`,
      [found.rows[0].agent_id]
    );
    await db.query('UPDATE agents SET rating = ? WHERE id = ?', [
      avg.rows[0].a || 0,
      found.rows[0].agent_id,
    ]);
    res.json({
      success: true,
      message:
        status === 'hidden' ? 'Review hidden from the public site.' : 'Review is visible again.',
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getUserProfile,
  listAgents,
  updateAgent,
  setAgentAvatar,
  removeAgentAvatar,
  setVerification,
  listReviews,
  moderateReview,
};
