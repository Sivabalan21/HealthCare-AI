'use strict';

const express = require('express');
const { body, param, query } = require('express-validator');
const jwt = require('jsonwebtoken');
const {
  sendNotification,
  sendFeedbackLink,
  handleApprovalUpdate,
  getUserNotifications,
  markAsRead,
  markAllAsRead,
  getUnreadCount,
  listTemplates,
  getChannelConfig,
} = require('../controllers/notification.controller');

const router = express.Router();

// ── Lightweight JWT auth ──────────────────────────────────────────────────────
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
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

// ── Public / internal endpoints (no user JWT — called by other services) ──────

// Channel config — useful for demo, shows what's configured
router.get('/channels', getChannelConfig);

// Called by approvals service via internal network
router.post('/approval-update', handleApprovalUpdate);

// Generic send — channel in payload or DEFAULT_CHANNEL from .env
// EMAIL    → metadata: { recipientEmail, html }
// SMS      → metadata: { recipientPhone }
// WHATSAPP → metadata: { recipientPhone }
// IN_APP   → no extra metadata needed
router.post('/send', [
  body('userId').notEmpty().withMessage('userId required'),
  body('type').notEmpty().withMessage('type required'),
  body('channel').optional().isIn(['IN_APP', 'EMAIL', 'SMS', 'WHATSAPP', 'VOICE']),
  body('title').notEmpty().withMessage('title required'),
  body('body').notEmpty().withMessage('body required'),
], sendNotification);

// Send feedback link email to a patient
// Called by healthcare service when admin clicks "Send Feedback Link"
router.post('/send-feedback-link', [
  body('patientEmail').isEmail().withMessage('Valid patientEmail required'),
  body('patientName').notEmpty().withMessage('patientName required'),
], sendFeedbackLink);

// ── User-facing endpoints (require JWT) ───────────────────────────────────────
router.get('/', authenticate, [
  query('page').optional().isInt({ min: 1 }),
  query('unreadOnly').optional().isBoolean(),
], getUserNotifications);

router.get('/unread-count', authenticate, getUnreadCount);
router.post('/mark-all-read', authenticate, markAllAsRead);
router.patch('/:id/read', authenticate, [param('id').isUUID()], markAsRead);
router.get('/templates', authenticate, listTemplates);

module.exports = router;