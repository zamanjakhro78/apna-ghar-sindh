const bcrypt = require('bcryptjs');
const db = require('../config/db');

async function ensureAdmin() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email || !password) return;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new Error('ADMIN_EMAIL in .env is not a valid email address');
  if (password.length < 8) throw new Error('ADMIN_PASSWORD in .env must be at least 8 characters');

  const name = (process.env.ADMIN_NAME || 'Admin').trim();
  const force = String(process.env.ADMIN_FORCE_PASSWORD).toLowerCase() === 'true';
  const existing = await db.query('SELECT id FROM users WHERE LOWER(email) = ?', [email]);

  if (!existing.rows.length) {
    const hash = await bcrypt.hash(password, 10);
    await db.query(
      `INSERT INTO users (full_name, email, password_hash, role, status, email_verified) VALUES (?, ?, ?, 'admin', 'active', TRUE)`,
      [name, email, hash]
    );
    console.log(`Admin account created: ${email}`);
    return;
  }

  const id = existing.rows[0].id;
  await db.query(
    `UPDATE users SET role = 'admin', status = 'active', email_verified = TRUE WHERE id = ?`,
    [id]
  );
  if (force) {
    const hash = await bcrypt.hash(password, 10);
    await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, id]);
    console.log(`Admin account ready: ${email} (password reset from .env)`);
  } else {
    console.log(`Admin account ready: ${email}`);
  }
}

module.exports = ensureAdmin;
