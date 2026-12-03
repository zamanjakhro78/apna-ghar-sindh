const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const upload = require('../middleware/upload');
const admin = require('../controllers/adminController');
const adminProps = require('../controllers/adminPropertyController');
const adminPlans = require('../controllers/adminPlanController');
const adminPeople = require('../controllers/adminPeopleController');
const adminNews = require('../controllers/adminAnnouncementController');

router.use(protect, authorize('admin'));

router.get('/dashboard', admin.getDashboardStats);
router.get('/revenue', admin.getRevenueReport);

router.get('/properties', adminProps.listProperties);
router.post(
  '/properties',
  upload.array('images', 10),
  upload.verifyImages,
  adminProps.createProperty
);
router.get('/properties/pending', admin.getPendingProperties);
router.get('/properties/:id', adminProps.getProperty);
router.put('/properties/:id', adminProps.updateProperty);
router.put('/properties/:id/status', adminProps.setStatus);
router.put('/properties/:id/featured', adminProps.setFeatured);
router.put('/properties/:id/images/order', adminProps.reorderImages);
router.put('/properties/:id/approve', admin.approveProperty);
router.put('/properties/:id/reject', admin.rejectProperty);

router.get('/plans', adminPlans.listPlans);
router.post('/plans', adminPlans.createPlan);
router.put('/plans/:id', adminPlans.updatePlan);
router.delete('/plans/:id', adminPlans.deletePlan);
router.get('/subscriptions', adminPlans.listPurchases);
router.get('/payment-requests', adminPlans.listPaymentRequests);
router.get('/payment-requests/:id/receipt', adminPlans.getReceipt);
router.put('/payment-requests/:id/approve', adminPlans.approvePayment);
router.put('/payment-requests/:id/reject', adminPlans.rejectPayment);
router.put('/agents/:id/plan', adminPlans.assignPlan);
router.get('/revenue/export', adminPlans.exportRevenue);

router.get('/users', admin.getUsers);
router.get('/users/:id', adminPeople.getUserProfile);
router.put('/users/:id/status', admin.updateUserStatus);
router.put('/users/:id/role', admin.updateUserRole);
router.put('/users/:id', admin.updateUser);
router.delete('/users/:id', admin.deleteUser);

router.get('/agents', adminPeople.listAgents);
router.post('/agents', admin.createAgent);
router.put('/agents/:id', adminPeople.updateAgent);
router.put('/agents/:id/verification', adminPeople.setVerification);
router.post(
  '/agents/:id/avatar',
  upload.avatar.single('avatar'),
  upload.verifyImages,
  adminPeople.setAgentAvatar
);
router.delete('/agents/:id/avatar', adminPeople.removeAgentAvatar);

router.get('/reviews', adminPeople.listReviews);
router.put('/reviews/:id/status', adminPeople.moderateReview);

router.get('/announcements', adminNews.listAnnouncements);
router.post('/announcements', adminNews.sendAnnouncement);
router.delete('/announcements/:id', adminNews.deleteAnnouncement);

router.get('/inquiries', admin.getAllInquiries);
router.delete('/inquiries/:id', admin.deleteInquiry);

module.exports = router;
