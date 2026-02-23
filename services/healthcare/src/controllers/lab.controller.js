'use strict';

const { prisma } = require('../utils/prisma');
const { AppError } = require('../middleware/errorHandler');
const { requestApproval, getRoleIds } = require('../services/approvals.service');
const logger = require('../utils/logger');

const CRITICAL_SEVERITY = 'CRITICAL';

async function determineSeverity(testName, value) {
  const config = await prisma.abnormalThresholdConfig.findUnique({ where: { testName } });
  if (!config) return 'NORMAL';

  if (config.criticalMin !== null && value < config.criticalMin) return 'CRITICAL';
  if (config.criticalMax !== null && value > config.criticalMax) return 'CRITICAL';
  if (config.normalMin !== null && value < config.normalMin) return 'ABNORMAL';
  if (config.normalMax !== null && value > config.normalMax) return 'ABNORMAL';
  return 'NORMAL';
}

/**
 * POST /api/lab/results
 */
async function submitLabResult(req, res) {
  const { patientId, testName, value, unit, referenceRange, collectedAt, notes } = req.body;

  const patient = await prisma.patient.findFirst({ where: { id: patientId, isDeleted: false } });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');

  const severity = await determineSeverity(testName, parseFloat(value));

  const labResult = await prisma.labResult.create({
    data: {
      patientId,
      orderedByUser: req.user.userId,
      testName,
      value: parseFloat(value),
      unit,
      severity,
      referenceRange,
      collectedAt: new Date(collectedAt),
      reportedAt: new Date(),
      notes,
    },
  });

  // Create lab flag for abnormal/critical results
  if (severity !== 'NORMAL') {
    await prisma.labFlag.create({
      data: {
        labResultId: labResult.id,
        flagType: severity === CRITICAL_SEVERITY ? 'CRITICAL_VALUE' : 'ABNORMAL_VALUE',
        message: `${testName} value ${value} ${unit || ''} is ${severity.toLowerCase()}.`,
        severity,
      },
    });
  }

  // Trigger approval for CRITICAL results
  if (severity === CRITICAL_SEVERITY) {
    const roleIds = await getRoleIds(['Senior Doctor', 'Doctor']);

    const approval = await requestApproval({
      entityType: 'LAB_CRITICAL_ESCALATION',
      entityReferenceId: labResult.id,
      requiredRoleIds: roleIds,
      requestedByRole: req.user.roles[0] || 'Nurse',
      initiatedByUserId: req.user.userId,
    });

    await prisma.labResult.update({
      where: { id: labResult.id },
      data: {
        approvalId: approval.approvalId,
        approvalStatus: approval.status,
      },
    });

    logger.warn('Critical lab result - approval triggered', {
      labResultId: labResult.id,
      testName,
      value,
      approvalStatus: approval.status,
    });
  }

  return res.status(201).json({ message: 'Lab result submitted.', labResult, severity });
}

/**
 * GET /api/lab/results
 */
async function listLabResults(req, res) {
  const { patientId, severity, page = 1, limit = 20 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const where = {};
  if (patientId) where.patientId = patientId;
  if (severity) where.severity = severity;

  const [results, total] = await Promise.all([
    prisma.labResult.findMany({
      where,
      skip,
      take: parseInt(limit),
      include: { labFlags: true },
      orderBy: { collectedAt: 'desc' },
    }),
    prisma.labResult.count({ where }),
  ]);

  return res.json({
    data: results,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) },
  });
}

/**
 * GET /api/lab/results/:id
 */
async function getLabResult(req, res) {
  const result = await prisma.labResult.findUnique({
    where: { id: req.params.id },
    include: { labFlags: true },
  });
  if (!result) throw new AppError('Lab result not found.', 404, 'NOT_FOUND');
  return res.json(result);
}

/**
 * POST /api/lab/thresholds - Admin: configure normal/critical thresholds
 */
async function upsertThreshold(req, res) {
  const { testName, unit, normalMin, normalMax, criticalMin, criticalMax } = req.body;

  const threshold = await prisma.abnormalThresholdConfig.upsert({
    where: { testName },
    create: { testName, unit, normalMin, normalMax, criticalMin, criticalMax },
    update: { unit, normalMin, normalMax, criticalMin, criticalMax },
  });

  return res.json({ message: 'Threshold configured.', threshold });
}

/**
 * GET /api/lab/thresholds
 */
async function listThresholds(req, res) {
  const thresholds = await prisma.abnormalThresholdConfig.findMany({ orderBy: { testName: 'asc' } });
  return res.json({ data: thresholds });
}

/**
 * PATCH /api/lab/flags/:id/resolve
 */
async function resolveFlag(req, res) {
  const { notes } = req.body;
  const flag = await prisma.labFlag.findUnique({ where: { id: req.params.id } });
  if (!flag) throw new AppError('Flag not found.', 404, 'NOT_FOUND');

  const resolved = await prisma.labFlag.update({
    where: { id: req.params.id },
    data: { resolvedAt: new Date(), resolvedBy: req.user.userId },
  });

  return res.json({ message: 'Flag resolved.', flag: resolved });
}

module.exports = { submitLabResult, listLabResults, getLabResult, upsertThreshold, listThresholds, resolveFlag };
