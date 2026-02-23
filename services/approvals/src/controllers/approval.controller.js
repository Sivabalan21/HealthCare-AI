'use strict';

const crypto = require('crypto');
const axios = require('axios');
const { v4: uuidv4 } = require('uuid');
const { prisma } = require('../utils/prisma');
const { AppError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');

const OFFLINE_MODE = process.env.OFFLINE_MODE === 'true';
const APPROVALS_ENABLED = process.env.APPROVALS_ENABLED !== 'false';
const VIBEFLOW_API_URL = process.env.VIBEFLOW_API_URL;
const VIBEFLOW_WEBHOOK_SECRET = process.env.VIBEFLOW_WEBHOOK_SECRET;
const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || 'http://auth-service:3001';

/**
 * Validates a role_id exists in the auth service
 */
async function validateRoleIds(roleIds) {
  try {
    const response = await axios.get(`${AUTH_SERVICE_URL}/api/roles/sync`, { timeout: 3000 });
    const validRoles = response.data.roles || [];
    const validIds = validRoles.map((r) => r.id);
    const invalid = roleIds.filter((id) => !validIds.includes(id));
    return { valid: invalid.length === 0, invalidIds: invalid, validRoles };
  } catch (err) {
    logger.warn('Could not validate role IDs from auth service:', { error: err.message });
    return { valid: true, invalidIds: [], validRoles: [] }; // Fail open with warning
  }
}

/**
 * Verifies VibeFlow webhook HMAC signature
 */
function verifyWebhookSignature(payload, signature) {
  if (!VIBEFLOW_WEBHOOK_SECRET) return true; // Skip verification if not configured
  const expected = crypto.createHmac('sha256', VIBEFLOW_WEBHOOK_SECRET)
    .update(JSON.stringify(payload))
    .digest('hex');
  return crypto.timingSafeEqual(Buffer.from(`sha256=${expected}`), Buffer.from(signature || ''));
}

/**
 * POST /api/approvals/request
 */
async function requestApproval(req, res) {
  if (OFFLINE_MODE || !APPROVALS_ENABLED) {
    logger.info('Approval request blocked - offline mode', { entityType: req.body.entityType });
    return res.json({
      approvalId: null,
      status: 'offline_disabled',
      message: 'Approval system unavailable in offline mode.',
    });
  }

  const { approvalId, entityType, entityReferenceId, requiredRoleIds, requestedByRole, initiatedByUserId } = req.body;

  const id = approvalId || uuidv4();

  // Validate role IDs
  const { valid, invalidIds } = await validateRoleIds(requiredRoleIds || []);
  if (!valid) {
    await prisma.roleMismatchLog.create({
      data: {
        approvalId: id,
        roleId: invalidIds.join(','),
        reason: `Invalid role IDs in approval request: ${invalidIds.join(', ')}`,
      },
    });
    logger.error('Invalid role IDs in approval request', { approvalId: id, invalidIds });
    throw new AppError(`Invalid role IDs: ${invalidIds.join(', ')}`, 400, 'INVALID_ROLES');
  }

  // Idempotency: check if already exists
  const existing = await prisma.approvalMirror.findUnique({ where: { approvalId: id } });
  if (existing) {
    return res.json({ approvalId: id, status: existing.status, message: 'Approval already exists.' });
  }

  // Save to mirror
  const mirror = await prisma.approvalMirror.create({
    data: {
      approvalId: id,
      entityType,
      entityReferenceId,
      requiredRoleIds: requiredRoleIds || [],
      requestedByRole,
      initiatedByUserId,
      status: 'PENDING',
    },
  });

  // Log event
  await prisma.approvalEvent.create({
    data: {
      approvalId: id,
      eventType: 'APPROVAL_REQUESTED',
      payload: { entityType, entityReferenceId, requestedByRole },
    },
  });

  // Send to VibeFlow (non-blocking)
  if (VIBEFLOW_API_URL) {
    sendToVibeflow(id, { entityType, entityReferenceId, requiredRoleIds, requestedByRole }).catch((err) => {
      logger.error('VibeFlow send failed:', { approvalId: id, error: err.message });
    });
  } else {
    logger.warn('VIBEFLOW_API_URL not set - approval stored locally only', { approvalId: id });
  }

  logger.info('Approval requested', { approvalId: id, entityType, entityReferenceId });

  return res.json({ approvalId: id, status: 'PENDING', message: 'Approval request created.' });
}

async function sendToVibeflow(approvalId, data) {
  try {
    await axios.post(`${VIBEFLOW_API_URL}/approvals`, {
      approval_id: approvalId,
      entity_type: data.entityType,
      entity_reference_id: data.entityReferenceId,
      required_role_ids: data.requiredRoleIds,
      requested_by_role: data.requestedByRole,
      metadata_safe_flag: true,
    }, {
      timeout: 5000,
      headers: { 'Content-Type': 'application/json' },
    });

    await prisma.approvalMirror.update({
      where: { approvalId },
      data: { sentToVibeflow: true, vibeflowSentAt: new Date() },
    });

    logger.info('Sent to VibeFlow', { approvalId });
  } catch (err) {
    await prisma.approvalMirror.update({
      where: { approvalId },
      data: { vibeflowError: err.message },
    });
    throw err;
  }
}

/**
 * POST /api/approvals/webhook
 * Receives decision from VibeFlow
 */
async function handleWebhook(req, res) {
  const signature = req.headers['x-vibeflow-signature'];

  if (!verifyWebhookSignature(req.body, signature)) {
    logger.warn('Invalid webhook signature', { ip: req.ip });
    return res.status(401).json({ error: 'Invalid signature.' });
  }

  const { approval_id, status, workflow_step, role_id, escalation_flag, decision_timestamp } = req.body;

  if (!approval_id || !status) {
    return res.status(400).json({ error: 'approval_id and status are required.' });
  }

  // Idempotency: check if this exact event was already processed
  const eventKey = `${approval_id}-${status}-${workflow_step}`;
  const existingEvent = await prisma.approvalEvent.findFirst({
    where: { approvalId: approval_id, eventType: `WEBHOOK_${status}`, isIdempotent: true },
  });
  if (existingEvent) {
    logger.info('Idempotent webhook event - skipping', { approvalId: approval_id, status });
    return res.json({ message: 'Already processed.' });
  }

  // Validate the role that made the decision
  const mirror = await prisma.approvalMirror.findUnique({ where: { approvalId: approval_id } });
  if (!mirror) {
    logger.error('Webhook for unknown approval', { approvalId: approval_id });
    return res.status(404).json({ error: 'Approval not found.' });
  }

  // Validate role_id
  if (role_id) {
    const { valid, invalidIds } = await validateRoleIds([role_id]);
    if (!valid) {
      await prisma.roleMismatchLog.create({
        data: {
          approvalId: approval_id,
          roleId: role_id,
          reason: `Invalid role_id in webhook callback: ${role_id}`,
        },
      });
      logger.error('Role mismatch in webhook', { approvalId: approval_id, role_id });
      // Log but don't reject - process with warning
    }
  }

  // Update mirror state
  await prisma.approvalMirror.update({
    where: { approvalId: approval_id },
    data: {
      status,
      currentStep: workflow_step,
      decidedByRoleId: role_id,
      escalationFlag: escalation_flag || false,
      decisionTimestamp: decision_timestamp ? new Date(decision_timestamp) : new Date(),
    },
  });

  // Log event (idempotent)
  await prisma.approvalEvent.create({
    data: {
      approvalId: approval_id,
      eventType: `WEBHOOK_${status}`,
      payload: req.body,
      processedAt: new Date(),
      isIdempotent: true,
    },
  });

  logger.info('Webhook processed', { approvalId: approval_id, status, workflow_step });

  // Notify the notifications service
  const NOTIFICATIONS_URL = process.env.NOTIFICATIONS_SERVICE_URL || 'http://notifications-service:3004';
  axios.post(`${NOTIFICATIONS_URL}/api/notifications/approval-update`, {
    approvalId: approval_id,
    status,
    entityType: mirror.entityType,
    entityReferenceId: mirror.entityReferenceId,
    initiatedByUserId: mirror.initiatedByUserId,
  }, { timeout: 3000 }).catch((err) => {
    logger.warn('Could not notify notification service:', { error: err.message });
  });

  return res.json({ message: 'Webhook processed.' });
}

/**
 * GET /api/approvals/status/:id
 */
async function getApprovalStatus(req, res) {
  if (OFFLINE_MODE) {
    return res.json({ status: 'offline_disabled', message: 'Approval system unavailable in offline mode.' });
  }

  const mirror = await prisma.approvalMirror.findUnique({
    where: { approvalId: req.params.id },
    include: { events: { orderBy: { createdAt: 'desc' }, take: 10 } },
  });

  if (!mirror) throw new AppError('Approval not found.', 404, 'NOT_FOUND');

  return res.json({
    approvalId: mirror.approvalId,
    status: mirror.status,
    entityType: mirror.entityType,
    entityReferenceId: mirror.entityReferenceId,
    currentStep: mirror.currentStep,
    escalationFlag: mirror.escalationFlag,
    decisionTimestamp: mirror.decisionTimestamp,
    sentToVibeflow: mirror.sentToVibeflow,
    events: mirror.events,
  });
}

/**
 * GET /api/approvals/roles
 * Returns role_id + role_name only (for VibeFlow role sync)
 */
async function getRolesForVibeflow(req, res) {
  try {
    const response = await axios.get(`${AUTH_SERVICE_URL}/api/roles/sync`, { timeout: 5000 });
    return res.json(response.data);
  } catch (err) {
    logger.error('Could not fetch roles from auth service:', { error: err.message });
    throw new AppError('Could not retrieve roles.', 502, 'AUTH_SERVICE_ERROR');
  }
}

/**
 * GET /api/approvals - List all approvals (Admin)
 */
async function listApprovals(req, res) {
  const { status, entityType, page = 1, limit = 20 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const where = {};
  if (status) where.status = status;
  if (entityType) where.entityType = entityType;

  const [items, total] = await Promise.all([
    prisma.approvalMirror.findMany({ where, skip, take: parseInt(limit), orderBy: { createdAt: 'desc' } }),
    prisma.approvalMirror.count({ where }),
  ]);

  return res.json({ data: items, pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) } });
}

module.exports = { requestApproval, handleWebhook, getApprovalStatus, getRolesForVibeflow, listApprovals };
