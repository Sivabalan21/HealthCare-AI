'use strict';

const { prisma } = require('../utils/prisma');
const { AppError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');

/**
 * GET /api/doctors
 * List all users with Doctor or Senior Doctor role, including their profile.
 * Used by appointment booking to populate doctor dropdown.
 */
async function listDoctors(req, res) {
  const { specialty, accepting, search } = req.query;

  // Get all users who have Doctor or Senior Doctor role
  const userRoles = await prisma.userRole.findMany({
    where: {
      role: { name: { in: ['Doctor', 'Senior Doctor'] } },
      user: { isActive: true },
    },
    include: {
      user: true,
      role: true,
    },
  });

  const userIds = userRoles.map((ur) => ur.user.id);

  // Get doctor profiles for those users (raw SQL since doctor_profiles is not in Prisma schema yet)
  const { PrismaClient } = require('@prisma/client');
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  let profileQuery = `
    SELECT dp.*, u.first_name, u.last_name, u.email, u.id as user_id,
           array_agg(DISTINCT r.name) as roles
    FROM auth.doctor_profiles dp
    JOIN auth.users u ON u.id = dp.user_id
    JOIN auth.user_roles ur ON ur.user_id = u.id
    JOIN auth.roles r ON r.id = ur.role_id
    WHERE u.is_active = true
      AND r.name IN ('Doctor', 'Senior Doctor')
  `;
  const params = [];

  if (specialty) {
    params.push(specialty);
    profileQuery += ` AND LOWER(dp.specialty) = LOWER($${params.length})`;
  }
  if (accepting === 'true') {
    profileQuery += ` AND dp.is_accepting_patients = true`;
  }
  if (search) {
    params.push(`%${search}%`);
    profileQuery += ` AND (LOWER(u.first_name) LIKE LOWER($${params.length}) OR LOWER(u.last_name) LIKE LOWER($${params.length}) OR LOWER(dp.specialty) LIKE LOWER($${params.length}))`;
  }

  profileQuery += ` GROUP BY dp.id, u.first_name, u.last_name, u.email, u.id ORDER BY u.first_name`;

  const { rows: profiles } = await pool.query(profileQuery, params);
  await pool.end();

  // Also include doctors who have the role but no profile yet
  const profileUserIds = new Set(profiles.map((p) => p.user_id));
  const doctorsWithoutProfile = userRoles
    .filter((ur) => !profileUserIds.has(ur.user.id))
    .map((ur) => ({
      user_id: ur.user.id,
      first_name: ur.user.firstName,
      last_name: ur.user.lastName,
      email: ur.user.email,
      specialty: null,
      sub_specialty: null,
      qualifications: null,
      bio: null,
      consultation_fee: 0,
      consultation_duration_minutes: 30,
      is_accepting_patients: true,
      languages: [],
      roles: [ur.role.name],
      has_profile: false,
    }));

  const allDoctors = [
    ...profiles.map((p) => ({ ...p, has_profile: true })),
    ...doctorsWithoutProfile,
  ];

  return res.json({ data: allDoctors, total: allDoctors.length });
}

/**
 * GET /api/doctors/:userId
 * Get a single doctor's full profile
 */
async function getDoctorProfile(req, res) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  const { rows } = await pool.query(`
    SELECT dp.*, u.first_name, u.last_name, u.email,
           array_agg(DISTINCT r.name) as roles
    FROM auth.users u
    LEFT JOIN auth.doctor_profiles dp ON dp.user_id = u.id
    JOIN auth.user_roles ur ON ur.user_id = u.id
    JOIN auth.roles r ON r.id = ur.role_id
    WHERE u.id = $1 AND r.name IN ('Doctor', 'Senior Doctor')
    GROUP BY dp.id, u.first_name, u.last_name, u.email
  `, [req.params.userId]);

  await pool.end();
  if (!rows.length) throw new AppError('Doctor not found.', 404, 'NOT_FOUND');

  return res.json(rows[0]);
}

/**
 * PUT /api/doctors/:userId/profile
 * Create or update a doctor's profile (specialty, qualifications, etc.)
 * Admin or the doctor themselves can update.
 */
async function upsertDoctorProfile(req, res) {
  const {
    specialty, subSpecialty, qualifications, bio,
    consultationFee, consultationDurationMinutes,
    isAcceptingPatients, languages,
  } = req.body;

  const targetUserId = req.params.userId;

  // Only admin or the doctor themselves
  const isAdmin = req.user.roles?.includes('Admin');
  const isSelf = req.user.userId === targetUserId;
  if (!isAdmin && !isSelf) {
    throw new AppError('You can only update your own profile.', 403, 'FORBIDDEN');
  }

  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  const { rows } = await pool.query(`
    INSERT INTO auth.doctor_profiles
      (user_id, specialty, sub_specialty, qualifications, bio,
       consultation_fee, consultation_duration_minutes, is_accepting_patients, languages, updated_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
    ON CONFLICT (user_id) DO UPDATE SET
      specialty = EXCLUDED.specialty,
      sub_specialty = EXCLUDED.sub_specialty,
      qualifications = EXCLUDED.qualifications,
      bio = EXCLUDED.bio,
      consultation_fee = EXCLUDED.consultation_fee,
      consultation_duration_minutes = EXCLUDED.consultation_duration_minutes,
      is_accepting_patients = EXCLUDED.is_accepting_patients,
      languages = EXCLUDED.languages,
      updated_at = NOW()
    RETURNING *
  `, [
    targetUserId,
    specialty,
    subSpecialty || null,
    qualifications || null,
    bio || null,
    consultationFee || 0,
    consultationDurationMinutes || 30,
    isAcceptingPatients !== false,
    languages || [],
  ]);

  await pool.end();
  logger.info('Doctor profile upserted', { userId: targetUserId, by: req.user.userId });
  return res.json({ message: 'Doctor profile saved.', profile: rows[0] });
}

/**
 * PUT /api/doctors/:userId/availability
 * Set doctor's weekly availability schedule
 */
async function setAvailability(req, res) {
  const { availability } = req.body;
  // availability: [{ dayOfWeek: 1, startTime: "09:00", endTime: "17:00", slotDuration: 30 }]

  const targetUserId = req.params.userId;
  const isAdmin = req.user.roles?.includes('Admin');
  const isSelf = req.user.userId === targetUserId;
  if (!isAdmin && !isSelf) throw new AppError('Forbidden.', 403, 'FORBIDDEN');

  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  // Delete existing and re-insert
  await pool.query('DELETE FROM appointment.doctor_availability WHERE doctor_user_id = $1', [targetUserId]);

  for (const slot of availability) {
    await pool.query(`
      INSERT INTO appointment.doctor_availability
        (doctor_user_id, day_of_week, start_time, end_time, slot_duration, is_active)
      VALUES ($1, $2, $3, $4, $5, true)
    `, [targetUserId, slot.dayOfWeek, slot.startTime, slot.endTime, slot.slotDuration || 30]);
  }

  await pool.end();
  logger.info('Doctor availability set', { userId: targetUserId, slots: availability.length });
  return res.json({ message: 'Availability updated.', count: availability.length });
}

/**
 * GET /api/doctors/:userId/availability
 * Get doctor's weekly availability schedule
 */
async function getAvailability(req, res) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  const { rows } = await pool.query(`
    SELECT * FROM appointment.doctor_availability
    WHERE doctor_user_id = $1 AND is_active = true
    ORDER BY day_of_week, start_time
  `, [req.params.userId]);

  await pool.end();
  return res.json({ data: rows });
}

module.exports = { listDoctors, getDoctorProfile, upsertDoctorProfile, setAvailability, getAvailability };