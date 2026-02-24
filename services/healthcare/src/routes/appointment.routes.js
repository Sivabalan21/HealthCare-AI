'use strict';

const express = require('express');
const { body, param, query } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAnyRole } = require('../middleware/auth.middleware');
const {
  createAppointment, listAppointments, getAppointment,
  rescheduleAppointment, cancelAppointment, recordAttendance,
  createTimeSlot, getTimeSlots, addToWaitlist,
  listDoctorsForBooking, getDoctorSlots, recommendDoctors,
} = require('../controllers/appointment.controller');

const router = express.Router();

// ── Doctor listing & smart scheduling ────────────────────────────────────────
router.get('/doctors', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), listDoctorsForBooking);

router.get('/doctors/:doctorUserId/slots', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), [
  param('doctorUserId').notEmpty(),
  query('date').matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('date must be YYYY-MM-DD'),
], validate, getDoctorSlots);

router.post('/recommend-doctors', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), [
  body('reason').optional().trim(),
  body('patientId').optional().isUUID(),
], validate, recommendDoctors);

// ── Slots (manual) ────────────────────────────────────────────────────────────
router.post('/slots', requireAnyRole('Admin', 'Doctor', 'Senior Doctor'), [
  body('doctorUserId').notEmpty().withMessage('Doctor user ID required'),
  body('date').isISO8601().withMessage('Valid date required'),
  body('startTime').isISO8601(),
  body('endTime').isISO8601(),
], validate, createTimeSlot);

router.get('/slots', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), getTimeSlots);

router.post('/waitlist', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), [
  body('patientId').isUUID(),
  body('doctorUserId').notEmpty(),
  body('requestedDate').isISO8601(),
], validate, addToWaitlist);

router.post('/', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), [
  body('patientId').isUUID().withMessage('Valid patient ID required'),
  body('doctorUserId').notEmpty().withMessage('Doctor user ID required'),
  body('scheduledAt').isISO8601().withMessage('Valid scheduled time required'),
  body('durationMinutes').optional().isInt({ min: 5, max: 480 }),
  body('type').optional().isIn(['CONSULTATION', 'FOLLOW_UP', 'EMERGENCY', 'PROCEDURE', 'CHECKUP']),
], validate, createAppointment);

router.get('/', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse', 'Billing'), [
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('status').optional().isIn(['SCHEDULED', 'CONFIRMED', 'RESCHEDULED', 'CANCELLED', 'COMPLETED', 'NO_SHOW']),
], validate, listAppointments);

router.get('/:id', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'),
  [param('id').isUUID()], validate, getAppointment);

router.patch('/:id/reschedule', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), [
  param('id').isUUID(),
  body('scheduledAt').isISO8601().withMessage('New scheduled time required'),
], validate, rescheduleAppointment);

router.patch('/:id/cancel', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), [
  param('id').isUUID(),
  body('reason').optional().trim(),
], validate, cancelAppointment);

router.post('/:id/attendance', requireAnyRole('Admin', 'Doctor', 'Senior Doctor', 'Nurse'), [
  param('id').isUUID(),
  body('status').isIn(['CHECKED_IN', 'CHECKED_OUT', 'NO_SHOW', 'COMPLETED']).withMessage('Valid status required'),
], validate, recordAttendance);

module.exports = router;