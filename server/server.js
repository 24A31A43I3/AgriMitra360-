const path = require('path');
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

// Load environment variables from .env
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const { connectDB } = require('./config/db');
const { getHealth } = require('./controllers/authController');
const authRoutes = require('./routes/authRoutes');
const aiRoutes = require('./routes/aiRoutes');
const iotRoutes = require('./routes/iotRoutes');
const marketplaceRoutes = require('./routes/marketplaceRoutes');
const adminRoutes = require('./routes/adminRoutes');
const { seedMarketplaceIfEmpty } = require('./config/seedMarketplace');
const { createMandiNegotiatorRouter } = require('../mandi nego/backend/src/app');
const { notFoundHandler: mandiNotFoundHandler, errorHandler: mandiErrorHandler } = require('../mandi nego/backend/src/middleware/errorHandler');
const { connectDatabase: connectMandiDB } = require('../mandi nego/backend/src/config/db');
const { ensureReferenceMandis } = require('../mandi nego/backend/src/config/seedMandis');
const { seedDemoData } = require('../mandi nego/backend/src/config/seedDemo');
const { startBuyerActivationWorker } = require('../mandi nego/backend/src/services/buyerActivationWorker');

// Initialize MongoDB connection for main app
connectDB();

// Initialize Mandi Negotiator's Mongoose connection, reference mandis & buyer activation worker
(async () => {
    try {
        let dbRes;
        try {
            dbRes = await connectMandiDB({ mongodbUri: process.env.MONGODB_URI });
        } catch (_) {
            dbRes = await connectMandiDB({ useInMemoryDb: true });
        }
        console.log(`✔ [Mandi Nego] DB Connected (${dbRes.mode})`);
        const ref = await ensureReferenceMandis();
        console.log(`✔ [Mandi Nego] Reference Mandis Ready — Mandis: ${ref.mandiCount}, Reference Prices: ${ref.priceRecordCount}`);
        await seedDemoData().catch(() => {});
        // Buyer accounts now require manual Admin approval in /admin instead of auto-activation
        console.log('✔ [Mandi Nego] Buyer accounts configured for Admin approval');
        const mktSeed = await seedMarketplaceIfEmpty();
        console.log(`✔ [AgriMarketplace] Seeded ${mktSeed.categories} Categories, ${mktSeed.sellers} Verified Sellers, ${mktSeed.products} Products`);
    } catch (err) {
        console.warn('[Mandi Nego] Init notice:', err.message);
    }
})();

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware (Support up to 50MB payload for high-resolution leaf photo uploads & camera snapshots)
app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use((err, req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
        console.warn('\x1b[33m[Hardware UART Noise Warning]\x1b[0m Handled malformed JSON packet gracefully.');
        return res.status(400).send('Invalid JSON format from UART noise');
    }
    next(err);
});
app.use(morgan('dev'));

// Static files (New Landing Page at /, AgriMitra App at /app, Mandi Negotiator at /mandi-negotiator)
const publicPath = path.join(__dirname, '..');
const landingPath = path.join(publicPath, 'landing');
const mandiFrontendPath = path.join(publicPath, 'mandi nego', 'frontend');
const adminPath = path.join(publicPath, 'admin');
app.use('/mandi-negotiator', express.static(mandiFrontendPath));
app.use('/admin', express.static(adminPath));
app.get(['/admin', '/admin/login', '/admin/dashboard'], (req, res) => {
    res.sendFile(path.join(adminPath, 'index.html'));
});
app.get(['/buyer', '/buyer/login', '/buyer/register', '/buyer/dashboard'], (req, res) => {
    res.sendFile(path.join(mandiFrontendPath, 'buyer.html'));
});
app.get(['/app', '/app.html'], (req, res) => {
    res.sendFile(path.join(publicPath, 'index.html'));
});
app.use(express.static(landingPath));
app.use(express.static(publicPath));

// API Routes
app.get('/api/health', getHealth);
app.use('/api/auth', authRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/marketplace', marketplaceRoutes);
app.use('/api/admin', adminRoutes);
app.use(
    '/api/mandi-nego',
    createMandiNegotiatorRouter({
        mlServiceUrl: process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000',
        allowDemoMode: true,
        jwtSecret: process.env.JWT_SECRET || 'agrishield_360_secure_jwt_token_key_2026_farm_shield',
    })
);
app.use('/api/mandi-nego', mandiNotFoundHandler);
app.use('/api/mandi-nego', mandiErrorHandler);
app.use('/api', iotRoutes);

// Fallback route for Single Page Application
app.get('*', (req, res) => {
    // If request is for an API that was not found, return 404 JSON
    if (req.path.startsWith('/api')) {
        return res.status(404).json({
            success: false,
            message: `API endpoint not found: ${req.method} ${req.path}`,
        });
    }
    // Otherwise serve the main landing page
    res.sendFile(path.join(landingPath, 'index.html'));
});

// Global Error Handler
app.use((err, req, res, next) => {
    console.error('\x1b[31m[Server Error]\x1b[0m', err.stack);
    res.status(err.status || 500).json({
        success: false,
        message: err.message || 'Internal Server Error',
        error: process.env.NODE_ENV === 'development' ? err : {},
    });
});

// Start Server
const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`\n\x1b[32m====================================================\x1b[0m`);
    console.log(`\x1b[32m  AgriMitra 360° Smart Farm Backend Running!\x1b[0m`);
    console.log(`\x1b[36m  🚀 Server URL: http://localhost:${PORT}\x1b[0m`);
    console.log(`\x1b[36m  🌱 ESP32 Link: http://localhost:${PORT}/api/device/telemetry\x1b[0m`);
    console.log(`\x1b[36m  ⚡ IoT Control: http://localhost:${PORT}/api/control\x1b[0m`);
    console.log(`\x1b[36m  📲 Auth API:   http://localhost:${PORT}/api/auth/send-otp\x1b[0m`);
    console.log(`\x1b[32m====================================================\x1b[0m\n`);
});

// Handle graceful shutdown
process.on('SIGTERM', () => {
    console.log('SIGTERM received. Shutting down server gracefully...');
    server.close(() => {
        console.log('Process terminated.');
    });
});
