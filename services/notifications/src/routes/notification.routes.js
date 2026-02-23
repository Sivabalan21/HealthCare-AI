'use strict';

const express = require('express');
const { body, param, query } = require('express-validator');
const jwt = require('jsonwebtoken');
const {
  sendNotification, handleApprovalUpdate, getUserNotifications,
  markAsRead, markAllAsRead, getUnreadCount, listTemplates,
} = require('../controllers/notification.controller');

const router = express.Router();

function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return res.status(401).json({ error: 'Authorization required.' });
  try {
    const decoded = jwt.verify(authHeader.split(' ')[1], process.env.JWT_SECRET);
    req.user = { userId: decoded.sub, email: decoded.email, roles: decoded.roles || [] };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid token.' });
  }
}

// Internal endpoint - called by approvals service (no JWT, internal network)
router.post('/approval-update', handleApprovalUpdate);

// Internal endpoint - send custom notification
router.post('/send', [
  body('userId').notEmpty(),
  body('type').notEmpty(),
  body('channel').isIn(['IN_APP', 'VOICE']),
  body('title').notEmpty(),
  body('body').notEmpty(),
], sendNotification);

// User-facing endpoints (require JWT)
router.get('/', authenticate, [
  query('page').optional().isInt({ min: 1 }),
  query('unreadOnly').optional().isBoolean(),
], getUserNotifications);

router.get('/unread-count', authenticate, getUnreadCount);

router.post('/mark-all-read', authenticate, markAllAsRead);

router.patch('/:id/read', authenticate, [param('id').isUUID()], markAsRead);

router.get('/templates', authenticate, listTemplates);

module.exports = router;
