'use strict';

const { prisma } = require('../utils/prisma');
const { enqueueNotification } = require('../utils/redis');
const logger = require('../utils/logger');

// ── Channel config (driven by .env) ──────────────────────────────────────────
const ENABLED_CHANNELS = (process.env.ENABLED_CHANNELS || 'IN_APP,EMAIL,SMS,WHATSAPP,VOICE')
  .split(',').map(c => c.trim().toUpperCase());
const DEFAULT_CHANNEL = (process.env.DEFAULT_CHANNEL || 'EMAIL').toUpperCase();

// VibeFlow feedback portal links
const VIBEFLOW_FEEDBACK_FORM_URL  = process.env.VIBEFLOW_FEEDBACK_FORM_URL  || 'https://your-vibeflow-app/feedback';
const VIBEFLOW_FEEDBACK_ADMIN_URL = process.env.VIBEFLOW_FEEDBACK_ADMIN_URL || 'https://your-vibeflow-app/admin';

// ── Core helper: save to DB + enqueue ────────────────────────────────────────
async function createAndEnqueue(userId, { type, channel, title, body, metadata, priority, templateId }) {
  const ch = (channel || DEFAULT_CHANNEL).toUpperCase();

  const notification = await prisma.notification.create({
    data: {
      userId,
      templateId,
      type,
      channel: ch,
      title,
      body,
      metadata,
      priority: priority || 'NORMAL',
    },
  });

  const deliveryLog = await prisma.notificationDeliveryLog.create({
    data: { notificationId: notification.id, channel: ch, status: 'PENDING' },
  });
  console.log("Is it coming here")

  await enqueueNotification({ notificationId: notification.id, channel: ch, attemptNumber: 1 });
  return { notification, deliveryLog };
}

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/notifications/send
// Generic send — channel comes from payload or falls back to DEFAULT_CHANNEL env
//
// EMAIL    → metadata: { recipientEmail: "x@y.com", html: "<p>...</p>" }
// SMS      → metadata: { recipientPhone: "+94771234567" }
// WHATSAPP → metadata: { recipientPhone: "+94771234567" }
// IN_APP   → no extra metadata needed
// ─────────────────────────────────────────────────────────────────────────────
async function sendNotification(req, res) {
  const { userId, type, channel, title, body, metadata, priority } = req.body;
  const ch = (channel || DEFAULT_CHANNEL).toUpperCase();

  if (!ENABLED_CHANNELS.includes(ch)) {
    return res.status(400).json({
      error: `Channel "${ch}" is not enabled. Enabled: ${ENABLED_CHANNELS.join(', ')}`,
    });
  }

  const { notification } = await createAndEnqueue(userId, { type, channel: ch, title, body, metadata, priority });
  logger.info('Notification queued', { notificationId: notification.id, userId, channel: ch });
  return res.status(201).json({ message: 'Notification queued.', notification });
}

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/notifications/send-feedback-link
// Called by healthcare service when admin clicks "Send Feedback Link" on a patient
// ─────────────────────────────────────────────────────────────────────────────
async function sendFeedbackLink(req, res) {
  const { patientId, patientName, patientEmail, mrn } = req.body;

  if (!patientEmail) {
    return res.status(400).json({ error: 'patientEmail is required.' });
  }

  const feedbackUrl = VIBEFLOW_FEEDBACK_FORM_URL;

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">
      <div style="background:#1d4ed8;padding:24px 20px;border-radius:10px 10px 0 0;text-align:center;">
        <h1 style="color:white;margin:0;font-size:22px;letter-spacing:-0.3px;">Healthcare AI Platform</h1>
        <p style="color:#bfdbfe;margin:6px 0 0;font-size:14px;">Patient Experience Feedback</p>
      </div>

      <div style="background:#ffffff;padding:32px 24px;border:1px solid #e2e8f0;border-top:none;">
        <p style="color:#374151;font-size:16px;margin:0 0 12px;">
          Dear <strong>${patientName || 'Patient'}</strong>,
        </p>
        <p style="color:#6b7280;font-size:14px;line-height:1.7;margin:0 0 24px;">
          Thank you for visiting us. We value your experience and would love to hear
          your feedback about your recent visit. Your response helps us continuously
          improve the quality of care we provide.
        </p>

        <div style="text-align:center;margin:28px 0;">
          <a href="${feedbackUrl}"
             style="background:#1d4ed8;color:#ffffff;padding:14px 36px;border-radius:8px;
                    text-decoration:none;font-weight:600;font-size:15px;display:inline-block;
                    letter-spacing:0.2px;">
            Share Your Feedback
          </a>
        </div>

        <p style="color:#9ca3af;font-size:13px;text-align:center;margin:0 0 24px;">
          The form takes less than 2 minutes to complete.
        </p>

        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px 16px;">
          <p style="color:#6b7280;font-size:12px;margin:0;line-height:1.6;">
            <strong style="color:#374151;">Having trouble with the button?</strong><br/>
            Copy and paste this link into your browser:<br/>
            <span style="color:#1d4ed8;word-break:break-all;">${feedbackUrl}</span>
          </p>
        </div>
      </div>

      <div style="background:#f8fafc;padding:16px 24px;border-radius:0 0 10px 10px;border:1px solid #e2e8f0;border-top:none;text-align:center;">
        <p style="color:#9ca3af;font-size:12px;margin:0;">
          Healthcare AI Platform &bull; This is an automated message, please do not reply.
        </p>
      </div>
    </div>`;

  const { notification } = await createAndEnqueue(patientId || 'system', {
    type: 'FEEDBACK_REQUEST',
    channel: 'EMAIL',
    title: "We'd love your feedback on your recent visit",
    body: `Dear ${patientName || 'Patient'}, please share your feedback about your recent visit: ${feedbackUrl}`,
    metadata: {
      recipientEmail: patientEmail,
      patientName,
      mrn,
      feedbackUrl,
      html,
    },
    priority: 'NORMAL',
  });

  logger.info('Feedback link email queued', { patientId, patientEmail, mrn });
  return res.status(201).json({
    message: `Feedback link sent to ${patientEmail}`,
    notification,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/notifications/approval-update  (called by approvals service)
// ─────────────────────────────────────────────────────────────────────────────
async function handleApprovalUpdate(req, res) {
  const { approvalId, status, entityType, entityReferenceId, initiatedByUserId } = req.body;
  if (!initiatedByUserId) {
    return res.status(400).json({ error: 'initiatedByUserId required.' });
  }

  const statusLabels = {
    APPROVED: 'has been approved',
    REJECTED: 'has been rejected',
    ESCALATED: 'has been escalated',
    PENDING: 'is pending review',
  };
  const label = statusLabels[status] || `status changed to ${status}`;
  const title = `Approval Update: ${entityType?.replace(/_/g, ' ')} ${label}`;
  const body  = `Your ${entityType?.replace(/_/g, ' ')} request (Ref: ${entityReferenceId?.substring(0, 8)}...) ${label}.`;

  await createAndEnqueue(initiatedByUserId, {
    type: 'APPROVAL_UPDATE',
    channel: 'IN_APP',
    title,
    body,
    metadata: { approvalId, entityType, entityReferenceId, status },
    priority: status === 'REJECTED' ? 'HIGH' : 'NORMAL',
  });

  logger.info('Approval update notification queued', { approvalId, status, userId: initiatedByUserId });
  return res.json({ message: 'Approval update notification queued.' });
}

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/notifications  — paginated list for logged-in user
// ─────────────────────────────────────────────────────────────────────────────
async function getUserNotifications(req, res) {
  const { page = 1, limit = 20, unreadOnly } = req.query;
  const skip  = (parseInt(page) - 1) * parseInt(limit);
  const where = { userId: req.user.userId };
  if (unreadOnly === 'true') where.isRead = false;

  const [notifications, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      skip,
      take: parseInt(limit),
      include: { deliveryLogs: { orderBy: { createdAt: 'desc' }, take: 1 } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.notification.count({ where }),
  ]);

  return res.json({
    data: notifications,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / parseInt(limit)),
    },
  });
}

async function markAsRead(req, res) {
  const notification = await prisma.notification.findFirst({
    where: { id: req.params.id, userId: req.user.userId },
  });
  if (!notification) return res.status(404).json({ error: 'Notification not found.' });
  await prisma.notification.update({
    where: { id: req.params.id },
    data: { isRead: true, readAt: new Date() },
  });
  return res.json({ message: 'Marked as read.' });
}

async function markAllAsRead(req, res) {
  await prisma.notification.updateMany({
    where: { userId: req.user.userId, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });
  return res.json({ message: 'All notifications marked as read.' });
}

async function getUnreadCount(req, res) {
  const count = await prisma.notification.count({
    where: { userId: req.user.userId, isRead: false },
  });
  return res.json({ count });
}

async function listTemplates(req, res) {
  const templates = await prisma.notificationTemplate.findMany({
    where: { isActive: true },
    orderBy: { name: 'asc' },
  });
  return res.json({ data: templates });
}

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/notifications/channels
// Returns live config — great for demo to show what's wired vs stubbed
// ─────────────────────────────────────────────────────────────────────────────
async function getChannelConfig(req, res) {
  return res.json({
    enabledChannels: ENABLED_CHANNELS,
    defaultChannel:  DEFAULT_CHANNEL,
    providers: {
      email:    process.env.EMAIL_PROVIDER    || 'smtp',
      sms:      process.env.SMS_PROVIDER      || 'twilio',
      whatsapp: process.env.WHATSAPP_PROVIDER || 'twilio',
      voice:    'elevenlabs',
    },
    configured: {
      email:    !!(process.env.SMTP_USER || process.env.SENDGRID_API_KEY || process.env.AWS_SES_USER),
      sms:      !!(process.env.TWILIO_ACCOUNT_SID),
      whatsapp: !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_WHATSAPP_FROM),
      voice:    !!(process.env.ELEVENLABS_API_KEY),
    },
    vibeflowLinks: {
      feedbackForm:   VIBEFLOW_FEEDBACK_FORM_URL,
      adminDashboard: VIBEFLOW_FEEDBACK_ADMIN_URL,
    },
  });
}

module.exports = {
  sendNotification,
  sendFeedbackLink,
  handleApprovalUpdate,
  getUserNotifications,
  markAsRead,
  markAllAsRead,
  getUnreadCount,
  listTemplates,
  getChannelConfig,
};