const express = require('express');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

// Count failed logins per IP *and* email, so one person typing a wrong
// password on shared university Wi-Fi can't lock everyone else out.
const ipAndEmail = (req) =>
  `${ipKeyGenerator(req.ip)}|${String((req.body && req.body.email) || '').trim().toLowerCase()}`;
const router = express.Router();

const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 6,
  keyGenerator: ipAndEmail,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many verification requests. Please try again in a few minutes.',
  },
});
// Stops password guessing: after 10 failed login attempts for one email from
// one IP in 15 minutes, further attempts are blocked for the rest of that window.
// Successful logins don't count.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  keyGenerator: ipAndEmail,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many failed login attempts. Please wait 15 minutes and try again.',
  },
});

// Limits account creation / password resets per email from one IP.
const accountLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  keyGenerator: ipAndEmail,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests from this device. Please try again later.',
  },
});
const { protect } = require('../middleware/auth');
const {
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
} = require('../controllers/authController');

router.post('/send-otp', otpLimiter, sendOtp);
router.post('/register', accountLimiter, register);
router.post('/login', loginLimiter, login);
router.post('/forgot-password', otpLimiter, forgotPassword);
router.post('/reset-password', accountLimiter, resetPassword);
router.get('/google-client-id', getGoogleClientId);
router.post('/google', loginLimiter, googleAuth);
router.get('/me', protect, getMe);
router.put('/me', protect, updateMe);
router.put('/change-password', protect, loginLimiter, changePassword);

module.exports = router;
