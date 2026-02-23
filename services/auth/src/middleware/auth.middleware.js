'use strict';

const { verifyAccessToken } = require('../utils/jwt');
const { AppError } = require('./errorHandler');
const { prisma } = require('../utils/prisma');

/**
 * Verifies JWT and attaches user context to request
 */
async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError('Authorization header missing or malformed.', 401, 'UNAUTHORIZED'));
  }

  const token = authHeader.split(' ')[1];
  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch (err) {
    return next(err);
  }

  if (decoded.type !== 'access') {
    return next(new AppError('Invalid token type.', 401, 'INVALID_TOKEN'));
  }

  // Verify user still exists and is active
  const user = await prisma.user.findUnique({
    where: { id: decoded.sub },
    select: { id: true, email: true, isActive: true, isLocked: true },
  });

  if (!user || !user.isActive || user.isLocked) {
    return next(new AppError('Account is inactive or locked.', 401, 'ACCOUNT_INACTIVE'));
  }

  req.user = {
    userId: decoded.sub,
    email: decoded.email,
    roles: decoded.roles || [],
  };

  next();
}

/**
 * Requires specific role(s) to access the route
 * @param {...string} roles - Required role names
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
    }
    const userRoles = req.user.roles || [];
    const hasRole = roles.some((r) => userRoles.includes(r));
    if (!hasRole) {
      return next(new AppError('Insufficient permissions.', 403, 'FORBIDDEN'));
    }
    next();
  };
}

/**
 * Admin-only middleware
 */
function requireAdmin(req, res, next) {
  return requireRole('Admin')(req, res, next);
}

module.exports = { authenticate, requireRole, requireAdmin };
