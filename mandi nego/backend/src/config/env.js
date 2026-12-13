const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function getEnvConfig(overrides = {}) {
  return {
    port: Number(overrides.port || process.env.PORT || 5000),
    nodeEnv: overrides.nodeEnv || process.env.NODE_ENV || 'development',
    corsOrigin: overrides.corsOrigin || process.env.CORS_ORIGIN || '*',
    mongodbUri:
      overrides.mongodbUri ||
      process.env.MONGODB_URI ||
      'mongodb://127.0.0.1:27017/agri_mandi_negotiator',
    useInMemoryDb:
      overrides.useInMemoryDb !== undefined
        ? Boolean(overrides.useInMemoryDb)
        : process.env.USE_IN_MEMORY_DB === 'true',
    mlServiceUrl: (
      overrides.mlServiceUrl ||
      process.env.ML_SERVICE_URL ||
      'http://127.0.0.1:8000'
    ).replace(/\/+$/, ''),
    mlTimeoutMs: Number(overrides.mlTimeoutMs || process.env.ML_TIMEOUT_MS || 5000),
    defaultMaxRounds: Number(overrides.defaultMaxRounds || process.env.DEFAULT_MAX_ROUNDS || 5),
    maxAllowedRounds: Number(overrides.maxAllowedRounds || process.env.MAX_ALLOWED_ROUNDS || 10),
    rateLimitWindowMs: Number(overrides.rateLimitWindowMs || process.env.RATE_LIMIT_WINDOW_MS || 900000),
    rateLimitMaxRequests: Number(overrides.rateLimitMaxRequests || process.env.RATE_LIMIT_MAX_REQUESTS || 200),
    allowDemoMode:
      overrides.allowDemoMode !== undefined
        ? Boolean(overrides.allowDemoMode)
        : process.env.ALLOW_DEMO_MODE === 'true',
    jwtSecret: overrides.jwtSecret || process.env.JWT_SECRET || 'agri_mandi_dev_secret_change_me',
    autoApproveBuyerDelayMs:
      overrides.autoApproveBuyerDelayMs !== undefined
        ? Number(overrides.autoApproveBuyerDelayMs)
        : process.env.AUTO_APPROVE_BUYER_DELAY_MS !== undefined
          ? Number(process.env.AUTO_APPROVE_BUYER_DELAY_MS)
          : null,
  };
}

module.exports = { getEnvConfig };
