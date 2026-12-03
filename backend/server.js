require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
const fs = require('fs');
const rateLimit = require('express-rate-limit');

const { notFound, errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./routes/authRoutes');
const propertyRoutes = require('./routes/propertyRoutes');
const agentRoutes = require('./routes/agentRoutes');
const cityRoutes = require('./routes/cityRoutes');
const inquiryRoutes = require('./routes/inquiryRoutes');
const adminRoutes = require('./routes/adminRoutes');
const favoriteRoutes = require('./routes/favoriteRoutes');
const savedSearchRoutes = require('./routes/savedSearchRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const chatRoutes = require('./routes/chatRoutes');
const subscriptionRoutes = require('./routes/subscriptionRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const appFeatureRoutes = require('./routes/appFeatureRoutes');
const db = require('./config/db');
const upload = require('./middleware/upload');
const ensureSchema = require('./utils/ensureSchema');
const ensureAdmin = require('./utils/ensureAdmin');
const { downgradeExpiredPlans, sendExpiryReminders } = require('./utils/plans');

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error('JWT_SECRET in backend/.env is missing or too short (use at least 32 random characters).');
  process.exit(1);
}

const app = express();

if (process.env.TRUST_PROXY || process.env.NODE_ENV === 'production') {
  app.set('trust proxy', Number(process.env.TRUST_PROXY || 1));
}

app.use(
  helmet({
    crossOriginResourcePolicy: false,
    contentSecurityPolicy: {
      directives: {
        'script-src': ["'self'", 'https://accounts.google.com/gsi/client'],
        'frame-src': ["'self'", 'https://www.google.com', 'https://maps.google.com', 'https://accounts.google.com'],
        'connect-src': ["'self'", 'https://accounts.google.com/gsi/'],
        'style-src': ["'self'", 'https:', "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
      },
    },
  })
);

const allowedOrigins = (process.env.CLIENT_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
app.use(
  cors({
    origin: allowedOrigins.length ? allowedOrigins : true,
    credentials: true,
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.API_RATE_LIMIT || 2000),
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', apiLimiter);

app.use(
  '/uploads',
  express.static(upload.UPLOAD_ROOT, {
    dotfiles: 'deny',
    setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
  })
);

app.get('/api/health', async (req, res) => {
  let database = 'ok';
  try {
    await db.query('SELECT 1');
  } catch (e) {
    database = 'unreachable';
  }
  res.status(database === 'ok' ? 200 : 503).json({
    success: database === 'ok',
    message: 'Apna Ghar Sindh API is running',
    database,
    time: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/properties', propertyRoutes);
app.use('/api/agents', agentRoutes);
app.use('/api/cities', cityRoutes);
app.use('/api/inquiries', inquiryRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/favorites', favoriteRoutes);
app.use('/api/saved-searches', savedSearchRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/reviews', appFeatureRoutes.reviews);
app.use('/api/tours', appFeatureRoutes.tours);
app.use('/api/bookings', appFeatureRoutes.bookings);
app.use('/api/messages', appFeatureRoutes.messages);

const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');
if (fs.existsSync(FRONTEND_DIR)) {
  app.use(express.static(FRONTEND_DIR, { extensions: ['html'] }));

  const NOT_FOUND_PAGE = path.join(FRONTEND_DIR, '404.html');
  app.use((req, res, next) => {
    if (
      req.method === 'GET' &&
      !req.path.startsWith('/api/') &&
      !req.path.startsWith('/uploads/') &&
      req.accepts('html') &&
      fs.existsSync(NOT_FOUND_PAGE)
    ) {
      return res.status(404).sendFile(NOT_FOUND_PAGE);
    }
    next();
  });
}

app.use(notFound);
app.use(errorHandler);

async function unfeatureExpiredListings() {
  try {
    await db.query(
      `UPDATE properties SET is_featured = FALSE WHERE is_featured = TRUE AND featured_until IS NOT NULL AND featured_until < NOW()`
    );
  } catch (err) {
    console.error('Failed to auto-expire featured listings:', err.message);
  }
}
ensureSchema()
  .then(() => console.log('Database schema ready'))
  .catch((err) => console.error('Schema check failed:', err.message))
  .then(() => ensureAdmin())
  .catch((err) => console.error('Admin account setup failed:', err.message))
  .finally(runHourlyJobs);
setInterval(runHourlyJobs, 60 * 60 * 1000);

async function runHourlyJobs() {
  await unfeatureExpiredListings();
  await downgradeExpiredPlans();
  await sendExpiryReminders();
}

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(
    `Apna Ghar Sindh API running on ${process.env.APP_URL || `http://localhost:${PORT}`} (port ${PORT}, ${process.env.NODE_ENV || 'development'})`
  );
  if (upload.STORAGE_DIR) console.log(`Uploads stored in ${upload.STORAGE_DIR}`);
});

module.exports = app;
