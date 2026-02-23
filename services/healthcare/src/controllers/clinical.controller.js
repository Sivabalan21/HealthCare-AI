'use strict';

const { prisma } = require('../utils/prisma');
const { AppError } = require('../middleware/errorHandler');
const { transcribeAudio, suggestICDCodes } = require('../services/ai.service');
const logger = require('../utils/logger');

/**
 * POST /api/clinical/consultations
 */
async function createConsultation(req, res) {
  const { patientId, consultedAt, chiefComplaint } = req.body;

  const patient = await prisma.patient.findFirst({ where: { id: patientId, isDeleted: false } });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');

  const consultation = await prisma.consultation.create({
    data: {
      patientId,
      doctorUserId: req.user.userId,
      consultedAt: consultedAt ? new Date(consultedAt) : new Date(),
      chiefComplaint,
      status: 'IN_PROGRESS',
    },
  });

  logger.info('Consultation created', { consultationId: consultation.id, patientId, doctor: req.user.userId });
  return res.status(201).json({ message: 'Consultation started.', consultation });
}

/**
 * GET /api/clinical/consultations
 */
async function listConsultations(req, res) {
  const { patientId, page = 1, limit = 20, status } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const where = {};
  if (patientId) where.patientId = patientId;
  if (status) where.status = status;
  // Non-admin doctors only see their own consultations
  if (!req.user.roles.includes('Admin') && !req.user.roles.includes('Senior Doctor')) {
    where.doctorUserId = req.user.userId;
  }

  const [items, total] = await Promise.all([
    prisma.consultation.findMany({
      where,
      skip,
      take: parseInt(limit),
      include: { clinicalNotes: { select: { id: true, isConfirmedByDoctor: true, version: true } } },
      orderBy: { consultedAt: 'desc' },
    }),
    prisma.consultation.count({ where }),
  ]);

  return res.json({
    data: items,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) },
  });
}

/**
 * POST /api/clinical/consultations/:id/notes
 */
async function createOrUpdateNote(req, res) {
  const { subjective, objective, assessment, plan } = req.body;
  const { id: consultationId } = req.params;

  const consultation = await prisma.consultation.findUnique({ where: { id: consultationId } });
  if (!consultation) throw new AppError('Consultation not found.', 404, 'NOT_FOUND');

  // Check if a note already exists — update it
  const existing = await prisma.clinicalNote.findFirst({ where: { consultationId } });

  if (existing) {
    // Save version snapshot before update
    await prisma.noteVersion.create({
      data: {
        clinicalNoteId: existing.id,
        version: existing.version,
        snapshot: {
          subjective: existing.subjective,
          objective: existing.objective,
          assessment: existing.assessment,
          plan: existing.plan,
        },
        savedByUser: req.user.userId,
      },
    });

    const updated = await prisma.clinicalNote.update({
      where: { id: existing.id },
      data: {
        subjective,
        objective,
        assessment,
        plan,
        isConfirmedByDoctor: false, // Reset confirmation on edit
        version: { increment: 1 },
      },
      include: { diagnosisCodes: true },
    });

    return res.json({ message: 'Note updated.', note: updated });
  }

  const note = await prisma.clinicalNote.create({
    data: {
      consultationId,
      subjective,
      objective,
      assessment,
      plan,
      version: 1,
    },
    include: { diagnosisCodes: true },
  });

  return res.status(201).json({ message: 'Note created.', note });
}

/**
 * POST /api/clinical/consultations/:id/notes/transcribe
 * Transcribes audio and populates note fields
 */
async function transcribeNote(req, res) {
  const { audioBase64, mimeType } = req.body;
  if (!audioBase64) throw new AppError('Audio data required.', 400, 'MISSING_AUDIO');

  const consultation = await prisma.consultation.findUnique({ where: { id: req.params.id } });
  if (!consultation) throw new AppError('Consultation not found.', 404, 'NOT_FOUND');

  const result = await transcribeAudio(audioBase64, mimeType || 'audio/webm');

  // Log AI output
  await prisma.aiRecommendationLog.create({
    data: {
      consultationId: req.params.id,
      module: 'TRANSCRIPTION',
      inputSummary: `Audio transcription request (${mimeType})`,
      aiOutput: result.data || { error: result.error },
      modelUsed: result.data?.model_used || 'unknown',
    },
  });

  if (!result.success) {
    return res.status(502).json({ error: 'Transcription failed.', detail: result.error });
  }

  return res.json({
    transcript: result.data.transcript,
    parsedSOAP: result.data.soap || null,
    source: result.data.source || 'ai',
  });
}

