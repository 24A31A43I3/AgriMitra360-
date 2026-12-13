const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');

const { getEnvConfig } = require('./config/env');
const { MLServiceClient } = require('./services/mlClient');
const { createNegotiatorRouter } = require('./routes/negotiatorRoutes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

/**
 * Mountable Express router factory for integrating into a larger main platform.
 * Example: app.use('/api', createMandiNegotiatorRouter({ mlServiceUrl: '...' }));
 */
function createMandiNegotiatorRouter(options = {}) {
  const envConfig = getEnvConfig(options);
  const mlClient = options.mlClient || new MLServiceClient(envConfig.mlServiceUrl, envConfig.mlTimeoutMs);
  return createNegotiatorRouter({ mlClient, envConfig });
}

/**
 * Standalone Express app factory (used by server.js and automated tests).
 */
function createMandiNegotiatorApp(options = {}) {
  const envConfig = getEnvConfig(options);
  const app = express();

  app.use(
    helmet({
      contentSecurityPolicy: false, // Allows Tailwind/Chart.js/Google Fonts CDNs in standalone frontend
    })
  );
  app.use(cors({ origin: envConfig.corsOrigin }));
  app.use(express.json({ limit: '1mb' }));

  if (envConfig.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }

  const apiRouter = createMandiNegotiatorRouter({ ...options, ...envConfig });
  app.use('/api', apiRouter);

  // Serve standalone frontend (Farmer Portal & separate Buyer Portal routes)
  const frontendDir = path.resolve(__dirname, '../../frontend');
  app.use(express.static(frontendDir));
  app.get('/', (req, res) => {
    res.sendFile(path.join(frontendDir, 'index.html'));
  });
  app.get(['/buyer', '/buyer/login', '/buyer/register', '/buyer/dashboard'], (req, res) => {
    res.sendFile(path.join(frontendDir, 'buyer.html'));
  });

  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = {
  createMandiNegotiatorApp,
  createMandiNegotiatorRouter,
};
