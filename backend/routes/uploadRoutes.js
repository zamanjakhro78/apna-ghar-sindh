const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { protect } = require('../middleware/auth');
const upload = require('../middleware/upload');

router.use(protect);

router.post('/property-image', upload.single('file'), upload.verifyImages, (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No image uploaded' });
  }
  res
    .status(201)
    .json({ success: true, data: { url: `/uploads/properties/${req.file.filename}` } });
});

router.post('/avatar', upload.avatar.single('file'), upload.verifyImages, async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No image uploaded' });
    }
    const url = `/uploads/avatars/${req.file.filename}`;
    const old = await db.query('SELECT avatar_url FROM users WHERE id = ?', [req.user.id]);
    await db.query('UPDATE users SET avatar_url = ?, updated_at = NOW() WHERE id = ?', [
      url,
      req.user.id,
    ]);
    if (old.rows.length) upload.removeUploadedFile(old.rows[0].avatar_url);
    res.status(201).json({ success: true, data: { url } });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
