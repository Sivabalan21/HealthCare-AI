'use strict';

const { prisma } = require('../utils/prisma');
const { AppError } = require('../middleware/errorHandler');
const { computePatientRisk } = require('../services/ai.service');
const { requestApproval, getRoleIds } = require('../services/approvals.service');
const logger = require('../utils/logger');

const HIGH_RISK_THRESHOLD = parseFloat(process.env.HIGH_RISK_SCORE_THRESHOLD || '75');

/**
 * POST /api/alerts/compute-risk/:patientId
 * Computes AI-based risk score from ALL patient data: labs, imaging, SOAP, follow-ups
 */
async function computeRisk(req, res) {
  const { patientId } = req.params;

  const patient = await prisma.patient.findFirst({
    where: { id: patientId, isDeleted: false },
    include: { allergies: true, chronicConditions: true },
  });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');

  // ── Lab Results (V2 items first, fallback to legacy) ──────────────────────
  const labItems = await prisma.labResultItem.findMany({
    where: { patientId },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: { testName: true, valueText: true, unit: true, severity: true, abnormalFlag: true },
  }).catch(() => []);

  const legacyLabs = labItems.length === 0 ? await prisma.labResult.findMany({
    where: { patientId },
    orderBy: { collectedAt: 'desc' },
    take: 10,
    select: { testName: true, resultValue: true, severity: true },
  }).catch(() => []) : [];

  const recentLabSeverities = labItems.length > 0
    ? labItems.map((l) => ({ test: l.testName, severity: l.severity, flag: l.abnormalFlag }))
    : legacyLabs.map((l) => ({ test: l.testName, severity: l.severity }));

  // ── Imaging Risk Data ─────────────────────────────────────────────────────
  const imagingExtractions = await prisma.radiologyExtraction.findMany({
    where: { study: { patientId }, extractionStatus: 'DONE' },
    orderBy: { createdAt: 'desc' },
    take: 5,
    select: { riskLevel: true, suspiciousProbability: true, criticalFindings: true, impression: true,
              study: { select: { modality: true, bodyRegion: true } } },
  }).catch(() => []);

  const imagingRisks = imagingExtractions.map((e) => ({
    modality: e.study?.modality,
    bodyRegion: e.study?.bodyRegion,
    riskLevel: e.riskLevel,
    probability: e.suspiciousProbability,
    criticalFindings: e.criticalFindings,
  }));

  // ── Recent SOAP / Assessment notes ───────────────────────────────────────
  const recentNotes = await prisma.clinicalNote.findMany({
    where: { consultation: { patientId } },
    orderBy: { createdAt: 'desc' },
    take: 5,
    select: { assessment: true, plan: true, createdAt: true },
  }).catch(() => []);

  // ── Missed Follow-ups (completed consultations > 30 days with no follow-up) ──
  const completedConsults = await prisma.consultation.findMany({
    where: { patientId, status: 'COMPLETED' },
    orderBy: { consultedAt: 'desc' },
    take: 10,
    select: { consultedAt: true },
  }).catch(() => []);

  const missedFollowups = completedConsults.filter((c) =>
    c.consultedAt && (Date.now() - new Date(c.consultedAt)) > 30 * 24 * 3600 * 1000
  ).length;

  const result = await computePatientRisk({
    patientId,
    chronicConditions: patient.chronicConditions.map((c) => c.name),
    allergies: patient.allergies.map((a) => a.allergen),
    recentLabSeverities,
    imagingRisks,
    recentAssessments: recentNotes.map((n) => n.assessment).filter(Boolean),
    missedFollowups,
  });

  if (!result.success) {
    return res.status(502).json({ error: 'Risk computation failed.', detail: result.error });
  }

  const score = result.data.score || 0;
  const factors = result.data.factors || {};
  const category = score >= HIGH_RISK_THRESHOLD ? 'HIGH' : score >= 50 ? 'MODERATE' : 'LOW';

  const riskScore = await prisma.riskScore.create({
    data: {
      patientId,
      score,
      category,
      factors,
      modelUsed: result.data.model_used || 'v1',
    },
  });

  let alert = null;
  let approvalResult = null;

  if (score >= HIGH_RISK_THRESHOLD) {
    alert = await prisma.alert.create({
      data: {
        patientId,
        riskScoreId: riskScore.id,
        alertType: 'HIGH_RISK_PATIENT_ALERT',
        severity: 'HIGH',
        title: `High Risk Patient Alert - Score: ${score.toFixed(1)}`,
        description: `Patient risk score of ${score.toFixed(1)} exceeds threshold of ${HIGH_RISK_THRESHOLD}. ${imagingRisks.some((i) => ['HIGH','CRITICAL'].includes(i.riskLevel)) ? 'High-risk imaging findings detected.' : ''} ${recentLabSeverities.some((l) => l.severity === 'CRITICAL') ? 'Critical lab values present.' : ''}`.trim(),
        metadata: { factors, scoreBreakdown: result.data.scoreBreakdown, imagingRisks, labSummary: recentLabSeverities.slice(0, 5), missedFollowups },
      },
    });

    await prisma.alertStatus.create({
      data: { alertId: alert.id, status: 'OPEN', updatedByUser: req.user.userId },
    });

    const roleIds = await getRoleIds(['Senior Doctor', 'Doctor']);
    approvalResult = await requestApproval({
      entityType: 'HIGH_RISK_PATIENT_ALERT',
      entityReferenceId: alert.id,
      requiredRoleIds: roleIds,
      requestedByRole: req.user.roles[0] || 'Nurse',
      initiatedByUserId: req.user.userId,
    });

    if (approvalResult.approvalId) {
      await prisma.alert.update({ where: { id: alert.id }, data: { approvalId: approvalResult.approvalId, approvalStatus: approvalResult.status } });
      await prisma.riskScore.update({ where: { id: riskScore.id }, data: { approvalId: approvalResult.approvalId } });
    }

    logger.warn('High-risk patient alert created', { patientId, score, alertId: alert.id });
  }

  return res.json({
    riskScore,
    alert,
    approvalStatus: approvalResult?.status,
    isHighRisk: score >= HIGH_RISK_THRESHOLD,
    dataSources: {
      labCount: recentLabSeverities.length,
      imagingCount: imagingRisks.length,
      notesCount: recentNotes.length,
      missedFollowups,
    },
  });
}

