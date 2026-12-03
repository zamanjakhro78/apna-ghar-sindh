const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { createNotification } = require('./notificationController');

async function getDashboardStats(req, res, next) {
  try {
    const [
      users,
      properties,
      pendingProperties,
      agents,
      inquiries,
      newInquiries,
      activeListings,
      featuredListings,
      activeSubs,
      subRevenue,
      pendingVerifications,
      hiddenReviews,
      allUsers,
      pendingPayments,
    ] = await Promise.all([
      db.query(`SELECT COUNT(*) AS count FROM users WHERE role IN ('user', 'owner')`),
      db.query(`SELECT COUNT(*) AS count FROM properties`),
      db.query(`SELECT COUNT(*) AS count FROM properties WHERE status = 'pending'`),
      db.query(`SELECT COUNT(*) AS count FROM agents`),
      db.query(`SELECT COUNT(*) AS count FROM inquiries`),
      db.query(`SELECT COUNT(*) AS count FROM inquiries WHERE status = 'new'`),
      db.query(`SELECT COUNT(*) AS count FROM properties WHERE status = 'approved'`),
      db.query(
        `SELECT COUNT(*) AS count FROM properties WHERE is_featured = TRUE AND status = 'approved'`
      ),
      db.query(`SELECT COUNT(*) AS count FROM agents a JOIN subscription_plans sp ON sp.id = a.plan_id
                WHERE sp.price_pkr > 0 AND a.plan_expires_at > NOW()`),
      db.query(
        `SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE type = 'subscription' AND status = 'success'`
      ),
      db.query(`SELECT COUNT(*) AS count FROM agents WHERE verification_status = 'pending'`),
      db.query(`SELECT COUNT(*) AS count FROM reviews WHERE status = 'hidden'`),
      db.query(`SELECT COUNT(*) AS count FROM users`),
      db.query(
        `SELECT COUNT(*) AS count FROM transactions WHERE type = 'subscription' AND status = 'pending'`
      ),
    ]);

    const byCity = await db.query(
      `SELECT c.name, COUNT(p.id) AS count
       FROM cities c LEFT JOIN properties p ON p.city_id = c.id AND p.status = 'approved'
       GROUP BY c.name ORDER BY count DESC`
    );

    const byType = await db.query(
      `SELECT property_type, COUNT(*) AS count FROM properties WHERE status = 'approved'
       GROUP BY property_type ORDER BY count DESC`
    );

    const recentProperties = await db.query(
      `SELECT p.id, p.title, p.status, p.price, p.purpose, p.created_at, u.full_name AS owner_name, c.name AS city_name,
              (SELECT image_url FROM property_images pi WHERE pi.property_id = p.id
                ORDER BY pi.is_cover DESC, pi.sort_order ASC, pi.id ASC LIMIT 1) AS cover_image
       FROM properties p JOIN users u ON u.id = p.owner_id LEFT JOIN cities c ON c.id = p.city_id
       ORDER BY p.created_at DESC LIMIT 6`
    );

    const saleVsRentRaw = await db.query(
      `SELECT purpose, COUNT(*) AS count FROM properties WHERE status = 'approved'
       GROUP BY purpose`
    );
    const saleVsRent = { sale: 0, rent: 0 };
    saleVsRentRaw.rows.forEach((r) => {
      saleVsRent[r.purpose] = Number(r.count);
    });

    const monthlyListingsRaw = await db.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, COUNT(*) AS count
       FROM properties
       WHERE created_at >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 11 MONTH)
       GROUP BY month ORDER BY month ASC`
    );

    const userRegistrationsRaw = await db.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, COUNT(*) AS count
       FROM users
       WHERE created_at >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 11 MONTH)
       GROUP BY month ORDER BY month ASC`
    );

    const monthlyRevenueRaw = await db.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, COALESCE(SUM(amount), 0) AS count
       FROM transactions
       WHERE type = 'subscription' AND status = 'success'
         AND created_at >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 11 MONTH)
       GROUP BY month ORDER BY month ASC`
    );

    // Agents on each plan (expired paid plans count as Free)
    const planMix = await db.query(
      `SELECT sp.name, sp.price_pkr, sp.sort_order,
              SUM(CASE WHEN a.id IS NOT NULL AND (sp.price_pkr = 0 OR a.plan_expires_at > NOW()) THEN 1 ELSE 0 END) AS count
         FROM subscription_plans sp LEFT JOIN agents a ON a.plan_id = sp.id
        GROUP BY sp.id, sp.name, sp.price_pkr, sp.sort_order
        ORDER BY sp.sort_order ASC, sp.price_pkr ASC`
    );
    const expiredPaid = await db.query(
      `SELECT COUNT(*) AS count FROM agents a JOIN subscription_plans sp ON sp.id = a.plan_id
        WHERE sp.price_pkr > 0 AND (a.plan_expires_at IS NULL OR a.plan_expires_at <= NOW())`
    );
    const planDistribution = planMix.rows.map((r) => ({ name: r.name, count: Number(r.count) }));
    const freeRow = planMix.rows.findIndex((r) => Number(r.price_pkr) === 0);
    if (freeRow >= 0) planDistribution[freeRow].count += Number(expiredPaid.rows[0].count);

    const topAgents = await db.query(
      `SELECT a.id, u.full_name, u.avatar_url, a.agency_name, a.is_verified, c.name AS city_name,
              COUNT(p.id) AS listings, COALESCE(SUM(p.views), 0) AS views
         FROM agents a JOIN users u ON u.id = a.user_id
         LEFT JOIN cities c ON c.id = a.city_id
         LEFT JOIN properties p ON p.owner_id = a.user_id AND p.status = 'approved'
        WHERE u.status = 'active'
        GROUP BY a.id, u.full_name, u.avatar_url, a.agency_name, a.is_verified, c.name
        ORDER BY listings DESC, views DESC LIMIT 5`
    );

    // Latest things that happened on the site, newest first
    const activity = await db.query(
      `(SELECT 'listing' AS kind, p.title AS subject, u.full_name AS actor, p.created_at AS at
          FROM properties p JOIN users u ON u.id = p.owner_id ORDER BY p.created_at DESC LIMIT 6)
       UNION ALL
       (SELECT 'signup', u.role, u.full_name, u.created_at FROM users u ORDER BY u.created_at DESC LIMIT 6)
       UNION ALL
       (SELECT 'inquiry', p.title, i.name, i.created_at
          FROM inquiries i JOIN properties p ON p.id = i.property_id ORDER BY i.created_at DESC LIMIT 6)
       UNION ALL
       (SELECT CONCAT('payment_', t.status), sp.name, u.full_name, COALESCE(t.confirmed_at, t.created_at)
          FROM transactions t JOIN agents a ON a.id = t.agent_id JOIN users u ON u.id = a.user_id
          LEFT JOIN subscription_plans sp ON sp.id = t.reference_id
         WHERE t.type = 'subscription' AND COALESCE(t.payment_method, '') <> 'admin'
         ORDER BY t.created_at DESC LIMIT 6)
       ORDER BY at DESC LIMIT 8`
    );

    const monthLabels = [];
    const now = new Date();
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      monthLabels.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    const fillMonths = (rows) => {
      const map = new Map(rows.map((r) => [r.month, Number(r.count)]));
      return monthLabels.map((m) => ({ month: m, count: map.get(m) || 0 }));
    };

    res.json({
      success: true,
      data: {
        totals: {
          users: Number(users.rows[0].count),
          properties: Number(properties.rows[0].count),
          pendingProperties: Number(pendingProperties.rows[0].count),
          agents: Number(agents.rows[0].count),
          inquiries: Number(inquiries.rows[0].count),
          newInquiries: Number(newInquiries.rows[0].count),
          allUsers: Number(allUsers.rows[0].count),
          activeListings: Number(activeListings.rows[0].count),
          featuredListings: Number(featuredListings.rows[0].count),
          activeSubscriptions: Number(activeSubs.rows[0].count),
          subscriptionRevenue: Number(subRevenue.rows[0].total),
          pendingVerifications: Number(pendingVerifications.rows[0].count),
          hiddenReviews: Number(hiddenReviews.rows[0].count),
          pendingPayments: Number(pendingPayments.rows[0].count),
        },
        propertiesByCity: byCity.rows,
        propertiesByType: byType.rows,
        saleVsRent,
        monthlyListings: fillMonths(monthlyListingsRaw.rows),
        userRegistrations: fillMonths(userRegistrationsRaw.rows),
        recentProperties: recentProperties.rows,
        monthlyRevenue: fillMonths(monthlyRevenueRaw.rows),
        planDistribution,
        topAgents: topAgents.rows,
        recentActivity: activity.rows,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getPendingProperties(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT p.id, p.title, p.price, p.purpose, p.property_type, p.status, p.created_at,
              u.full_name AS owner_name, u.email AS owner_email, c.name AS city_name,
              (SELECT image_url FROM property_images pi WHERE pi.property_id = p.id ORDER BY pi.is_cover DESC LIMIT 1) AS cover_image
       FROM properties p
       JOIN users u ON u.id = p.owner_id
       LEFT JOIN cities c ON c.id = p.city_id
       WHERE p.status = 'pending'
       ORDER BY p.created_at ASC`
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

