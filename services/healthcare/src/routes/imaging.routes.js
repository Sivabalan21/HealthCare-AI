'use strict';

const express = require('express');
const multer = require('multer');
const path = require('path');
const { body, param, query } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAnyRole } = require('../middleware/auth.middleware');
const { uploadImage, analyzeImageById, confirmAnalysis, listImages, getImage } = require('../controllers/imaging.controller');

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(process.env.UPLOAD_PATH || '/app/uploads', 'medical-images');
    require('fs').mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `img-${Date.now()}-${Math.random().toString(36).substring(2, 8)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: parseInt(process.env.MAX_FILE_SIZE_MB || '50') * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/dicom', 'image/dicom'];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error('Only image files are allowed'));
  },
});

router.post('/upload', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Radiologist'),
  upload.single('image'), [
    body('patientId').isUUID(),
    body('imageType').optional().isIn(['XRAY', 'MRI', 'CT', 'ULTRASOUND', 'MAMMOGRAM', 'PET', 'OTHER']),
  ], validate, uploadImage);

router.get('/images', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Radiologist'), [
  query('patientId').optional().isUUID(),
  query('page').optional().isInt({ min: 1 }),
], validate, listImages);

router.get('/images/:id', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Radiologist'),
  [param('id').isUUID()], validate, getImage);

router.post('/images/:id/analyze', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Radiologist'),
  [param('id').isUUID()], validate, analyzeImageById);

router.post('/analysis/:id/confirm', requireAnyRole('Doctor', 'Senior Doctor', 'Radiologist'),
  [param('id').isUUID()], validate, confirmAnalysis);

module.exports = router;
