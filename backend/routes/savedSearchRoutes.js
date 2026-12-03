const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  getSavedSearches,
  createSavedSearch,
  deleteSavedSearch,
} = require('../controllers/savedSearchController');

router.use(protect);

router.get('/', getSavedSearches);
router.post('/', createSavedSearch);
router.delete('/:id', deleteSavedSearch);

module.exports = router;
