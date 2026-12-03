const fs = require('fs');
const db = require('../config/db');
const plans = require('../utils/plans');

const PAYMENT_METHODS = ['easypaisa', 'jazzcash', 'bank'];

function removeFile(file) {
  if (file && file.path) fs.unlink(file.path, () => {});
}

async function getPlans(req, res, next) {
  try {
    const { rows } = await db.query(
      'SELECT * FROM subscription_plans WHERE is_active = TRUE ORDER BY sort_order ASC, id ASC'
    );
    res.json({
      success: true,
      data: rows.map((p) => ({
        ...p,
        features: p.features ? p.features.split('\n').filter(Boolean) : [],
      })),
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/subscriptions/payment-info — where agents send the money.
function getPaymentInfo(req, res) {
  res.json({ success: true, data: { accounts: plans.paymentAccounts() } });
}

async function getMySubscription(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT a.id AS agent_id, a.plan_id, a.plan_started_at, a.plan_expires_at,
              sp.code, sp.name, sp.price_pkr, sp.billing_cycle_days, sp.listing_limit,
              sp.featured_credits, sp.can_view_analytics, sp.description, sp.features,
              (SELECT COUNT(*) FROM properties p WHERE p.owner_id = a.user_id AND p.status IN ('pending','approved')) AS active_listings
       FROM agents a
       LEFT JOIN subscription_plans sp ON sp.id = a.plan_id
       WHERE a.user_id = ?`,
      [req.user.id]
    );

    if (rows.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: 'No agent profile found for this account' });
    }

    const subscription = rows[0];
    const effective = await plans.getEffectivePlan(req.user.id);
    if (effective && effective.expired) {
      // Paid plan ran out: show the Free plan the agent is really on now.
      Object.assign(subscription, {
        plan_id: effective.plan_id,
        code: effective.code,
        name: effective.name,
        price_pkr: 0,
        listing_limit: effective.listing_limit,
        featured_credits: effective.featured_credits,
        plan_expires_at: null,
        expired_plan: rows[0].name,
      });
    }
    subscription.is_paid = Number(subscription.price_pkr || 0) > 0;
    subscription.boosts = await plans.boostUsage(
      subscription.agent_id,
      subscription.plan_started_at,
      subscription.featured_credits
    );

    const tx = await db.query(
      `SELECT t.id, t.type, t.reference_id, t.amount, t.status, t.created_at, t.payment_method,
              t.payment_reference, t.note, t.confirmed_at, sp.name AS plan_name
         FROM transactions t LEFT JOIN subscription_plans sp ON sp.id = t.reference_id AND t.type = 'subscription'
        WHERE t.agent_id = ? ORDER BY t.created_at DESC, t.id DESC LIMIT 20`,
      [subscription.agent_id]
    );
    subscription.transactions = tx.rows;
    subscription.pending_request =
      tx.rows.find((t) => t.type === 'subscription' && t.status === 'pending') || null;
    const lastDecided = tx.rows.find(
      (t) => t.type === 'subscription' && (t.status === 'success' || t.status === 'failed')
    );
    subscription.last_rejected =
      lastDecided && lastDecided.status === 'failed' && !subscription.pending_request
        ? lastDecided
        : null;

    res.json({ success: true, data: subscription });
  } catch (err) {
    next(err);
  }
}

// POST /api/subscriptions/subscribe  (multipart: plan_code, payment_method, payment_reference, receipt)
// Free plan: switches right away. Paid plan: creates a PENDING request with the
// payment receipt; the plan only becomes active after an admin approves it.
async function subscribe(req, res, next) {
  const file = req.file;
  try {
    const planCode = String(req.body.plan_code || '').trim();
    if (!planCode) {
      removeFile(file);
      return res.status(400).json({ success: false, message: 'Select a plan to continue.' });
    }

    const planResult = await db.query('SELECT * FROM subscription_plans WHERE code = ?', [
      planCode,
    ]);
    if (planResult.rows.length === 0) {
      removeFile(file);
      return res.status(404).json({ success: false, message: 'Plan not found' });
    }
    const plan = planResult.rows[0];
    if (!plan.is_active) {
      removeFile(file);
      return res.status(400).json({ success: false, message: 'This plan is no longer available.' });
    }

    const agentResult = await db.query('SELECT id FROM agents WHERE user_id = ?', [req.user.id]);
    if (agentResult.rows.length === 0) {
      removeFile(file);
      return res
        .status(404)
        .json({ success: false, message: 'No agent profile found for this account' });
    }
    const agentId = agentResult.rows[0].id;

    if (Number(plan.price_pkr) === 0) {
      removeFile(file);
      await db.query(
        `UPDATE agents SET plan_id = ?, plan_started_at = NOW(), plan_expires_at = NULL WHERE id = ?`,
        [plan.id, agentId]
      );
      return res.json({
        success: true,
        message: `Switched to the ${plan.name} plan`,
        data: { plan_id: plan.id, plan_code: plan.code, plan_name: plan.name, status: 'active' },
      });
    }

    // ---- Paid plan: manual payment with receipt ----
    const method = String(req.body.payment_method || '')
      .trim()
      .toLowerCase();
    const reference = String(req.body.payment_reference || '').trim();

    if (!PAYMENT_METHODS.includes(method)) {
      removeFile(file);
      return res
        .status(400)
        .json({ success: false, message: 'Choose how you paid: EasyPaisa, JazzCash or Bank.' });
    }
    if (!/^[A-Za-z0-9\-]{4,40}$/.test(reference)) {
      removeFile(file);
      return res.status(400).json({
        success: false,
        message: 'Enter the Transaction ID (TID) from your payment message (4–40 letters/numbers).',
      });
    }
    if (!file) {
      return res
        .status(400)
        .json({ success: false, message: 'Please upload a screenshot of your payment receipt.' });
    }

    const pending = await db.query(
      `SELECT id FROM transactions WHERE agent_id = ? AND type = 'subscription' AND status = 'pending' LIMIT 1`,
      [agentId]
    );
    if (pending.rows.length) {
      removeFile(file);
      return res.status(409).json({
        success: false,
        message:
          'You already have a payment under review. Please wait for the admin to approve or reject it.',
      });
    }

    const dupe = await db.query(
      `SELECT id FROM transactions WHERE payment_reference = ? AND status IN ('pending','success') LIMIT 1`,
      [reference]
    );
    if (dupe.rows.length) {
      removeFile(file);
      return res.status(409).json({
        success: false,
        message: 'This Transaction ID has already been submitted.',
      });
    }

    const ins = await db.query(
      `INSERT INTO transactions (agent_id, type, reference_id, amount, status, payment_method, payment_reference, receipt_url)
       VALUES (?, 'subscription', ?, ?, 'pending', ?, ?, ?)`,
      [agentId, plan.id, plan.price_pkr, method, reference, `receipts/${file.filename}`]
    );

    await plans.notifyAdmins(
      'New plan payment to review',
      `${req.user.full_name} sent Rs. ${Number(plan.price_pkr).toLocaleString('en-PK')} for the ${plan.name} plan (TID ${reference}).`
    );

    res.status(201).json({
      success: true,
      message: `Payment submitted for the ${plan.name} plan. It will be activated as soon as the admin verifies your receipt.`,
      data: { request_id: ins.insertId, plan_name: plan.name, status: 'pending' },
    });
  } catch (err) {
    removeFile(file);
    next(err);
  }
}

// DELETE /api/subscriptions/request — agent cancels their own pending request.
async function cancelRequest(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT t.id, t.receipt_url FROM transactions t JOIN agents a ON a.id = t.agent_id
        WHERE a.user_id = ? AND t.type = 'subscription' AND t.status = 'pending' LIMIT 1`,
      [req.user.id]
    );
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'No pending payment to cancel.' });
    }
    await db.query(
      `UPDATE transactions SET status = 'failed', note = 'Cancelled by agent' WHERE id = ?`,
      [rows[0].id]
    );
    res.json({ success: true, message: 'Payment request cancelled.' });
  } catch (err) {
    next(err);
  }
}

module.exports = { getPlans, getPaymentInfo, getMySubscription, subscribe, cancelRequest };
