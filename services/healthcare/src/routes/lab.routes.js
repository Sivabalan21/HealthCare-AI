'use strict';

const express = require('express');
const { body, param, query } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAnyRole } = require('../middleware/auth.middleware');
const { submitLabResult, listLabResults, getLabResult, upsertThreshold, listThresholds, resolveFlag } = require('../controllers/lab.controller');

const router = express.Router();

router.post('/results', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), [
  body('patientId').isUUID(),
  body('testName').trim().notEmpty().withMessage('Test name required'),
  body('value').isNumeric().withMessage('Numeric value required'),
  body('collectedAt').isISO8601().withMessage('Collection date required'),
], validate, submitLabResult);

router.get('/results', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Radiologist'), [
  query('page').optional().isInt({ min: 1 }),
  query('patientId').optional().isUUID(),
  query('severity').optional().isIn(['NORMAL', 'ABNORMAL', 'CRITICAL']),
], validate, listLabResults);

router.get('/results/:id', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Radiologist'),
  [param('id').isUUID()], validate, getLabResult);

router.post('/thresholds', requireAnyRole('Admin', 'Senior Doctor'), [
  body('testName').trim().notEmpty(),
  body('normalMin').optional().isNumeric(),
  body('normalMax').optional().isNumeric(),
  body('criticalMin').optional().isNumeric(),
  body('criticalMax').optional().isNumeric(),
], validate, upsertThreshold);

router.get('/thresholds', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), listThresholds);

router.patch('/flags/:id/resolve', requireAnyRole('Admin', 'Doctor', 'Senior Doctor'),
  [param('id').isUUID()], validate, resolveFlag);

module.exports = router;
