const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const upload = require('../middleware/upload');
const {
  getCities,
  getCityByIdOrSlug,
  createCity,
  updateCity,
  deleteCity,
} = require('../controllers/cityController');

router.get('/', getCities);
router.get('/:idOrSlug', getCityByIdOrSlug);
router.post(
  '/',
  protect,
  authorize('admin'),
  upload.city.single('image'),
  upload.verifyImages,
  createCity
);
router.put(
  '/:id',
  protect,
  authorize('admin'),
  upload.city.single('image'),
  upload.verifyImages,
  updateCity
);
router.delete('/:id', protect, authorize('admin'), deleteCity);

module.exports = router;
