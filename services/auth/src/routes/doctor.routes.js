'use strict';

const express = require('express');
const { body, param, query } = require('express-validator');
const { validate } = require('../middleware/validate');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');
const { listDoctors, getDoctorProfile, upsertDoctorProfile, setAvailability, getAvailability } = require('../controllers/doctor.controller');

const router = express.Router();
router.use(authenticate);

// List all doctors (any authenticated user — needed for appointment booking)
router.get('/', [
  query('specialty').optional().trim(),
  query('accepting').optional().isBoolean(),
  query('search').optional().trim(),
], validate, listDoctors);

// Get a doctor's full profile
router.get('/:userId', [param('userId').isUUID()], validate, getDoctorProfile);

// Get a doctor's weekly availability
router.get('/:userId/availability', [param('userId').isUUID()], validate, getAvailability);

// Create/update doctor profile
router.put('/:userId/profile', [
  param('userId').isUUID(),
  body('specialty').notEmpty().withMessage('Specialty is required'),
  body('consultationFee').optional().isFloat({ min: 0 }),
  body('consultationDurationMinutes').optional().isInt({ min: 5, max: 120 }),
], validate, upsertDoctorProfile);

// Set weekly availability
router.put('/:userId/availability', [
  param('userId').isUUID(),
  body('availability').isArray().withMessage('availability must be an array'),
  body('availability.*.dayOfWeek').isInt({ min: 0, max: 6 }),
  body('availability.*.startTime').matches(/^\d{2}:\d{2}$/),
  body('availability.*.endTime').matches(/^\d{2}:\d{2}$/),
], validate, setAvailability);

module.exports = router;