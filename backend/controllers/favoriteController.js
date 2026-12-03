const db = require('../config/db');

async function getFavorites(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT p.id, p.title, p.price, p.price_unit, p.purpose, p.property_type,
              p.beds, p.baths, p.area_value, p.area_unit, p.status,
              c.name AS city_name, f.created_at AS saved_at,
              (SELECT image_url FROM property_images pi WHERE pi.property_id = p.id
                 ORDER BY pi.is_cover DESC, pi.id ASC LIMIT 1) AS cover_image
       FROM favorites f
       JOIN properties p ON p.id = f.property_id
       LEFT JOIN cities c ON c.id = p.city_id
       WHERE f.user_id = ?
       ORDER BY f.created_at DESC`,
      [req.user.id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

async function getFavoriteStatus(req, res, next) {
  try {
    const { rows } = await db.query(
      'SELECT id FROM favorites WHERE user_id = ? AND property_id = ?',
      [req.user.id, req.params.propertyId]
    );
    res.json({ success: true, data: { saved: rows.length > 0 } });
  } catch (err) {
    next(err);
  }
}

async function addFavorite(req, res, next) {
  try {
    const { propertyId } = req.params;

    const property = await db.query('SELECT id FROM properties WHERE id = ?', [propertyId]);
    if (property.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Property not found' });
    }

    try {
      await db.query('INSERT INTO favorites (user_id, property_id) VALUES (?, ?)', [
        req.user.id,
        propertyId,
      ]);
    } catch (err) {
      if (err.code !== 'ER_DUP_ENTRY') throw err;
    }

    res
      .status(201)
      .json({ success: true, message: 'Property saved to favorites', data: { saved: true } });
  } catch (err) {
    next(err);
  }
}

async function removeFavorite(req, res, next) {
  try {
    await db.query('DELETE FROM favorites WHERE user_id = ? AND property_id = ?', [
      req.user.id,
      req.params.propertyId,
    ]);
    res.json({ success: true, message: 'Property removed from favorites', data: { saved: false } });
  } catch (err) {
    next(err);
  }
}

module.exports = { getFavorites, getFavoriteStatus, addFavorite, removeFavorite };
