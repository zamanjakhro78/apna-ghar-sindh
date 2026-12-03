const express = require('express');
const router = express.Router();
const { protect, authorize, optionalAuth } = require('../middleware/auth');
const {
  createInquiry,
  getInquiries,
  getMyInquiries,
  updateInquiryStatus,
} = require('../controllers/inquiryController');

router.post('/', optionalAuth, createInquiry);
router.get('/mine', protect, getMyInquiries);
router.get('/', protect, authorize('admin', 'agent', 'owner', 'user'), getInquiries);
router.put('/:id', protect, authorize('admin', 'agent', 'owner', 'user'), updateInquiryStatus);

module.exports = router;
