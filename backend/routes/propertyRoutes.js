const express = require('express');
const router = express.Router();
const { protect, authorize, optionalAuth } = require('../middleware/auth');
const upload = require('../middleware/upload');
const {
  getProperties,
  getPropertyById,
  createProperty,
  updateProperty,
  deleteProperty,
  addPropertyImages,
  deletePropertyImage,
  markSold,
  featureProperty,
  getMyProperties,
} = require('../controllers/propertyController');

router.get('/', optionalAuth, getProperties);
router.get('/mine', protect, getMyProperties);
router.get('/:id', optionalAuth, getPropertyById);

const canListProperty = (req, res, next) => {
  if (!req.user || !['owner', 'agent', 'admin'].includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      message:
        'Only property owners and agents can add properties. Buyer accounts can browse, save and send inquiries.',
    });
  }
  next();
};

router.post(
  '/',
  protect,
  canListProperty,
  upload.array('images', 10),
  upload.verifyImages,
  createProperty
);
router.put('/:id', protect, updateProperty);
router.put('/:id/mark-sold', protect, markSold);
router.put('/:id/feature', protect, authorize('agent', 'admin'), featureProperty);
router.delete('/:id', protect, deleteProperty);

router.post(
  '/:id/images',
  protect,
  upload.array('images', 10),
  upload.verifyImages,
  addPropertyImages
);
router.delete('/:id/images/:imageId', protect, deletePropertyImage);

module.exports = router;
