'use strict';

const { prisma } = require('../utils/prisma');
const { AppError } = require('../middleware/errorHandler');
const { computeNoShowRisk } = require('../services/ai.service');
const { decryptPatient } = require('../utils/encryption');
const logger = require('../utils/logger');

/**
 * POST /api/appointments
 */
async function createAppointment(req, res) {
  const { patientId, doctorUserId, scheduledAt, durationMinutes, type, reason, timeSlotId } = req.body;

  // Verify patient exists
  const patient = await prisma.patient.findFirst({ where: { id: patientId, isDeleted: false } });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');

  // Check for conflicting appointments
  const start = new Date(scheduledAt);
  const end = new Date(start.getTime() + (durationMinutes || 30) * 60 * 1000);

  const conflict = await prisma.appointment.findFirst({
    where: {
      doctorUserId,
      status: { in: ['SCHEDULED', 'CONFIRMED'] },
      AND: [
        { scheduledAt: { lt: end } },
        {
          scheduledAt: {
            gt: new Date(start.getTime() - (durationMinutes || 30) * 60 * 1000),
          },
        },
      ],
    },
  });

  if (conflict) throw new AppError('Doctor has a conflicting appointment at this time.', 409, 'CONFLICT');

  const appointment = await prisma.appointment.create({
    data: {
      patientId,
      doctorUserId,
      timeSlotId,
      scheduledAt: start,
      durationMinutes: durationMinutes || 30,
      type: type || 'CONSULTATION',
      reason,
      status: 'SCHEDULED',
    },
  });

  // Mark time slot as unavailable
  if (timeSlotId) {
    await prisma.timeSlot.update({ where: { id: timeSlotId }, data: { isAvailable: false } });
  }

  // Compute AI no-show risk (async, non-blocking)
  const decPat = decryptPatient(patient);
  computeNoShowRisk({
    appointmentId: appointment.id,
    scheduledAt: start,
    patientAge: decPat.dob ? Math.floor((Date.now() - new Date(decPat.dob)) / 31536000000) : null,
    appointmentType: type,
    doctorUserId,
  }).then(async (result) => {
    if (result.success && result.data) {
      await prisma.noShowRiskScore.create({
        data: {
          appointmentId: appointment.id,
          score: result.data.score || 0,
          factors: result.data.factors || {},
          aiModelVersion: result.data.model_version || 'v1',
        },
      }).catch((e) => logger.error('Failed to save no-show score:', { error: e.message }));
    }
  });

  logger.info('Appointment created', { appointmentId: appointment.id, patientId, doctorUserId });
  return res.status(201).json({ message: 'Appointment created.', appointment });
}

/**
 * GET /api/appointments
 */
async function listAppointments(req, res) {
  const { page = 1, limit = 20, doctorUserId, patientId, status, date } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const where = {};
  if (doctorUserId) where.doctorUserId = doctorUserId;
  if (patientId) where.patientId = patientId;
  if (status) where.status = status;
  if (date) {
    const d = new Date(date);
    where.scheduledAt = {
      gte: new Date(d.setHours(0, 0, 0, 0)),
      lt: new Date(d.setHours(23, 59, 59, 999)),
    };
  }

  const [appointments, total] = await Promise.all([
    prisma.appointment.findMany({
      where,
      skip,
      take: parseInt(limit),
      include: { noShowRiskScore: true, attendanceRecord: true },
      orderBy: { scheduledAt: 'asc' },
    }),
    prisma.appointment.count({ where }),
  ]);

  return res.json({
    data: appointments,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) },
  });
}

/**
 * GET /api/appointments/:id
 */
async function getAppointment(req, res) {
  const appt = await prisma.appointment.findUnique({
    where: { id: req.params.id },
    include: { noShowRiskScore: true, attendanceRecord: true, reminderLogs: true },
  });
  if (!appt) throw new AppError('Appointment not found.', 404, 'NOT_FOUND');
  return res.json(appt);
}

/**
 * PATCH /api/appointments/:id/reschedule
 */
