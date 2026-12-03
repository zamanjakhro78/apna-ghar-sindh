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

const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many messages sent. Please try again in a little while.',
  },
});

router.post('/message', chatLimiter, optionalAuth, sendMessage);

router.get('/conversations', protect, listConversations);
router.get('/conversations/:id', protect, getConversation);
router.delete('/conversations/:id', protect, deleteConversation);
router.delete('/conversations', protect, deleteAllConversations);

module.exports = router;
