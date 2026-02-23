'use strict';

const { v4: uuidv4 } = require('uuid');
const { prisma } = require('../utils/prisma');
const { enqueueNotification } = require('../utils/redis');
const logger = require('../utils/logger');

async function createAndEnqueue(userId, { type, channel, title, body, metadata, priority, templateId }) {
  const notification = await prisma.notification.create({
    data: {
      userId,
      templateId,
      type,
      channel,
      title,
      body,
      metadata,
      priority: priority || 'NORMAL',
    },
  });

  const deliveryLog = await prisma.notificationDeliveryLog.create({
    data: {
      notificationId: notification.id,
      channel,
      status: 'PENDING',
    },
  });

  await enqueueNotification({ notificationId: notification.id, channel, attemptNumber: 1 });

  return { notification, deliveryLog };
}

/**
 * POST /api/notifications/send
 */
async function sendNotification(req, res) {
  const { userId, type, channel, title, body, metadata, priority } = req.body;

  const { notification } = await createAndEnqueue(userId, { type, channel, title, body, metadata, priority });

  logger.info('Notification queued', { notificationId: notification.id, userId, channel });
  return res.status(201).json({ message: 'Notification queued.', notification });
}

/**
 * POST /api/notifications/approval-update
 * Called by the approvals service when a VibeFlow webhook is received
 */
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
  const body = `Your ${entityType?.replace(/_/g, ' ')} request (Ref: ${entityReferenceId?.substring(0, 8)}...) ${label}.`;

  // In-app notification (always works, even offline)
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

/**
 * GET /api/notifications - Get notifications for current user
 */
async function getUserNotifications(req, res) {
  const { page = 1, limit = 20, unreadOnly } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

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
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) },
  });
}

/**
 * PATCH /api/notifications/:id/read
 */
async function markAsRead(req, res) {
  const notification = await prisma.notification.findFirst({
    where: { id: req.params.id, userId: req.user.userId },
  });

  if (!notification) {
    return res.status(404).json({ error: 'Notification not found.' });
  }

  await prisma.notification.update({
    where: { id: req.params.id },
    data: { isRead: true, readAt: new Date() },
  });

  return res.json({ message: 'Marked as read.' });
}

/**
 * POST /api/notifications/mark-all-read
 */
async function markAllAsRead(req, res) {
  await prisma.notification.updateMany({
    where: { userId: req.user.userId, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });
  return res.json({ message: 'All notifications marked as read.' });
}

/**
 * GET /api/notifications/unread-count
 */
async function getUnreadCount(req, res) {
  const count = await prisma.notification.count({
    where: { userId: req.user.userId, isRead: false },
  });
  return res.json({ count });
}

/**
 * GET /api/notifications/templates
 */
async function listTemplates(req, res) {
  const templates = await prisma.notificationTemplate.findMany({
    where: { isActive: true },
    orderBy: { name: 'asc' },
  });
  return res.json({ data: templates });
}

module.exports = { sendNotification, handleApprovalUpdate, getUserNotifications, markAsRead, markAllAsRead, getUnreadCount, listTemplates };
