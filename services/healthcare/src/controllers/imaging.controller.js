'use strict';

const multer  = require('multer');
const path    = require('path');
const fs      = require('fs');
const axios   = require('axios');
const { prisma }                     = require('../utils/prisma');
const { AppError }                   = require('../middleware/errorHandler');
const { requestApproval, getRoleIds } = require('../services/approvals.service');
const { analyzeImage }               = require('../services/ai.service');
const logger = require('../utils/logger');

const AI_SERVICE_URL        = process.env.AI_SERVICE_URL         || 'http://ai-service:8000';
const UPLOAD_PATH           = process.env.UPLOAD_PATH            || '/app/uploads';
const SUSPICIOUS_THRESHOLD  = parseFloat(process.env.IMAGE_SUSPICIOUS_PROBABILITY_THRESHOLD || '0.75');

// ─── Multer config for imaging uploads ────────────────────────────────────────
// Accepts both images AND PDF radiology reports
const imagingStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(UPLOAD_PATH, 'radiology');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `rad-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
  },
});

const imagingUpload = multer({
  storage: imagingStorage,
  limits: { fileSize: parseInt(process.env.MAX_FILE_SIZE_MB || '100') * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = [
      'image/jpeg', 'image/png', 'image/webp', 'image/tiff',
      'application/pdf', 'application/dicom', 'image/dicom',
    ];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new AppError('Unsupported file type. Allowed: JPEG, PNG, WebP, TIFF, PDF, DICOM.', 400, 'INVALID_FILE'));
  },
});

// Multi-file upload: accepts 'images' (array) + 'report' (single PDF)
const studyUpload = imagingUpload.fields([
  { name: 'images', maxCount: 20 },
  { name: 'report', maxCount: 1  },
]);

function studyUploadMiddleware(req, res, next) {
  studyUpload(req, res, (err) => {
    if (err instanceof multer.MulterError) return next(new AppError(`Upload error: ${err.message}`, 400, 'UPLOAD_ERROR'));
    if (err) return next(err);
    next();
  });
}

// Single-file middleware for legacy compat
const singleUpload = imagingUpload.single('image');
function singleUploadMiddleware(req, res, next) {
  singleUpload(req, res, (err) => {
    if (err instanceof multer.MulterError) return next(new AppError(`Upload error: ${err.message}`, 400, 'UPLOAD_ERROR'));
    if (err) return next(err);
    next();
  });
}

// ─── AI helpers ───────────────────────────────────────────────────────────────
async function callAI(endpoint, payload, timeoutMs = 90000) {
  try {
    const r = await axios.post(`${AI_SERVICE_URL}${endpoint}`, payload, { timeout: timeoutMs });
    return { success: true, data: r.data };
  } catch (err) {
    logger.error('AI call failed', { endpoint, error: err.message });
    return { success: false, error: err.message, data: null };
  }
}

async function extractPdfText(filePath) {
  const buf = fs.readFileSync(filePath);
  const result = await callAI('/api/extract-pdf-text', { pdf_base64: buf.toString('base64') }, 30000);
  if (result.success && result.data?.text) return result.data.text;
  return null;
}

// ─── STUDY ENDPOINTS ──────────────────────────────────────────────────────────

/**
 * POST /api/imaging/studies
 * Create a radiology study and upload files (images + optional report PDF).
 *
 * multipart/form-data fields:
 *   images[]     — one or more image files (JPEG, PNG, DICOM)
 *   report       — optional radiology report PDF
 *   patientId    — required
 *   modality     — XRAY | MRI | CT | PET | MAMMOGRAM | ULTRASOUND | OTHER
 *   bodyRegion   — optional (CHEST, BRAIN, etc.)
 *   clinicalIndication — reason for study
 *   studyDate    — optional ISO date
 *   priority     — STAT | URGENT | ROUTINE (default ROUTINE)
 *   notes        — optional
 *   autoExtract  — "true" to trigger report extraction immediately (default true)
 */
async function createStudy(req, res) {
  const files = req.files || {};
  const imageFiles  = files.images || [];
  const reportFiles = files.report  || [];

  if (imageFiles.length === 0 && reportFiles.length === 0) {
    throw new AppError('Upload at least one image or a radiology report PDF.', 400, 'NO_FILES');
  }

  const {
    patientId, modality, bodyRegion, clinicalIndication,
    studyDate, priority = 'ROUTINE', notes,
    autoExtract = 'true',
  } = req.body;

  const patient = await prisma.patient.findFirst({ where: { id: patientId, isDeleted: false } });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');

  // Create study record
  const study = await prisma.radiologyStudy.create({
    data: {
      patientId,
      orderedByUser: req.user.userId,
      modality: modality || 'OTHER',
      bodyRegion:         bodyRegion         || null,
      clinicalIndication: clinicalIndication || null,
      studyDate:          studyDate ? new Date(studyDate) : null,
      priority,
      notes,
      status: 'UPLOADED',
    },
  });

  // Save all files to StudyFile table
  const studyFilesData = [];

  for (let i = 0; i < imageFiles.length; i++) {
    const f = imageFiles[i];
    studyFilesData.push({
      studyId:        study.id,
      fileRole:       'IMAGE',
      fileName:       f.originalname,
      filePath:       f.path,
      mimeType:       f.mimetype,
      fileSizeBytes:  f.size,
      storageType:    'local',
      sequenceNumber: i + 1,
    });
  }

  let reportFileRecord = null;
  if (reportFiles.length > 0) {
    const rf = reportFiles[0];
    reportFileRecord = {
      studyId:       study.id,
      fileRole:      'RADIOLOGY_REPORT',
      fileName:      rf.originalname,
      filePath:      rf.path,
      mimeType:      rf.mimetype,
      fileSizeBytes: rf.size,
      storageType:   'local',
    };
    studyFilesData.push(reportFileRecord);
  }

  await prisma.studyFile.createMany({ data: studyFilesData });

  // Determine new status
  let newStatus = 'UPLOADED';
  if (reportFiles.length > 0) newStatus = 'REPORT_ATTACHED';
  await prisma.radiologyStudy.update({ where: { id: study.id }, data: { status: newStatus } });

  logger.info('Radiology study created', {
    studyId: study.id, patientId, modality, images: imageFiles.length, hasReport: reportFiles.length > 0,
  });

  // Trigger async AI extraction if report PDF uploaded and autoExtract=true
  if (reportFiles.length > 0 && autoExtract !== 'false') {
    const reportPath = reportFiles[0].path;
    runImagingExtractionPipeline(study.id, reportPath, modality, bodyRegion).catch((err) =>
      logger.error('Imaging extraction error', { studyId: study.id, error: err.message })
    );
  }

  const fullStudy = await prisma.radiologyStudy.findUnique({
    where: { id: study.id },
    include: { files: true, extractions: true },
  });

  return res.status(201).json({
    message: 'Study created.',
    study: fullStudy,
    extractionTriggered: reportFiles.length > 0 && autoExtract !== 'false',
  });
}

/**
 * Background pipeline: extract text from report PDF → call AI → save RadiologyExtraction
 */
async function runImagingExtractionPipeline(studyId, reportFilePath, modality, bodyRegion) {
  const studyFile = await prisma.studyFile.findFirst({
    where: { studyId, fileRole: 'RADIOLOGY_REPORT' },
  });

  try {
    await prisma.radiologyStudy.update({ where: { id: studyId }, data: { status: 'AI_PROCESSING' } });

    // Create extraction record in PROCESSING state
    const extraction = await prisma.radiologyExtraction.create({
      data: {
        studyId,
        reportFileId:    studyFile?.id ?? null,
        extractionStatus: 'PROCESSING',
        extractionSource: 'REPORT_TEXT',
      },
    });

    // 1. Extract text from PDF
    const startMs = Date.now();
    const reportText = await extractPdfText(reportFilePath);

    if (!reportText || reportText.trim().length < 50) {
      await prisma.radiologyExtraction.update({
        where: { id: extraction.id },
        data: {
          extractionStatus: 'FAILED',
          extractionError:  'Could not extract text from PDF. May be a scanned document.',
        },
      });
      await prisma.radiologyStudy.update({ where: { id: studyId }, data: { status: 'REPORT_ATTACHED' } });
      return;
    }

    // 2. Call AI extraction
    const aiResult = await callAI(
      '/api/extract-imaging-report',
      { report_text: reportText, modality: modality || 'XRAY', body_region: bodyRegion || null },
      90000
    );

    if (!aiResult.success || !aiResult.data) {
      await prisma.radiologyExtraction.update({
        where: { id: extraction.id },
        data: {
          extractionStatus: 'FAILED',
          extractionError:  aiResult.error || 'AI service returned no data.',
          rawExtraction:    JSON.stringify(aiResult),
        },
      });
      await prisma.radiologyStudy.update({ where: { id: studyId }, data: { status: 'REPORT_ATTACHED' } });
      return;
    }

    const d = aiResult.data;
    const processingMs = Date.now() - startMs;

    // 3. Save structured extraction
    await prisma.radiologyExtraction.update({
      where: { id: extraction.id },
      data: {
        extractionStatus:     'DONE',
        modelUsed:            d.model_used,
        findings:             d.findings       || null,
        impression:           d.impression     || null,
        measurements:         d.measurements   || [],
        followUp:             d.follow_up      || null,
        technique:            d.technique      || null,
        comparison:           d.comparison     || null,
        criticalFindings:     d.critical_findings || null,
        suspiciousProbability: d.suspicious_probability ?? null,
        riskLevel:            d.risk_level     || 'LOW',
        confidenceScore:      d.confidence_score ?? null,
        rawExtraction:        reportText.slice(0, 5000),
        processingMs,
      },
    });

    const newStatus = 'AI_DONE';
    await prisma.radiologyStudy.update({ where: { id: studyId }, data: { status: newStatus } });

    // 4. Trigger approval for high-risk findings
    const risk = d.risk_level;
    const prob = d.suspicious_probability ?? 0;
    if (risk === 'HIGH' || risk === 'CRITICAL' || prob >= SUSPICIOUS_THRESHOLD) {
      try {
        const roleIds = await getRoleIds(['Senior Doctor', 'Radiologist']);
        await requestApproval({
          entityType:        'MEDICAL_IMAGE_HIGH_RISK',
          entityReferenceId: extraction.id,
          requiredRoleIds:   roleIds,
          requestedByRole:   'Doctor',
          initiatedByUserId: 'system',
        });
        logger.warn('High-risk imaging finding — approval triggered', { studyId, risk, prob });
      } catch (err) {
        logger.error('Approval trigger failed', { studyId, error: err.message });
      }
    }

    logger.info('Imaging extraction done', { studyId, risk, prob, processingMs });

  } catch (err) {
    logger.error('Imaging extraction pipeline failed', { studyId, error: err.message });
    await prisma.radiologyExtraction.updateMany({
      where: { studyId, extractionStatus: 'PROCESSING' },
      data: { extractionStatus: 'FAILED', extractionError: err.message },
    }).catch(() => {});
    await prisma.radiologyStudy.update({ where: { id: studyId }, data: { status: 'REPORT_ATTACHED' } }).catch(() => {});
  }
}

/**
 * POST /api/imaging/studies/:id/attach-report
 * Attach a radiology report PDF to an existing study (uploaded later)
 */
async function attachReport(req, res) {
  if (!req.file) throw new AppError('No file uploaded.', 400, 'NO_FILE');

  const study = await prisma.radiologyStudy.findUnique({ where: { id: req.params.id } });
  if (!study) throw new AppError('Study not found.', 404, 'NOT_FOUND');

  const rf = req.file;
  const fileRecord = await prisma.studyFile.create({
    data: {
      studyId:       study.id,
      fileRole:      'RADIOLOGY_REPORT',
      fileName:      rf.originalname,
      filePath:      rf.path,
      mimeType:      rf.mimetype,
      fileSizeBytes: rf.size,
      storageType:   'local',
    },
  });

  await prisma.radiologyStudy.update({ where: { id: study.id }, data: { status: 'REPORT_ATTACHED' } });

  // Trigger extraction
  runImagingExtractionPipeline(study.id, rf.path, study.modality, study.bodyRegion).catch((err) =>
    logger.error('Extraction failed after attach', { studyId: study.id, error: err.message })
  );

  return res.json({ message: 'Report attached. AI extraction started.', fileId: fileRecord.id, studyId: study.id });
}

/**
 * GET /api/imaging/studies
 */
async function listStudies(req, res) {
  const { patientId, modality, status, page = 1, limit = 20 } = req.query;
  const skip  = (parseInt(page) - 1) * parseInt(limit);
  const where = {};
  if (patientId) where.patientId = patientId;
  if (modality)  where.modality  = modality;
  if (status)    where.status    = status;

  const [studies, total] = await Promise.all([
    prisma.radiologyStudy.findMany({
      where, skip, take: parseInt(limit),
      include: {
        files:       { select: { id: true, fileRole: true, fileName: true, mimeType: true } },
        extractions: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.radiologyStudy.count({ where }),
  ]);

  return res.json({ data: studies, pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) } });
}

/**
 * GET /api/imaging/studies/:id
 */
async function getStudy(req, res) {
  const study = await prisma.radiologyStudy.findUnique({
    where: { id: req.params.id },
    include: {
      files:       { orderBy: [{ fileRole: 'asc' }, { sequenceNumber: 'asc' }] },
      extractions: { orderBy: { createdAt: 'desc' } },
      patient:     { select: { id: true, mrn: true, firstNameEncrypted: true, lastNameEncrypted: true } },
    },
  });
  if (!study) throw new AppError('Study not found.', 404, 'NOT_FOUND');
  return res.json(study);
}

/**
 * POST /api/imaging/studies/:id/retry-extraction
 */
async function retryExtraction(req, res) {
  const study = await prisma.radiologyStudy.findUnique({
    where: { id: req.params.id },
    include: { files: { where: { fileRole: 'RADIOLOGY_REPORT' } } },
  });
  if (!study) throw new AppError('Study not found.', 404, 'NOT_FOUND');
  if (study.files.length === 0) throw new AppError('No radiology report attached. Attach a PDF first.', 400, 'NO_REPORT');

  const reportFile = study.files[0];
  await prisma.radiologyStudy.update({ where: { id: study.id }, data: { status: 'REPORT_ATTACHED' } });

  runImagingExtractionPipeline(study.id, reportFile.filePath, study.modality, study.bodyRegion).catch((e) =>
    logger.error('Retry extraction failed', { studyId: study.id, error: e.message })
  );
  return res.json({ message: 'Extraction restarted.', studyId: study.id });
}

/**
 * PATCH /api/imaging/extractions/:id/confirm
 * Radiologist/Doctor confirms or overrides extraction
 */
async function confirmExtraction(req, res) {
  if (!req.user.roles.some((r) => ['Admin', 'Doctor', 'Senior Doctor', 'Radiologist', 'Nurse'].includes(r))) {
    throw new AppError('Only doctors or radiologists can confirm.', 403, 'FORBIDDEN');
  }

  const extraction = await prisma.radiologyExtraction.findUnique({ where: { id: req.params.id } });
  if (!extraction) throw new AppError('Extraction not found.', 404, 'NOT_FOUND');

  const { radiologistNotes, overriddenFindings, overriddenImpression, overriddenFollowUp, overriddenRiskLevel } = req.body;

  const updated = await prisma.radiologyExtraction.update({
    where: { id: req.params.id },
    data: {
      isConfirmed:     true,
      confirmedByUser: req.user.userId,
      confirmedAt:     new Date(),
      radiologistNotes:   radiologistNotes   || null,
      radiologistOverride: overriddenFindings || overriddenImpression
        ? JSON.stringify({ findings: overriddenFindings, impression: overriddenImpression, followUp: overriddenFollowUp, riskLevel: overriddenRiskLevel })
        : null,
      // If doctor overrides risk level, update it
      ...(overriddenRiskLevel ? { riskLevel: overriddenRiskLevel } : {}),
    },
  });

  // Update study status to CONFIRMED
  await prisma.radiologyStudy.update({
    where: { id: extraction.studyId },
    data: { status: 'CONFIRMED' },
  });

  logger.info('Imaging extraction confirmed', { extractionId: req.params.id, confirmedBy: req.user.userId });
  return res.json({ message: 'Extraction confirmed.', extraction: updated });
}

/**
 * POST /api/imaging/studies/:id/analyze-image
 * Direct image pixel analysis via MedGemma (existing endpoint, enhanced)
 * Use this when NO radiology report is available — AI analyses raw image.
 * Requires AI_PROVIDER=medgemma
 */
async function analyzeStudyImage(req, res) {
  const study = await prisma.radiologyStudy.findUnique({
    where: { id: req.params.id },
    include: { files: { where: { fileRole: 'IMAGE' }, orderBy: { sequenceNumber: 'asc' }, take: 1 } },
  });
  if (!study) throw new AppError('Study not found.', 404, 'NOT_FOUND');
  if (study.files.length === 0) throw new AppError('No image file found in this study.', 404, 'NO_IMAGE');

  const imageFile = study.files[0];
  let imageBase64;
  try {
    imageBase64 = fs.readFileSync(imageFile.filePath).toString('base64');
  } catch {
    throw new AppError('Could not read image file.', 500, 'FILE_READ_ERROR');
  }

  const result = await analyzeImage(imageBase64, study.modality, study.bodyRegion);

  if (!result.success) {
    return res.status(502).json({
      error: result.error || 'Image analysis failed.',
      setup_hint: result.data?.setup_hint || 'Set AI_PROVIDER=medgemma to enable image analysis.',
    });
  }

  const d = result.data;
  const prob = d.suspicious_probability ?? 0;

  // Save as a RadiologyExtraction with source=IMAGE
  const extraction = await prisma.radiologyExtraction.create({
    data: {
      studyId:              study.id,
      reportFileId:         imageFile.id,
      extractionStatus:     'DONE',
      modelUsed:            d.model_used,
      extractionSource:     'IMAGE',
      findings:             JSON.stringify(d.findings || {}),
      impression:           d.recommendations || null,
      suspiciousProbability: prob,
      riskLevel:            prob >= 0.75 ? 'HIGH' : prob >= 0.5 ? 'MODERATE' : 'LOW',
      confidenceScore:      d.confidence ?? null,
      rawExtraction:        JSON.stringify(d),
    },
  });

  await prisma.radiologyStudy.update({ where: { id: study.id }, data: { status: 'AI_DONE' } });

  if (prob >= SUSPICIOUS_THRESHOLD) {
    const roleIds = await getRoleIds(['Senior Doctor', 'Radiologist']);
    await requestApproval({ entityType: 'MEDICAL_IMAGE_HIGH_RISK', entityReferenceId: extraction.id, requiredRoleIds: roleIds, requestedByRole: req.user.roles[0] || 'Doctor', initiatedByUserId: req.user.userId }).catch(() => {});
  }

  return res.json({ message: 'Image analysis complete.', extraction, disclaimer: 'AI image analysis is assistive. Radiologist confirmation required.' });
}

// ─── LEGACY ENDPOINTS (backward compat) ──────────────────────────────────────

async function uploadImage(req, res) {
  if (!req.file) throw new AppError('No image file uploaded.', 400, 'NO_FILE');
  const { patientId, imageType, bodyPart, studyDate, notes } = req.body;
  const patient = await prisma.patient.findFirst({ where: { id: patientId, isDeleted: false } });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');
  const image = await prisma.medicalImage.create({
    data: { patientId, uploadedByUser: req.user.userId, imageType: imageType || 'XRAY', bodyPart, fileName: req.file.originalname, filePath: req.file.path, mimeType: req.file.mimetype, fileSizeBytes: req.file.size, studyDate: studyDate ? new Date(studyDate) : undefined, notes },
  });
  return res.status(201).json({ message: 'Image uploaded.', image });
}

async function analyzeImageById(req, res) {
  const image = await prisma.medicalImage.findUnique({ where: { id: req.params.id } });
  if (!image) throw new AppError('Image not found.', 404, 'NOT_FOUND');
  let imageBase64;
  try { imageBase64 = fs.readFileSync(image.filePath).toString('base64'); } catch { throw new AppError('Could not read image.', 500, 'FILE_READ_ERROR'); }
  const result = await analyzeImage(imageBase64, image.imageType, image.bodyPart);
  if (!result.success) return res.status(502).json({ error: 'Analysis failed.', detail: result.error });
  const prob = result.data.suspicious_probability || 0;
  const analysisResult = await prisma.imageAnalysisResult.create({
    data: { medicalImageId: image.id, analysisType: result.data.analysis_type || 'GENERAL', suspiciousProbability: prob, findings: result.data.findings || {}, recommendations: result.data.recommendations, modelUsed: result.data.model_used || 'medgemma' },
  });
  if (prob >= SUSPICIOUS_THRESHOLD) {
    const roleIds = await getRoleIds(['Senior Doctor', 'Radiologist']);
    const approval = await requestApproval({ entityType: 'MEDICAL_IMAGE_HIGH_RISK', entityReferenceId: analysisResult.id, requiredRoleIds: roleIds, requestedByRole: req.user.roles[0] || 'Doctor', initiatedByUserId: req.user.userId });
    await prisma.imageAnalysisResult.update({ where: { id: analysisResult.id }, data: { approvalId: approval.approvalId, approvalStatus: approval.status } });
  }
  return res.json({ message: 'Analysis complete.', analysis: analysisResult, requiresApproval: prob >= SUSPICIOUS_THRESHOLD, disclaimer: 'AI findings are assistive only. Doctor confirmation required.' });
}

async function confirmAnalysis(req, res) {
  if (!req.user.roles.some((r) => ['Admin', 'Doctor', 'Senior Doctor', 'Radiologist', 'Nurse'].includes(r))) throw new AppError('Only doctors or radiologists can confirm.', 403, 'FORBIDDEN');
  const analysis = await prisma.imageAnalysisResult.findUnique({ where: { id: req.params.id } });
  if (!analysis) throw new AppError('Analysis not found.', 404, 'NOT_FOUND');
  const confirmed = await prisma.imageAnalysisResult.update({ where: { id: req.params.id }, data: { isConfirmedByDoctor: true, confirmedByUser: req.user.userId, confirmedAt: new Date() } });
  return res.json({ message: 'Analysis confirmed.', analysis: confirmed });
}

async function listImages(req, res) {
  const { patientId, page = 1, limit = 20 } = req.query;
  const skip  = (parseInt(page) - 1) * parseInt(limit);
  const where = patientId ? { patientId } : {};
  const [images, total] = await Promise.all([
    prisma.medicalImage.findMany({ where, skip, take: parseInt(limit), include: { analysisResults: { orderBy: { createdAt: 'desc' }, take: 1 } }, orderBy: { createdAt: 'desc' } }),
    prisma.medicalImage.count({ where }),
  ]);
  return res.json({ data: images, pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) } });
}

async function getImage(req, res) {
  const image = await prisma.medicalImage.findUnique({ where: { id: req.params.id }, include: { analysisResults: { orderBy: { createdAt: 'desc' } } } });
  if (!image) throw new AppError('Image not found.', 404, 'NOT_FOUND');
  return res.json(image);
}

module.exports = {
  // V2
  studyUploadMiddleware, singleUploadMiddleware,
  createStudy, attachReport,
  listStudies, getStudy,
  retryExtraction, confirmExtraction, analyzeStudyImage,
  // Legacy
  uploadImage, analyzeImageById, confirmAnalysis, listImages, getImage,
};