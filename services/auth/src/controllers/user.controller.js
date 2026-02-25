'use strict';

const bcrypt = require('bcryptjs');
const { prisma } = require('../utils/prisma');
const { AppError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');

/**
 * POST /api/users — Create a new user (Admin only)
 */
async function createUser(req, res) {
  const { email, password, firstName, lastName, roleNames } = req.body;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw new AppError('Email already registered.', 409, 'EMAIL_EXISTS');

  const passwordHash = await bcrypt.hash(password || 'ChangeMe@123', 12);

  const roles = roleNames?.length
    ? await prisma.role.findMany({ where: { name: { in: roleNames } } })
    : [await prisma.role.findUnique({ where: { name: 'Nurse' } })].filter(Boolean);

  const user = await prisma.user.create({
    data: {
      email, passwordHash, firstName, lastName,
      userRoles: { create: roles.map((r) => ({ roleId: r.id })) },
    },
    include: { userRoles: { include: { role: true } } },
  });

  logger.info('User created by admin', { createdBy: req.user.userId, newUser: user.id });
  return res.status(201).json({
    id: user.id, email: user.email,
    firstName: user.firstName, lastName: user.lastName,
    roles: user.userRoles.map((ur) => ur.role.name),
    message: 'User created successfully.',
  });
}

/**
 * GET /api/users - List all users (Admin only)
 */
async function listUsers(req, res) {
  const { page = 1, limit = 20, search } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const where = search
    ? {
        OR: [
          { email: { contains: search, mode: 'insensitive' } },
          { firstName: { contains: search, mode: 'insensitive' } },
          { lastName: { contains: search, mode: 'insensitive' } },
        ],
      }
    : {};

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      skip,
      take: parseInt(limit),
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        isActive: true,
        isLocked: true,
        lastLoginAt: true,
        createdAt: true,
        userRoles: { include: { role: { select: { id: true, name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.user.count({ where }),
  ]);

  return res.json({
    data: users.map((u) => ({
      ...u,
      roles: u.userRoles.map((ur) => ur.role),
      userRoles: undefined,
    })),
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) },
  });
}

/**
 * GET /api/users/:id
 */
async function getUser(req, res) {
  const user = await prisma.user.findUnique({
    where: { id: req.params.id },
    include: {
      userRoles: { include: { role: { include: { rolePermissions: { include: { permission: true } } } } } },
    },
  });

  if (!user) throw new AppError('User not found.', 404, 'NOT_FOUND');

  return res.json({
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    isActive: user.isActive,
    isLocked: user.isLocked,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    roles: user.userRoles.map((ur) => ur.role.name),
    permissions: [...new Set(user.userRoles.flatMap((ur) => ur.role.rolePermissions.map((rp) => rp.permission.name)))],
  });
}

/**
 * PATCH /api/users/:id - Update user
 */
async function updateUser(req, res) {
  const { firstName, lastName, isActive, roleNames } = req.body;

  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) throw new AppError('User not found.', 404, 'NOT_FOUND');

  const updateData = {};
  if (firstName !== undefined) updateData.firstName = firstName;
  if (lastName !== undefined) updateData.lastName = lastName;
  if (isActive !== undefined) updateData.isActive = isActive;

  if (roleNames !== undefined) {
    const roles = await prisma.role.findMany({ where: { name: { in: roleNames } } });
    if (roles.length !== roleNames.length) {
      throw new AppError('One or more roles not found.', 400, 'INVALID_ROLES');
    }

    await prisma.userRole.deleteMany({ where: { userId: req.params.id } });
    updateData.userRoles = { create: roles.map((r) => ({ roleId: r.id })) };
  }

  const updated = await prisma.user.update({
    where: { id: req.params.id },
    data: updateData,
    include: { userRoles: { include: { role: true } } },
  });

  logger.info('User updated', { updatedBy: req.user.userId, targetUser: req.params.id });

  return res.json({
    id: updated.id,
    email: updated.email,
    firstName: updated.firstName,
    lastName: updated.lastName,
    isActive: updated.isActive,
    roles: updated.userRoles.map((ur) => ur.role.name),
  });
}

/**
 * POST /api/users/:id/unlock - Unlock a locked account
 */
async function unlockUser(req, res) {
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) throw new AppError('User not found.', 404, 'NOT_FOUND');

  await prisma.user.update({
    where: { id: req.params.id },
    data: { isLocked: false, failedLoginCount: 0, lockedUntil: null },
  });

  await prisma.auditLog.create({
    data: {
      userId: req.user.userId,
      action: 'USER_UNLOCKED',
      resource: 'user',
      resourceId: req.params.id,
      ipAddress: req.ip,
    },
  });

  logger.info('User unlocked', { unlockedBy: req.user.userId, targetUser: req.params.id });
  return res.json({ message: 'User account unlocked.' });
}

/**
 * GET /api/users/audit-logs
 */
async function getAuditLogs(req, res) {
  const { page = 1, limit = 50, userId, action } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const where = {};
  if (userId) where.userId = userId;
  if (action) where.action = { contains: action, mode: 'insensitive' };

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      skip,
      take: parseInt(limit),
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { email: true, firstName: true, lastName: true } } },
    }),
    prisma.auditLog.count({ where }),
  ]);

  return res.json({
    data: logs,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) },
  });
}

/**
 * DELETE /api/auth/users/:id - Soft-delete (deactivate) user
 */
async function deleteUser(req, res) {
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) throw new AppError('User not found.', 404, 'NOT_FOUND');
  if (req.user.userId === req.params.id) throw new AppError('Cannot delete your own account.', 400, 'SELF_DELETE');

  // Soft delete — deactivate rather than destroy
  await prisma.user.update({
    where: { id: req.params.id },
    data: { isActive: false },
  });

  await prisma.auditLog.create({
    data: {
      userId: req.user.userId,
      action: 'USER_DEACTIVATED',
      resource: 'user',
      resourceId: req.params.id,
      ipAddress: req.ip,
    },
  });

  logger.info('User deactivated', { by: req.user.userId, target: req.params.id });
  return res.json({ message: 'User deactivated.' });
}

/**
 * POST /api/auth/users/:id/reset-password - Admin resets a user's password
 */
async function resetPassword(req, res) {
  const { newPassword } = req.body;
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) throw new AppError('User not found.', 404, 'NOT_FOUND');

  const passwordHash = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({
    where: { id: req.params.id },
    data: { passwordHash, failedLoginCount: 0, isLocked: false, lockedUntil: null },
  });

  await prisma.auditLog.create({
    data: {
      userId: req.user.userId,
      action: 'PASSWORD_RESET_BY_ADMIN',
      resource: 'user',
      resourceId: req.params.id,
      ipAddress: req.ip,
    },
  });

  logger.info('Password reset by admin', { by: req.user.userId, target: req.params.id });
  return res.json({ message: 'Password reset successfully.' });
}

module.exports = { createUser, listUsers, getUser, updateUser, unlockUser, getAuditLogs, deleteUser, resetPassword };