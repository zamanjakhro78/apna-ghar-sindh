const fs = require('fs');
const path = require('path');
const db = require('../config/db');
const plans = require('../utils/plans');
const { PRIVATE_ROOT } = require('../middleware/upload');
const v = require('../utils/validate');

function parsePlan(body, { partial }) {
  const out = {};
  const has = (k) => body[k] !== undefined;
  if (!partial || has('name'))
    out.name = v.str(body.name, 'Plan name', { max: 50, required: true });
  if (has('description')) out.description = v.str(body.description, 'Description', { max: 1000 });
  if (has('features')) {
    const lines = String(body.features || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length > 20) throw v.httpError('A plan can list at most 20 features.');
    if (lines.some((l) => l.length > 120))
      throw v.httpError('Each feature must be 120 characters or fewer.');
    out.features = lines.length ? lines.join('\n') : null;
  }
  if (!partial || has('price_pkr'))
    out.price_pkr = v.num(body.price_pkr, 'Price', { min: 0, max: 10000000, required: true });
  if (!partial || has('billing_cycle_days'))
    out.billing_cycle_days = v.num(body.billing_cycle_days, 'Duration (days)', {
      min: 1,
      max: 3650,
      required: true,
      integer: true,
    });
  if (has('listing_limit')) {
    out.listing_limit =
      body.listing_limit === '' || body.listing_limit === null
        ? null
        : v.num(body.listing_limit, 'Listing limit', { min: 0, max: 100000, integer: true });
  }
  if (has('featured_credits'))
    out.featured_credits =
      v.num(body.featured_credits, 'Featured credits', { min: 0, max: 1000, integer: true }) || 0;
  if (has('can_view_analytics'))
    out.can_view_analytics =
      body.can_view_analytics === true ||
      body.can_view_analytics === 'true' ||
      body.can_view_analytics === 1;
  if (has('sort_order'))
    out.sort_order =
      v.num(body.sort_order, 'Sort order', { min: 0, max: 1000, integer: true }) || 0;
  if (has('is_active'))
    out.is_active = body.is_active === true || body.is_active === 'true' || body.is_active === 1;
  return out;
}

const PLAN_SELECT = `
  sp.*,
  (SELECT COUNT(*) FROM agents a WHERE a.plan_id = sp.id AND (sp.price_pkr = 0 OR a.plan_expires_at > NOW())) AS active_subscribers,
  (SELECT COUNT(*) FROM agents a WHERE a.plan_id = sp.id) AS assigned_agents,
  (SELECT COUNT(*) FROM transactions t WHERE t.type = 'subscription' AND t.reference_id = sp.id) AS purchase_count
`;

async function listPlans(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT ${PLAN_SELECT} FROM subscription_plans sp ORDER BY sp.sort_order ASC, sp.id ASC`
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

async function createPlan(req, res, next) {
  try {
    const data = parsePlan(req.body, { partial: false });
    data.code = v.slugify(req.body.code || data.name).slice(0, 20);
    if (!data.code) throw v.httpError('Plan name must contain letters or numbers.');
    if (data.sort_order === undefined) {
      data.sort_order = Number(
        (await db.query('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM subscription_plans'))
          .rows[0].n
      );
    }
    const dupe = await db.query('SELECT id FROM subscription_plans WHERE code = ?', [data.code]);
    if (dupe.rows.length)
      return v.badRequest(res, 'A plan with this name or code already exists.', 409);

    const cols = Object.keys(data);
    const r = await db.query(
      `INSERT INTO subscription_plans (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
      cols.map((c) => data[c])
    );
    res
      .status(201)
      .json({ success: true, message: 'Plan created.', data: { id: r.insertId, code: data.code } });
  } catch (err) {
    next(err);
  }
}

async function updatePlan(req, res, next) {
  try {
    const data = parsePlan(req.body, { partial: true });
    const cols = Object.keys(data);
    if (!cols.length) return v.badRequest(res, 'No valid fields provided to update.');

    if (data.is_active === false) {
      const others = await db.query(
        'SELECT COUNT(*) AS n FROM subscription_plans WHERE is_active = TRUE AND id <> ?',
        [req.params.id]
      );
      if (!Number(others.rows[0].n))
        return v.badRequest(res, 'At least one plan must stay active.');
    }
    const r = await db.query(
      `UPDATE subscription_plans SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`,
      [...cols.map((c) => data[c]), req.params.id]
    );
    if (!r.rowCount) {
      const exists = await db.query('SELECT id FROM subscription_plans WHERE id = ?', [
        req.params.id,
      ]);
      if (!exists.rows.length) return v.badRequest(res, 'Plan not found.', 404);
    }
    res.json({ success: true, message: 'Plan updated.' });
  } catch (err) {
    next(err);
  }
}

