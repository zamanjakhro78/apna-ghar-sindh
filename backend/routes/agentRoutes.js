const express = require('express');
const router = express.Router();
const { protect, authorize, optionalAuth } = require('../middleware/auth');
const upload = require('../middleware/upload');
const {
  getAgents,
  getMyAgentProfile,
  getAgentById,
  updateAgent,
  uploadMyAvatar,
  removeMyAvatar,
  requestVerification,
} = require('../controllers/agentController');
const {
  getAgentReviews,
  submitAgentReview,
  deleteMyReview,
} = require('../controllers/reviewController');

router.get('/', getAgents);
router.get('/me', protect, getMyAgentProfile);
router.post(
  '/me/avatar',
  protect,
  authorize('agent'),
  upload.avatar.single('avatar'),
  upload.verifyImages,
  uploadMyAvatar
);
router.delete('/me/avatar', protect, authorize('agent'), removeMyAvatar);
router.post('/me/verification-request', protect, authorize('agent'), requestVerification);

router.get('/:id', optionalAuth, getAgentById);
router.put('/:id', protect, updateAgent);

router.get('/:id/reviews', optionalAuth, getAgentReviews);
router.post('/:id/reviews', protect, submitAgentReview);
router.delete('/:id/reviews/mine', protect, deleteMyReview);

module.exports = router;