/**
 * GET /api/alerts
 */
async function listAlerts(req, res) {
  const { patientId, severity, status, page = 1, limit = 20 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const where = {};
  if (patientId) where.patientId = patientId;
  if (severity) where.severity = severity;

  const [alerts, total] = await Promise.all([
    prisma.alert.findMany({
      where,
      skip,
      take: parseInt(limit),
      include: {
        alertStatus: { orderBy: { updatedAt: 'desc' }, take: 1 },
        riskScore: { select: { score: true, category: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.alert.count({ where }),
  ]);

  const filtered = status
    ? alerts.filter((a) => a.alertStatus[0]?.status === status)
    : alerts;

  return res.json({
    data: filtered,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) },
  });
}

/**
 * GET /api/alerts/:id
 */
async function getAlert(req, res) {
  const alert = await prisma.alert.findUnique({
    where: { id: req.params.id },
    include: {
      alertStatus: { orderBy: { updatedAt: 'desc' } },
      riskScore: true,
    },
  });
  if (!alert) throw new AppError('Alert not found.', 404, 'NOT_FOUND');
  return res.json(alert);
}

/**
 * POST /api/alerts/:id/acknowledge
 */
async function acknowledgeAlert(req, res) {
  const { notes } = req.body;

  const alert = await prisma.alert.findUnique({ where: { id: req.params.id } });
  if (!alert) throw new AppError('Alert not found.', 404, 'NOT_FOUND');

  const status = await prisma.alertStatus.create({
    data: {
      alertId: req.params.id,
      status: 'ACKNOWLEDGED',
      updatedByUser: req.user.userId,
      notes,
    },
  });

  logger.info('Alert acknowledged', { alertId: req.params.id, by: req.user.userId });
  return res.json({ message: 'Alert acknowledged.', status });
}

/**
 * POST /api/alerts/:id/resolve
 */
async function resolveAlert(req, res) {
  const { notes } = req.body;

  const alert = await prisma.alert.findUnique({ where: { id: req.params.id } });
  if (!alert) throw new AppError('Alert not found.', 404, 'NOT_FOUND');

  const status = await prisma.alertStatus.create({
    data: {
      alertId: req.params.id,
      status: 'RESOLVED',
      updatedByUser: req.user.userId,
      notes,
    },
  });

  return res.json({ message: 'Alert resolved.', status });
}

/**
 * GET /api/alerts/risk-scores/:patientId
 */
async function getRiskHistory(req, res) {
  const scores = await prisma.riskScore.findMany({
    where: { patientId: req.params.patientId },
    orderBy: { computedAt: 'desc' },
    take: 20,
  });
  return res.json({ data: scores });
}

module.exports = { computeRisk, listAlerts, getAlert, acknowledgeAlert, resolveAlert, getRiskHistory };