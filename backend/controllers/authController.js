const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const db = require('../config/db');
const generateToken = require('../utils/generateToken');
const { sendOtpEmail } = require('../utils/mailer');

const OTP_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_SECONDS = 60;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function hashOtp(email, otp) {
  return crypto
    .createHmac('sha256', process.env.JWT_SECRET || 'apna-ghar')
    .update(`${email}:${otp}`)
    .digest('hex');
}

// Only these user fields are ever sent back to the browser/app after login.
// (Never the password hash or email-verification tokens.)
function publicUser(u) {
  return {
    id: u.id,
    full_name: u.full_name,
    email: u.email,
    phone: u.phone || null,
    whatsapp: u.whatsapp || null,
    role: u.role,
    status: u.status,
    avatar_url: u.avatar_url || null,
    email_verified: u.email_verified,
    auth_provider: u.auth_provider || 'local',
    created_at: u.created_at,
  };
}

const googleClient = process.env.GOOGLE_CLIENT_ID
  ? new OAuth2Client(process.env.GOOGLE_CLIENT_ID)
  : null;

async function sendOtp(req, res, next) {
  try {
    const email = String(req.body.email || '')
      .trim()
      .toLowerCase();
    const name = String(req.body.full_name || '').trim();
    if (!EMAIL_RE.test(email)) {
      return res
        .status(400)
        .json({ success: false, message: 'Please enter a valid email address' });
    }

    const existing = await db.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.rows.length > 0) {
      return res
        .status(409)
        .json({ success: false, message: 'An account with this email already exists' });
    }

    const last = await db.query(
      `SELECT TIMESTAMPDIFF(SECOND, created_at, NOW()) AS age FROM email_otps
        WHERE email = ? AND purpose = 'register' ORDER BY id DESC LIMIT 1`,
      [email]
    );
    if (last.rows.length && Number(last.rows[0].age) < OTP_RESEND_SECONDS) {
      const wait = OTP_RESEND_SECONDS - Number(last.rows[0].age);
      return res.status(429).json({
        success: false,
        message: `Please wait ${wait}s before requesting another code`,
        retry_after: wait,
      });
    }

    const otp = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await db.query(`DELETE FROM email_otps WHERE email = ? AND purpose = 'register'`, [email]);
    const ins = await db.query(
      `INSERT INTO email_otps (email, purpose, otp_hash, expires_at)
       VALUES (?, 'register', ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
      [email, hashOtp(email, otp), OTP_MINUTES]
    );

    try {
      await sendOtpEmail(email, name, otp, OTP_MINUTES);
    } catch (mailErr) {
      await db.query('DELETE FROM email_otps WHERE id = ?', [ins.insertId]);
      console.error('OTP email failed:', mailErr.message);
      const notConfigured = mailErr.code === 'MAIL_NOT_CONFIGURED';
      return res.status(notConfigured ? 503 : 502).json({
        success: false,
        message: notConfigured
          ? 'Email service is not set up yet. Please contact support.'
          : 'We could not send the verification email. Check the address and try again.',
      });
    }

    res.json({
      success: true,
      message: `Verification code sent to ${email}`,
      data: { expires_in: OTP_MINUTES * 60, resend_in: OTP_RESEND_SECONDS },
    });
  } catch (err) {
    next(err);
  }
}

async function checkOtp(email, otp) {
  const { rows } = await db.query(
    `SELECT id, otp_hash, attempts, expires_at > NOW() AS valid FROM email_otps
      WHERE email = ? AND purpose = 'register' ORDER BY id DESC LIMIT 1`,
    [email]
  );
  if (!rows.length) return 'Please request a verification code first';
  const row = rows[0];
  if (!Number(row.valid)) return 'This code has expired. Please request a new one';
  if (row.attempts >= OTP_MAX_ATTEMPTS) return 'Too many wrong attempts. Please request a new code';

  const given = Buffer.from(hashOtp(email, String(otp || '').trim()));
  const real = Buffer.from(row.otp_hash);
  if (given.length !== real.length || !crypto.timingSafeEqual(given, real)) {
    await db.query('UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?', [row.id]);
    return 'Incorrect verification code';
  }
  await db.query(`DELETE FROM email_otps WHERE email = ? AND purpose = 'register'`, [email]);
  return null;
}

async function register(req, res, next) {
  try {
    const { full_name, phone, whatsapp, password, role, otp } = req.body;
    const email = String(req.body.email || '')
      .trim()
      .toLowerCase();

    if (!full_name || !email || !password) {
      return res
        .status(400)
        .json({ success: false, message: 'full_name, email and password are required' });
    }
    if (!EMAIL_RE.test(email)) {
      return res
        .status(400)
        .json({ success: false, message: 'Please enter a valid email address' });
    }
    if (password.length < 6) {
      return res
        .status(400)
        .json({ success: false, message: 'Password must be at least 6 characters' });
    }
    if (!otp) {
      return res.status(400).json({ success: false, message: 'Verification code is required' });
    }

    const allowedRoles = ['user', 'agent'];
    const finalRole = allowedRoles.includes(role) ? role : 'user';

    if (finalRole === 'agent' && req.body.city_id) {
      const city = await db.query('SELECT id FROM cities WHERE id = ?', [Number(req.body.city_id) || 0]);
      if (!city.rows.length) {
        return res.status(400).json({ success: false, message: 'Please choose a valid city.' });
      }
    }
    if (req.body.agency_name && String(req.body.agency_name).length > 120) {
      return res.status(400).json({ success: false, message: 'Agency name is too long.' });
    }

    const existing = await db.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.rows.length > 0) {
      return res
        .status(409)
        .json({ success: false, message: 'An account with this email already exists' });
    }

    const otpError = await checkOtp(email, otp);
    if (otpError) {
      return res.status(400).json({ success: false, message: otpError });
    }

    const password_hash = await bcrypt.hash(password, 10);

    const insertResult = await db.query(
      `INSERT INTO users (full_name, email, phone, whatsapp, password_hash, role, email_verified)
       VALUES (?, ?, ?, ?, ?, ?, TRUE)`,
      [full_name, email, phone || null, whatsapp || null, password_hash, finalRole]
    );

    const { rows } = await db.query(
      'SELECT id, full_name, email, phone, whatsapp, role, status, created_at FROM users WHERE id = ?',
      [insertResult.insertId]
    );
    const user = rows[0];

    if (finalRole === 'agent') {
      const freePlan = await db.query(
        "SELECT id FROM subscription_plans WHERE code = 'free' LIMIT 1"
      );
      const planId = freePlan.rows.length ? freePlan.rows[0].id : null;

      await db.query(
        `INSERT INTO agents (user_id, agency_name, bio, experience_years, city_id, plan_id, plan_started_at)
         VALUES (?, ?, ?, ?, ?, ?, NOW())`,
        [
          user.id,
          req.body.agency_name || null,
          req.body.bio || null,
          req.body.experience_years || 0,
          req.body.city_id || null,
          planId,
        ]
      );
    }

    const token = generateToken(user);
    res.status(201).json({ success: true, message: 'Account created!', data: { user, token } });
  } catch (err) {
    next(err);
  }
}

async function getGoogleClientId(req, res) {
  res.json({ success: true, data: { clientId: process.env.GOOGLE_CLIENT_ID || null } });
}

async function googleAuth(req, res, next) {
  try {
    if (!googleClient) {
      return res
        .status(500)
        .json({ success: false, message: 'Google Sign-In is not configured on this server' });
    }
    const { credential } = req.body;
    if (!credential) {
      return res.status(400).json({ success: false, message: 'Missing Google credential' });
    }

    let payload;
    try {
      const ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
      payload = ticket.getPayload();
    } catch {
      return res.status(401).json({ success: false, message: 'Invalid Google credential' });
    }

    const email = (payload.email || '').toLowerCase();
    if (!email || !payload.email_verified) {
      return res
        .status(401)
        .json({ success: false, message: 'Google account has no verified email' });
    }

    let { rows } = await db.query('SELECT * FROM users WHERE email = ?', [email]);

    if (rows.length === 0) {
      const randomPassword = crypto.randomBytes(24).toString('hex');
      const password_hash = await bcrypt.hash(randomPassword, 10);

      const insertResult = await db.query(
        `INSERT INTO users (full_name, email, password_hash, role, email_verified, auth_provider)
         VALUES (?, ?, ?, 'user', TRUE, 'google')`,
        [payload.name || email.split('@')[0], email, password_hash]
      );
      ({ rows } = await db.query('SELECT * FROM users WHERE id = ?', [insertResult.insertId]));
    } else if (!rows[0].email_verified) {
      await db.query('UPDATE users SET email_verified = TRUE WHERE id = ?', [rows[0].id]);
      rows[0].email_verified = true;
    }

    const user = rows[0];
    if (user.status === 'suspended') {
      return res.status(403).json({ success: false, message: 'Your account has been suspended' });
    }

    const token = generateToken(user);
    res.json({ success: true, data: { user: publicUser(user), token } });
  } catch (err) {
    next(err);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'email and password are required' });
    }

    const { rows } = await db.query('SELECT * FROM users WHERE email = ?', [
      String(email).toLowerCase().trim(),
    ]);
    if (rows.length === 0) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    const user = rows[0];

    const match = user.password_hash
      ? await bcrypt.compare(String(password), user.password_hash)
      : false;
    if (!match) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    if (user.status === 'suspended') {
      return res.status(403).json({ success: false, message: 'Your account has been suspended' });
    }

    const token = generateToken(user);
    res.json({ success: true, data: { user: publicUser(user), token } });
  } catch (err) {
    next(err);
  }
}

async function getMe(req, res, next) {
  try {
    const { rows } = await db.query(
      'SELECT id, full_name, email, phone, whatsapp, role, status, avatar_url, created_at FROM users WHERE id = ?',
      [req.user.id]
    );
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function updateMe(req, res, next) {
  try {
    const { full_name, phone, whatsapp } = req.body;

    await db.query(
      `UPDATE users SET
         full_name = COALESCE(?, full_name),
         phone = COALESCE(?, phone),
         whatsapp = COALESCE(?, whatsapp),
         updated_at = NOW()
       WHERE id = ?`,
      [full_name ?? null, phone ?? null, whatsapp ?? null, req.user.id]
    );

    const { rows } = await db.query(
      'SELECT id, full_name, email, phone, whatsapp, role, status, avatar_url FROM users WHERE id = ?',
      [req.user.id]
    );

    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const { current_password, new_password } = req.body;
    if (!current_password || !new_password) {
      return res
        .status(400)
        .json({ success: false, message: 'current_password and new_password are required' });
    }
    if (new_password.length < 6) {
      return res
        .status(400)
        .json({ success: false, message: 'new_password must be at least 6 characters' });
    }

    const { rows } = await db.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    const match = await bcrypt.compare(current_password, rows[0].password_hash);
    if (!match) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect' });
    }

    const password_hash = await bcrypt.hash(new_password, 10);
    await db.query('UPDATE users SET password_hash = ?, updated_at = NOW() WHERE id = ?', [
      password_hash,
      req.user.id,
    ]);

    res.json({ success: true, message: 'Password updated successfully' });
  } catch (err) {
    next(err);
  }
}

// ---- Forgot password (email OTP) ----
// Step 1: POST /api/auth/forgot-password { email }
// Always answers the same way, so nobody can use it to find out which emails have accounts.
async function forgotPassword(req, res, next) {
  try {
    const email = String(req.body.email || '')
      .trim()
      .toLowerCase();
    if (!EMAIL_RE.test(email)) {
      return res
        .status(400)
        .json({ success: false, message: 'Please enter a valid email address' });
    }

    const generic = {
      success: true,
      message: `If an account exists for ${email}, a reset code has been sent to it.`,
      data: { expires_in: OTP_MINUTES * 60, resend_in: OTP_RESEND_SECONDS },
    };

    const { rows } = await db.query('SELECT id, full_name, status FROM users WHERE email = ?', [
      email,
    ]);
    if (!rows.length || rows[0].status === 'suspended') return res.json(generic);

    const last = await db.query(
      `SELECT TIMESTAMPDIFF(SECOND, created_at, NOW()) AS age FROM email_otps
        WHERE email = ? AND purpose = 'reset' ORDER BY id DESC LIMIT 1`,
      [email]
    );
    if (last.rows.length && Number(last.rows[0].age) < OTP_RESEND_SECONDS) {
      const wait = OTP_RESEND_SECONDS - Number(last.rows[0].age);
      return res.status(429).json({
        success: false,
        message: `Please wait ${wait}s before requesting another code`,
        retry_after: wait,
      });
    }

    const otp = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await db.query(`DELETE FROM email_otps WHERE email = ? AND purpose = 'reset'`, [email]);
    const ins = await db.query(
      `INSERT INTO email_otps (email, purpose, otp_hash, expires_at)
       VALUES (?, 'reset', ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
      [email, hashOtp(email, otp), OTP_MINUTES]
    );

    try {
      await sendOtpEmail(email, rows[0].full_name, otp, OTP_MINUTES, 'reset');
    } catch (mailErr) {
      await db.query('DELETE FROM email_otps WHERE id = ?', [ins.insertId]);
      console.error('Password reset email failed:', mailErr.message);
      return res.status(mailErr.code === 'MAIL_NOT_CONFIGURED' ? 503 : 502).json({
        success: false,
        message: 'We could not send the reset email right now. Please try again later.',
      });
    }

    res.json(generic);
  } catch (err) {
    next(err);
  }
}

