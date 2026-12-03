const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  getFavorites,
  getFavoriteStatus,
  addFavorite,
  removeFavorite,
} = require('../controllers/favoriteController');

router.use(protect);

router.get('/', getFavorites);
router.get('/:propertyId/status', getFavoriteStatus);
router.post('/:propertyId', addFavorite);
router.delete('/:propertyId', removeFavorite);

module.exports = router;
