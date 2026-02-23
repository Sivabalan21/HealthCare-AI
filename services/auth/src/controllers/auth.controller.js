'use strict';

const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { prisma } = require('../utils/prisma');
const { AppError } = require('../middleware/errorHandler');
const {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  getRefreshTokenExpiry,
} = require('../utils/jwt');
const logger = require('../utils/logger');

const MAX_ATTEMPTS = parseInt(process.env.MAX_LOGIN_ATTEMPTS || '5');
const LOCK_DURATION_MIN = parseInt(process.env.ACCOUNT_LOCK_DURATION_MINUTES || '30');

async function createAuditLog(userId, action, req, metadata = {}) {
  await prisma.auditLog.create({
    data: {
      userId,
      action,
      resource: 'auth',
      ipAddress: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers['user-agent'],
      metadata,
    },
  });
}

async function getUserWithRoles(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      userRoles: { include: { role: true } },
    },
  });
  return user;
}

/**
 * POST /api/auth/register
 */
async function register(req, res) {
  const { email, password, firstName, lastName, roleNames } = req.body;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new AppError('Email already registered.', 409, 'EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(password, 12);

  // Resolve roles
  const rolesToAssign = [];
  if (roleNames && Array.isArray(roleNames) && roleNames.length > 0) {
    const roles = await prisma.role.findMany({
      where: { name: { in: roleNames } },
    });
    if (roles.length !== roleNames.length) {
      const foundNames = roles.map((r) => r.name);
      const missing = roleNames.filter((n) => !foundNames.includes(n));
      throw new AppError(`Roles not found: ${missing.join(', ')}`, 400, 'INVALID_ROLES');
    }
    rolesToAssign.push(...roles);
  } else {
    // Default role: Nurse
    const defaultRole = await prisma.role.findUnique({ where: { name: 'Nurse' } });
    if (defaultRole) rolesToAssign.push(defaultRole);
  }

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      firstName,
      lastName,
      userRoles: {
        create: rolesToAssign.map((r) => ({ roleId: r.id })),
      },
    },
    include: { userRoles: { include: { role: true } } },
  });

  await createAuditLog(user.id, 'USER_REGISTERED', req, { email });

  logger.info('User registered', { userId: user.id, email });

  return res.status(201).json({
    message: 'User registered successfully.',
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles: user.userRoles.map((ur) => ur.role.name),
    },
  });
}

/**
 * POST /api/auth/login
 */
async function login(req, res) {
  const { email, password } = req.body;

  const user = await prisma.user.findUnique({
    where: { email },
    include: { userRoles: { include: { role: true } } },
  });

  if (!user) {
    await createAuditLog(null, 'LOGIN_FAILED_USER_NOT_FOUND', req, { email });
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  // Check if locked
  if (user.isLocked && user.lockedUntil && user.lockedUntil > new Date()) {
    await createAuditLog(user.id, 'LOGIN_BLOCKED_LOCKED', req, { email });
    throw new AppError(
      `Account locked until ${user.lockedUntil.toISOString()}. Contact administrator.`,
      423,
      'ACCOUNT_LOCKED'
    );
  }

  // Auto-unlock if lock period expired
  if (user.isLocked && user.lockedUntil && user.lockedUntil <= new Date()) {
    await prisma.user.update({
      where: { id: user.id },
      data: { isLocked: false, failedLoginCount: 0, lockedUntil: null },
    });
    user.isLocked = false;
    user.failedLoginCount = 0;
  }

  if (!user.isActive) {
    throw new AppError('Account is deactivated.', 403, 'ACCOUNT_INACTIVE');
  }

  const isValid = await bcrypt.compare(password, user.passwordHash);

  if (!isValid) {
    const newCount = user.failedLoginCount + 1;
    const shouldLock = newCount >= MAX_ATTEMPTS;

    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: newCount,
        isLocked: shouldLock,
        lockedUntil: shouldLock
          ? new Date(Date.now() + LOCK_DURATION_MIN * 60 * 1000)
          : user.lockedUntil,
      },
    });

    await createAuditLog(user.id, 'LOGIN_FAILED_BAD_PASSWORD', req, {
      failedCount: newCount,
      locked: shouldLock,
    });

    if (shouldLock) {
      throw new AppError(
        `Too many failed attempts. Account locked for ${LOCK_DURATION_MIN} minutes.`,
        423,
        'ACCOUNT_LOCKED'
      );
    }

    throw new AppError(
      `Invalid email or password. ${MAX_ATTEMPTS - newCount} attempts remaining.`,
      401,
      'INVALID_CREDENTIALS'
    );
  }

  // Successful login
  const roles = user.userRoles.map((ur) => ur.role.name);

  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginCount: 0, isLocked: false, lockedUntil: null, lastLoginAt: new Date() },
  });

  const accessToken = generateAccessToken({ userId: user.id, email: user.email, roles });
  const refreshToken = generateRefreshToken({ userId: user.id });

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      token: refreshToken,
      expiresAt: getRefreshTokenExpiry(),
    },
  });

  await createAuditLog(user.id, 'LOGIN_SUCCESS', req, { roles });

  logger.info('User logged in', { userId: user.id });

  return res.json({
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles,
    },
  });
}

