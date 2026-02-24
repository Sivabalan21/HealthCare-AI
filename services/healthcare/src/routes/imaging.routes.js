'use strict';

const express = require('express');
const multer  = require('multer');
const path    = require('path');
const { body, param, query } = require('express-validator');
const { validate }           = require('../middleware/validate');
const { requireAnyRole }     = require('../middleware/auth.middleware');
const ctrl                   = require('../controllers/imaging.controller');

const router = express.Router();
const IMAGING_ROLES = ['Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Radiologist'];
const REVIEW_ROLES  = ['Admin', 'Doctor', 'Senior Doctor', 'Radiologist', 'Nurse'];

// ─── V2: Radiology Studies ────────────────────────────────────────────────────

// Create study (images + optional report PDF)
router.post('/studies',
  requireAnyRole(...IMAGING_ROLES),
  ctrl.studyUploadMiddleware,
  [
    body('patientId').isUUID().withMessage('Valid patient UUID required'),
    body('modality').optional().isIn(['XRAY', 'MRI', 'CT', 'PET', 'MAMMOGRAM', 'ULTRASOUND', 'OTHER']),
    body('priority').optional().isIn(['STAT', 'URGENT', 'ROUTINE']),
  ],
  validate,
  ctrl.createStudy
);

router.get('/studies', requireAnyRole(...IMAGING_ROLES), [
  query('patientId').optional().isUUID(),
  query('modality').optional().isIn(['XRAY', 'MRI', 'CT', 'PET', 'MAMMOGRAM', 'ULTRASOUND', 'OTHER']),
  query('status').optional().isIn(['UPLOADED', 'REPORT_ATTACHED', 'AI_PROCESSING', 'AI_DONE', 'PENDING_REVIEW', 'CONFIRMED', 'REJECTED']),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
], validate, ctrl.listStudies);

router.get('/studies/:id', requireAnyRole(...IMAGING_ROLES), [param('id').isUUID()], validate, ctrl.getStudy);

// Attach radiology report PDF to existing study
router.post('/studies/:id/attach-report',
  requireAnyRole(...IMAGING_ROLES),
  (req, res, next) => {
    // inline single PDF upload
    const multerSingle = require('multer')({
      storage: require('multer').diskStorage({
        destination: (r, f, cb) => { const d = require('path').join(process.env.UPLOAD_PATH || '/app/uploads', 'radiology'); require('fs').mkdirSync(d, { recursive: true }); cb(null, d); },
        filename: (r, f, cb) => { cb(null, `rep-${Date.now()}.pdf`); },
      }),
      limits: { fileSize: 50 * 1024 * 1024 },
      fileFilter: (r, f, cb) => { cb(null, f.mimetype === 'application/pdf' || f.mimetype.startsWith('image/')); },
    }).single('report');
    multerSingle(req, res, next);
  },
  [param('id').isUUID()], validate,
  ctrl.attachReport
);

router.post('/studies/:id/retry-extraction', requireAnyRole(...REVIEW_ROLES), [param('id').isUUID()], validate, ctrl.retryExtraction);
router.post('/studies/:id/analyze-image',    requireAnyRole(...REVIEW_ROLES), [param('id').isUUID()], validate, ctrl.analyzeStudyImage);

// Confirm extraction
router.patch('/extractions/:id/confirm', requireAnyRole(...REVIEW_ROLES), [
  param('id').isUUID(),
  body('radiologistNotes').optional().isString(),
  body('overriddenRiskLevel').optional().isIn(['LOW', 'MODERATE', 'HIGH', 'CRITICAL']),
], validate, ctrl.confirmExtraction);

// ─── Legacy endpoints ─────────────────────────────────────────────────────────
const legacyStorage = multer.diskStorage({
  destination: (req, file, cb) => { const d = path.join(process.env.UPLOAD_PATH || '/app/uploads', 'medical-images'); require('fs').mkdirSync(d, { recursive: true }); cb(null, d); },
  filename:    (req, file, cb) => { cb(null, `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${path.extname(file.originalname)}`); },
});
const legacyUpload = multer({ storage: legacyStorage, limits: { fileSize: 50 * 1024 * 1024 }, fileFilter: (r, f, cb) => { const ok = ['image/jpeg','image/png','image/webp','application/dicom','image/dicom']; cb(null, ok.includes(f.mimetype)); } });

router.post('/upload', requireAnyRole(...IMAGING_ROLES), legacyUpload.single('image'), [body('patientId').isUUID(), body('imageType').optional().isIn(['XRAY','MRI','CT','ULTRASOUND','MAMMOGRAM','PET','OTHER'])], validate, ctrl.uploadImage);
router.get('/images',                   requireAnyRole(...IMAGING_ROLES),  ctrl.listImages);
router.get('/images/:id',               requireAnyRole(...IMAGING_ROLES),  [param('id').isUUID()], validate, ctrl.getImage);
router.post('/images/:id/analyze',      requireAnyRole(...REVIEW_ROLES),   [param('id').isUUID()], validate, ctrl.analyzeImageById);
router.post('/analysis/:id/confirm',    requireAnyRole(...REVIEW_ROLES),   [param('id').isUUID()], validate, ctrl.confirmAnalysis);

module.exports = router;