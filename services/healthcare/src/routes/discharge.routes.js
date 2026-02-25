'use strict';

const express = require('express');
const { query, body, param } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAnyRole } = require('../middleware/auth.middleware');
const { generateSummary, createFollowUp } = require('../controllers/discharge.controller');

const router = express.Router();

const DISCHARGE_ROLES = ['Admin', 'Doctor', 'Senior Doctor', 'Nurse'];

router.get('/summary/:patientId',
  requireAnyRole(...DISCHARGE_ROLES),
  [
    param('patientId').notEmpty().withMessage('Patient ID required'),
    query('admissionDate').optional().isISO8601(),
    query('dischargeDate').optional().isISO8601(),
  ],
  validate,
  generateSummary
);

router.post('/follow-up',
  requireAnyRole(...DISCHARGE_ROLES),
  [
    body('patientId').notEmpty().withMessage('Patient ID required'),
    body('followUpDate').isISO8601().withMessage('Valid follow-up date required'),
    body('doctorUserId').optional().isString(),
    body('reason').optional().trim(),
  ],
  validate,
  createFollowUp
);

module.exports = router;