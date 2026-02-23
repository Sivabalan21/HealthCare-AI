'use strict';

const express = require('express');
const multer = require('multer');
const path = require('path');
const { body, param, query } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAnyRole } = require('../middleware/auth.middleware');
const { queryKnowledge, uploadDocument, listDocuments, getQueryLogs, deactivateDocument } = require('../controllers/rag.controller');

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(process.env.UPLOAD_PATH || '/app/uploads', 'guidelines');
    require('fs').mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `guideline-${Date.now()}${ext}`);
  },
});

const upload = multer({ storage, limits: { fileSize: 20 * 1024 * 1024 } });

router.post('/query', requireAnyRole('Admin', 'Doctor', 'Senior Doctor'), [
  body('query').trim().notEmpty().withMessage('Query text required'),
  body('topK').optional().isInt({ min: 1, max: 20 }),
], validate, queryKnowledge);

router.post('/documents', requireAnyRole('Admin', 'Senior Doctor'),
  upload.single('file'), [
    body('title').trim().notEmpty().withMessage('Title required'),
    body('source').trim().notEmpty().withMessage('Source required'),
    body('category').optional().trim(),
  ], validate, uploadDocument);

router.get('/documents', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), [
  query('category').optional().trim(),
  query('page').optional().isInt({ min: 1 }),
], validate, listDocuments);

router.delete('/documents/:id', requireAnyRole('Admin', 'Senior Doctor'),
  [param('id').isUUID()], validate, deactivateDocument);

router.get('/query-logs', requireAnyRole('Admin', 'Doctor', 'Senior Doctor'), getQueryLogs);

module.exports = router;
