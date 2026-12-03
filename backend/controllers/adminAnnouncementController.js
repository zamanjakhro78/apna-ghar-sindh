// Admin announcements: one message sent as an in-app notification to everyone,
// all agents or all users. Each send is kept in the `announcements` table.
const db = require('../config/db');

const AUDIENCES = {
  all: { label: 'Everyone', where: `role IN ('user','owner','agent')` },
  agents: { label: 'Agents only', where: `role = 'agent'` },
  users: { label: 'Users only', where: `role IN ('user','owner')` },
};

async function listAnnouncements(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT a.*, u.full_name AS sent_by,
              (SELECT COUNT(*) FROM notifications n WHERE n.type = 'announcement'
                 AND n.related_property_id IS NULL AND n.title = a.title AND n.is_read = TRUE
                 AND n.created_at >= a.created_at AND n.created_at < a.created_at + INTERVAL 1 MINUTE) AS read_count
         FROM announcements a LEFT JOIN users u ON u.id = a.created_by
        ORDER BY a.created_at DESC, a.id DESC LIMIT 50`
    );
    const counts = {};
    for (const [k, v] of Object.entries(AUDIENCES)) {
      const c = await db.query(`SELECT COUNT(*) AS n FROM users WHERE status = 'active' AND ${v.where}`);
      counts[k] = Number(c.rows[0].n);
    }
    res.json({ success: true, data: rows, audienceCounts: counts });
  } catch (err) {
    next(err);
  }
}

async function sendAnnouncement(req, res, next) {
  try {
    const title = String(req.body.title || '').trim();
    const message = String(req.body.message || '').trim();
    const audience = String(req.body.audience || 'all');
    if (title.length < 3 || title.length > 150) {
      return res.status(400).json({ success: false, message: 'Title must be 3–150 characters.' });
    }
    if (message.length < 5 || message.length > 1000) {
      return res.status(400).json({ success: false, message: 'Message must be 5–1000 characters.' });
    }
    if (!AUDIENCES[audience]) {
      return res.status(400).json({ success: false, message: 'Choose who should receive it.' });
    }

    const users = await db.query(
      `SELECT id FROM users WHERE status = 'active' AND ${AUDIENCES[audience].where}`
    );
    if (!users.rows.length) {
      return res.status(400).json({ success: false, message: 'No one to send this to yet.' });
    }
    const ins = await db.query(
      'INSERT INTO announcements (title, message, audience, recipients, created_by) VALUES (?, ?, ?, ?, ?)',
      [title, message, audience, users.rows.length, req.user.id]
    );
    // One multi-row insert instead of one query per person
    const values = users.rows.map(() => `(?, 'announcement', ?, ?)`).join(',');
    const params = users.rows.flatMap((u) => [u.id, title, message]);
    await db.query(`INSERT INTO notifications (user_id, type, title, message) VALUES ${values}`, params);

    res.status(201).json({
      success: true,
      message: `Announcement sent to ${users.rows.length} ${users.rows.length === 1 ? 'person' : 'people'}.`,
      data: { id: ins.insertId, recipients: users.rows.length },
    });
  } catch (err) {
    next(err);
  }
}

// Removes it from the history and from everyone's notification list.
async function deleteAnnouncement(req, res, next) {
  try {
    const { rows } = await db.query('SELECT * FROM announcements WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'Announcement not found' });
    const a = rows[0];
    await db.query(
      `DELETE FROM notifications WHERE type = 'announcement' AND title = ? AND message = ?
         AND created_at >= ? AND created_at < ? + INTERVAL 1 MINUTE`,
      [a.title, a.message, a.created_at, a.created_at]
    );
    await db.query('DELETE FROM announcements WHERE id = ?', [a.id]);
    res.json({ success: true, message: 'Announcement removed' });
  } catch (err) {
    next(err);
  }
}

module.exports = { listAnnouncements, sendAnnouncement, deleteAnnouncement, AUDIENCES };