async function approveProperty(req, res, next) {
  try {
    const { id } = req.params;
    const result = await db.query(
      `UPDATE properties SET status = 'approved', updated_at = NOW() WHERE id = ?`,
      [id]
    );
    if (result.rowCount === 0)
      return res.status(404).json({ success: false, message: 'Property not found' });
    const { rows } = await db.query('SELECT * FROM properties WHERE id = ?', [id]);

    createNotification({
      userId: rows[0].owner_id,
      type: 'property_approved',
      title: 'Property approved',
      message: `Your listing "${rows[0].title}" has been approved and is now live.`,
      propertyId: rows[0].id,
    });

    res.json({ success: true, message: 'Property approved', data: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function rejectProperty(req, res, next) {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const result = await db.query(
      `UPDATE properties SET status = 'rejected', rejection_reason = ?, updated_at = NOW() WHERE id = ?`,
      [reason || null, id]
    );
    if (result.rowCount === 0)
      return res.status(404).json({ success: false, message: 'Property not found' });
    const { rows } = await db.query('SELECT * FROM properties WHERE id = ?', [id]);

    createNotification({
      userId: rows[0].owner_id,
      type: 'property_rejected',
      title: 'Property rejected',
      message: reason
        ? `Your listing "${rows[0].title}" was rejected: ${reason}`
        : `Your listing "${rows[0].title}" was rejected. Contact support for details.`,
      propertyId: rows[0].id,
    });

    res.json({ success: true, message: 'Property rejected', data: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function getUsers(req, res, next) {
  try {
    const { role, status, q, sort, page = 1, limit = 20 } = req.query;
    const where = [];
    const params = [];

    if (['user', 'owner', 'agent', 'admin'].includes(role)) {
      where.push('u.role = ?');
      params.push(role);
    }
    if (['active', 'suspended'].includes(status)) {
      where.push('u.status = ?');
      params.push(status);
    }
    if (q) {
      const like = `%${String(q).replace(/[\\%_]/g, (c) => '\\' + c)}%`;
      where.push('(u.full_name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)');
      params.push(like, like, like);
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (pageNum - 1) * limitNum;
    const orderBy =
      { oldest: 'u.created_at ASC', name: 'u.full_name ASC' }[sort] || 'u.created_at DESC';

    const countResult = await db.query(
      `SELECT COUNT(*) AS total FROM users u ${whereClause}`,
      params
    );

    const { rows } = await db.query(
      `SELECT u.id, u.full_name, u.email, u.phone, u.whatsapp, u.role, u.status, u.avatar_url, u.created_at,
              (SELECT COUNT(*) FROM properties p WHERE p.owner_id = u.id) AS property_count
       FROM users u ${whereClause} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.json({
      success: true,
      data: rows,
      pagination: {
        total: Number(countResult.rows[0].total),
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(Number(countResult.rows[0].total) / limitNum),
      },
    });
  } catch (err) {
    next(err);
  }
}

async function updateUserStatus(req, res, next) {
  try {
    const { status } = req.body;
    if (!['active', 'suspended'].includes(status)) {
      return res
        .status(400)
        .json({ success: false, message: 'status must be active or suspended' });
    }

    if (Number(req.params.id) === req.user.id) {
      return res.status(400).json({ success: false, message: 'You cannot change your own status' });
    }

    const result = await db.query('UPDATE users SET status = ?, updated_at = NOW() WHERE id = ?', [
      status,
      req.params.id,
    ]);
    if (result.rowCount === 0)
      return res.status(404).json({ success: false, message: 'User not found' });

    const { rows } = await db.query(
      'SELECT id, full_name, email, role, status FROM users WHERE id = ?',
      [req.params.id]
    );
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function updateUserRole(req, res, next) {
  try {
    const { role } = req.body;
    if (!['user', 'owner', 'agent', 'admin'].includes(role)) {
      return res
        .status(400)
        .json({ success: false, message: 'role must be user, owner, agent or admin' });
    }

    if (Number(req.params.id) === req.user.id) {
      return res.status(400).json({ success: false, message: 'You cannot change your own role.' });
    }
    const target = await db.query('SELECT role FROM users WHERE id = ?', [req.params.id]);
    if (target.rows.length === 0)
      return res.status(404).json({ success: false, message: 'User not found' });
    if (target.rows[0].role === 'admin' && role !== 'admin') {
      const admins = await db.query(`SELECT COUNT(*) AS count FROM users WHERE role = 'admin'`);
      if (Number(admins.rows[0].count) <= 1) {
        return res
          .status(400)
          .json({ success: false, message: 'You cannot remove the last remaining administrator.' });
      }
    }
    const result = await db.query('UPDATE users SET role = ?, updated_at = NOW() WHERE id = ?', [
      role,
      req.params.id,
    ]);
    if (result.rowCount === 0)
      return res.status(404).json({ success: false, message: 'User not found' });

    if (role === 'agent') {
      const exists = await db.query('SELECT id FROM agents WHERE user_id = ?', [req.params.id]);
      if (exists.rows.length === 0) {
        await db.query('INSERT INTO agents (user_id) VALUES (?)', [req.params.id]);
      }
    }

    const { rows } = await db.query('SELECT id, full_name, email, role FROM users WHERE id = ?', [
      req.params.id,
    ]);
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function createAgent(req, res, next) {
  try {
    const {
      full_name,
      email,
      phone,
      whatsapp,
      password,
      agency_name,
      bio,
      experience_years,
      city_id,
      is_verified,
    } = req.body;

    if (!full_name || !email || !password) {
      return res
        .status(400)
        .json({ success: false, message: 'Full name, email and password are required.' });
    }
    if (password.length < 8) {
      return res
        .status(400)
        .json({ success: false, message: 'Password must be at least 8 characters.' });
    }

    const existing = await db.query('SELECT id FROM users WHERE email = ?', [email.toLowerCase()]);
    if (existing.rows.length > 0) {
      return res
        .status(409)
        .json({ success: false, message: 'An account with this email already exists' });
    }

    const password_hash = await bcrypt.hash(password, 10);

    const insertUser = await db.query(
      `INSERT INTO users (full_name, email, phone, whatsapp, password_hash, role, email_verified)
       VALUES (?, ?, ?, ?, ?, 'agent', TRUE)`,
      [full_name, email.toLowerCase(), phone || null, whatsapp || null, password_hash]
    );
    const userId = insertUser.insertId;

    await db.query(
      `INSERT INTO agents (user_id, agency_name, bio, experience_years, city_id, is_verified, verification_status, plan_id, plan_started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, (SELECT id FROM subscription_plans WHERE code = 'free' LIMIT 1), NOW())`,
      [
        userId,
        agency_name || null,
        bio || null,
        experience_years || 0,
        city_id || null,
        is_verified === false ? false : true,
        is_verified === false ? 'unverified' : 'verified',
      ]
    );

    const { rows } = await db.query(
      `SELECT a.id, a.agency_name, a.is_verified, a.experience_years,
              u.id AS user_id, u.full_name, u.email, u.phone, u.role
       FROM agents a JOIN users u ON u.id = a.user_id WHERE a.user_id = ?`,
      [userId]
    );

    res.status(201).json({ success: true, message: 'Agent account created', data: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function getRevenueReport(req, res, next) {
  try {
    const byType = await db.query(
      `SELECT type, COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count
       FROM transactions WHERE status = 'success' GROUP BY type`
    );

    const monthlyRaw = await db.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, COALESCE(SUM(amount), 0) AS total
       FROM transactions
       WHERE status = 'success' AND created_at >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 11 MONTH)
       GROUP BY month ORDER BY month ASC`
    );

    const monthLabels = [];
    const now = new Date();
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      monthLabels.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    const map = new Map(monthlyRaw.rows.map((r) => [r.month, Number(r.total)]));
    const monthlyRevenue = monthLabels.map((m) => ({ month: m, total: map.get(m) || 0 }));

    const recent = await db.query(
      `SELECT t.id, t.type, t.amount, t.status, t.created_at, u.full_name AS agent_name, sp.name AS plan_name
       FROM transactions t
       JOIN agents a ON a.id = t.agent_id
       JOIN users u ON u.id = a.user_id
       LEFT JOIN subscription_plans sp ON sp.id = t.reference_id AND t.type = 'subscription'
       WHERE t.status = 'success'
       ORDER BY t.created_at DESC LIMIT 20`
    );

    const totals = { subscription: 0, featured: 0 };
    byType.rows.forEach((r) => {
      totals[r.type] = Number(r.total);
    });

    res.json({
      success: true,
      data: {
        totalRevenue: totals.subscription + totals.featured,
        subscriptionRevenue: totals.subscription,
        featuredRevenue: totals.featured,
        monthlyRevenue,
        recentTransactions: recent.rows,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function deleteUser(req, res, next) {
  try {
    const { id } = req.params;

    if (Number(id) === req.user.id) {
      return res
        .status(400)
        .json({ success: false, message: 'You cannot delete your own admin account' });
    }

    const { rows } = await db.query('SELECT id, role, full_name FROM users WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (rows[0].role === 'admin') {
      const admins = await db.query("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'");
      if (Number(admins.rows[0].count) <= 1) {
        return res
          .status(400)
          .json({ success: false, message: 'Cannot delete the last remaining admin account' });
      }
    }

    await db.query('DELETE FROM users WHERE id = ?', [id]);

    res.json({ success: true, message: `${rows[0].full_name} deleted` });
  } catch (err) {
    next(err);
  }
}

async function updateUser(req, res, next) {
  try {
    const { id } = req.params;
    const { full_name, email, phone, whatsapp } = req.body;

    const existing = await db.query('SELECT id FROM users WHERE id = ?', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (email) {
      const dupe = await db.query('SELECT id FROM users WHERE email = ? AND id <> ?', [
        email.toLowerCase(),
        id,
      ]);
      if (dupe.rows.length) {
        return res
          .status(409)
          .json({ success: false, message: 'Another account already uses that email' });
      }
    }

    const updates = [];
    const params = [];
    if (full_name !== undefined) {
      updates.push('full_name = ?');
      params.push(full_name);
    }
    if (email !== undefined) {
      updates.push('email = ?');
      params.push(email.toLowerCase());
    }
    if (phone !== undefined) {
      updates.push('phone = ?');
      params.push(phone || null);
    }
    if (whatsapp !== undefined) {
      updates.push('whatsapp = ?');
      params.push(whatsapp || null);
    }

    if (!updates.length) {
      return res
        .status(400)
        .json({ success: false, message: 'No valid fields provided to update' });
    }

    params.push(id);
    await db.query(
      `UPDATE users SET ${updates.join(', ')}, updated_at = NOW() WHERE id = ?`,
      params
    );

    const { rows } = await db.query(
      'SELECT id, full_name, email, phone, whatsapp, role, status, created_at FROM users WHERE id = ?',
      [id]
    );

    res.json({ success: true, message: 'User updated', data: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function getAllInquiries(req, res, next) {
  try {
    const { status, group, q } = req.query;
    const where = [];
    const params = [];
    const GROUPS = {
      new: ['new'],
      in_progress: ['contacted', 'visit_scheduled', 'negotiation'],
      resolved: ['deal_closed', 'closed', 'cancelled'],
    };
    if (GROUPS[group]) {
      where.push(`i.status IN (${GROUPS[group].map(() => '?').join(',')})`);
      params.push(...GROUPS[group]);
    } else if (status) {
      where.push('i.status = ?');
      params.push(status);
    }
    if (q) {
      const like = `%${String(q).replace(/[\\%_]/g, (c) => '\\' + c)}%`;
      where.push('(i.name LIKE ? OR i.email LIKE ? OR i.message LIKE ? OR p.title LIKE ?)');
      params.push(like, like, like, like);
    }
    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 15));

    const from = `FROM inquiries i LEFT JOIN properties p ON p.id = i.property_id
                  LEFT JOIN agents ag ON ag.id = p.agent_id LEFT JOIN users au ON au.id = ag.user_id ${whereClause}`;
    const total = Number((await db.query(`SELECT COUNT(*) AS n ${from}`, params)).rows[0].n);
    const { rows } = await db.query(
      `SELECT i.id, i.name, i.email, i.phone, i.message, i.status, i.created_at,
              i.property_id, p.title AS property_title, au.full_name AS agent_name
       ${from} ORDER BY i.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, (page - 1) * limit]
    );
    const counts = (await db.query('SELECT status, COUNT(*) AS n FROM inquiries GROUP BY status'))
      .rows;
    const groupCounts = { new: 0, in_progress: 0, resolved: 0 };
    counts.forEach((c) => {
      Object.keys(GROUPS).forEach((g) => {
        if (GROUPS[g].includes(c.status)) groupCounts[g] += Number(c.n);
      });
    });

    res.json({
      success: true,
      data: rows,
      groupCounts,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
}

async function deleteInquiry(req, res, next) {
  try {
    const result = await db.query('DELETE FROM inquiries WHERE id = ?', [req.params.id]);
    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Inquiry not found' });
    }
    res.json({ success: true, message: 'Inquiry deleted' });
  } catch (err) {
    next(err);
  }
}

async function getAllAgents(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT a.id, a.user_id, a.agency_name, a.bio, a.experience_years, a.is_verified,
              a.rating, a.profile_views, a.city_id,
              u.full_name, u.email, u.phone, u.whatsapp, u.status,
              c.name AS city_name,
              sp.name AS plan_name,
              (SELECT COUNT(*) FROM properties p WHERE p.owner_id = a.user_id) AS listing_count
       FROM agents a
       JOIN users u ON u.id = a.user_id
       LEFT JOIN cities c ON c.id = a.city_id
       LEFT JOIN subscription_plans sp ON sp.id = a.plan_id
       ORDER BY a.id DESC`
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getDashboardStats,
  getPendingProperties,
  approveProperty,
  rejectProperty,
  getUsers,
  updateUserStatus,
  updateUserRole,
  createAgent,
  getRevenueReport,
  deleteUser,
  updateUser,
  getAllInquiries,
  deleteInquiry,
  getAllAgents,
};
