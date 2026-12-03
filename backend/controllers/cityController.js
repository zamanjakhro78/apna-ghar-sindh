const db = require('../config/db');
const upload = require('../middleware/upload');
const v = require('../utils/validate');

const CITY_SELECT = `c.id, c.name, c.slug, c.description, c.image_url,
  (SELECT COUNT(*) FROM properties p WHERE p.city_id = c.id AND p.status = 'approved') AS property_count,
  (SELECT COUNT(*) FROM properties p WHERE p.city_id = c.id) AS total_properties,
  (SELECT COUNT(*) FROM agents a WHERE a.city_id = c.id) AS agent_count`;

async function getCities(req, res, next) {
  try {
    const { rows } = await db.query(`SELECT ${CITY_SELECT} FROM cities c ORDER BY c.id ASC`);
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

async function getCityByIdOrSlug(req, res, next) {
  try {
    const { idOrSlug } = req.params;
    const { rows } = await db.query(
      `SELECT ${CITY_SELECT} FROM cities c WHERE c.slug = ? OR c.id = ?`,
      [idOrSlug, idOrSlug]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'City not found' });
    }
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

function parseCity(req, { partial }) {
  const out = {};
  if (!partial || req.body.name !== undefined)
    out.name = v.str(req.body.name, 'City name', { max: 100, required: true });
  if (req.body.description !== undefined)
    out.description = v.str(req.body.description, 'Description', { max: 1000 });
  if (req.file) out.image_url = `/uploads/cities/${req.file.filename}`;
  else if (req.body.remove_image === 'true') out.image_url = null;
  else if (req.body.image_url !== undefined) {
    const u = v.str(req.body.image_url, 'Image URL', { max: 255 });
    if (u && !/^https:\/\//i.test(u) && !u.startsWith('/uploads/') && !u.startsWith('assets/')) {
      throw v.httpError('Image URL must start with https:// — or upload an image file instead.');
    }
    out.image_url = u;
  }
  if (out.name) {
    out.slug = v.slugify(out.name);
    if (!out.slug) throw v.httpError('City name must contain letters or numbers.');
  }
  return out;
}

async function createCity(req, res, next) {
  try {
    const data = parseCity(req, { partial: false });
    const dupe = await db.query('SELECT id FROM cities WHERE slug = ? OR name = ?', [
      data.slug,
      data.name,
    ]);
    if (dupe.rows.length) {
      if (req.file) upload.removeUploadedFile(data.image_url);
      return res
        .status(409)
        .json({ success: false, message: 'A city with this name already exists.' });
    }
    const cols = Object.keys(data);
    const r = await db.query(
      `INSERT INTO cities (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
      cols.map((c) => data[c])
    );
    const { rows } = await db.query('SELECT * FROM cities WHERE id = ?', [r.insertId]);
    res.status(201).json({ success: true, message: 'City added.', data: rows[0] });
  } catch (err) {
    if (req.file) upload.removeUploadedFile(`/uploads/cities/${req.file.filename}`);
    next(err);
  }
}

async function updateCity(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await db.query('SELECT * FROM cities WHERE id = ?', [id]);
    if (!existing.rows.length) {
      if (req.file) upload.removeUploadedFile(`/uploads/cities/${req.file.filename}`);
      return res.status(404).json({ success: false, message: 'City not found' });
    }
    const data = parseCity(req, { partial: true });
    const cols = Object.keys(data);
    if (!cols.length)
      return res.status(400).json({ success: false, message: 'No valid fields to update' });

    if (data.slug) {
      const dupe = await db.query(
        'SELECT id FROM cities WHERE (slug = ? OR name = ?) AND id <> ?',
        [data.slug, data.name, id]
      );
      if (dupe.rows.length) {
        if (req.file) upload.removeUploadedFile(data.image_url);
        return res
          .status(409)
          .json({ success: false, message: 'Another city already uses this name.' });
      }
    }
    await db.query(`UPDATE cities SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [
      ...cols.map((c) => data[c]),
      id,
    ]);
    if (data.image_url !== undefined && data.image_url !== existing.rows[0].image_url) {
      upload.removeUploadedFile(existing.rows[0].image_url);
    }
    const { rows } = await db.query('SELECT * FROM cities WHERE id = ?', [id]);
    res.json({ success: true, message: 'City updated.', data: rows[0] });
  } catch (err) {
    if (req.file) upload.removeUploadedFile(`/uploads/cities/${req.file.filename}`);
    next(err);
  }
}

async function deleteCity(req, res, next) {
  try {
    const { rows } = await db.query(`SELECT ${CITY_SELECT} FROM cities c WHERE c.id = ?`, [
      req.params.id,
    ]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'City not found' });
    const c = rows[0];
    const used = Number(c.total_properties) + Number(c.agent_count);
    if (used > 0 && req.query.force !== 'true') {
      return res.status(409).json({
        success: false,
        needsConfirm: true,
        message: `${c.name} is used by ${c.total_properties} listing(s) and ${c.agent_count} agent(s). They will be kept but lose their city.`,
      });
    }
    await db.query('DELETE FROM cities WHERE id = ?', [req.params.id]);
    upload.removeUploadedFile(c.image_url);
    res.json({ success: true, message: 'City deleted.' });
  } catch (err) {
    next(err);
  }
}

module.exports = { getCities, getCityByIdOrSlug, createCity, updateCity, deleteCity };
