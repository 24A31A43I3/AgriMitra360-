const crypto = require('crypto');
const { AppError } = require('./errorHandler');
const { verifyToken } = require('../services/authService');

function toValidObjectIdHex(rawId, fallbackSeed) {
  const s = rawId ? String(rawId) : '';
  if (/^[a-f\d]{24}$/i.test(s)) return s;
  const seed = s || String(fallbackSeed || 'agrimitra_default_farmer');
  return crypto.createHash('md5').update(seed).digest('hex').slice(0, 24);
}

/**
 * Verifies Bearer JWT token (or ?token= for SSE EventSource).
 * Does NOT trust raw x-user-role or x-user-id headers.
 */
function createAuthMiddleware(envConfig) {
  function attachAuthContext(req, res, next) {
    if (req.user && req.user.isAuthenticated) {
      return next();
    }

    let token = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (req.query && req.query.token) {
      token = String(req.query.token).trim();
    }

    if (token) {
      const decoded = verifyToken(token, envConfig.jwtSecret);
      if (decoded) {
        const rawRole = decoded.role || 'farmer';
        const validId = rawRole === 'farmer'
          ? toValidObjectIdHex(decoded.id, decoded.phone || decoded.username)
          : decoded.id;
        const rawFarmerId = decoded.farmerId || (rawRole === 'farmer' ? validId : null);
        req.user = {
          id: validId,
          role: rawRole,
          username: decoded.username || decoded.phone || 'Farmer',
          farmerId: rawFarmerId ? toValidObjectIdHex(rawFarmerId, decoded.phone || decoded.username) : null,
          buyerId: decoded.buyerId || null,
          isAuthenticated: true,
        };
        return next();
      }
      req.authError = 'INVALID_OR_EXPIRED_TOKEN';
    }

    req.user = {
      id: null,
      role: 'guest',
      isAuthenticated: false,
    };
    return next();
  }

  function requireAuth(req, res, next) {
    if (!req.user || !req.user.isAuthenticated) {
      const code = req.authError || 'UNAUTHORIZED';
      return next(
        new AppError(
          req.authError === 'INVALID_OR_EXPIRED_TOKEN'
            ? 'Authentication token is invalid or expired.'
            : 'Authentication required. Please sign in.',
          401,
          code
        )
      );
    }
    return next();
  }

  function requireRole(...roles) {
    return (req, res, next) => {
      if (!req.user || !req.user.isAuthenticated) {
        return next(new AppError('Authentication required.', 401, req.authError || 'UNAUTHORIZED'));
      }
      if (!roles.includes(req.user.role)) {
        return next(
          new AppError(
            `Access denied for role '${req.user.role}'. Required role: ${roles.join(' or ')}.`,
            403,
            'FORBIDDEN_ROLE'
          )
        );
      }
      return next();
    };
  }

  return {
    attachAuthContext,
    requireAuth,
    requireRole,
  };
}

module.exports = {
  createAuthMiddleware,
};