async function deletePlan(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT ${PLAN_SELECT} FROM subscription_plans sp WHERE sp.id = ?`,
      [req.params.id]
    );
    if (!rows.length) return v.badRequest(res, 'Plan not found.', 404);
    const p = rows[0];
    if (Number(p.assigned_agents) > 0 || Number(p.purchase_count) > 0) {
      return v.badRequest(
        res,
        `This plan is used by ${p.assigned_agents} agent(s) and has ${p.purchase_count} purchase record(s). Deactivate it instead of deleting it.`,
        409
      );
    }
    const remaining = await db.query('SELECT COUNT(*) AS n FROM subscription_plans WHERE id <> ?', [
      p.id,
    ]);
    if (!Number(remaining.rows[0].n))
      return v.badRequest(res, 'You cannot delete the last remaining plan.', 409);
    await db.query('DELETE FROM subscription_plans WHERE id = ?', [p.id]);
    res.json({ success: true, message: 'Plan deleted.' });
  } catch (err) {
    next(err);
  }
}

async function listPurchases(req, res, next) {
  try {
    const { status, q, plan } = req.query;
    const where = [`t.type = 'subscription'`];
    const params = [];
    if (['success', 'pending', 'failed'].includes(status)) {
      where.push('t.status = ?');
      params.push(status);
    }
    if (plan) {
      where.push('t.reference_id = ?');
      params.push(Number(plan) || 0);
    }
    if (q) {
      where.push('(u.full_name LIKE ? OR u.email LIKE ?)');
      params.push(v.like(q), v.like(q));
    }
    const { page, limit, offset } = v.paging(req.query, 15);
    const from = `FROM transactions t JOIN agents a ON a.id = t.agent_id JOIN users u ON u.id = a.user_id
                  LEFT JOIN subscription_plans sp ON sp.id = t.reference_id WHERE ${where.join(' AND ')}`;
    const total = Number((await db.query(`SELECT COUNT(*) AS n ${from}`, params)).rows[0].n);
    const { rows } = await db.query(
      `SELECT t.id, t.amount, t.status, t.created_at, t.payment_method, t.payment_reference, a.id AS agent_id, u.full_name, u.email,
              sp.name AS plan_name, a.plan_id AS current_plan_id, a.plan_expires_at,
              (a.plan_id = t.reference_id AND a.plan_expires_at > NOW()) AS is_current
       ${from} ORDER BY t.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const summary = (
      await db.query(
        `SELECT COUNT(*) AS active FROM agents a JOIN subscription_plans sp ON sp.id = a.plan_id
       WHERE sp.price_pkr > 0 AND a.plan_expires_at > NOW()`
      )
    ).rows[0];
    res.json({
      success: true,
      data: rows,
      activeSubscriptions: Number(summary.active),
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
}


// ---------- Manual payment requests (receipt upload → admin approval) ----------

const REQUEST_SELECT = `
  t.id, t.amount, t.status, t.created_at, t.payment_method, t.payment_reference, t.note,
  t.confirmed_at, t.starts_at, t.expires_at, (t.receipt_url IS NOT NULL) AS has_receipt,
  a.id AS agent_id, a.plan_id AS current_plan_id, a.plan_expires_at AS current_expires_at,
  u.id AS user_id, u.full_name, u.email, u.phone,
  sp.id AS plan_id, sp.name AS plan_name, sp.billing_cycle_days,
  cp.name AS current_plan_name, cb.full_name AS confirmed_by_name`;
const REQUEST_FROM = `
  FROM transactions t JOIN agents a ON a.id = t.agent_id JOIN users u ON u.id = a.user_id
  LEFT JOIN subscription_plans sp ON sp.id = t.reference_id
  LEFT JOIN subscription_plans cp ON cp.id = a.plan_id
  LEFT JOIN users cb ON cb.id = t.confirmed_by`;

// GET /api/admin/payment-requests?status=pending|success|failed
async function listPaymentRequests(req, res, next) {
  try {
    const status = ['pending', 'success', 'failed'].includes(req.query.status)
      ? req.query.status
      : 'pending';
    const where = [`t.type = 'subscription'`, 't.status = ?', 't.payment_reference IS NOT NULL'];
    const params = [status];
    if (req.query.q) {
      where.push('(u.full_name LIKE ? OR u.email LIKE ? OR t.payment_reference LIKE ?)');
      params.push(v.like(req.query.q), v.like(req.query.q), v.like(req.query.q));
    }
    const { page, limit, offset } = v.paging(req.query, 15);
    const whereSql = `WHERE ${where.join(' AND ')}`;
    const total = Number(
      (await db.query(`SELECT COUNT(*) AS n ${REQUEST_FROM} ${whereSql}`, params)).rows[0].n
    );
    const { rows } = await db.query(
      `SELECT ${REQUEST_SELECT} ${REQUEST_FROM} ${whereSql}
       ORDER BY ${status === 'pending' ? 't.created_at ASC' : 'COALESCE(t.confirmed_at, t.created_at) DESC'}
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const pendingCount = Number(
      (
        await db.query(
          `SELECT COUNT(*) AS n FROM transactions WHERE type = 'subscription' AND status = 'pending'`
        )
      ).rows[0].n
    );
    res.json({
      success: true,
      data: rows,
      pendingCount,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/admin/payment-requests/:id/receipt — the private receipt image.
async function getReceipt(req, res, next) {
  try {
    const { rows } = await db.query('SELECT receipt_url FROM transactions WHERE id = ?', [
      Number(req.params.id) || 0,
    ]);
    if (!rows.length || !rows[0].receipt_url) return v.badRequest(res, 'Receipt not found.', 404);
    const full = path.normalize(path.join(PRIVATE_ROOT, rows[0].receipt_url));
    if (!full.startsWith(PRIVATE_ROOT + path.sep) || !fs.existsSync(full)) {
      return v.badRequest(res, 'Receipt file is missing.', 404);
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(full);
  } catch (err) {
    next(err);
  }
}

async function loadPending(id) {
  const { rows } = await db.query(
    `SELECT ${REQUEST_SELECT} ${REQUEST_FROM} WHERE t.id = ? AND t.type = 'subscription'`,
    [Number(id) || 0]
  );
  return rows[0] || null;
}

// PUT /api/admin/payment-requests/:id/approve
async function approvePayment(req, res, next) {
  try {
    const t = await loadPending(req.params.id);
    if (!t) return v.badRequest(res, 'Payment request not found.', 404);
    if (t.status !== 'pending') return v.badRequest(res, 'This request was already handled.', 409);
    if (!t.plan_id) return v.badRequest(res, 'The plan for this request no longer exists.', 409);

    const days = Number(t.billing_cycle_days) || 30;
    // Renewing the same plan before it ends extends it; otherwise it starts today.
    const extend =
      Number(t.current_plan_id) === Number(t.plan_id) &&
      t.current_expires_at &&
      new Date(String(t.current_expires_at).replace(' ', 'T')) > new Date();
    const startSql = extend ? '?' : 'NOW()';
    const startParams = extend ? [t.current_expires_at] : [];

    await db.query(
      `UPDATE agents SET plan_id = ?, plan_started_at = ${extend ? 'plan_started_at' : 'NOW()'},
         plan_expires_at = DATE_ADD(${startSql}, INTERVAL ? DAY) WHERE id = ?`,
      [t.plan_id, ...startParams, days, t.agent_id]
    );
    const agent = (
      await db.query('SELECT plan_expires_at FROM agents WHERE id = ?', [t.agent_id])
    ).rows[0];
    await db.query(
      `UPDATE transactions SET status = 'success', confirmed_by = ?, confirmed_at = NOW(),
         starts_at = ${startSql}, expires_at = ?, note = NULL WHERE id = ?`,
      [req.user.id, ...startParams, agent.plan_expires_at, t.id]
    );

    const until = String(agent.plan_expires_at).slice(0, 10);
    await plans.notifyAgentUser(t.user_id, {
      type: 'plan_approved',
      title: `Your ${t.plan_name} plan is now active`,
      message: `We received your payment of Rs. ${Number(t.amount).toLocaleString('en-PK')} (TID ${t.payment_reference}). Your ${t.plan_name} plan is active until ${until}.`,
    });
    res.json({ success: true, message: `${t.full_name}'s ${t.plan_name} plan is active until ${until}.` });
  } catch (err) {
    next(err);
  }
}

// PUT /api/admin/payment-requests/:id/reject  { reason }
async function rejectPayment(req, res, next) {
  try {
    const reason = v.str(req.body.reason, 'Reason', { max: 250, required: true });
    const t = await loadPending(req.params.id);
    if (!t) return v.badRequest(res, 'Payment request not found.', 404);
    if (t.status !== 'pending') return v.badRequest(res, 'This request was already handled.', 409);
    await db.query(
      `UPDATE transactions SET status = 'failed', note = ?, confirmed_by = ?, confirmed_at = NOW() WHERE id = ?`,
      [reason, req.user.id, t.id]
    );
    await plans.notifyAgentUser(t.user_id, {
      type: 'plan_rejected',
      title: `Your ${t.plan_name} plan payment was not approved`,
      message: `Reason: ${reason}. Please check your payment details and submit again from Agent Panel → My Plan.`,
    });
    res.json({ success: true, message: 'Payment request rejected.' });
  } catch (err) {
    next(err);
  }
}

// PUT /api/admin/agents/:id/plan  { plan_id, days } — admin gives an agent a plan directly.
async function assignPlan(req, res, next) {
  try {
    const agentId = Number(req.params.id) || 0;
    const planId = v.num(req.body.plan_id, 'Plan', { min: 1, integer: true, required: true });
    const a = await db.query('SELECT id, user_id FROM agents WHERE id = ?', [agentId]);
    if (!a.rows.length) return v.badRequest(res, 'Agent not found.', 404);
    const p = await db.query('SELECT * FROM subscription_plans WHERE id = ?', [planId]);
    if (!p.rows.length) return v.badRequest(res, 'Plan not found.', 404);
    const plan = p.rows[0];
    const paid = Number(plan.price_pkr) > 0;
    const days = paid
      ? v.num(req.body.days ?? plan.billing_cycle_days, 'Days', {
          min: 1,
          max: 3650,
          integer: true,
          required: true,
        })
      : null;

    await db.query(
      `UPDATE agents SET plan_id = ?, plan_started_at = NOW(),
         plan_expires_at = ${paid ? 'DATE_ADD(NOW(), INTERVAL ? DAY)' : 'NULL'} WHERE id = ?`,
      paid ? [planId, days, agentId] : [planId, agentId]
    );
    if (paid) {
      await db.query(
        `INSERT INTO transactions (agent_id, type, reference_id, amount, status, payment_method, note,
           confirmed_by, confirmed_at, starts_at, expires_at)
         VALUES (?, 'subscription', ?, 0, 'success', 'admin', 'Assigned by admin', ?, NOW(), NOW(),
           DATE_ADD(NOW(), INTERVAL ? DAY))`,
        [agentId, planId, req.user.id, days]
      );
    }
    await plans.notifyAgentUser(a.rows[0].user_id, {
      type: 'plan_approved',
      title: `You are now on the ${plan.name} plan`,
      message: paid
        ? `The admin has activated the ${plan.name} plan on your account for ${days} days.`
        : `The admin has moved your account to the ${plan.name} plan.`,
    });
    res.json({
      success: true,
      message: paid ? `${plan.name} plan given for ${days} days.` : `Moved to the ${plan.name} plan.`,
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/admin/revenue/export — every confirmed payment, for the CSV download.
async function exportRevenue(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT t.id, t.created_at, t.confirmed_at, t.type, t.amount, t.payment_method, t.payment_reference,
              t.note, u.full_name AS agent_name, u.email AS agent_email,
              CASE WHEN t.type = 'subscription' THEN sp.name ELSE pr.title END AS item
         FROM transactions t JOIN agents a ON a.id = t.agent_id JOIN users u ON u.id = a.user_id
         LEFT JOIN subscription_plans sp ON sp.id = t.reference_id AND t.type = 'subscription'
         LEFT JOIN properties pr ON pr.id = t.reference_id AND t.type = 'featured'
        WHERE t.status = 'success' ORDER BY t.created_at DESC`
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listPlans,
  createPlan,
  updatePlan,
  deletePlan,
  listPurchases,
  listPaymentRequests,
  getReceipt,
  approvePayment,
  rejectPayment,
  assignPlan,
  exportRevenue,
};
