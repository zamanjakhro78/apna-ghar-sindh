const jwt = require('jsonwebtoken');
const db = require('../config/db');

async function protect(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, message: 'Not authorized, no token provided' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const { rows } = await db.query(
      'SELECT id, full_name, email, role, status FROM users WHERE id = ?',
      [decoded.id]
    );

    if (rows.length === 0) {
      return res
        .status(401)
        .json({ success: false, message: 'Not authorized, user no longer exists' });
    }

    if (rows[0].status === 'suspended') {
      return res.status(403).json({ success: false, message: 'Your account has been suspended' });
    }

    req.user = rows[0];
    next();
  } catch {
    return res
      .status(401)
      .json({ success: false, message: 'Not authorized, invalid or expired token' });
  }
}

function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res
        .status(403)
        .json({ success: false, message: 'Forbidden: insufficient permissions' });
    }
    next();
  };
}

async function optionalAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return next();

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const { rows } = await db.query(
      'SELECT id, full_name, email, role, status FROM users WHERE id = ?',
      [decoded.id]
    );
    if (rows.length) req.user = rows[0];
    next();
  } catch {
    next();
  }
}

module.exports = { protect, authorize, optionalAuth };
