'use strict';

const express = require('express');
const { body, param, query } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAnyRole } = require('../middleware/auth.middleware');
const {
  createConsultation, listConsultations, createOrUpdateNote, transcribeNote,
  confirmNote, suggestICD, saveDiagnosis, addPrescription, getConsultation,
  getPatientSummary,
} = require('../controllers/clinical.controller');

const router = express.Router();

router.post('/consultations', requireAnyRole('Doctor', 'Senior Doctor'), [
  body('patientId').isUUID().withMessage('Valid patient ID required'),
  body('consultedAt').optional().isISO8601(),
  body('chiefComplaint').optional().trim(),
], validate, createConsultation);

router.get('/consultations', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), [
  query('page').optional().isInt({ min: 1 }),
  query('patientId').optional().isUUID(),
], validate, listConsultations);

router.get('/consultations/:id', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'),
  [param('id').isUUID()], validate, getConsultation);

router.post('/consultations/:id/notes', requireAnyRole('Doctor', 'Senior Doctor', 'Nurse'), [
  param('id').isUUID(),
  body('subjective').optional().trim(),
  body('objective').optional().trim(),
  body('assessment').optional().trim(),
  body('plan').optional().trim(),
  body('doctorNotes').optional().trim(),
  body('appointmentId').optional().isUUID(),
], validate, createOrUpdateNote);

router.post('/consultations/:id/notes/transcribe', requireAnyRole('Doctor', 'Senior Doctor', 'Nurse'), [
  param('id').isUUID(),
  body('audioBase64').notEmpty().withMessage('Audio data required'),
  body('mimeType').optional().trim(),
], validate, transcribeNote);

router.post('/consultations/:id/notes/confirm', requireAnyRole('Doctor', 'Senior Doctor'),
  [param('id').isUUID()], validate, confirmNote);

router.post('/consultations/:id/icd-suggest', requireAnyRole('Doctor', 'Senior Doctor'), [
  param('id').isUUID(),
  body('clinicalText').trim().notEmpty().withMessage('Clinical text required'),
], validate, suggestICD);

router.post('/consultations/:id/diagnoses', requireAnyRole('Doctor', 'Senior Doctor'), [
  param('id').isUUID(),
  body('codes').isArray({ min: 1 }).withMessage('At least one diagnosis code required'),
  body('codes.*.icdCode').notEmpty(),
  body('codes.*.description').notEmpty(),
], validate, saveDiagnosis);

router.post('/consultations/:id/prescriptions', requireAnyRole('Doctor', 'Senior Doctor'), [
  param('id').isUUID(),
  body('medicationName').trim().notEmpty().withMessage('Medication name required'),
  body('dosage').trim().notEmpty(),
  body('frequency').trim().notEmpty(),
  body('duration').trim().notEmpty(),
], validate, addPrescription);

router.get('/summary/:patientId', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'),
  [param('patientId').notEmpty()], validate, getPatientSummary);

module.exports = router;