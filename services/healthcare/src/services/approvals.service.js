'use strict';

const axios = require('axios');
const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');

const APPROVALS_URL = process.env.APPROVALS_SERVICE_URL || 'http://approvals-service:3003';
const OFFLINE_MODE = process.env.OFFLINE_MODE === 'true';
const APPROVALS_ENABLED = process.env.APPROVALS_ENABLED !== 'false';

/**
 * Sends an approval request to the Approvals microservice
 * Returns early with offline_disabled status if offline
 */
async function requestApproval({ entityType, entityReferenceId, requiredRoleIds, requestedByRole, initiatedByUserId }) {
  if (OFFLINE_MODE || !APPROVALS_ENABLED) {
    logger.info('Offline Mode – Approval Skipped', { entityType, entityReferenceId });
    return {
      approvalId: null,
      status: 'offline_disabled',
      message: 'Approval system unavailable in offline mode.',
    };
  }

  try {
    const approvalId = uuidv4();
    const response = await axios.post(
      `${APPROVALS_URL}/api/approvals/request`,
      {
        approvalId,
        entityType,
        entityReferenceId,
        requiredRoleIds,
        requestedByRole,
        initiatedByUserId,
        metadata_safe_flag: true,
      },
      { timeout: 5000 }
    );

    return response.data;
  } catch (err) {
    logger.error('Approval request failed:', { error: err.message, entityType, entityReferenceId });
    // Non-blocking: log but don't block the workflow
    return {
      approvalId: null,
      status: 'error',
      message: 'Approval service unavailable. Action logged for manual review.',
    };
  }
}

/**
 * Gets approval status
 */
async function getApprovalStatus(approvalId) {
  if (OFFLINE_MODE || !APPROVALS_ENABLED) {
    return { status: 'offline_disabled' };
  }

  try {
    const response = await axios.get(`${APPROVALS_URL}/api/approvals/status/${approvalId}`, { timeout: 5000 });
    return response.data;
  } catch (err) {
    logger.error('Get approval status failed:', { error: err.message, approvalId });
    return { status: 'unknown' };
  }
}

/**
 * Gets valid role IDs from auth service for approval validation
 */
async function getRoleIds(roleNames) {
  try {
    const response = await axios.get(`${APPROVALS_URL}/api/approvals/roles`, { timeout: 5000 });
    const roles = response.data.roles || [];
    return roles
      .filter((r) => roleNames.includes(r.name))
      .map((r) => r.id);
  } catch (err) {
    logger.warn('Could not fetch role IDs for approval:', { error: err.message });
    return [];
  }
}

module.exports = { requestApproval, getApprovalStatus, getRoleIds };
