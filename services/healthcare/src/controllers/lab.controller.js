'use strict';

const multer  = require('multer');
const path    = require('path');
const fs      = require('fs');
const axios   = require('axios');
const { prisma }                     = require('../utils/prisma');
const { AppError }                   = require('../middleware/errorHandler');
const { requestApproval, getRoleIds } = require('../services/approvals.service');
const logger = require('../utils/logger');

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://ai-service:8000';
const UPLOAD_PATH    = process.env.UPLOAD_PATH    || '/app/uploads';

// ─── Multer config for lab report uploads ─────────────────────────────────────
const labStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(UPLOAD_PATH, 'lab-reports');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `lab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
  },
});

const labUpload = multer({
  storage: labStorage,
  limits: { fileSize: parseInt(process.env.MAX_FILE_SIZE_MB || '50') * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/tiff'];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new AppError('Only PDF and image files are allowed for lab reports.', 400, 'INVALID_FILE'));
  },
}).single('report');

function labUploadMiddleware(req, res, next) {
  labUpload(req, res, (err) => {
    if (err instanceof multer.MulterError) return next(new AppError(`Upload error: ${err.message}`, 400, 'UPLOAD_ERROR'));
    if (err) return next(err);
    next();
  });
}

// ─── Severity Engine ───────────────────────────────────────────────────────────
async function computeSeverity(testName, valueNumeric, normalMin, normalMax) {
  if (valueNumeric == null) return 'NORMAL';
  const catalogEntry = await prisma.labTestCatalog.findFirst({
    where: { testName: { equals: testName, mode: 'insensitive' }, isActive: true },
  });
  const nMin = catalogEntry?.normalMin ?? normalMin;
  const nMax = catalogEntry?.normalMax ?? normalMax;
  const cMin = catalogEntry?.criticalMin ?? null;
  const cMax = catalogEntry?.criticalMax ?? null;
  const v = parseFloat(valueNumeric);
  if (cMin != null && v < cMin) return 'CRITICAL';
  if (cMax != null && v > cMax) return 'CRITICAL';
  if (nMin != null && v < nMin) return 'ABNORMAL';
  if (nMax != null && v > nMax) return 'ABNORMAL';
  return 'NORMAL';
}

function computeAbnormalFlag(value, normalMin, normalMax, severity) {
  if (!value || !severity || severity === 'NORMAL') return null;
  const v = parseFloat(value);
  if (isNaN(v)) return null;
  if (severity === 'CRITICAL') {
    if (normalMin != null && v < normalMin) return 'LL';
    if (normalMax != null && v > normalMax) return 'HH';
  }
  if (normalMin != null && v < normalMin) return 'L';
  if (normalMax != null && v > normalMax) return 'H';
  return null;
}

// ─── AI helpers ───────────────────────────────────────────────────────────────
async function callAI(endpoint, payload, timeoutMs = 60000) {
  try {
    const r = await axios.post(`${AI_SERVICE_URL}${endpoint}`, payload, { timeout: timeoutMs });
    return { success: true, data: r.data };
  } catch (err) {
    logger.error('AI call failed', { endpoint, error: err.message });
    return { success: false, error: err.message, data: null };
  }
}

async function extractPdfText(fileBuffer) {
  const pdfBase64 = fileBuffer.toString('base64');
  const result = await callAI('/api/extract-pdf-text', { pdf_base64: pdfBase64 }, 30000);
  if (result.success && result.data.text) return result.data.text;
  return null;
}

// ─── CATALOG ──────────────────────────────────────────────────────────────────

async function listCatalog(req, res) {
  const { category, search, active } = req.query;
  const where = {};
  if (active !== 'false') where.isActive = true;
  if (category) where.category = category;
  if (search)   where.testName = { contains: search, mode: 'insensitive' };
  const tests = await prisma.labTestCatalog.findMany({ where, orderBy: [{ category: 'asc' }, { testName: 'asc' }] });
  const grouped = {};
  for (const t of tests) { if (!grouped[t.category]) grouped[t.category] = []; grouped[t.category].push(t); }
  return res.json({ data: tests, grouped, total: tests.length });
}

async function listCategories(req, res) {
  const rows = await prisma.labTestCatalog.findMany({ where: { isActive: true }, distinct: ['category'], select: { category: true }, orderBy: { category: 'asc' } });
  return res.json({ categories: rows.map((r) => r.category) });
}

async function upsertCatalogEntry(req, res) {
  const { testCode, testName, category, unit, normalMin, normalMax, criticalMin, criticalMax, loincCode, description } = req.body;
  const entry = await prisma.labTestCatalog.upsert({
    where: { testCode },
    create: { testCode, testName, category, unit, normalMin, normalMax, criticalMin, criticalMax, loincCode, description },
    update: { testName, category, unit, normalMin, normalMax, criticalMin, criticalMax, loincCode, description },
  });
  return res.json({ message: 'Catalog entry saved.', entry });
}

// ─── UPLOAD + PIPELINE ────────────────────────────────────────────────────────

async function uploadLabReport(req, res) {
  if (!req.file) throw new AppError('No file uploaded.', 400, 'NO_FILE');
  const { patientId, consultationId, notes, reportDate } = req.body;
  const patient = await prisma.patient.findFirst({ where: { id: patientId, isDeleted: false } });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');

  const report = await prisma.labReport.create({
    data: {
      patientId,
      orderedByUser: req.user.userId,
      consultationId: consultationId || null,
      reportDate: reportDate ? new Date(reportDate) : new Date(),
      status: 'PENDING_REVIEW',
      fileName: req.file.originalname,
      filePath: req.file.path,
      mimeType: req.file.mimetype,
      fileSizeBytes: req.file.size,
      storageType: 'local',
      extractionStatus: 'PENDING',
      notes,
    },
  });

  logger.info('Lab report uploaded', { reportId: report.id, patientId });
  runLabExtractionPipeline(report.id, req.file).catch((err) =>
    logger.error('Lab extraction pipeline error', { reportId: report.id, error: err.message })
  );

  return res.status(201).json({ message: 'Report uploaded. AI extraction in progress.', reportId: report.id, extractionStatus: 'PENDING' });
}

async function runLabExtractionPipeline(reportId, file) {
  try {
    await prisma.labReport.update({ where: { id: reportId }, data: { extractionStatus: 'PROCESSING' } });

    let reportText = null;
    const isPdf = file.mimetype === 'application/pdf';
    if (isPdf) {
      const buf = fs.readFileSync(file.path);
      reportText = await extractPdfText(buf);
    }

    if (!reportText) {
      await prisma.labReport.update({
        where: { id: reportId },
        data: { extractionStatus: 'FAILED', extractionError: 'Could not extract text. If scanned PDF, enter results manually.' },
      });
      return;
    }

    const catalog = await prisma.labTestCatalog.findMany({
      where: { isActive: true },
      select: { id: true, testCode: true, testName: true, unit: true, normalMin: true, normalMax: true, criticalMin: true, criticalMax: true, loincCode: true },
    });

    const aiResult = await callAI('/api/extract-lab-report', { report_text: reportText, catalog: catalog.slice(0, 50) }, 90000);

    if (!aiResult.success || !aiResult.data?.results) {
      await prisma.labReport.update({
        where: { id: reportId },
        data: { extractionStatus: 'FAILED', extractionError: aiResult.error || 'AI returned no results.', extractionRaw: JSON.stringify(aiResult.data) },
      });
      return;
    }

    const extracted = aiResult.data;
    const rep = await prisma.labReport.findUnique({ where: { id: reportId }, select: { patientId: true } });

    const itemsData = [];
    for (const item of extracted.results) {
      const catalogMatch = catalog.find((c) => c.testName.toLowerCase() === (item.test_name || '').toLowerCase());
      const severity = await computeSeverity(item.test_name, item.value_numeric, item.normal_min ?? catalogMatch?.normalMin, item.normal_max ?? catalogMatch?.normalMax);
      const abnormalFlag = computeAbnormalFlag(item.value_numeric, item.normal_min ?? catalogMatch?.normalMin, item.normal_max ?? catalogMatch?.normalMax, severity);
      itemsData.push({
        labReportId:   reportId,
        patientId:     rep.patientId,
        catalogTestId: catalogMatch?.id ?? null,
        testName:      item.test_name || 'Unknown',
        valueText:     String(item.value_text ?? ''),
        valueNumeric:  item.value_numeric != null ? parseFloat(item.value_numeric) : null,
        unit:          item.unit ?? catalogMatch?.unit ?? null,
        normalRange:   item.normal_range ?? null,
        normalMin:     item.normal_min ?? catalogMatch?.normalMin ?? null,
        normalMax:     item.normal_max ?? catalogMatch?.normalMax ?? null,
        severity, abnormalFlag,
        isAiExtracted: true,
        aiConfidence:  item.ai_confidence ?? extracted.overall_confidence ?? null,
        loincCode:     item.loinc_code ?? catalogMatch?.loincCode ?? null,
      });
    }

    if (itemsData.length > 0) await prisma.labResultItem.createMany({ data: itemsData });

    const hasCritical = itemsData.some((i) => i.severity === 'CRITICAL');
    await prisma.labReport.update({
      where: { id: reportId },
      data: {
        extractionStatus: 'DONE',
        extractionModel:  extracted.model_used,
        extractionRaw:    reportText.slice(0, 5000),
        extractionConfidence: extracted.overall_confidence,
        status: 'PENDING_REVIEW',
        notes: extracted.report_summary ?? null,
      },
    });

    if (hasCritical) {
      try {
        const roleIds = await getRoleIds(['Senior Doctor', 'Doctor']);
        await requestApproval({ entityType: 'LAB_CRITICAL_ESCALATION', entityReferenceId: reportId, requiredRoleIds: roleIds, requestedByRole: 'Nurse', initiatedByUserId: 'system' });
        logger.warn('Critical lab — approval triggered', { reportId });
      } catch (e) { logger.error('Approval trigger failed', { reportId, error: e.message }); }
    }

    logger.info('Lab extraction done', { reportId, count: itemsData.length, hasCritical });
  } catch (err) {
    logger.error('Extraction pipeline error', { reportId, error: err.message });
    await prisma.labReport.update({ where: { id: reportId }, data: { extractionStatus: 'FAILED', extractionError: err.message } }).catch(() => {});
  }
}

// ─── REPORT CRUD ──────────────────────────────────────────────────────────────

async function listReports(req, res) {
  const { patientId, status, extractionStatus, page = 1, limit = 20 } = req.query;
  const skip  = (parseInt(page) - 1) * parseInt(limit);
  const where = {};
  if (patientId)        where.patientId        = patientId;
  if (status)           where.status           = status;
  if (extractionStatus) where.extractionStatus = extractionStatus;

  const [reports, total] = await Promise.all([
    prisma.labReport.findMany({
      where, skip, take: parseInt(limit),
      include: {
        resultItems: { select: { id: true, testName: true, severity: true, abnormalFlag: true, isReviewed: true } },
        _count: { select: { resultItems: true } },
      },
      orderBy: { reportDate: 'desc' },
    }),
    prisma.labReport.count({ where }),
  ]);
  return res.json({ data: reports, pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) } });
}

async function getReport(req, res) {
  const report = await prisma.labReport.findUnique({
    where: { id: req.params.id },
    include: {
      resultItems: { orderBy: [{ severity: 'asc' }, { testName: 'asc' }] },
      patient: { select: { id: true, mrn: true, firstNameEncrypted: true, lastNameEncrypted: true } },
    },
  });
  if (!report) throw new AppError('Lab report not found.', 404, 'NOT_FOUND');
  return res.json(report);
}

async function retryExtraction(req, res) {
  const report = await prisma.labReport.findUnique({ where: { id: req.params.id } });
  if (!report) throw new AppError('Report not found.', 404, 'NOT_FOUND');
  if (!['FAILED', 'PENDING'].includes(report.extractionStatus)) throw new AppError('Can only retry FAILED or PENDING.', 400, 'INVALID_STATE');
  await prisma.labReport.update({ where: { id: report.id }, data: { extractionStatus: 'PENDING', extractionError: null } });
  const fileInfo = { path: report.filePath, mimetype: report.mimeType, originalname: report.fileName };
  runLabExtractionPipeline(report.id, fileInfo).catch((e) => logger.error('Retry failed', { reportId: report.id, error: e.message }));
  return res.json({ message: 'Extraction restarted.', reportId: report.id });
}

async function reviewResultItem(req, res) {
  const { severity, reviewNote, valueText, valueNumeric, unit, normalRange } = req.body;
  const item = await prisma.labResultItem.findFirst({ where: { id: req.params.itemId, labReportId: req.params.reportId } });
  if (!item) throw new AppError('Result item not found.', 404, 'NOT_FOUND');
  const updated = await prisma.labResultItem.update({
    where: { id: item.id },
    data: {
      isReviewed: true, reviewedBy: req.user.userId, reviewedAt: new Date(),
      reviewNote: reviewNote ?? item.reviewNote,
      severity:   severity   ?? item.severity,
      valueText:  valueText  ?? item.valueText,
      valueNumeric: valueNumeric != null ? parseFloat(valueNumeric) : item.valueNumeric,
      unit:        unit       ?? item.unit,
      normalRange: normalRange ?? item.normalRange,
    },
  });
  return res.json({ message: 'Item reviewed.', item: updated });
}

async function addResultItem(req, res) {
  const report = await prisma.labReport.findUnique({ where: { id: req.params.reportId } });
  if (!report) throw new AppError('Report not found.', 404, 'NOT_FOUND');
  const { testName, valueText, valueNumeric, unit, normalRange, normalMin, normalMax, loincCode } = req.body;
  const severity = await computeSeverity(testName, valueNumeric, normalMin, normalMax);
  const abnormalFlag = computeAbnormalFlag(valueNumeric, normalMin, normalMax, severity);
  const item = await prisma.labResultItem.create({
    data: {
      labReportId: report.id, patientId: report.patientId,
      testName, valueText: String(valueText),
      valueNumeric: valueNumeric != null ? parseFloat(valueNumeric) : null,
      unit, normalRange,
      normalMin: normalMin != null ? parseFloat(normalMin) : null,
      normalMax: normalMax != null ? parseFloat(normalMax) : null,
      severity, abnormalFlag, isAiExtracted: false, loincCode,
    },
  });
  return res.status(201).json({ message: 'Item added.', item, severity });
}

async function deleteResultItem(req, res) {
  const item = await prisma.labResultItem.findFirst({ where: { id: req.params.itemId, labReportId: req.params.reportId } });
  if (!item) throw new AppError('Item not found.', 404, 'NOT_FOUND');
  await prisma.labResultItem.delete({ where: { id: item.id } });
  return res.json({ message: 'Item removed.' });
}

async function confirmReport(req, res) {
  if (!req.user.roles.some((r) => ['Doctor', 'Senior Doctor'].includes(r))) throw new AppError('Only doctors can confirm.', 403, 'FORBIDDEN');
  const report = await prisma.labReport.findUnique({ where: { id: req.params.id } });
  if (!report) throw new AppError('Report not found.', 404, 'NOT_FOUND');
  const confirmed = await prisma.labReport.update({
    where: { id: req.params.id },
    data: { status: 'CONFIRMED', confirmedByUser: req.user.userId, confirmedAt: new Date() },
  });
  logger.info('Lab report confirmed', { reportId: req.params.id, confirmedBy: req.user.userId });
  return res.json({ message: 'Report confirmed.', report: confirmed });
}

// ─── LEGACY ───────────────────────────────────────────────────────────────────

async function determineSeverity(testName, value) {
  const config = await prisma.abnormalThresholdConfig.findUnique({ where: { testName } });
  if (!config) return 'NORMAL';
  if (config.criticalMin !== null && value < config.criticalMin) return 'CRITICAL';
  if (config.criticalMax !== null && value > config.criticalMax) return 'CRITICAL';
  if (config.normalMin   !== null && value < config.normalMin)   return 'ABNORMAL';
  if (config.normalMax   !== null && value > config.normalMax)   return 'ABNORMAL';
  return 'NORMAL';
}
async function submitLabResult(req, res) {
  const { patientId, testName, value, unit, referenceRange, collectedAt, notes } = req.body;
  const patient = await prisma.patient.findFirst({ where: { id: patientId, isDeleted: false } });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');
  const severity = await determineSeverity(testName, parseFloat(value));
  const labResult = await prisma.labResult.create({ data: { patientId, orderedByUser: req.user.userId, testName, value: parseFloat(value), unit, severity, referenceRange, collectedAt: new Date(collectedAt), reportedAt: new Date(), notes } });
  if (severity !== 'NORMAL') await prisma.labFlag.create({ data: { labResultId: labResult.id, flagType: severity === 'CRITICAL' ? 'CRITICAL_VALUE' : 'ABNORMAL_VALUE', message: `${testName} value ${value} ${unit || ''} is ${severity.toLowerCase()}.`, severity } });
  if (severity === 'CRITICAL') { const roleIds = await getRoleIds(['Senior Doctor', 'Doctor']); const approval = await requestApproval({ entityType: 'LAB_CRITICAL_ESCALATION', entityReferenceId: labResult.id, requiredRoleIds: roleIds, requestedByRole: req.user.roles[0] || 'Nurse', initiatedByUserId: req.user.userId }); await prisma.labResult.update({ where: { id: labResult.id }, data: { approvalId: approval.approvalId, approvalStatus: approval.status } }); }
  return res.status(201).json({ message: 'Lab result submitted.', labResult, severity });
}
async function listLabResults(req, res) {
  const { patientId, severity, page = 1, limit = 20 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const where = {};
  if (patientId) where.patientId = patientId;
  if (severity) where.severity = severity;
  const [results, total] = await Promise.all([prisma.labResult.findMany({ where, skip, take: parseInt(limit), include: { labFlags: true }, orderBy: { collectedAt: 'desc' } }), prisma.labResult.count({ where })]);
  return res.json({ data: results, pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) } });
}
async function getLabResult(req, res) {
  const result = await prisma.labResult.findUnique({ where: { id: req.params.id }, include: { labFlags: true } });
  if (!result) throw new AppError('Lab result not found.', 404, 'NOT_FOUND');
  return res.json(result);
}
async function upsertThreshold(req, res) {
  const { testName, unit, normalMin, normalMax, criticalMin, criticalMax } = req.body;
  const threshold = await prisma.abnormalThresholdConfig.upsert({ where: { testName }, create: { testName, unit, normalMin, normalMax, criticalMin, criticalMax }, update: { unit, normalMin, normalMax, criticalMin, criticalMax } });
  return res.json({ message: 'Threshold configured.', threshold });
}
async function listThresholds(req, res) {
  const thresholds = await prisma.abnormalThresholdConfig.findMany({ orderBy: { testName: 'asc' } });
  return res.json({ data: thresholds });
}
async function resolveFlag(req, res) {
  const flag = await prisma.labFlag.findUnique({ where: { id: req.params.id } });
  if (!flag) throw new AppError('Flag not found.', 404, 'NOT_FOUND');
  const resolved = await prisma.labFlag.update({ where: { id: req.params.id }, data: { resolvedAt: new Date(), resolvedBy: req.user.userId } });
  return res.json({ message: 'Flag resolved.', flag: resolved });
}

module.exports = {
  labUploadMiddleware,
  listCatalog, listCategories, upsertCatalogEntry,
  uploadLabReport, listReports, getReport,
  retryExtraction, confirmReport,
  reviewResultItem, addResultItem, deleteResultItem,
  submitLabResult, listLabResults, getLabResult,
  upsertThreshold, listThresholds, resolveFlag,
};
