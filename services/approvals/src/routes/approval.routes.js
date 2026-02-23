'use strict';

const express = require('express');
const { body, param, query } = require('express-validator');
const jwt = require('jsonwebtoken');
const { requestApproval, handleWebhook, getApprovalStatus, getRolesForVibeflow, listApprovals } = require('../controllers/approval.controller');

const router = express.Router();

// Lightweight JWT auth middleware (validates token from auth service)
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authorization required.' });
  }
  try {
    const decoded = jwt.verify(authHeader.split(' ')[1], process.env.JWT_SECRET);
    req.user = { userId: decoded.sub, email: decoded.email, roles: decoded.roles || [] };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid token.' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user?.roles?.includes('Admin')) {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  next();
}

// Internal endpoint - called by healthcare service (no user auth, internal network only)
router.post('/request', [
  body('entityType').notEmpty().withMessage('entityType required'),
  body('entityReferenceId').notEmpty().withMessage('entityReferenceId required'),
  body('initiatedByUserId').notEmpty().withMessage('initiatedByUserId required'),
], requestApproval);

// VibeFlow webhook (no auth - HMAC verified internally)
router.post('/webhook', handleWebhook);

// Role sync for VibeFlow (no user auth - accessed by VibeFlow system)
router.get('/roles', getRolesForVibeflow);

// Status check (requires auth)
router.get('/status/:id', authenticate, getApprovalStatus);

// List all approvals (Admin only)
router.get('/', authenticate, requireAdmin, [
  query('page').optional().isInt({ min: 1 }),
  query('status').optional().trim(),
  query('entityType').optional().trim(),
], listApprovals);

module.exports = router;
