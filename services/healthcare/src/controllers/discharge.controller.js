'use strict';

const { prisma } = require('../utils/prisma');
const { AppError } = require('../middleware/errorHandler');
const { decrypt } = require('../utils/encryption');
const logger = require('../utils/logger');

// ── Helper: safe decrypt ──────────────────────────────────────────────────────
const safeDecrypt = (val) => { try { return val ? decrypt(val) : ''; } catch { return ''; } };

// ── Helper: decrypt patient row ───────────────────────────────────────────────
function decryptPatientRow(p) {
  if (!p) return null;
  return {
    id: p.id, mrn: p.mrn,
    firstName:  safeDecrypt(p.firstNameEncrypted),
    lastName:   safeDecrypt(p.lastNameEncrypted),
    gender:     safeDecrypt(p.genderEncrypted),
    dob:        safeDecrypt(p.dobEncrypted),
    bloodGroup: p.bloodGroup,
    phone:      safeDecrypt(p.phoneEncrypted),
    email:      safeDecrypt(p.emailEncrypted),
    address:    p.address,
  };
}

/**
 * GET /api/discharge/summary/:patientId
 * Aggregates all patient data for a discharge summary.
 * Query params: admissionDate (ISO), dischargeDate (ISO)
 */
async function generateSummary(req, res) {
  const { patientId } = req.params;
  const { admissionDate, dischargeDate } = req.query;

  const patient = await prisma.patient.findFirst({
    where: { id: patientId, isDeleted: false },
    include: { allergies: true, chronicConditions: true, insuranceDetails: true },
  });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');

  // Date filters for episode
  const dateFilter = {};
  if (admissionDate) dateFilter.gte = new Date(admissionDate);
  if (dischargeDate) dateFilter.lte = new Date(dischargeDate + 'T23:59:59.999Z');

  // ── Consultations + Notes + Prescriptions ────────────────────────────────────
  const consultations = await prisma.consultation.findMany({
    where: {
      patientId,
      ...(Object.keys(dateFilter).length ? { consultedAt: dateFilter } : {}),
    },
    include: {
      clinicalNotes: { include: { diagnosisCodes: true } },
      prescriptions: true,
      aiLogs: { select: { module: true, modelUsed: true, createdAt: true }, take: 5 },
    },
    orderBy: { consultedAt: 'asc' },
  });

  // ── Lab Reports + Items ───────────────────────────────────────────────────────
  const labReports = await prisma.labReport.findMany({
    where: {
      patientId,
      ...(Object.keys(dateFilter).length ? { reportDate: dateFilter } : {}),
    },
    include: {
      resultItems: { orderBy: [{ severity: 'asc' }, { testName: 'asc' }] },
    },
    orderBy: { reportDate: 'asc' },
  }).catch(() => []);

  // ── Radiology Studies ─────────────────────────────────────────────────────────
  const radiologyStudies = await prisma.radiologyStudy.findMany({
    where: {
      patientId,
      ...(Object.keys(dateFilter).length ? { createdAt: dateFilter } : {}),
    },
    include: {
      files: { select: { id: true, fileName: true, fileRole: true, mimeType: true, filePath: true } },
      extractions: { orderBy: { createdAt: 'desc' }, take: 1 },
    },
    orderBy: { studyDate: 'asc' },
  }).catch(() => []);

  // ── Risk Alerts ───────────────────────────────────────────────────────────────
  const alerts = await prisma.alert.findMany({
    where: {
      patientId,
      ...(Object.keys(dateFilter).length ? { createdAt: dateFilter } : {}),
    },
    include: {
      alertStatus: { orderBy: { updatedAt: 'desc' }, take: 1 },
      riskScore: { select: { score: true, category: true } },
    },
    orderBy: { createdAt: 'desc' },
  }).catch(() => []);

  // ── Billing ───────────────────────────────────────────────────────────────────
  const invoices = await prisma.invoice.findMany({
    where: {
      patientId,
      ...(Object.keys(dateFilter).length ? { createdAt: dateFilter } : {}),
    },
    include: { lineItems: true, payments: true },
    orderBy: { createdAt: 'asc' },
  }).catch(() => []);

  // ── Aggregate prescriptions across all consultations ─────────────────────────
  const allPrescriptions = consultations.flatMap((c) => c.prescriptions || []);

  // ── Aggregate diagnoses ───────────────────────────────────────────────────────
  const allDiagnoses = consultations.flatMap((c) =>
    (c.clinicalNotes || []).flatMap((n) => n.diagnosisCodes || [])
  );

  // ── Billing totals ────────────────────────────────────────────────────────────
  const billingTotal = invoices.reduce((sum, inv) => sum + (inv.totalAmount || 0), 0);
  const billingPaid  = invoices.flatMap((inv) => inv.payments || [])
    .reduce((sum, p) => sum + (p.amount || 0), 0);

  // ── Primary doctor (from first consultation) ──────────────────────────────────
  const primaryDoctorId = consultations[0]?.doctorUserId || null;

  const summary = {
    generatedAt: new Date().toISOString(),
    admissionDate: admissionDate || null,
    dischargeDate: dischargeDate || new Date().toISOString().split('T')[0],
    patient: decryptPatientRow(patient),
    allergies: patient.allergies.map((a) => ({ allergen: a.allergen, reaction: a.reaction, severity: a.severity })),
    chronicConditions: patient.chronicConditions.map((c) => ({ name: c.name, icdCode: c.icdCode, status: c.status })),
    insurance: patient.insuranceDetails.map((i) => ({ provider: i.provider, policyNumber: i.policyNumber, isPrimary: i.isPrimary })),
    primaryDoctorId,
    consultations: consultations.map((c) => ({
      id: c.id,
      date: c.consultedAt,
      chiefComplaint: c.chiefComplaint,
      status: c.status,
      doctorUserId: c.doctorUserId,
      notes: (c.clinicalNotes || []).map((n) => ({
        subjective: n.subjective,
        objective: n.objective,
        assessment: n.assessment,
        plan: n.plan,
        doctorNotes: n.doctorNotes,
        isConfirmed: n.isConfirmedByDoctor,
        version: n.version,
      })),
    })),
    diagnoses: allDiagnoses.map((d) => ({ icdCode: d.icdCode, description: d.description, isPrimary: d.isPrimary })),
    prescriptions: allPrescriptions.map((p) => ({
      medication: p.medicationName,
      dosage: p.dosage,
      frequency: p.frequency,
      duration: p.duration,
      instructions: p.instructions,
    })),
    labResults: labReports.map((r) => ({
      id: r.id,
      date: r.reportDate,
      fileName: r.fileName,
      status: r.status,
      extractionModel: r.extractionModel,
      items: (r.resultItems || []).map((i) => ({
        testName: i.testName,
        value: i.valueText,
        unit: i.unit,
        normalRange: i.normalRange,
        severity: i.severity,
        abnormalFlag: i.abnormalFlag,
      })),
    })),
    imaging: radiologyStudies.map((s) => ({
      id: s.id,
      modality: s.modality,
      bodyRegion: s.bodyRegion,
      studyDate: s.studyDate,
      status: s.status,
      clinicalIndication: s.clinicalIndication,
      files: (s.files || []).map((f) => ({ id: f.id, fileName: f.fileName, role: f.fileRole })),
      extraction: s.extractions?.[0] ? {
        findings: s.extractions[0].findings,
        impression: s.extractions[0].impression,
        riskLevel: s.extractions[0].riskLevel,
        followUp: s.extractions[0].followUp,
        criticalFindings: s.extractions[0].criticalFindings,
      } : null,
    })),
    riskAlerts: alerts.map((a) => ({
      id: a.id,
      title: a.title,
      severity: a.severity,
      status: a.alertStatus?.[0]?.status || 'OPEN',
      riskScore: a.riskScore?.score,
      createdAt: a.createdAt,
    })),
    billing: {
      invoices: invoices.map((inv) => ({
        id: inv.id,
        totalAmount: inv.totalAmount,
        status: inv.status,
        isManualOverride: inv.isManualOverride,
        lineItems: (inv.lineItems || []).map((li) => ({ description: li.description, unitPrice: li.unitPrice, quantity: li.quantity })),
        payments: (inv.payments || []).map((p) => ({ amount: p.amount, method: p.paymentMethod, date: p.paidAt })),
      })),
      totalCharged: billingTotal,
      totalPaid: billingPaid,
      balance: billingTotal - billingPaid,
    },
  };

  logger.info('Discharge summary generated', { patientId, consultations: consultations.length });
  return res.json(summary);
}

