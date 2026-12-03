const db = require('../config/db');

async function getSavedSearches(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT ss.*, c.name AS city_name, c.slug AS city_slug
       FROM saved_searches ss
       LEFT JOIN cities c ON c.id = ss.city_id
       WHERE ss.user_id = ?
       ORDER BY ss.created_at DESC`,
      [req.user.id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

async function createSavedSearch(req, res, next) {
  try {
    const { label, purpose, property_type, city_id, min_price, max_price, beds, baths } = req.body;

    if (!label) {
      return res.status(400).json({ success: false, message: 'label is required' });
    }

    const insertResult = await db.query(
      `INSERT INTO saved_searches (user_id, label, purpose, property_type, city_id, min_price, max_price, beds, baths)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.id,
        label,
        purpose || null,
        property_type || null,
        city_id || null,
        min_price || null,
        max_price || null,
        beds || null,
        baths || null,
      ]
    );

    const { rows } = await db.query('SELECT * FROM saved_searches WHERE id = ?', [
      insertResult.insertId,
    ]);
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function deleteSavedSearch(req, res, next) {
  try {
    const existing = await db.query('SELECT user_id FROM saved_searches WHERE id = ?', [
      req.params.id,
    ]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Saved search not found' });
    }
    if (existing.rows[0].user_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    await db.query('DELETE FROM saved_searches WHERE id = ?', [req.params.id]);
    res.json({ success: true, message: 'Saved search deleted' });
  } catch (err) {
    next(err);
  }
}

module.exports = { getSavedSearches, createSavedSearch, deleteSavedSearch };