/**
 * POST /api/auth/refresh
 */
async function refresh(req, res) {
  const { refreshToken } = req.body;
  if (!refreshToken) {
    throw new AppError('Refresh token required.', 400, 'MISSING_TOKEN');
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(refreshToken);
  } catch {
    throw new AppError('Invalid or expired refresh token.', 401, 'INVALID_TOKEN');
  }

  if (decoded.type !== 'refresh') {
    throw new AppError('Invalid token type.', 401, 'INVALID_TOKEN');
  }

  const storedToken = await prisma.refreshToken.findUnique({
    where: { token: refreshToken },
  });

  if (!storedToken || storedToken.revokedAt || storedToken.expiresAt < new Date()) {
    throw new AppError('Refresh token is revoked or expired.', 401, 'TOKEN_REVOKED');
  }

  const user = await getUserWithRoles(storedToken.userId);
  if (!user || !user.isActive) {
    throw new AppError('User not found or inactive.', 401, 'UNAUTHORIZED');
  }

  const roles = user.userRoles.map((ur) => ur.role.name);

  // Rotate refresh token
  await prisma.refreshToken.update({
    where: { id: storedToken.id },
    data: { revokedAt: new Date() },
  });

  const newAccessToken = generateAccessToken({ userId: user.id, email: user.email, roles });
  const newRefreshToken = generateRefreshToken({ userId: user.id });

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      token: newRefreshToken,
      expiresAt: getRefreshTokenExpiry(),
    },
  });

  return res.json({ accessToken: newAccessToken, refreshToken: newRefreshToken });
}

/**
 * POST /api/auth/logout
 */
async function logout(req, res) {
  const { refreshToken } = req.body;

  if (refreshToken) {
    await prisma.refreshToken.updateMany({
      where: { token: refreshToken, userId: req.user.userId },
      data: { revokedAt: new Date() },
    });
  }

  await createAuditLog(req.user.userId, 'LOGOUT', req);

  return res.json({ message: 'Logged out successfully.' });
}

/**
 * GET /api/auth/me
 */
async function me(req, res) {
  const user = await prisma.user.findUnique({
    where: { id: req.user.userId },
    include: {
      userRoles: {
        include: {
          role: {
            include: { rolePermissions: { include: { permission: true } } },
          },
        },
      },
    },
  });

  if (!user) throw new AppError('User not found.', 404, 'NOT_FOUND');

  const roles = user.userRoles.map((ur) => ur.role.name);
  const permissions = [
    ...new Set(
      user.userRoles.flatMap((ur) =>
        ur.role.rolePermissions.map((rp) => rp.permission.name)
      )
    ),
  ];

  return res.json({
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    roles,
    permissions,
    lastLoginAt: user.lastLoginAt,
  });
}

module.exports = { register, login, refresh, logout, me };