// Step 2: POST /api/auth/reset-password { email, otp, new_password }
async function resetPassword(req, res, next) {
  try {
    const email = String(req.body.email || '')
      .trim()
      .toLowerCase();
    const otp = String(req.body.otp || '').trim();
    const newPassword = String(req.body.new_password || '');

    if (!EMAIL_RE.test(email) || !otp) {
      return res
        .status(400)
        .json({ success: false, message: 'Email and the 6-digit code are required' });
    }
    if (newPassword.length < 6) {
      return res
        .status(400)
        .json({ success: false, message: 'New password must be at least 6 characters' });
    }

    const { rows } = await db.query(
      `SELECT id, otp_hash, attempts, expires_at > NOW() AS valid FROM email_otps
        WHERE email = ? AND purpose = 'reset' ORDER BY id DESC LIMIT 1`,
      [email]
    );
    if (!rows.length) {
      return res
        .status(400)
        .json({ success: false, message: 'Please request a reset code first' });
    }
    const row = rows[0];
    if (!Number(row.valid)) {
      return res
        .status(400)
        .json({ success: false, message: 'This code has expired. Please request a new one' });
    }
    if (row.attempts >= OTP_MAX_ATTEMPTS) {
      return res
        .status(400)
        .json({ success: false, message: 'Too many wrong attempts. Please request a new code' });
    }

    const given = Buffer.from(hashOtp(email, otp));
    const real = Buffer.from(row.otp_hash);
    if (given.length !== real.length || !crypto.timingSafeEqual(given, real)) {
      await db.query('UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?', [row.id]);
      return res.status(400).json({ success: false, message: 'Incorrect reset code' });
    }

    const password_hash = await bcrypt.hash(newPassword, 10);
    const upd = await db.query(
      'UPDATE users SET password_hash = ?, updated_at = NOW() WHERE email = ?',
      [password_hash, email]
    );
    await db.query(`DELETE FROM email_otps WHERE email = ? AND purpose = 'reset'`, [email]);
    if (!upd.rowCount) {
      return res.status(400).json({ success: false, message: 'Account not found' });
    }

    res.json({ success: true, message: 'Your password has been reset. You can now log in.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  sendOtp,
  register,
  login,
  getMe,
  updateMe,
  changePassword,
  googleAuth,
  getGoogleClientId,
  forgotPassword,
  resetPassword,
};
