const express = require('express');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const { createAuthMiddleware } = require('../middleware/authContext');
const { requireDbConnection } = require('../middleware/errorHandler');
const { createControllers } = require('../controllers/negotiatorController');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB per image
    files: 5,
  },
});

function createNegotiatorRouter({ mlClient, envConfig }) {
  const router = express.Router();
  const ctrl = createControllers({ mlClient, envConfig });
  const { attachAuthContext, requireAuth, requireRole } = createAuthMiddleware(envConfig);

  const sensitiveLimiter = rateLimit({
    windowMs: envConfig.rateLimitWindowMs,
    max: envConfig.rateLimitMaxRequests,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests. Please slow down and try again shortly.',
      },
    },
  });

  router.use(attachAuthContext);

  // Health & Auth
  router.get('/health', ctrl.health);
  router.post('/auth/register', requireDbConnection, sensitiveLimiter, ctrl.registerAuth);
  router.post('/auth/login', requireDbConnection, sensitiveLimiter, ctrl.loginAuth);
  router.get('/auth/me', requireAuth, ctrl.getAuthMe);

  // Demo seeding (only when ALLOW_DEMO_MODE=true)
  router.post('/demo/seed', requireDbConnection, ctrl.seedDemo);

  // Farmer Dashboard Summary
  router.get('/dashboard/summary', requireDbConnection, requireRole('farmer'), ctrl.getDashboardSummary);

  // Farmers & Crops (with 5 mandatory GridFS images)
  router.post('/farmers', requireDbConnection, requireAuth, ctrl.createFarmer);
  router.get('/farmers/:id', requireDbConnection, requireAuth, ctrl.getFarmer);
  router.post(
    '/crops',
    requireDbConnection,
    requireRole('farmer'),
    upload.array('images', 5),
    ctrl.createCrop
  );
  router.patch('/crops/:id', requireDbConnection, requireRole('farmer'), ctrl.updateCrop);
  router.delete('/crops/:id', requireDbConnection, requireRole('farmer'), ctrl.deleteCrop);
  router.get('/crops/available', requireDbConnection, requireRole('buyer'), ctrl.listAvailableCropsForBuyers);
  router.get('/crops/:cropId/images', requireDbConnection, requireAuth, ctrl.listCropImages);
  router.get('/crops/:cropId/images/:imageId', requireDbConnection, requireAuth, ctrl.streamCropImage);
  router.post('/crops/:cropId/buyer-offer', requireDbConnection, requireRole('buyer'), ctrl.buyerExpressInterest);
  router.get('/crops', requireDbConnection, requireRole('farmer'), ctrl.listCrops);
  router.get('/crops/:id', requireDbConnection, requireRole('farmer'), ctrl.getCrop);

  // Mandi Price Prediction, Live Market & Sell Timing
  router.get('/mandi/meta', ctrl.getMandiMeta);
  router.get('/mandi/evaluation', ctrl.getMlEvaluation);
  router.get('/mandi/live-market', ctrl.getLiveMarket);
  router.post('/mandi/predict-price', requireDbConnection, sensitiveLimiter, ctrl.predictPrice);
  router.get('/mandi/price-history', ctrl.getPriceHistory);
  router.post('/mandi/find-best-mandi', requireDbConnection, ctrl.findBestMandi);
  router.post('/mandi/sell-timing', ctrl.sellTimingHandler);

  // Buyers, Registration, Auto-Activation, Login & Matching
  router.post('/mandi/match-buyers', requireDbConnection, ctrl.matchBuyersHandler);
  router.get('/buyers', requireDbConnection, ctrl.listBuyers);
  router.get('/buyers/activation-status/:id', requireDbConnection, ctrl.getBuyerActivationStatus);
  router.get('/buyers/:id', requireDbConnection, requireAuth, ctrl.getBuyer);
  router.get('/buyers/:id/negotiations', requireDbConnection, requireRole('buyer'), ctrl.listBuyerNegotiations);
  router.patch('/buyers/me/capacity', requireDbConnection, requireRole('buyer'), ctrl.updateBuyerCapacity);
  router.patch('/buyers/me/profile', requireDbConnection, requireRole('buyer'), ctrl.updateBuyerProfile);
  router.post('/buyers', requireDbConnection, sensitiveLimiter, ctrl.createBuyer);
  router.post('/buyers/login', requireDbConnection, sensitiveLimiter, ctrl.loginBuyer);

  // Real-Time SSE Stream (Authenticated)
  router.get('/events', requireAuth, ctrl.streamEvents);

  // Multi-Buyer Adaptive Negotiation
  router.post(
    '/negotiations/start',
    requireDbConnection,
    requireRole('farmer'),
    sensitiveLimiter,
    ctrl.startNegotiationHandler
  );
  router.post('/negotiations/:id/counter', requireDbConnection, requireAuth, ctrl.counterNegotiationHandler);
  router.get('/negotiations', requireDbConnection, requireAuth, ctrl.listNegotiations);
  router.get('/negotiations/:id', requireDbConnection, requireAuth, ctrl.getNegotiation);
  router.get('/negotiations/:id/offers', requireDbConnection, requireAuth, ctrl.getNegotiationOffers);
  router.post(
    '/negotiations/:id/stop',
    requireDbConnection,
    requireRole('farmer'),
    ctrl.stopNegotiationHandler
  );
  router.post(
    '/negotiations/:id/buyer-decline',
    requireDbConnection,
    requireRole('buyer'),
    ctrl.buyerDeclineHandler
  );
  router.post('/negotiations/:id/archive', requireDbConnection, requireAuth, ctrl.archiveNegotiationHandler);
  router.get('/negotiations/:id/recommendation', requireDbConnection, requireRole('farmer'), ctrl.getRecommendation);

  // Deal Management, Logistics & Sandbox Payments
  router.post(
    '/deals/:id/accept',
    requireDbConnection,
    requireRole('farmer'),
    sensitiveLimiter,
    ctrl.acceptDealHandler
  );
  router.post(
    '/deals/:id/reject',
    requireDbConnection,
    requireRole('farmer'),
    ctrl.rejectDealHandler
  );
  router.post('/deals/:id/transport', requireDbConnection, requireAuth, ctrl.scheduleTransportHandler);
  router.post('/deals/:id/payment', requireDbConnection, requireAuth, ctrl.updatePaymentHandler);
  router.post('/deals/:id/cancel-or-dispute', requireDbConnection, requireAuth, ctrl.cancelOrDisputeHandler);
  router.get('/deals', requireDbConnection, requireAuth, ctrl.listDeals);
  router.get('/deals/:id', requireDbConnection, requireAuth, ctrl.getDeal);

  // Real-Time Notifications
  router.get('/notifications', requireDbConnection, requireAuth, ctrl.listNotificationsHandler);
  router.patch('/notifications/:id/read', requireDbConnection, requireAuth, ctrl.markNotificationReadHandler);
  router.patch('/notifications/:id/archive', requireDbConnection, requireAuth, ctrl.archiveNotificationHandler);

  return router;
}

module.exports = { createNegotiatorRouter };
