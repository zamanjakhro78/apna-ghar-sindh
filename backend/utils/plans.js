// Shared subscription-plan logic: free plan lookup, expiry, reminders,
// featured-boost credits and notifying agents (in-app + email).
const db = require('../config/db');
const { createNotification } = require('../controllers/notificationController');
const { sendNoticeEmail } = require('./mailer');

const REMINDER_DAYS = 3;
const BOOST_WINDOW_DAYS = 30;

async function getFreePlan() {
  const { rows } = await db.query(
    `SELECT * FROM subscription_plans WHERE price_pkr = 0 ORDER BY is_active DESC, sort_order ASC, id ASC LIMIT 1`
  );
  return rows[0] || null;
}

// A paid plan only counts while it has not expired. Free plans never expire.
function isPlanActive(row) {
  if (!row || row.plan_id === null || row.plan_id === undefined) return false;
  if (Number(row.price_pkr || 0) === 0) return true;
  return !!row.plan_expires_at && new Date(String(row.plan_expires_at).replace(' ', 'T')) > new Date();
}

// The plan an agent can actually use right now (falls back to Free after expiry).
async function getEffectivePlan(agentUserId) {
  const { rows } = await db.query(
    `SELECT a.id AS agent_id, a.plan_id, a.plan_started_at, a.plan_expires_at,
            sp.name, sp.code, sp.price_pkr, sp.listing_limit, sp.featured_credits
       FROM agents a LEFT JOIN subscription_plans sp ON sp.id = a.plan_id
      WHERE a.user_id = ?`,
    [agentUserId]
  );
  if (!rows.length) return null;
  const row = rows[0];
  if (isPlanActive(row)) return { ...row, expired: false };
  const free = await getFreePlan();
  return {
    ...row,
    expired: row.plan_id !== null && Number(row.price_pkr || 0) > 0,
    plan_id: free ? free.id : null,
    name: free ? free.name : 'Free',
    code: free ? free.code : 'FREE',
    price_pkr: 0,
    listing_limit: free ? free.listing_limit : 3,
    featured_credits: free ? free.featured_credits : 0,
  };
}

// Featured boosts used in the current plan period (max last 30 days).
async function boostUsage(agentId, planStartedAt, credits) {
  const { rows } = await db.query(
    `SELECT COUNT(*) AS n FROM transactions
      WHERE agent_id = ? AND type = 'featured' AND status = 'success'
        AND created_at >= GREATEST(COALESCE(?, '1970-01-02'), DATE_SUB(NOW(), INTERVAL ? DAY))`,
    [agentId, planStartedAt || null, BOOST_WINDOW_DAYS]
  );
  const used = Number(rows[0].n);
  const total = Number(credits || 0);
  return { used, total, left: Math.max(0, total - used) };
}

// In-app notification + (best effort) email to the agent.
async function notifyAgentUser(userId, { type, title, message, emailLines }) {
  await createNotification({ userId, type, title, message });
  try {
    const u = await db.query('SELECT full_name, email FROM users WHERE id = ?', [userId]);
    if (u.rows.length) {
      await sendNoticeEmail(u.rows[0].email, u.rows[0].full_name, title, emailLines || [message]);
    }
  } catch (err) {
    console.error('Plan email failed:', err.message);
  }
}

async function notifyAdmins(title, message) {
  const { rows } = await db.query(`SELECT id FROM users WHERE role = 'admin' AND status = 'active'`);
  for (const r of rows) await createNotification({ userId: r.id, type: 'payment', title, message });
}

// Paid plans that have run out drop back to the Free plan.
async function downgradeExpiredPlans() {
  try {
    const free = await getFreePlan();
    if (!free) return;
    const { rows } = await db.query(
      `SELECT a.id, a.user_id, sp.name FROM agents a JOIN subscription_plans sp ON sp.id = a.plan_id
        WHERE sp.price_pkr > 0 AND (a.plan_expires_at IS NULL OR a.plan_expires_at < NOW())`
    );
    for (const a of rows) {
      await db.query(
        'UPDATE agents SET plan_id = ?, plan_started_at = NOW(), plan_expires_at = NULL WHERE id = ?',
        [free.id, a.id]
      );
      await notifyAgentUser(a.user_id, {
        type: 'plan_expired',
        title: `Your ${a.name} plan has expired`,
        message: `Your ${a.name} plan has ended and your account is now on the ${free.name} plan. Renew from Agent Panel → My Plan to get your limits back.`,
      });
    }
  } catch (err) {
    console.error('Failed to downgrade expired plans:', err.message);
  }
}

// One reminder per plan period, 3 days before a paid plan ends.
async function sendExpiryReminders() {
  try {
    const { rows } = await db.query(
      `SELECT a.id, a.user_id, a.plan_expires_at, sp.name FROM agents a
         JOIN subscription_plans sp ON sp.id = a.plan_id
        WHERE sp.price_pkr > 0 AND a.plan_expires_at > NOW()
          AND a.plan_expires_at <= DATE_ADD(NOW(), INTERVAL ? DAY)
          AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = a.user_id
                AND n.type = 'plan_expiring' AND n.created_at >= COALESCE(a.plan_started_at, '1970-01-02'))`,
      [REMINDER_DAYS]
    );
    for (const a of rows) {
      const date = String(a.plan_expires_at).slice(0, 10);
      await notifyAgentUser(a.user_id, {
        type: 'plan_expiring',
        title: `Your ${a.name} plan expires soon`,
        message: `Your ${a.name} plan expires on ${date}. Renew from Agent Panel → My Plan so your listings stay within your limit.`,
      });
    }
  } catch (err) {
    console.error('Failed to send plan reminders:', err.message);
  }
}

// Payment accounts shown to agents. Set PAYMENT_ACCOUNTS in .env as
// "Method|Account number|Account title;Method|Account number|Account title".
function paymentAccounts() {
  const raw =
    process.env.PAYMENT_ACCOUNTS ||
    'EasyPaisa|03213064640|Apna Ghar Sindh;JazzCash|03213064640|Apna Ghar Sindh';
  return raw
    .split(';')
    .map((s) => s.split('|').map((x) => x.trim()))
    .filter((p) => p[0] && p[1])
    .map(([method, number, title]) => ({ method, number, title: title || '' }));
}

module.exports = {
  getFreePlan,
  isPlanActive,
  getEffectivePlan,
  boostUsage,
  notifyAgentUser,
  notifyAdmins,
  downgradeExpiredPlans,
  sendExpiryReminders,
  paymentAccounts,
};
