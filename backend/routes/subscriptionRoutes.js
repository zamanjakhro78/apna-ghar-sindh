const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const upload = require('../middleware/upload');
const {
  getPlans,
  getPaymentInfo,
  getMySubscription,
  subscribe,
  cancelRequest,
} = require('../controllers/subscriptionController');

// Receipt is optional at the router level (free plans don't need one);
// the controller requires it for paid plans.
const receiptIfAny = (req, res, next) => {
  if (!req.is('multipart/form-data')) return next();
  upload.receipt.single('receipt')(req, res, (err) => {
    if (err) return next(err);
    if (!req.file) return next();
    upload.verifyImages(req, res, next);
  });
};

router.get('/plans', getPlans);
router.get('/payment-info', protect, getPaymentInfo);
router.get('/me', protect, authorize('agent'), getMySubscription);
router.post('/subscribe', protect, authorize('agent'), receiptIfAny, subscribe);
router.delete('/request', protect, authorize('agent'), cancelRequest);

module.exports = router;
