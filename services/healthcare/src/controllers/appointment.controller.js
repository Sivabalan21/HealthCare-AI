'use strict';

const { prisma } = require('../utils/prisma');
const { AppError } = require('../middleware/errorHandler');
const { computeNoShowRisk } = require('../services/ai.service');
const { decryptPatient } = require('../utils/encryption');
const logger = require('../utils/logger');
const { Pool } = require('pg');

const getPool = () => new Pool({ connectionString: process.env.DATABASE_URL });

/**
 * GET /api/appointments/doctors
 * List doctors with profiles — used by appointment booking UI.
 * Optionally filter by specialty (AI-recommended based on reason).
 */
async function listDoctorsForBooking(req, res) {
  const pool = getPool();
  try {
    const { rows } = await pool.query(`
      SELECT
        u.id as user_id,
        u.first_name, u.last_name, u.email,
        dp.specialty, dp.sub_specialty, dp.qualifications,
        dp.bio, dp.consultation_fee, dp.consultation_duration_minutes,
        dp.is_accepting_patients, dp.languages,
        array_agg(DISTINCT r.name) as roles
      FROM auth.users u
      JOIN auth.user_roles ur ON ur.user_id = u.id
      JOIN auth.roles r ON r.id = ur.role_id
      LEFT JOIN auth.doctor_profiles dp ON dp.user_id = u.id
      WHERE u.is_active = true
        AND r.name IN ('Doctor', 'Senior Doctor')
      GROUP BY u.id, u.first_name, u.last_name, u.email,
               dp.specialty, dp.sub_specialty, dp.qualifications,
               dp.bio, dp.consultation_fee, dp.consultation_duration_minutes,
               dp.is_accepting_patients, dp.languages
      ORDER BY u.first_name
    `);
    return res.json({ data: rows });
  } finally {
    await pool.end();
  }
}

/**
 * GET /api/appointments/doctors/:doctorUserId/slots?date=YYYY-MM-DD
 * Generate available time slots for a doctor on a given date.
 * Dynamically computes from doctor_availability minus booked appointments minus leave.
 */
async function getDoctorSlots(req, res) {
  const { doctorUserId } = req.params;
  const { date } = req.query;
  if (!date) throw new AppError('date query param required (YYYY-MM-DD)', 400, 'VALIDATION');

  const targetDate = new Date(date);
  const dayOfWeek = targetDate.getDay(); // 0=Sun, 1=Mon ...

  const pool = getPool();
  try {
    // 1. Get doctor's availability for this day of week
    const { rows: avail } = await pool.query(`
      SELECT * FROM appointment.doctor_availability
      WHERE doctor_user_id = $1 AND day_of_week = $2 AND is_active = true
    `, [doctorUserId, dayOfWeek]);

    if (!avail.length) {
      return res.json({ data: [], message: 'Doctor not available on this day.' });
    }

    // 2. Check if doctor is on leave that day
    const { rows: leave } = await pool.query(`
      SELECT * FROM appointment.doctor_leave
      WHERE doctor_user_id = $1 AND leave_date = $2
    `, [doctorUserId, date]);

    // Full day leave
    if (leave.some((l) => !l.start_time)) {
      return res.json({ data: [], message: 'Doctor is on leave this day.' });
    }

    // 3. Get already-booked slots that day
    const dayStart = new Date(date + 'T00:00:00');
    const dayEnd   = new Date(date + 'T23:59:59.999');
    const booked = await prisma.appointment.findMany({
      where: {
        doctorUserId,
        status: { in: ['SCHEDULED', 'CONFIRMED', 'RESCHEDULED'] },
        scheduledAt: { gte: dayStart, lte: dayEnd },
      },
      select: { scheduledAt: true, durationMinutes: true },
    });

    // 4. Generate slots from availability schedule
    const slots = [];
    for (const av of avail) {
      const slotDuration = av.slot_duration || 30;
      const [startH, startM] = av.start_time.split(':').map(Number);
      const [endH, endM] = av.end_time.split(':').map(Number);

      let current = new Date(date + 'T00:00:00');
      current.setHours(startH, startM, 0, 0);
      const endTime = new Date(date + 'T00:00:00');
      endTime.setHours(endH, endM, 0, 0);

      while (current < endTime) {
        const slotEnd = new Date(current.getTime() + slotDuration * 60000);
        if (slotEnd > endTime) break;

        // Check if slot is during leave (partial day leave)
        const duringLeave = leave.some((l) => {
          if (!l.start_time) return true;
          const ls = new Date(date + 'T' + l.start_time);
          const le = new Date(date + 'T' + l.end_time);
          return current >= ls && current < le;
        });

        // Check if slot conflicts with a booked appointment
        const isBooked = booked.some((b) => {
          const bs = new Date(b.scheduledAt);
          const be = new Date(bs.getTime() + b.durationMinutes * 60000);
          return current < be && slotEnd > bs;
        });

        // Only show future slots
        const isPast = current <= new Date();

        if (!duringLeave && !isBooked && !isPast) {
          slots.push({
            startTime: current.toISOString(),
            endTime: slotEnd.toISOString(),
            durationMinutes: slotDuration,
            label: current.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }),
          });
        }

        current = slotEnd;
      }
    }

    return res.json({ data: slots, date, doctorUserId });
  } finally {
    await pool.end();
  }
}