/**
 * POST /api/discharge/follow-up
 * Finds the next available slot from followUpDate for the doctor and books it.
 */
async function createFollowUp(req, res) {
  const { patientId, followUpDate, doctorUserId, reason } = req.body;

  const patient = await prisma.patient.findFirst({ where: { id: patientId, isDeleted: false } });
  if (!patient) throw new AppError('Patient not found.', 404, 'NOT_FOUND');

  const fromDate = new Date(followUpDate);
  if (isNaN(fromDate)) throw new AppError('Invalid follow-up date.', 400, 'INVALID_DATE');

  const targetDoctorId = doctorUserId || req.user.userId;

  // ── Find next available slot (search up to 30 days forward) ─────────────
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  let scheduledAt = null;
  let slotDuration = 30;

  try {
    for (let dayOffset = 0; dayOffset < 30; dayOffset++) {
      const searchDate = new Date(fromDate);
      searchDate.setDate(searchDate.getDate() + dayOffset);
      const dateStr = searchDate.toISOString().split('T')[0];
      const dayOfWeek = searchDate.getDay();

      // 1. Check doctor availability for this day
      const { rows: avail } = await pool.query(`
        SELECT * FROM appointment.doctor_availability
        WHERE doctor_user_id = $1 AND day_of_week = $2 AND is_active = true
      `, [targetDoctorId, dayOfWeek]);
      if (!avail.length) continue;

      // 2. Check leave
      const { rows: leave } = await pool.query(`
        SELECT * FROM appointment.doctor_leave
        WHERE doctor_user_id = $1 AND leave_date = $2
      `, [targetDoctorId, dateStr]);
      if (leave.some((l) => !l.start_time)) continue; // full day leave

      // 3. Get booked slots that day
      const dayStart = new Date(dateStr + 'T00:00:00');
      const dayEnd   = new Date(dateStr + 'T23:59:59.999');
      const booked   = await prisma.appointment.findMany({
        where: {
          doctorUserId: targetDoctorId,
          status: { in: ['SCHEDULED', 'CONFIRMED', 'RESCHEDULED'] },
          scheduledAt: { gte: dayStart, lte: dayEnd },
        },
        select: { scheduledAt: true, durationMinutes: true },
      });

      // 4. Walk slots and find first free one
      for (const av of avail) {
        slotDuration = av.slot_duration || 30;
        const [startH, startM] = av.start_time.split(':').map(Number);
        const [endH,   endM]   = av.end_time.split(':').map(Number);

        let current = new Date(dateStr + 'T00:00:00');
        current.setHours(startH, startM, 0, 0);
        const endTime = new Date(dateStr + 'T00:00:00');
        endTime.setHours(endH, endM, 0, 0);

        while (current < endTime) {
          const slotEnd = new Date(current.getTime() + slotDuration * 60000);
          if (slotEnd > endTime) break;

          const duringLeave = leave.some((l) => {
            if (!l.start_time) return true;
            const ls = new Date(dateStr + 'T' + l.start_time);
            const le = new Date(dateStr + 'T' + l.end_time);
            return current >= ls && current < le;
          });

          const isBooked = booked.some((b) => {
            const bs = new Date(b.scheduledAt);
            const be = new Date(bs.getTime() + b.durationMinutes * 60000);
            return current < be && slotEnd > bs;
          });

          const isPast = current <= new Date();

          if (!duringLeave && !isBooked && !isPast) {
            scheduledAt = new Date(current);
            break;
          }
          current = slotEnd;
        }
        if (scheduledAt) break;
      }
      if (scheduledAt) break;
    }
  } finally {
    await pool.end();
  }

  // ── If no availability found in 30 days, book at the requested date/time ──
  if (!scheduledAt) {
    logger.warn('No doctor availability found in 30 days from follow-up date — booking at requested time', { targetDoctorId, followUpDate });
    scheduledAt = fromDate;
    scheduledAt.setHours(9, 0, 0, 0); // default to 9am if no slots
  }

  const appointment = await prisma.appointment.create({
    data: {
      patientId,
      doctorUserId: targetDoctorId,
      scheduledAt,
      durationMinutes: slotDuration,
      type: 'FOLLOW_UP',
      status: 'SCHEDULED',
      reason: reason || 'Post-discharge follow-up',
    },
  });

  const slotLabel = scheduledAt.toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });

  logger.info('Follow-up appointment booked at next available slot', { patientId, appointmentId: appointment.id, scheduledAt });
  return res.status(201).json({
    message: `Follow-up appointment scheduled for ${slotLabel}`,
    appointment,
    scheduledAt: appointment.scheduledAt,
    slotLabel,
  });
}

module.exports = { generateSummary, createFollowUp };