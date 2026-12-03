const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const { protect, optionalAuth } = require('../middleware/auth');
const {
  sendMessage,
  listConversations,
  getConversation,
  deleteConversation,
  deleteAllConversations,
} = require('../controllers/chatController');

// Per IP: a class on one Wi-Fi shares this, so keep it roomy.
const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many messages sent — please try again in a little while.',
  },
});

// Guests can chat (not saved); signed-in users' chats are saved to their account.
router.post('/message', chatLimiter, optionalAuth, sendMessage);

// Saved Apna AI conversations — each user only ever sees their own.
router.get('/conversations', protect, listConversations);
router.get('/conversations/:id', protect, getConversation);
router.delete('/conversations/:id', protect, deleteConversation);
router.delete('/conversations', protect, deleteAllConversations);

module.exports = router;