/**
 * POST /api/appointments/recommend-doctors
 * AI-powered doctor recommendation based on patient conditions + reason for visit.
 * Maps reason/conditions to specialty and returns ranked doctors.
 */
async function recommendDoctors(req, res) {
  const { patientId, reason } = req.body;

  // 1. Get patient conditions
  let conditions = [];
  if (patientId) {
    const patient = await prisma.patient.findFirst({
      where: { id: patientId, isDeleted: false },
      include: { chronicConditions: true, allergies: true },
    });
    if (patient) {
      conditions = patient.chronicConditions.map((c) => c.name.toLowerCase());
    }
  }

  // 2. Rule-based specialty mapping (reliable, no AI needed for this)
  const reasonLower = (reason || '').toLowerCase();
  const allText = [...conditions, reasonLower].join(' ');

  const specialtyScore = {};
  const SPECIALTY_KEYWORDS = {
    'Cardiology':         ['heart', 'cardiac', 'chest pain', 'palpitation', 'hypertension', 'blood pressure', 'arrhythmia', 'ecg'],
    'Dermatology':        ['skin', 'rash', 'acne', 'eczema', 'psoriasis', 'itching', 'mole', 'wound'],
    'Orthopedics':        ['bone', 'joint', 'knee', 'back pain', 'spine', 'fracture', 'shoulder', 'hip', 'arthritis'],
    'Neurology':          ['headache', 'migraine', 'seizure', 'stroke', 'numbness', 'dizziness', 'memory', 'nerve', 'brain'],
    'Gastroenterology':   ['stomach', 'abdomen', 'digestion', 'bowel', 'constipation', 'diarrhea', 'liver', 'acid', 'ibs'],
    'Psychiatry':         ['anxiety', 'depression', 'mental', 'stress', 'sleep', 'mood', 'psychiatric', 'bipolar'],
    'Pediatrics':         ['child', 'infant', 'baby', 'growth', 'vaccination', 'pediatric'],
    'Gynecology':         ['pregnancy', 'menstrual', 'period', 'ovarian', 'uterus', 'gynec', 'pcos', 'fertility'],
    'Endocrinology':      ['diabetes', 'thyroid', 'hormone', 'insulin', 'sugar', 'metabolic', 'weight'],
    'Nephrology':         ['kidney', 'renal', 'urinary', 'creatinine', 'dialysis', 'ckd'],
    'Pulmonology':        ['lung', 'breathing', 'asthma', 'copd', 'cough', 'respiratory', 'oxygen'],
    'Ophthalmology':      ['eye', 'vision', 'glasses', 'cataract', 'retina', 'glaucoma'],
    'ENT':                ['ear', 'nose', 'throat', 'hearing', 'sinus', 'tonsil', 'voice'],
    'Oncology':           ['cancer', 'tumor', 'biopsy', 'chemotherapy', 'oncology', 'lymphoma'],
    'General Medicine':   ['fever', 'cold', 'flu', 'fatigue', 'general', 'checkup', 'routine', 'weakness'],
  };

  for (const [specialty, keywords] of Object.entries(SPECIALTY_KEYWORDS)) {
    for (const kw of keywords) {
      if (allText.includes(kw)) {
        specialtyScore[specialty] = (specialtyScore[specialty] || 0) + 1;
      }
    }
  }

  // Sort specialties by match score
  const ranked = Object.entries(specialtyScore)
    .sort((a, b) => b[1] - a[1])
    .map(([specialty, score]) => ({ specialty, score }));

  // If no match, default to General Medicine
  if (!ranked.length) {
    ranked.push({ specialty: 'General Medicine', score: 0 });
  }

  // 3. Fetch doctors, prioritize by specialty match
  const pool = getPool();
  try {
    const { rows: doctors } = await pool.query(`
      SELECT
        u.id as user_id, u.first_name, u.last_name, u.email,
        dp.specialty, dp.sub_specialty, dp.qualifications,
        dp.consultation_fee, dp.consultation_duration_minutes,
        dp.is_accepting_patients, dp.bio,
        array_agg(DISTINCT r.name) as roles
      FROM auth.users u
      JOIN auth.user_roles ur ON ur.user_id = u.id
      JOIN auth.roles r ON r.id = ur.role_id
      LEFT JOIN auth.doctor_profiles dp ON dp.user_id = u.id
      WHERE u.is_active = true AND r.name IN ('Doctor', 'Senior Doctor')
      GROUP BY u.id, u.first_name, u.last_name, u.email,
               dp.specialty, dp.sub_specialty, dp.qualifications,
               dp.consultation_fee, dp.consultation_duration_minutes,
               dp.is_accepting_patients, dp.bio
    `);

    // Score each doctor
    const scored = doctors.map((doc) => {
      const match = ranked.find((r) => r.specialty?.toLowerCase() === doc.specialty?.toLowerCase());
      return {
        ...doc,
        matchScore: match ? match.score + 10 : 0, // +10 so specialty matches always top
        recommendedSpecialty: ranked[0]?.specialty,
        isRecommended: !!match,
      };
    }).sort((a, b) => b.matchScore - a.matchScore);

    return res.json({
      data: scored,
      recommendedSpecialties: ranked.slice(0, 3),
      basedOn: { conditions, reason },
    });
  } finally {
    await pool.end();
  }
}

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
    const dayStart = new Date(date + 'T00:00:00');
    const dayEnd   = new Date(date + 'T23:59:59.999');
    where.scheduledAt = { gte: dayStart, lt: dayEnd };
  }

  const [appointments, total] = await Promise.all([
    prisma.appointment.findMany({
      where,
      skip,
      take: parseInt(limit),
      include: {
        noShowRiskScore: true,
        attendanceRecord: true,
        patient: { select: { id: true, mrn: true, firstNameEncrypted: true, lastNameEncrypted: true } },
      },
      orderBy: { scheduledAt: 'asc' },
    }),
    prisma.appointment.count({ where }),
  ]);

  // Fetch doctor names in bulk
  const doctorIds = [...new Set(appointments.map((a) => a.doctorUserId).filter(Boolean))];
  let doctorMap = {};
  if (doctorIds.length > 0) {
    try {
      const doctors = await prisma.$queryRaw`
        SELECT id, full_name FROM auth.users WHERE id = ANY(${doctorIds}::text[])
      `;
      doctors.forEach((d) => { doctorMap[d.id] = d.full_name; });
    } catch { /* ignore if table structure differs */ }
  }

  const enc = require('../utils/encryption');
  const data = appointments.map((a) => ({
    ...a,
    patientName: a.patient ? (() => {
      const fn = a.patient.firstNameEncrypted ? (() => { try { return enc.decrypt(a.patient.firstNameEncrypted); } catch { return ''; } })() : '';
      const ln = a.patient.lastNameEncrypted ? (() => { try { return enc.decrypt(a.patient.lastNameEncrypted); } catch { return ''; } })() : '';
      return `${fn} ${ln}`.trim() || `MRN: ${a.patient.mrn}`;
    })() : null,
    patientMrn: a.patient?.mrn,
    doctorName: doctorMap[a.doctorUserId] || null,
  }));

  return res.json({
    data,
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

  if (status === 'NO_SHOW') {
    await prisma.appointment.update({ where: { id: req.params.id }, data: { status: 'NO_SHOW' } });
  } else if (status === 'CHECKED_IN') {
    await prisma.appointment.update({ where: { id: req.params.id }, data: { status: 'CONFIRMED' } });
    // Auto-create consultation so doctor can open it from Clinical Notes
    const dayStart = new Date(appt.scheduledAt); dayStart.setHours(0,0,0,0);
    const existing = await prisma.consultation.findFirst({
      where: { patientId: appt.patientId, doctorUserId: appt.doctorUserId, consultedAt: { gte: dayStart } },
    });
    let consultationId = existing?.id;
    if (!existing) {
      const newConsult = await prisma.consultation.create({
        data: {
          patientId: appt.patientId,
          doctorUserId: appt.doctorUserId,
          consultedAt: new Date(),
          chiefComplaint: appt.reason || 'Scheduled appointment',
          status: 'IN_PROGRESS',
        },
      });
      consultationId = newConsult.id;
      logger.info('Auto-consultation created on check-in', { appointmentId: appt.id, consultationId });
    }
    return res.json({ message: 'Patient checked in.', record, consultationId, status: 'CONFIRMED' });
  } else if (status === 'COMPLETED') {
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
  listDoctorsForBooking, getDoctorSlots, recommendDoctors,
};