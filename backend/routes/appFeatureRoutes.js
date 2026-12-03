// Routes for the mobile app features (also usable by the website later).
//   /api/reviews   property reviews
//   /api/tours     visit requests
//   /api/bookings  rent / buy bookings
//   /api/messages  user <-> owner/agent chat   (/api/chat is the AI chatbot)
const express = require('express');
const rateLimit = require('express-rate-limit');
const { protect } = require('../middleware/auth');
const c = require('../controllers/appFeaturesController');

const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please slow down.' },
});

const reviews = express.Router();
reviews.get('/property/:propertyId', c.listPropertyReviews);
reviews.post('/', protect, writeLimiter, c.createPropertyReview);

const tours = express.Router();
tours.use(protect);
tours.post('/', writeLimiter, c.createTour);
tours.get('/mine', c.myTours);
tours.get('/received', c.receivedTours);
tours.put('/:id/status', c.updateTourStatus);

const bookings = express.Router();
bookings.use(protect);
bookings.post('/quote', c.quoteBooking);
bookings.post('/', writeLimiter, c.createBooking);
bookings.get('/mine', c.myBookings);
bookings.get('/received', c.receivedBookings);
bookings.post('/:id/cancel', c.cancelBooking);
bookings.put('/:id', c.updateBooking);

const messages = express.Router();
messages.use(protect);
messages.get('/threads', c.listThreads);
messages.post('/threads', c.openThread);
messages.get('/threads/:threadId', c.listMessages);
messages.post('/threads/:threadId', writeLimiter, c.sendMessage);
messages.put('/threads/:threadId/read', c.markThreadRead);

module.exports = { reviews, tours, bookings, messages };
