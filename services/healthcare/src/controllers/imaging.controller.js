'use strict';

const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { prisma } = require('../utils/prisma');
const { AppError } = require('../middleware/errorHandler');
const { analyzeImage } = require('../services/ai.service');
const { requestApproval, getRoleIds } = require('../services/approvals.service');
const logger = require('../utils/logger');

const SUSPICIOUS_THRESHOLD = parseFloat(process.env.IMAGE_SUSPICIOUS_PROBABILITY_THRESHOLD || '0.75');

/**
 * POST /api/imaging/upload
 */
async function uploadImage(req, res) {
  if (!req.file) throw new AppError('No image file uploaded.', 400, 'NO_FILE');

  const { patientId, imageType, bodyPart, studyDate, notes } = req.body;

  const patient = await prisma.patient.findFirst({ where: { id: patientId, isDeleted: false } });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');

  const image = await prisma.medicalImage.create({
    data: {
      patientId,
      uploadedByUser: req.user.userId,
      imageType: imageType || 'XRAY',
      bodyPart,
      fileName: req.file.originalname,
      filePath: req.file.path,
      mimeType: req.file.mimetype,
      fileSizeBytes: req.file.size,
      studyDate: studyDate ? new Date(studyDate) : undefined,
      notes,
    },
  });

  logger.info('Medical image uploaded', { imageId: image.id, patientId, uploadedBy: req.user.userId });
  return res.status(201).json({ message: 'Image uploaded.', image });
}

/**
 * POST /api/imaging/:id/analyze
 * Run AI analysis via MedGemma
 */
async function analyzeImageById(req, res) {
  const image = await prisma.medicalImage.findUnique({ where: { id: req.params.id } });
  if (!image) throw new AppError('Image not found.', 404, 'NOT_FOUND');

  // Read image and encode to base64
  let imageBase64;
  try {
    const imgBuffer = fs.readFileSync(image.filePath);
    imageBase64 = imgBuffer.toString('base64');
  } catch (err) {
    throw new AppError('Could not read image file.', 500, 'FILE_READ_ERROR');
  }

  const result = await analyzeImage(imageBase64, image.imageType, image.bodyPart);

  if (!result.success) {
    return res.status(502).json({ error: 'Image analysis failed.', detail: result.error });
  }

  const suspiciousProbability = result.data.suspicious_probability || 0;

  const analysisResult = await prisma.imageAnalysisResult.create({
    data: {
      medicalImageId: image.id,
      analysisType: result.data.analysis_type || 'GENERAL',
      suspiciousProbability,
      findings: result.data.findings || {},
      recommendations: result.data.recommendations,
      modelUsed: result.data.model_used || 'medgemma',
    },
  });

  // Trigger approval if high risk
  if (suspiciousProbability >= SUSPICIOUS_THRESHOLD) {
    logger.warn('High-risk image finding - triggering approval', {
      imageId: image.id,
      suspiciousProbability,
    });

    const roleIds = await getRoleIds(['Senior Doctor', 'Radiologist']);
    const approval = await requestApproval({
      entityType: 'MEDICAL_IMAGE_HIGH_RISK',
      entityReferenceId: analysisResult.id,
      requiredRoleIds: roleIds,
      requestedByRole: req.user.roles[0] || 'Doctor',
      initiatedByUserId: req.user.userId,
    });

    await prisma.imageAnalysisResult.update({
      where: { id: analysisResult.id },
      data: { approvalId: approval.approvalId, approvalStatus: approval.status },
    });
  }

  return res.json({
    message: 'Analysis complete.',
    analysis: analysisResult,
    requiresApproval: suspiciousProbability >= SUSPICIOUS_THRESHOLD,
    disclaimer: 'AI findings are assistive only. Doctor confirmation required.',
  });
}

/**
 * POST /api/imaging/:id/confirm
 * Doctor confirms or overrides AI findings
 */
async function confirmAnalysis(req, res) {
  if (!req.user.roles.some((r) => ['Doctor', 'Senior Doctor', 'Radiologist'].includes(r))) {
    throw new AppError('Only doctors or radiologists can confirm image analysis.', 403, 'FORBIDDEN');
  }

  const analysis = await prisma.imageAnalysisResult.findUnique({ where: { id: req.params.id } });
  if (!analysis) throw new AppError('Analysis result not found.', 404, 'NOT_FOUND');

  const confirmed = await prisma.imageAnalysisResult.update({
    where: { id: req.params.id },
    data: {
      isConfirmedByDoctor: true,
      confirmedByUser: req.user.userId,
      confirmedAt: new Date(),
    },
  });

  logger.info('Image analysis confirmed', { analysisId: req.params.id, confirmedBy: req.user.userId });
  return res.json({ message: 'Analysis confirmed.', analysis: confirmed });
}

/**
 * GET /api/imaging/images
 */
async function listImages(req, res) {
  const { patientId, page = 1, limit = 20 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const where = patientId ? { patientId } : {};

  const [images, total] = await Promise.all([
    prisma.medicalImage.findMany({
      where,
      skip,
      take: parseInt(limit),
      include: { analysisResults: { orderBy: { createdAt: 'desc' }, take: 1 } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.medicalImage.count({ where }),
  ]);

  return res.json({
    data: images,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) },
  });
}

/**
 * GET /api/imaging/images/:id
 */
async function getImage(req, res) {
  const image = await prisma.medicalImage.findUnique({
    where: { id: req.params.id },
    include: { analysisResults: { orderBy: { createdAt: 'desc' } } },
  });
  if (!image) throw new AppError('Image not found.', 404, 'NOT_FOUND');
  return res.json(image);
}

module.exports = { uploadImage, analyzeImageById, confirmAnalysis, listImages, getImage };
