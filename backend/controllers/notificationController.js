const db = require('../config/db');

async function getNotifications(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
      [req.user.id]
    );
    const unread = await db.query(
      `SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = FALSE`,
      [req.user.id]
    );
    res.json({ success: true, data: rows, unreadCount: Number(unread.rows[0].count) });
  } catch (err) {
    next(err);
  }
}

async function markAsRead(req, res, next) {
  try {
    const existing = await db.query('SELECT user_id FROM notifications WHERE id = ?', [
      req.params.id,
    ]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Notification not found' });
    }
    if (existing.rows[0].user_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    await db.query('UPDATE notifications SET is_read = TRUE WHERE id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

async function markAllAsRead(req, res, next) {
  try {
    await db.query('UPDATE notifications SET is_read = TRUE WHERE user_id = ?', [req.user.id]);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

async function createNotification({ userId, type = 'general', title, message, propertyId = null }) {
  try {
    await db.query(
      `INSERT INTO notifications (user_id, type, title, message, related_property_id)
       VALUES (?, ?, ?, ?, ?)`,
      [userId, type, title, message, propertyId]
    );
  } catch (err) {
    console.error('Failed to create notification:', err.message);
  }
}

module.exports = { getNotifications, markAsRead, markAllAsRead, createNotification };
