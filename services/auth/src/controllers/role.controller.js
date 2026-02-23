'use strict';

const { prisma } = require('../utils/prisma');
const { AppError } = require('../middleware/errorHandler');

/**
 * GET /api/roles - List all roles
 */
async function listRoles(req, res) {
  const roles = await prisma.role.findMany({
    include: {
      rolePermissions: { include: { permission: true } },
      _count: { select: { userRoles: true } },
    },
    orderBy: { name: 'asc' },
  });

  return res.json({
    data: roles.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      userCount: r._count.userRoles,
      permissions: r.rolePermissions.map((rp) => ({
        id: rp.permission.id,
        name: rp.permission.name,
        resource: rp.permission.resource,
        action: rp.permission.action,
      })),
    })),
  });
}

/**
 * GET /api/roles/sync - VibeFlow role sync endpoint (role_id + role_name only, no permissions)
 */
async function getRolesForSync(req, res) {
  const roles = await prisma.role.findMany({
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });

  return res.json({ roles });
}

/**
 * GET /api/roles/:id
 */
async function getRole(req, res) {
  const role = await prisma.role.findUnique({
    where: { id: req.params.id },
    include: { rolePermissions: { include: { permission: true } } },
  });

  if (!role) throw new AppError('Role not found.', 404, 'NOT_FOUND');

  return res.json({
    id: role.id,
    name: role.name,
    description: role.description,
    isSystem: role.isSystem,
    permissions: role.rolePermissions.map((rp) => rp.permission),
  });
}

/**
 * POST /api/roles - Create role (Admin only)
 */
async function createRole(req, res) {
  const { name, description, permissionIds } = req.body;

  const existing = await prisma.role.findUnique({ where: { name } });
  if (existing) throw new AppError('Role name already exists.', 409, 'DUPLICATE_ENTRY');

  const role = await prisma.role.create({
    data: {
      name,
      description,
      rolePermissions: permissionIds
        ? { create: permissionIds.map((pid) => ({ permissionId: pid })) }
        : undefined,
    },
    include: { rolePermissions: { include: { permission: true } } },
  });

  return res.status(201).json({
    id: role.id,
    name: role.name,
    description: role.description,
    permissions: role.rolePermissions.map((rp) => rp.permission),
  });
}

/**
 * GET /api/roles/permissions - List all permissions
 */
async function listPermissions(req, res) {
  const permissions = await prisma.permission.findMany({ orderBy: [{ resource: 'asc' }, { action: 'asc' }] });
  return res.json({ data: permissions });
}

module.exports = { listRoles, getRolesForSync, getRole, createRole, listPermissions };
