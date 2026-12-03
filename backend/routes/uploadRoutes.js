// Image uploads used by the mobile app.
// The app uploads each photo first and then sends the returned URLs with the
// property (image_urls). The website keeps sending files with the form, so
// nothing changes for it.
const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { protect } = require('../middleware/auth');
const upload = require('../middleware/upload');

router.use(protect);

// POST /api/uploads/property-image   (multipart field: "file")
router.post('/property-image', upload.single('file'), upload.verifyImages, (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No image uploaded' });
  }
  res
    .status(201)
    .json({ success: true, data: { url: `/uploads/properties/${req.file.filename}` } });
});

// POST /api/uploads/avatar   (multipart field: "file") - sets the signed-in user's avatar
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
