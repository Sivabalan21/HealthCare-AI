'use strict';

const express = require('express');
const multer = require('multer');
const path = require('path');
const { body, param, query } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAnyRole } = require('../middleware/auth.middleware');
const {
  createPatient, listPatients, getPatient, updatePatient, deletePatient,
  addAllergy, deleteAllergy,
  addChronicCondition, updateChronicCondition, deleteChronicCondition,
  addInsurance, updateInsurance, deleteInsurance,
  uploadDocument, getPatientHistory,
} = require('../controllers/patient.controller');

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadPath = process.env.UPLOAD_PATH || './uploads';
    const dir = path.join(uploadPath, 'patient-docs');
    require('fs').mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${req.params.id}-${Date.now()}${ext}`);
  },
});

const upload = multer({ storage, limits: { fileSize: 50 * 1024 * 1024 } });

// Patient CRUD
router.post('/', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), [
  body('firstName').trim().notEmpty(),
  body('lastName').trim().notEmpty(),
  body('dob').isISO8601(),
  body('gender').isIn(['MALE', 'FEMALE', 'OTHER']),
], validate, createPatient);

router.get('/', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Billing', 'Radiologist'), listPatients);
router.get('/:id', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Billing', 'Radiologist'), [param('id').isUUID()], validate, getPatient);
router.put('/:id', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), [param('id').isUUID()], validate, updatePatient);
router.delete('/:id', requireAnyRole('Admin', 'Senior Doctor'), [param('id').isUUID()], validate, deletePatient);

// Allergies
router.post('/:id/allergies', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), [
  param('id').isUUID(),
  body('allergen').trim().notEmpty(),
], validate, addAllergy);
router.delete('/:id/allergies/:allergyId', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), [
  param('id').isUUID(), param('allergyId').isUUID(),
], validate, deleteAllergy);

// Chronic Conditions
router.post('/:id/conditions', requireAnyRole('Admin', 'Doctor', 'Senior Doctor'), [
  param('id').isUUID(),
  body('name').trim().notEmpty(),
], validate, addChronicCondition);
router.put('/:id/conditions/:conditionId', requireAnyRole('Admin', 'Doctor', 'Senior Doctor'), [
  param('id').isUUID(), param('conditionId').isUUID(),
], validate, updateChronicCondition);
router.delete('/:id/conditions/:conditionId', requireAnyRole('Admin', 'Doctor', 'Senior Doctor'), [
  param('id').isUUID(), param('conditionId').isUUID(),
], validate, deleteChronicCondition);

// Insurance
router.post('/:id/insurance', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Billing'), [
  param('id').isUUID(),
  body('provider').trim().notEmpty(),
  body('policyNumber').trim().notEmpty(),
], validate, addInsurance);
router.put('/:id/insurance/:insuranceId', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Billing'), [
  param('id').isUUID(), param('insuranceId').isUUID(),
], validate, updateInsurance);
router.delete('/:id/insurance/:insuranceId', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Billing'), [
  param('id').isUUID(), param('insuranceId').isUUID(),
], validate, deleteInsurance);

// Documents & History
router.post('/:id/documents', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Radiologist'), upload.single('file'), uploadDocument);
router.get('/:id/history', requireAnyRole('Admin', 'Doctor', 'Senior Doctor'), [param('id').isUUID()], validate, getPatientHistory);

module.exports = router;