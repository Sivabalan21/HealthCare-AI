'use strict';

const express = require('express');
const { body, param, query } = require('express-validator');
const { validate }           = require('../middleware/validate');
const { requireAnyRole }     = require('../middleware/auth.middleware');
const ctrl                   = require('../controllers/lab.controller');

const router = express.Router();
const CLINICAL_ROLES = ['Admin', 'Doctor', 'Senior Doctor', 'Nurse'];
const DOCTOR_ROLES   = ['Admin', 'Doctor', 'Senior Doctor'];

// ─── Catalog ──────────────────────────────────────────────────────────────────
router.get('/catalog',            requireAnyRole(...CLINICAL_ROLES), ctrl.listCatalog);
router.get('/catalog/categories', requireAnyRole(...CLINICAL_ROLES), ctrl.listCategories);
router.post('/catalog',           requireAnyRole('Admin', 'Senior Doctor'), [
  body('testCode').trim().notEmpty(),
  body('testName').trim().notEmpty(),
  body('category').trim().notEmpty(),
  body('normalMin').optional().isNumeric(),
  body('normalMax').optional().isNumeric(),
  body('criticalMin').optional().isNumeric(),
  body('criticalMax').optional().isNumeric(),
], validate, ctrl.upsertCatalogEntry);

// ─── Lab Reports (V2) ─────────────────────────────────────────────────────────
router.post('/reports/upload',
  requireAnyRole(...CLINICAL_ROLES),
  ctrl.labUploadMiddleware,
  [
    body('patientId').isUUID().withMessage('Valid patient UUID required'),
    body('consultationId').optional().isUUID(),
    body('reportDate').optional().isISO8601(),
  ],
  validate,
  ctrl.uploadLabReport
);

router.get('/reports', requireAnyRole(...CLINICAL_ROLES), [
  query('patientId').optional().isUUID(),
  query('status').optional().isIn(['PENDING_REVIEW', 'REVIEWED', 'CONFIRMED', 'REJECTED']),
  query('extractionStatus').optional().isIn(['PENDING', 'PROCESSING', 'DONE', 'FAILED', 'SKIPPED']),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
], validate, ctrl.listReports);

router.get('/reports/:id',
  requireAnyRole(...CLINICAL_ROLES),
  [param('id').isUUID()], validate,
  ctrl.getReport
);

router.post('/reports/:id/retry-extraction',
  requireAnyRole(...DOCTOR_ROLES),
  [param('id').isUUID()], validate,
  ctrl.retryExtraction
);

router.post('/reports/:id/confirm',
  requireAnyRole(...DOCTOR_ROLES),
  [param('id').isUUID()], validate,
  ctrl.confirmReport
);

// ─── Result Items ─────────────────────────────────────────────────────────────
router.post('/reports/:reportId/items',
  requireAnyRole(...CLINICAL_ROLES),
  [
    param('reportId').isUUID(),
    body('testName').trim().notEmpty(),
    body('valueText').notEmpty(),
  ],
  validate,
  ctrl.addResultItem
);

router.patch('/reports/:reportId/items/:itemId',
  requireAnyRole(...CLINICAL_ROLES),
  [param('reportId').isUUID(), param('itemId').isUUID()],
  validate,
  ctrl.reviewResultItem
);

router.delete('/reports/:reportId/items/:itemId',
  requireAnyRole(...DOCTOR_ROLES),
  [param('reportId').isUUID(), param('itemId').isUUID()],
  validate,
  ctrl.deleteResultItem
);

// ─── Legacy endpoints (kept for backward compat) ──────────────────────────────
router.post('/results', requireAnyRole(...CLINICAL_ROLES), [
  body('patientId').isUUID(),
  body('testName').trim().notEmpty(),
  body('value').isNumeric(),
  body('collectedAt').isISO8601(),
], validate, ctrl.submitLabResult);

router.get('/results',    requireAnyRole(...CLINICAL_ROLES, 'Radiologist'), ctrl.listLabResults);
router.get('/results/:id',requireAnyRole(...CLINICAL_ROLES, 'Radiologist'), [param('id').isUUID()], validate, ctrl.getLabResult);

router.post('/thresholds', requireAnyRole('Admin', 'Senior Doctor'), [
  body('testName').trim().notEmpty(),
  body('normalMin').optional().isNumeric(),
  body('normalMax').optional().isNumeric(),
  body('criticalMin').optional().isNumeric(),
  body('criticalMax').optional().isNumeric(),
], validate, ctrl.upsertThreshold);

router.get('/thresholds',    requireAnyRole(...CLINICAL_ROLES), ctrl.listThresholds);
router.patch('/flags/:id/resolve', requireAnyRole(...DOCTOR_ROLES), [param('id').isUUID()], validate, ctrl.resolveFlag);

module.exports = router;
