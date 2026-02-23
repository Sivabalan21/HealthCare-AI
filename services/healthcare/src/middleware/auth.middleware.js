'use strict';

const jwt = require('jsonwebtoken');
const { AppError } = require('./errorHandler');

const JWT_SECRET = process.env.JWT_SECRET;

async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError('Authorization required.', 401, 'UNAUTHORIZED'));
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.type !== 'access') throw new Error('Invalid token type');
    req.user = { userId: decoded.sub, email: decoded.email, roles: decoded.roles || [] };
    next();
  } catch (err) {
    return next(err);
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
    const hasRole = roles.some((r) => req.user.roles.includes(r));
    if (!hasRole) return next(new AppError('Insufficient permissions.', 403, 'FORBIDDEN'));
    next();
  };
}

function requireAnyRole(...roles) {
  return requireRole(...roles);
}

module.exports = { authenticate, requireRole, requireAnyRole };