async function rescheduleAppointment(req, res) {
  const { scheduledAt, durationMinutes, reason } = req.body;

  const appt = await prisma.appointment.findUnique({ where: { id: req.params.id } });
  if (!appt) throw new AppError('Appointment not found.', 404, 'NOT_FOUND');
  if (['CANCELLED', 'COMPLETED'].includes(appt.status)) {
    throw new AppError('Cannot reschedule a cancelled or completed appointment.', 400, 'INVALID_STATE');
  }

  const updated = await prisma.appointment.update({
    where: { id: req.params.id },
    data: {
      scheduledAt: new Date(scheduledAt),
      durationMinutes: durationMinutes || appt.durationMinutes,
      status: 'RESCHEDULED',
      rescheduledFrom: appt.scheduledAt.toISOString(),
      notes: reason,
    },
  });

  logger.info('Appointment rescheduled', { appointmentId: req.params.id, by: req.user.userId });
  return res.json({ message: 'Appointment rescheduled.', appointment: updated });
}

/**
 * PATCH /api/appointments/:id/cancel
 */
async function cancelAppointment(req, res) {
  const { reason } = req.body;

  const appt = await prisma.appointment.findUnique({ where: { id: req.params.id } });
  if (!appt) throw new AppError('Appointment not found.', 404, 'NOT_FOUND');
  if (appt.status === 'CANCELLED') throw new AppError('Appointment already cancelled.', 400, 'INVALID_STATE');

  await prisma.appointment.update({
    where: { id: req.params.id },
    data: {
      status: 'CANCELLED',
      cancelledAt: new Date(),
      cancelledBy: req.user.userId,
      notes: reason,
    },
  });

  // Free the time slot
  if (appt.timeSlotId) {
    await prisma.timeSlot.update({ where: { id: appt.timeSlotId }, data: { isAvailable: true } });
  }

  logger.info('Appointment cancelled', { appointmentId: req.params.id, by: req.user.userId });
  return res.json({ message: 'Appointment cancelled.' });
}

/**
 * POST /api/appointments/:id/attendance
 */
async function recordAttendance(req, res) {
  const { status, notes } = req.body;

  const appt = await prisma.appointment.findUnique({ where: { id: req.params.id } });
  if (!appt) throw new AppError('Appointment not found.', 404, 'NOT_FOUND');

  const record = await prisma.attendanceRecord.upsert({
    where: { appointmentId: req.params.id },
    create: {
      appointmentId: req.params.id,
      status,
      checkedInAt: status === 'CHECKED_IN' ? new Date() : undefined,
      checkedOutAt: status === 'CHECKED_OUT' ? new Date() : undefined,
      recordedByUser: req.user.userId,
      notes,
    },
    update: {
      status,
      checkedInAt: status === 'CHECKED_IN' ? new Date() : undefined,
      checkedOutAt: status === 'CHECKED_OUT' ? new Date() : undefined,
      recordedByUser: req.user.userId,
      notes,
    },
  });

  if (status === 'COMPLETED') {
    await prisma.appointment.update({ where: { id: req.params.id }, data: { status: 'COMPLETED' } });
  }

  return res.json({ message: 'Attendance recorded.', record });
}

/**
 * POST /api/appointments/slots
 */
async function createTimeSlot(req, res) {
  const { doctorUserId, date, startTime, endTime } = req.body;

  const slot = await prisma.timeSlot.create({
    data: {
      doctorUserId,
      date: new Date(date),
      startTime: new Date(startTime),
      endTime: new Date(endTime),
    },
  });

  return res.status(201).json({ message: 'Time slot created.', slot });
}

/**
 * GET /api/appointments/slots
 */
async function getTimeSlots(req, res) {
  const { doctorUserId, date } = req.query;

  const where = { isAvailable: true };
  if (doctorUserId) where.doctorUserId = doctorUserId;
  if (date) {
    const d = new Date(date);
    where.date = {
      gte: new Date(d.setHours(0, 0, 0, 0)),
      lt: new Date(d.setHours(23, 59, 59, 999)),
    };
  }

  const slots = await prisma.timeSlot.findMany({
    where,
    orderBy: { startTime: 'asc' },
  });

  return res.json({ data: slots });
}

/**
 * POST /api/appointments/waitlist
 */
async function addToWaitlist(req, res) {
  const { patientId, doctorUserId, requestedDate, priority, notes } = req.body;

  const entry = await prisma.waitlist.create({
    data: {
      patientId,
      doctorUserId,
      requestedDate: new Date(requestedDate),
      priority: priority || 5,
      status: 'WAITING',
      notes,
    },
  });

  return res.status(201).json({ message: 'Added to waitlist.', entry });
}

module.exports = {
  createAppointment, listAppointments, getAppointment,
  rescheduleAppointment, cancelAppointment, recordAttendance,
  createTimeSlot, getTimeSlots, addToWaitlist,
};
