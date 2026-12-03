const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Where uploaded files live. Locally: backend/uploads and backend/private_uploads.
// On a host, set STORAGE_DIR to a persistent disk/volume (e.g. /data) so photos
// survive restarts and redeploys; the photos shipped with the project are copied
// there on first start.
const BUNDLED_UPLOADS = path.join(__dirname, '..', 'uploads');
const STORAGE_DIR = process.env.STORAGE_DIR ? path.resolve(process.env.STORAGE_DIR) : '';
const UPLOAD_ROOT = STORAGE_DIR ? path.join(STORAGE_DIR, 'uploads') : BUNDLED_UPLOADS;

// Copy files that exist in the project but not yet on the volume (never overwrites).
function seedFrom(src, dest) {
  if (!fs.existsSync(src)) return 0;
  fs.mkdirSync(dest, { recursive: true });
  let n = 0;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) n += seedFrom(from, to);
    else if (entry.name !== '.gitkeep' && !fs.existsSync(to)) {
      fs.copyFileSync(from, to);
      n++;
    }
  }
  return n;
}
if (STORAGE_DIR && UPLOAD_ROOT !== BUNDLED_UPLOADS) {
  try {
    const copied = seedFrom(BUNDLED_UPLOADS, UPLOAD_ROOT);
    if (copied) console.log(`Copied ${copied} bundled upload file(s) to ${UPLOAD_ROOT}`);
  } catch (err) {
    console.error('Could not copy bundled uploads to STORAGE_DIR:', err.message);
  }
}
const ALLOWED_EXT = ['.jpg', '.jpeg', '.png', '.webp'];
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const maxMb = Number(process.env.MAX_UPLOAD_MB || 5);

function ensureDir(sub) {
  const dir = path.join(UPLOAD_ROOT, sub);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// Payment receipts are private: stored outside /uploads so they are never
// served publicly; only admins can view them through an authenticated API.
const PRIVATE_ROOT = STORAGE_DIR
  ? path.join(STORAGE_DIR, 'private_uploads')
  : path.join(__dirname, '..', 'private_uploads');

function makeUploader(sub, prefix, sizeMb, root) {
  const dir = root ? path.join(root, sub) : ensureDir(sub);
  if (root && !fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, dir),
    filename: (req, file, cb) => {
      const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${prefix}-${unique}${ext}`);
    },
  });
  return multer({
    storage,
    fileFilter: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (!ALLOWED_EXT.includes(ext) || !ALLOWED_MIME.includes(file.mimetype)) {
        return cb(new Error('Only .jpg, .jpeg, .png and .webp image files are allowed'));
      }
      cb(null, true);
    },
    limits: { fileSize: (sizeMb || maxMb) * 1024 * 1024 },
  });
}

function hasImageSignature(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(12);
    fs.readSync(fd, buf, 0, 12, 0);
    fs.closeSync(fd);
    const jpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const png = buf
      .slice(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const webp = buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP';
    return jpeg || png || webp;
  } catch {
    return false;
  }
}

function removeUploadedFile(url) {
  if (!url || !String(url).startsWith('/uploads/')) return;
  const full = path.normalize(path.join(UPLOAD_ROOT, String(url).slice('/uploads/'.length)));
  if (!full.startsWith(UPLOAD_ROOT + path.sep)) return;
  fs.unlink(full, () => {});
}

function verifyImages(req, res, next) {
  const files = req.files || (req.file ? [req.file] : []);
  const bad = files.find((f) => !hasImageSignature(f.path));
  if (bad) {
    files.forEach((f) => fs.unlink(f.path, () => {}));
    return res
      .status(400)
      .json({ success: false, message: 'One of the files is not a valid JPG, PNG or WebP image.' });
  }
  next();
}

const upload = makeUploader('properties', 'property', maxMb);
upload.avatar = makeUploader('avatars', 'avatar', 2);
upload.city = makeUploader('cities', 'city', maxMb);
upload.receipt = makeUploader('receipts', 'receipt', 5, PRIVATE_ROOT);
upload.PRIVATE_ROOT = PRIVATE_ROOT;
upload.UPLOAD_ROOT = UPLOAD_ROOT;
upload.STORAGE_DIR = STORAGE_DIR;
upload.verifyImages = verifyImages;
upload.removeUploadedFile = removeUploadedFile;

module.exports = upload;