/**
 * POST /api/clinical/consultations/:id/notes/confirm
 * Doctor confirms the SOAP note
 */
async function confirmNote(req, res) {
  if (!req.user.roles.some((r) => ['Doctor', 'Senior Doctor'].includes(r))) {
    throw new AppError('Only doctors can confirm clinical notes.', 403, 'FORBIDDEN');
  }

  const note = await prisma.clinicalNote.findFirst({ where: { consultationId: req.params.id } });
  if (!note) throw new AppError('Note not found.', 404, 'NOT_FOUND');

  const confirmed = await prisma.clinicalNote.update({
    where: { id: note.id },
    data: {
      isConfirmedByDoctor: true,
      confirmedAt: new Date(),
      confirmedByUser: req.user.userId,
    },
  });

  await prisma.consultation.update({
    where: { id: req.params.id },
    data: { status: 'COMPLETED' },
  });

  logger.info('Note confirmed by doctor', { noteId: note.id, doctor: req.user.userId });
  return res.json({ message: 'Note confirmed.', note: confirmed });
}

/**
 * POST /api/clinical/consultations/:id/icd-suggest
 * AI ICD code suggestion (assistive only — doctor must confirm)
 */
async function suggestICD(req, res) {
  const { clinicalText } = req.body;
  if (!clinicalText) throw new AppError('Clinical text required.', 400, 'MISSING_TEXT');

  const result = await suggestICDCodes(clinicalText);

  await prisma.aiRecommendationLog.create({
    data: {
      consultationId: req.params.id,
      module: 'ICD_SUGGESTION',
      inputSummary: `ICD suggestion for text (${clinicalText.substring(0, 100)}...)`,
      aiOutput: result.data || { error: result.error },
      modelUsed: result.data?.model_used || 'unknown',
    },
  });

  if (!result.success) {
    return res.status(502).json({ error: 'ICD suggestion failed.', detail: result.error });
  }

  return res.json({
    suggestions: result.data.suggestions || [],
    disclaimer: 'AI suggestions are assistive only. Doctor confirmation required before saving.',
  });
}

/**
 * POST /api/clinical/consultations/:id/diagnoses
 * Save confirmed diagnosis codes (doctor action)
 */
async function saveDiagnosis(req, res) {
  const { codes } = req.body; // [{ icdCode, description, isPrimary, isAiSuggested }]

  const note = await prisma.clinicalNote.findFirst({ where: { consultationId: req.params.id } });
  if (!note) throw new AppError('Clinical note not found for this consultation.', 404, 'NOT_FOUND');

  const created = await Promise.all(
    codes.map((c) =>
      prisma.diagnosisCode.create({
        data: {
          clinicalNoteId: note.id,
          icdCode: c.icdCode,
          description: c.description,
          isPrimary: c.isPrimary || false,
          isAiSuggested: c.isAiSuggested || false,
          confirmedByDoc: true,
        },
      })
    )
  );

  return res.status(201).json({ message: 'Diagnoses saved.', diagnoses: created });
}

/**
 * POST /api/clinical/consultations/:id/prescriptions
 */
async function addPrescription(req, res) {
  if (!req.user.roles.some((r) => ['Doctor', 'Senior Doctor'].includes(r))) {
    throw new AppError('Only doctors can prescribe medications.', 403, 'FORBIDDEN');
  }

  const { medicationName, dosage, frequency, duration, instructions } = req.body;

  const consultation = await prisma.consultation.findUnique({ where: { id: req.params.id } });
  if (!consultation) throw new AppError('Consultation not found.', 404, 'NOT_FOUND');

  const prescription = await prisma.prescription.create({
    data: {
      consultationId: req.params.id,
      medicationName,
      dosage,
      frequency,
      duration,
      instructions,
      doctorUserId: req.user.userId,
    },
  });

  return res.status(201).json({ message: 'Prescription added.', prescription });
}

/**
 * GET /api/clinical/consultations/:id
 */
async function getConsultation(req, res) {
  const consultation = await prisma.consultation.findUnique({
    where: { id: req.params.id },
    include: {
      clinicalNotes: { include: { diagnosisCodes: true } },
      prescriptions: true,
      aiLogs: { orderBy: { createdAt: 'desc' }, take: 20 },
    },
  });

  if (!consultation) throw new AppError('Consultation not found.', 404, 'NOT_FOUND');
  return res.json(consultation);
}

module.exports = {
  createConsultation, listConsultations, createOrUpdateNote, transcribeNote,
  confirmNote, suggestICD, saveDiagnosis, addPrescription, getConsultation,
};
